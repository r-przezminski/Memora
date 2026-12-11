import { sql, type SqlBool } from 'kysely';
import {
  resolveDateValue,
  resolveDay,
  type DayContext,
  type IrCondition,
  type IrNode,
  type Target,
} from '@memora/filters';
import {
  fieldSql,
  ref,
  type Bool,
  type CompileState,
  type Expr,
  type PgType,
  type Scope,
  type ScopeFor,
  type ValueSql,
} from './sql-fields.js';

// Kompilator IR → wyrażenie SQL (Kysely RawBuilder). Zasady:
// - wartości z filtra wyłącznie jako parametry (${…} w szablonie sql), identyfikatory wyłącznie
//   z map w sql-fields.ts i z aliasów generowanych tutaj (niezmiennik 6);
// - tagi i relacje przez EXISTS (bez JOIN-ów mnożących wiersze), każde podzapytanie skorelowane
//   po user_id z wierszem zewnętrznym;
// - logika dwuwartościowa: warunek nigdy nie zwraca NULL. Dla pól nullable warunki pozytywne
//   są fałszywe dla NULL, negatywne (neq, notIn, notContains) prawdziwe; dzięki temu NOT działa
//   zgodnie z intuicją. Zamiast coalesce używamy jawnych IS NULL (nie blokują indeksów).

export interface FilterContext extends DayContext {
  readonly userId: string;
  /** Chwila wykonania: od niej liczone są daty względne. */
  readonly now: Date;
}

export function createCompileState(ctx: FilterContext): CompileState {
  let seq = 0;
  return {
    nextAlias: (prefix) => `${prefix}${++seq}`,
    now: ctx.now,
    endOfToday: resolveDay(ctx, ctx.now).end,
  };
}

/** Escapowanie znaków specjalnych LIKE (backslash jest domyślnym znakiem ucieczki w Postgresie). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

const param = (value: unknown, type: PgType): Expr => sql`${value}::${sql.raw(type)}`;
const arrayParam = (values: readonly unknown[], type: PgType): Expr =>
  sql`${[...values]}::${sql.raw(type)}[]`;

export function compileNode(
  node: IrNode,
  target: Target,
  scope: Scope,
  st: CompileState,
  ctx: FilterContext,
): Bool {
  switch (node.kind) {
    case 'group': {
      const parts = node.items.map((item) => compileNode(item, target, scope, st, ctx));
      return sql<SqlBool>`(${sql.join(parts, node.op === 'and' ? sql` AND ` : sql` OR `)})`;
    }
    case 'not':
      return sql<SqlBool>`(NOT ${compileNode(node.item, target, scope, st, ctx)})`;
    case 'cond':
      return compileCondition(node, target, scope, st, ctx);
  }
}

function compileCondition(
  cond: IrCondition,
  target: Target,
  scope: Scope,
  st: CompileState,
  ctx: FilterContext,
): Bool {
  const spec = fieldSql(target, cond.field);

  switch (cond.type) {
    case 'enum':
    case 'number':
    case 'date':
    case 'string': {
      if (spec.kind !== 'value') throw mappingError(target, cond.field, 'value');
      return compileValueCondition(cond, spec, scope, st, ctx);
    }

    case 'text': {
      if (spec.kind !== 'text') throw mappingError(target, cond.field, 'text');
      const pattern = sql`'%' || f_norm(${escapeLike(cond.value)}::text) || '%'`;
      const match = spec.match(scope, st, pattern);
      return cond.cond === 'contains' ? match : sql<SqlBool>`(NOT ${match})`;
    }

    case 'tags': {
      if (spec.kind !== 'tags') throw mappingError(target, cond.field, 'tags');
      const [userId, ownerId] = spec.owner(scope);
      const t = st.nextAlias('t');
      const from = sql`FROM ${sql.table(spec.table)} AS ${sql.id(t)}
        WHERE ${ref(t, 'user_id')} = ${userId} AND ${ref(t, spec.ownerColumn)} = ${ownerId}`;
      switch (cond.cond) {
        case 'hasAny':
          return sql<SqlBool>`EXISTS (SELECT 1 ${from} AND ${ref(t, 'tag_id')} = ANY(${arrayParam(cond.value, 'uuid')}))`;
        case 'hasNone':
          return sql<SqlBool>`NOT EXISTS (SELECT 1 ${from} AND ${ref(t, 'tag_id')} = ANY(${arrayParam(cond.value, 'uuid')}))`;
        case 'hasAll':
          // P1 (docs/perf/phase0.md): count(*) = N liczone RAZ dla wszystkich właścicieli użytkownika
          // (GROUP BY … HAVING), a nie skorelowane podzapytanie na każdy wiersz (144 ms → 0,7 ms przy
          // 30 tys. notatek). Izolacja: podzapytanie filtruje po user_id kontekstu, a dopasowanie krotki
          // obejmuje user_id wiersza zewnętrznego. Lista jest zdeduplikowana w parseFilter, a PK
          // (user_id, owner, tag_id) wyklucza duplikaty powiązań.
          return sql<SqlBool>`((${userId}, ${ownerId}) IN (
            SELECT ${ref(t, 'user_id')}, ${ref(t, spec.ownerColumn)}
            FROM ${sql.table(spec.table)} AS ${sql.id(t)}
            WHERE ${ref(t, 'user_id')} = ${ctx.userId}::uuid
              AND ${ref(t, 'tag_id')} = ANY(${arrayParam(cond.value, 'uuid')})
            GROUP BY ${ref(t, 'user_id')}, ${ref(t, spec.ownerColumn)}
            HAVING count(*) = ${cond.value.length}::int8
          ))`;
        case 'isEmpty':
          return sql<SqlBool>`NOT EXISTS (SELECT 1 ${from})`;
        case 'isNotEmpty':
          return sql<SqlBool>`EXISTS (SELECT 1 ${from})`;
      }
      break;
    }

    case 'bool': {
      if (spec.kind !== 'bool') throw mappingError(target, cond.field, 'bool');
      const expr = spec.expr(scope, st);
      return cond.value ? expr : sql<SqlBool>`(NOT ${expr})`;
    }

    case 'folder': {
      if (spec.kind !== 'folder') throw mappingError(target, cond.field, 'folder');
      const folderId = spec.folderId(scope);
      if (cond.cond === 'isRoot') return sql<SqlBool>`(${folderId} IS NULL)`;
      const ids = sql`${arrayParam(cond.value, 'uuid')}`;
      if (!cond.includeDescendants) {
        return sql<SqlBool>`(${folderId} IS NOT NULL AND ${folderId} = ANY(${ids}))`;
      }
      const fc = st.nextAlias('fc');
      return sql<SqlBool>`EXISTS (
        SELECT 1 FROM folder_closure AS ${sql.id(fc)}
        WHERE ${ref(fc, 'user_id')} = ${spec.userId(scope)}
          AND ${ref(fc, 'descendant_id')} = ${folderId}
          AND ${ref(fc, 'ancestor_id')} = ANY(${ids})
      )`;
    }

    case 'relation': {
      if (spec.kind !== 'relation') throw mappingError(target, cond.field, 'relation');
      const inner = (innerScope: ScopeFor<Target>): Bool =>
        compileNode(cond.value, cond.relationTarget, innerScope, st, ctx);
      const exists = spec.exists(scope, st, inner);
      return cond.cond === 'noneMatch' ? sql<SqlBool>`(NOT ${exists})` : exists;
    }
  }
  throw new Error('Unsupported filter condition');
}

function compileValueCondition(
  cond: Extract<IrCondition, { type: 'enum' | 'number' | 'date' | 'string' }>,
  spec: ValueSql<Scope>,
  scope: Scope,
  st: CompileState,
  ctx: FilterContext,
): Bool {
  const x = spec.expr(scope, st);
  const t = spec.pgType;
  // Pozytywny warunek na polu nullable: fałsz dla NULL; negatywny: prawda dla NULL.
  const positive = (cmp: Bool): Bool =>
    cond.nullable ? sql<SqlBool>`(${x} IS NOT NULL AND ${cmp})` : cmp;
  const negative = (cmp: Bool): Bool =>
    cond.nullable ? sql<SqlBool>`(${x} IS NULL OR ${cmp})` : cmp;

  const nullCheck = (c: 'isNull' | 'isNotNull'): Bool =>
    c === 'isNull' ? sql<SqlBool>`(${x} IS NULL)` : sql<SqlBool>`(${x} IS NOT NULL)`;

  switch (cond.type) {
    case 'enum':
      return cond.cond === 'in'
        ? positive(sql<SqlBool>`${x} = ANY(${arrayParam(cond.value, t)})`)
        : negative(sql<SqlBool>`${x} <> ALL(${arrayParam(cond.value, t)})`);

    case 'number':
      switch (cond.cond) {
        case 'isNull':
        case 'isNotNull':
          return nullCheck(cond.cond);
        case 'between':
          return positive(
            sql<SqlBool>`${x} BETWEEN ${param(cond.value[0], t)} AND ${param(cond.value[1], t)}`,
          );
        case 'eq':
          return positive(sql<SqlBool>`${x} = ${param(cond.value, t)}`);
        case 'neq':
          return negative(sql<SqlBool>`${x} <> ${param(cond.value, t)}`);
        case 'gt':
          return positive(sql<SqlBool>`${x} > ${param(cond.value, t)}`);
        case 'gte':
          return positive(sql<SqlBool>`${x} >= ${param(cond.value, t)}`);
        case 'lt':
          return positive(sql<SqlBool>`${x} < ${param(cond.value, t)}`);
        case 'lte':
          return positive(sql<SqlBool>`${x} <= ${param(cond.value, t)}`);
      }
      break;

    case 'date':
      switch (cond.cond) {
        case 'isNull':
        case 'isNotNull':
          return nullCheck(cond.cond);
        case 'between': {
          const from = resolveDateValue(cond.value[0], ctx, ctx.now);
          const to = resolveDateValue(cond.value[1], ctx, ctx.now);
          return positive(sql<SqlBool>`(${x} >= ${param(from, t)} AND ${x} < ${param(to, t)})`);
        }
        case 'before':
          return positive(
            sql<SqlBool>`${x} < ${param(resolveDateValue(cond.value, ctx, ctx.now), t)}`,
          );
        case 'onOrAfter':
          return positive(
            sql<SqlBool>`${x} >= ${param(resolveDateValue(cond.value, ctx, ctx.now), t)}`,
          );
      }
      break;

    case 'string':
      switch (cond.cond) {
        case 'isNull':
        case 'isNotNull':
          return nullCheck(cond.cond);
        case 'equals':
          return positive(sql<SqlBool>`${x} = ${param(cond.value, t)}`);
        case 'in':
          return positive(sql<SqlBool>`${x} = ANY(${arrayParam(cond.value, t)})`);
        case 'startsWith':
          return positive(sql<SqlBool>`${x} LIKE ${param(`${escapeLike(cond.value)}%`, t)}`);
      }
  }
  throw new Error('Unsupported filter condition');
}

function mappingError(target: Target, field: string, expected: string): Error {
  return new Error(`SQL mapping for ${target}.${field} must be of kind "${expected}"`);
}
