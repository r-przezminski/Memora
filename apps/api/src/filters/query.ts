import { sql, type SqlBool } from 'kysely';
import type { FilterIR, SortKey, Target } from '@memora/filters';
import type { Database } from '../db/database.js';
import { compileNode, createCompileState, type FilterContext } from './compile.js';
import { decodeCursor, encodeCursor, sortSignature } from './cursor.js';
import {
  fieldSql,
  type Bool,
  type CardScope,
  type CompileState,
  type Expr,
  type PgType,
  type ResourceScope,
  type Scope,
} from './sql-fields.js';

// Listy z filtrem (paginacja keyset) i licznik z limitem. Wspólne zasady:
// - zawsze user_id = ctx.userId i tylko rekordy nieusunięte (dla kart także notatka),
// - sortowanie wyłącznie po polach date/number NOT NULL z rejestru + tiebreak po id (rosnąco),
// - wartości kluczy sortowania wracają z bazy jako tekst (pełna precyzja) i trafiają do kursora.

export interface ListOptions {
  /** 1–200, domyślnie 50. */
  readonly limit?: number;
  readonly cursor?: string | null;
}

export interface Page<T> {
  readonly items: T[];
  readonly nextCursor: string | null;
}

export interface CountResult {
  readonly count: number;
  /** true, gdy rekordów jest więcej niż cap (count = cap). */
  readonly capped: boolean;
}

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;
export const DEFAULT_COUNT_CAP = 1000;

const CARD_SCOPE: CardScope = { kind: 'card', c: 'c', n: 'n' };
const RESOURCE_SCOPE: ResourceScope = { kind: 'resource', r: 'r' };

function whereOf(filter: FilterIR, scope: Scope, st: CompileState, ctx: FilterContext): Bool {
  return filter.where === null
    ? sql<SqlBool>`TRUE`
    : compileNode(filter.where, filter.target, scope, st, ctx);
}

function assertTarget(filter: FilterIR, target: Target): void {
  if (filter.target !== target) {
    throw new Error(`Filter targets "${filter.target}", expected "${target}"`);
  }
}

function cardBase(db: Database, ctx: FilterContext, where: Bool) {
  return db
    .selectFrom('cards as c')
    .innerJoin('notes as n', (join) =>
      join.onRef('n.user_id', '=', 'c.user_id').onRef('n.id', '=', 'c.note_id'),
    )
    .where('c.user_id', '=', ctx.userId)
    .where('c.deleted_at', 'is', null)
    .where('n.deleted_at', 'is', null)
    .where(where);
}

function resourceBase(db: Database, ctx: FilterContext, where: Bool) {
  return db
    .selectFrom('resources as r')
    .where('r.user_id', '=', ctx.userId)
    .where('r.deleted_at', 'is', null)
    .where(where);
}

// ---------------------------------------------------------------------------
// Sortowanie i keyset
// ---------------------------------------------------------------------------

interface SortPart {
  readonly expr: Expr;
  readonly type: PgType;
  readonly dir: 'asc' | 'desc';
  /** Wartość klucza jako tekst (do kursora). */
  readonly asText: Expr;
}

function sortParts(
  target: Target,
  sort: readonly SortKey[],
  scope: Scope,
  st: CompileState,
): SortPart[] {
  return sort.map((key) => {
    const spec = fieldSql(target, key.field);
    if (spec.kind !== 'value') throw new Error(`Field ${target}.${key.field} is not sortable`);
    const expr = spec.expr(scope, st);
    const asText =
      spec.pgType === 'timestamptz'
        ? sql`to_char(${expr} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`
        : sql`(${expr})::text`;
    return { expr, type: spec.pgType, dir: key.dir, asText };
  });
}

/** (k1 > v1) OR (k1 = v1 AND k2 > v2) OR … OR (k1 = v1 AND … AND id > vid); kierunek per klucz. */
function keysetCondition(
  parts: readonly SortPart[],
  idExpr: Expr,
  values: readonly string[],
  lastId: string,
): Bool {
  const value = (i: number): Expr => {
    const part = parts[i];
    if (!part) throw new Error('cursor/sort mismatch');
    return sql`${values[i]}::${sql.raw(part.type)}`;
  };
  const branches: Bool[] = [];
  for (let i = 0; i <= parts.length; i++) {
    const eqs = parts.slice(0, i).map((p, j) => sql<SqlBool>`${p.expr} = ${value(j)}`);
    const part = parts[i];
    const last =
      part === undefined
        ? sql<SqlBool>`${idExpr} > ${lastId}::uuid`
        : part.dir === 'asc'
          ? sql<SqlBool>`${part.expr} > ${value(i)}`
          : sql<SqlBool>`${part.expr} < ${value(i)}`;
    branches.push(sql<SqlBool>`(${sql.join([...eqs, last], sql` AND `)})`);
  }
  return sql<SqlBool>`(${sql.join(branches, sql` OR `)})`;
}

function pageSize(opts: ListOptions): number {
  const limit = opts.limit ?? DEFAULT_PAGE_SIZE;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) {
    throw new RangeError(`limit must be an integer between 1 and ${MAX_PAGE_SIZE}`);
  }
  return limit;
}

interface KeyedRow {
  readonly id: string;
  readonly [key: `__k${number}`]: string;
}

function toPage<T extends KeyedRow>(
  rows: T[],
  limit: number,
  signature: string,
  keyCount: number,
): Page<Omit<T, `__k${number}`>> {
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows.at(-1);
  const nextCursor =
    hasMore && last
      ? encodeCursor({
          s: signature,
          k: Array.from({ length: keyCount }, (_, i) => String(last[`__k${i}`])),
          id: last.id,
        })
      : null;
  const items = pageRows.map(
    (row) =>
      Object.fromEntries(Object.entries(row).filter(([key]) => !/^__k\d+$/.test(key))) as Omit<
        T,
        `__k${number}`
      >,
  );
  return { items, nextCursor };
}

// ---------------------------------------------------------------------------
// Karty
// ---------------------------------------------------------------------------

export interface CardListItem {
  id: string;
  note_id: string;
  ord: number;
  state: string;
  due: Date;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  last_review_at: Date | null;
  suspended_at: Date | null;
  buried_until: Date | null;
  created_at: Date;
  updated_at: Date;
  template: string;
  folder_id: string | null;
  source_resource_id: string | null;
  fields: unknown;
}

export async function listCards(
  db: Database,
  ctx: FilterContext,
  filter: FilterIR,
  opts: ListOptions = {},
): Promise<Page<CardListItem>> {
  assertTarget(filter, 'card');
  const limit = pageSize(opts);
  const st = createCompileState(ctx);
  const parts = sortParts('card', filter.sort, CARD_SCOPE, st);
  const signature = sortSignature('card', filter.sort);

  let query = cardBase(db, ctx, whereOf(filter, CARD_SCOPE, st, ctx)).select([
    'c.id',
    'c.note_id',
    'c.ord',
    'c.state',
    'c.due',
    'c.stability',
    'c.difficulty',
    'c.reps',
    'c.lapses',
    'c.last_review_at',
    'c.suspended_at',
    'c.buried_until',
    'c.created_at',
    'c.updated_at',
    'n.template',
    'n.folder_id',
    'n.source_resource_id',
    'n.fields',
  ]);
  parts.forEach((p, i) => {
    query = query.select(sql<string>`${p.asText}`.as(`__k${i}`));
  });
  if (opts.cursor) {
    const cur = decodeCursor(
      opts.cursor,
      signature,
      parts.map((p) => p.type),
    );
    query = query.where(keysetCondition(parts, sql`${sql.ref('c.id')}`, cur.k, cur.id));
  }
  for (const p of parts) query = query.orderBy(sql`${p.expr} ${sql.raw(p.dir)}`);
  query = query.orderBy('c.id', 'asc').limit(limit + 1);

  const rows = (await query.execute()) as unknown as (CardListItem & KeyedRow)[];
  return toPage(rows, limit, signature, parts.length) as Page<CardListItem>;
}

// ---------------------------------------------------------------------------
// Zasoby
// ---------------------------------------------------------------------------

export interface ResourceListItem {
  id: string;
  type: string;
  title: string;
  description: string | null;
  folder_id: string | null;
  url: string | null;
  url_host: string | null;
  file_id: string | null;
  processing_status: string;
  /** Plik: typ wykryty po zawartości i rozmiar (podzapytanie do files). */
  mime: string | null;
  size_bytes: string | null;
  /** Film: dostawca osadzenia (metadata.embed.provider). */
  embed_provider: string | null;
  tag_ids: string[];
  created_at: Date;
  updated_at: Date;
}

export async function listResources(
  db: Database,
  ctx: FilterContext,
  filter: FilterIR,
  opts: ListOptions = {},
): Promise<Page<ResourceListItem>> {
  assertTarget(filter, 'resource');
  const limit = pageSize(opts);
  const st = createCompileState(ctx);
  const parts = sortParts('resource', filter.sort, RESOURCE_SCOPE, st);
  const signature = sortSignature('resource', filter.sort);

  let query = resourceBase(db, ctx, whereOf(filter, RESOURCE_SCOPE, st, ctx)).select([
    'r.id',
    'r.type',
    'r.title',
    'r.description',
    'r.folder_id',
    'r.url',
    'r.url_host',
    'r.file_id',
    'r.processing_status',
    'r.created_at',
    'r.updated_at',
    // Dane do wiersza listy (faza 4b): podzapytania skorelowane po user_id, strona ≤ 100 wierszy.
    sql<
      string | null
    >`(SELECT f.mime FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id)`.as('mime'),
    sql<
      string | null
    >`(SELECT f.size_bytes::text FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id)`.as(
      'size_bytes',
    ),
    sql<string | null>`r.metadata #>> '{embed,provider}'`.as('embed_provider'),
    sql<
      string[]
    >`coalesce((SELECT array_agg(rt.tag_id ORDER BY rt.tag_id) FROM resource_tags rt WHERE rt.user_id = r.user_id AND rt.resource_id = r.id), '{}')`.as(
      'tag_ids',
    ),
  ]);
  parts.forEach((p, i) => {
    query = query.select(sql<string>`${p.asText}`.as(`__k${i}`));
  });
  if (opts.cursor) {
    const cur = decodeCursor(
      opts.cursor,
      signature,
      parts.map((p) => p.type),
    );
    query = query.where(keysetCondition(parts, sql`${sql.ref('r.id')}`, cur.k, cur.id));
  }
  for (const p of parts) query = query.orderBy(sql`${p.expr} ${sql.raw(p.dir)}`);
  query = query.orderBy('r.id', 'asc').limit(limit + 1);

  const rows = (await query.execute()) as unknown as (ResourceListItem & KeyedRow)[];
  return toPage(rows, limit, signature, parts.length) as Page<ResourceListItem>;
}

// ---------------------------------------------------------------------------
// Licznik
// ---------------------------------------------------------------------------

/** Liczba rekordów pasujących do filtra, liczona najwyżej do `cap` (powyżej: capped = true). */
export async function countByFilter(
  db: Database,
  ctx: FilterContext,
  filter: FilterIR,
  cap: number = DEFAULT_COUNT_CAP,
): Promise<CountResult> {
  if (!Number.isInteger(cap) || cap < 1) throw new RangeError('cap must be a positive integer');
  const st = createCompileState(ctx);
  const inner =
    filter.target === 'card'
      ? cardBase(db, ctx, whereOf(filter, CARD_SCOPE, st, ctx))
          .select(sql<number>`1`.as('one'))
          .limit(cap + 1)
      : resourceBase(db, ctx, whereOf(filter, RESOURCE_SCOPE, st, ctx))
          .select(sql<number>`1`.as('one'))
          .limit(cap + 1);
  const row = await db
    .selectFrom(inner.as('matched'))
    .select(sql<number>`count(*)::int`.as('n'))
    .executeTakeFirstOrThrow();
  return row.n > cap ? { count: cap, capped: true } : { count: row.n, capped: false };
}
