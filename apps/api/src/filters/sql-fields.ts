import { sql, type RawBuilder, type SqlBool } from 'kysely';
import type { CARD_FIELDS, FieldType, RESOURCE_FIELDS, Target } from '@memora/filters';
import { cardFolderId } from '../cards/card-folder.js';

// Mapa pól filtra → SQL (niezmiennik 6 i 7). Nazwy kolumn i tabel pochodzą WYŁĄCZNIE z tego pliku;
// wartości z filtra trafiają do zapytania tylko jako parametry (w compile.ts).
// Typ SqlFieldMap<T> wymusza wpis dla każdego pola z rejestru i rodzaj wpisu zgodny z typem pola.

export type Bool = RawBuilder<SqlBool>;
export type Expr = RawBuilder<unknown>;

/** Typy Postgresa, na które rzutujemy parametry porównań (jawne typy = przewidywalne indeksy). */
export type PgType = 'text' | 'uuid' | 'int2' | 'int4' | 'int8' | 'float8' | 'timestamptz';

export interface CardScope {
  readonly kind: 'card';
  /** Alias cards. */
  readonly c: string;
  /** Alias notes złączonych z kartą. */
  readonly n: string;
}

export interface ResourceScope {
  readonly kind: 'resource';
  readonly r: string;
}

export type Scope = CardScope | ResourceScope;
export type ScopeFor<T extends Target> = T extends 'card' ? CardScope : ResourceScope;

/** Stan kompilacji: generator unikalnych aliasów i kontekst czasu. */
export interface CompileState {
  nextAlias(prefix: string): string;
  /** Chwila wykonania (parametr). */
  readonly now: Date;
  /** Koniec dzisiejszego dnia logicznego użytkownika (resolveDay). */
  readonly endOfToday: Date;
}

export const ref = (alias: string, column: string): Expr => sql`${sql.ref(`${alias}.${column}`)}`;

export interface ValueSql<S> {
  readonly kind: 'value';
  readonly pgType: PgType;
  readonly expr: (scope: S, st: CompileState) => Expr;
}

export interface TextSql<S> {
  readonly kind: 'text';
  /** Warunek "search_text zawiera wzorzec" (wzorzec: '%' || f_norm(fraza) || '%'). */
  readonly match: (scope: S, st: CompileState, pattern: Expr) => Bool;
}

export interface TagsSql<S> {
  readonly kind: 'tags';
  readonly table: 'note_tags' | 'resource_tags';
  readonly ownerColumn: 'note_id' | 'resource_id';
  /** [user_id, id] właściciela tagów w zakresie zewnętrznym. */
  readonly owner: (scope: S) => readonly [Expr, Expr];
}

export interface BoolSql<S> {
  readonly kind: 'bool';
  /** Wyrażenie nigdy nie zwraca NULL. */
  readonly expr: (scope: S, st: CompileState) => Bool;
}

export interface FolderSql<S> {
  readonly kind: 'folder';
  readonly userId: (scope: S) => Expr;
  readonly folderId: (scope: S) => Expr;
}

export interface RelationSql<S, R extends Target> {
  readonly kind: 'relation';
  readonly target: R;
  /** EXISTS(…powiązane rekordy… AND inner(zakres powiązanego rekordu)). */
  readonly exists: (scope: S, st: CompileState, inner: (scope: ScopeFor<R>) => Bool) => Bool;
}

type SqlFor<Ty extends FieldType, S> = Ty extends 'enum' | 'number' | 'date' | 'string'
  ? ValueSql<S>
  : Ty extends 'text'
    ? TextSql<S>
    : Ty extends 'tags'
      ? TagsSql<S>
      : Ty extends 'bool'
        ? BoolSql<S>
        : Ty extends 'folder'
          ? FolderSql<S>
          : Ty extends 'relation'
            ? RelationSql<S, Target>
            : never;

export type SqlFieldMap<Fields extends Record<string, { readonly type: FieldType }>, S> = {
  readonly [K in keyof Fields]: SqlFor<Fields[K]['type'], S>;
};

export type AnyFieldSql =
  | ValueSql<Scope>
  | TextSql<Scope>
  | TagsSql<Scope>
  | BoolSql<Scope>
  | FolderSql<Scope>
  | RelationSql<Scope, Target>;

// ---------------------------------------------------------------------------
// Fragmenty współdzielone
// ---------------------------------------------------------------------------

/** Żywe karty, których notatka wskazuje zasób jako źródło (relacja zasób → karty). */
function cardsOfResource(
  r: ResourceScope,
  st: CompileState,
  extra: (scope: CardScope) => Bool,
): Bool {
  const c = st.nextAlias('c');
  const n = st.nextAlias('n');
  const scope: CardScope = { kind: 'card', c, n };
  return sql<SqlBool>`EXISTS (
    SELECT 1 FROM cards AS ${sql.id(c)}
    JOIN notes AS ${sql.id(n)} ON ${ref(n, 'user_id')} = ${ref(c, 'user_id')} AND ${ref(n, 'id')} = ${ref(c, 'note_id')}
    WHERE ${ref(c, 'user_id')} = ${ref(r.r, 'user_id')}
      AND ${ref(n, 'source_resource_id')} = ${ref(r.r, 'id')}
      AND ${ref(c, 'deleted_at')} IS NULL AND ${ref(n, 'deleted_at')} IS NULL
      AND (${extra(scope)})
  )`;
}

/** Żywy zasób będący źródłem notatki karty (relacja karta → zasób). */
function sourceOfCard(s: CardScope, st: CompileState, extra: (scope: ResourceScope) => Bool): Bool {
  const r = st.nextAlias('r');
  return sql<SqlBool>`EXISTS (
    SELECT 1 FROM resources AS ${sql.id(r)}
    WHERE ${ref(r, 'user_id')} = ${ref(s.n, 'user_id')}
      AND ${ref(r, 'id')} = ${ref(s.n, 'source_resource_id')}
      AND ${ref(r, 'deleted_at')} IS NULL
      AND (${extra({ kind: 'resource', r })})
  )`;
}

const TRUE: Bool = sql<SqlBool>`TRUE`;

// ---------------------------------------------------------------------------
// Karty
// ---------------------------------------------------------------------------

export const CARD_SQL: SqlFieldMap<typeof CARD_FIELDS, CardScope> = {
  folder: {
    kind: 'folder',
    userId: (s) => ref(s.c, 'user_id'),
    folderId: (s) => cardFolderId({ cardAlias: s.c, noteAlias: s.n }),
  },
  tags: {
    kind: 'tags',
    table: 'note_tags',
    ownerColumn: 'note_id',
    owner: (s) => [ref(s.n, 'user_id'), ref(s.n, 'id')],
  },
  text: {
    kind: 'text',
    match: (s, _st, pattern) => sql<SqlBool>`${ref(s.n, 'search_text')} LIKE ${pattern}`,
  },
  createdAt: { kind: 'value', pgType: 'timestamptz', expr: (s) => ref(s.c, 'created_at') },
  updatedAt: { kind: 'value', pgType: 'timestamptz', expr: (s) => ref(s.c, 'updated_at') },
  template: { kind: 'value', pgType: 'text', expr: (s) => ref(s.n, 'template') },
  ord: { kind: 'value', pgType: 'int2', expr: (s) => ref(s.c, 'ord') },
  state: { kind: 'value', pgType: 'text', expr: (s) => ref(s.c, 'state') },
  suspended: { kind: 'bool', expr: (s) => sql<SqlBool>`(${ref(s.c, 'suspended_at')} IS NOT NULL)` },
  buried: {
    kind: 'bool',
    expr: (s, st) =>
      sql<SqlBool>`(${ref(s.c, 'buried_until')} IS NOT NULL AND ${ref(s.c, 'buried_until')} > ${st.now}::timestamptz)`,
  },
  due: { kind: 'value', pgType: 'timestamptz', expr: (s) => ref(s.c, 'due') },
  lastReviewedAt: { kind: 'value', pgType: 'timestamptz', expr: (s) => ref(s.c, 'last_review_at') },
  reps: { kind: 'value', pgType: 'int4', expr: (s) => ref(s.c, 'reps') },
  lapses: { kind: 'value', pgType: 'int4', expr: (s) => ref(s.c, 'lapses') },
  stability: { kind: 'value', pgType: 'float8', expr: (s) => ref(s.c, 'stability') },
  difficulty: { kind: 'value', pgType: 'float8', expr: (s) => ref(s.c, 'difficulty') },
  hasSource: { kind: 'bool', expr: (s, st) => sourceOfCard(s, st, () => TRUE) },
  source: {
    kind: 'relation',
    target: 'resource',
    exists: (s, st, inner) => sourceOfCard(s, st, inner as (scope: ResourceScope) => Bool),
  },
};

// ---------------------------------------------------------------------------
// Zasoby
// ---------------------------------------------------------------------------

export const RESOURCE_SQL: SqlFieldMap<typeof RESOURCE_FIELDS, ResourceScope> = {
  folder: {
    kind: 'folder',
    userId: (s) => ref(s.r, 'user_id'),
    folderId: (s) => ref(s.r, 'folder_id'),
  },
  tags: {
    kind: 'tags',
    table: 'resource_tags',
    ownerColumn: 'resource_id',
    owner: (s) => [ref(s.r, 'user_id'), ref(s.r, 'id')],
  },
  text: {
    kind: 'text',
    // Zasoby przeszukują też tekst wyciągnięty z plików (resource_extracts).
    match: (s, st, pattern) => {
      const e = st.nextAlias('e');
      return sql<SqlBool>`(${ref(s.r, 'search_text')} LIKE ${pattern} OR EXISTS (
        SELECT 1 FROM resource_extracts AS ${sql.id(e)}
        WHERE ${ref(e, 'user_id')} = ${ref(s.r, 'user_id')}
          AND ${ref(e, 'resource_id')} = ${ref(s.r, 'id')}
          AND ${ref(e, 'search_text')} LIKE ${pattern}
      ))`;
    },
  },
  createdAt: { kind: 'value', pgType: 'timestamptz', expr: (s) => ref(s.r, 'created_at') },
  updatedAt: { kind: 'value', pgType: 'timestamptz', expr: (s) => ref(s.r, 'updated_at') },
  type: { kind: 'value', pgType: 'text', expr: (s) => ref(s.r, 'type') },
  domain: { kind: 'value', pgType: 'text', expr: (s) => ref(s.r, 'url_host') },
  mime: {
    kind: 'value',
    pgType: 'text',
    expr: (s, st) => {
      const f = st.nextAlias('f');
      return sql`(SELECT ${ref(f, 'mime')} FROM files AS ${sql.id(f)}
        WHERE ${ref(f, 'user_id')} = ${ref(s.r, 'user_id')} AND ${ref(f, 'id')} = ${ref(s.r, 'file_id')})`;
    },
  },
  sizeBytes: {
    kind: 'value',
    pgType: 'int8',
    expr: (s, st) => {
      const f = st.nextAlias('f');
      return sql`(SELECT ${ref(f, 'size_bytes')} FROM files AS ${sql.id(f)}
        WHERE ${ref(f, 'user_id')} = ${ref(s.r, 'user_id')} AND ${ref(f, 'id')} = ${ref(s.r, 'file_id')})`;
    },
  },
  processingStatus: { kind: 'value', pgType: 'text', expr: (s) => ref(s.r, 'processing_status') },
  cardCount: {
    kind: 'value',
    pgType: 'int8',
    expr: (s, st) => {
      const c = st.nextAlias('c');
      const n = st.nextAlias('n');
      return sql`(SELECT count(*) FROM cards AS ${sql.id(c)}
        JOIN notes AS ${sql.id(n)} ON ${ref(n, 'user_id')} = ${ref(c, 'user_id')} AND ${ref(n, 'id')} = ${ref(c, 'note_id')}
        WHERE ${ref(c, 'user_id')} = ${ref(s.r, 'user_id')}
          AND ${ref(n, 'source_resource_id')} = ${ref(s.r, 'id')}
          AND ${ref(c, 'deleted_at')} IS NULL AND ${ref(n, 'deleted_at')} IS NULL)`;
    },
  },
  hasDueCards: {
    kind: 'bool',
    // "Zaległe": powtórki/nauka z terminem przed końcem dzisiejszego dnia logicznego, niezawieszone.
    expr: (s, st) =>
      cardsOfResource(
        s,
        st,
        (cs) => sql<SqlBool>`${ref(cs.c, 'suspended_at')} IS NULL
          AND ${ref(cs.c, 'state')} <> 'new'
          AND ${ref(cs.c, 'due')} < ${st.endOfToday}::timestamptz`,
      ),
  },
  cards: {
    kind: 'relation',
    target: 'card',
    exists: (s, st, inner) => cardsOfResource(s, st, inner as (scope: CardScope) => Bool),
  },
};

export const SQL_FIELDS = {
  card: CARD_SQL as Record<string, AnyFieldSql>,
  resource: RESOURCE_SQL as Record<string, AnyFieldSql>,
} as const;

/** Wyszukanie wpisu mapy SQL dla pola (pole jest już zwalidowane przez parseFilter). */
export function fieldSql(target: Target, field: string): AnyFieldSql {
  const map = SQL_FIELDS[target];
  const entry = Object.hasOwn(map, field) ? map[field] : undefined;
  if (!entry) throw new Error(`No SQL mapping for ${target}.${field}`);
  return entry;
}
