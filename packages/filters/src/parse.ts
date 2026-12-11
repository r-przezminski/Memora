import * as z from 'zod/mini';
import {
  DEFAULT_SORT,
  FILTER_AST_VERSION,
  type FilterIR,
  type IrCondition,
  type IrNode,
  type SortKey,
} from './ast.js';
import { RELATIVE_ANCHORS, type DateValue, type RelativeAnchor } from './dates.js';
import { TARGETS, getField, isSortable, operatorsFor, type Target } from './registry.js';

// parseFilter: surowy JSON (np. z żądania API albo saved_filters.definition) → IR,
// albo FilterValidationError z listą problemów {path, message}. Funkcja czysta, bez "teraz":
// daty względne zostają względne i są rozwiązywane dopiero w momencie wykonania.

export const FILTER_LIMITS = {
  maxDepth: 8,
  maxNodes: 200,
  maxListValues: 500,
  maxTextLength: 200,
  maxSortKeys: 3,
  maxRelationNesting: 2,
  maxIssues: 20,
  maxOffsetDays: 36500,
} as const;

export interface FilterIssue {
  readonly path: string;
  readonly message: string;
}

export class FilterValidationError extends Error {
  readonly issues: readonly FilterIssue[];

  constructor(issues: readonly FilterIssue[]) {
    super(`Invalid filter: ${issues.map((i) => `${i.path || '<root>'}: ${i.message}`).join('; ')}`);
    this.name = 'FilterValidationError';
    this.issues = issues;
  }
}

const uuidSchema = z.uuid();
const isoWithOffset = z.iso.datetime({ offset: true });

/** Przerwanie walidacji po przekroczeniu limitu zgłaszanych problemów. */
class TooManyIssues extends Error {}

class Validator {
  readonly issues: FilterIssue[] = [];
  nodes = 0;

  issue(path: string, message: string): void {
    this.issues.push({ path, message });
    if (this.issues.length >= FILTER_LIMITS.maxIssues) throw new TooManyIssues();
  }
}

type Json = unknown;

const isPlainObject = (v: Json): v is Record<string, Json> =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype;

const join = (path: string, key: string | number): string =>
  typeof key === 'number' ? `${path}[${key}]` : path ? `${path}.${key}` : key;

function checkKeys(
  v: Validator,
  path: string,
  obj: Record<string, Json>,
  allowed: readonly string[],
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) v.issue(join(path, key), `unknown property "${key}"`);
  }
}

export function parseFilter(raw: unknown): FilterIR {
  const v = new Validator();
  let result: FilterIR | null = null;
  try {
    result = parseRoot(v, raw);
  } catch (err) {
    if (!(err instanceof TooManyIssues)) throw err;
  }
  if (v.issues.length > 0 || result === null) {
    throw new FilterValidationError(
      v.issues.length > 0 ? v.issues : [{ path: '', message: 'invalid filter' }],
    );
  }
  return result;
}

function parseRoot(v: Validator, raw: Json): FilterIR | null {
  if (!isPlainObject(raw)) {
    v.issue('', 'filter must be an object');
    return null;
  }
  checkKeys(v, '', raw, ['v', 'target', 'where', 'sort']);

  if (raw['v'] !== FILTER_AST_VERSION)
    v.issue('v', `unsupported version (expected ${FILTER_AST_VERSION})`);

  const target = raw['target'];
  if (typeof target !== 'string' || !(TARGETS as readonly string[]).includes(target)) {
    v.issue('target', `target must be one of: ${TARGETS.join(', ')}`);
    return null;
  }
  const t = target as Target;

  const where = raw['where'] === undefined ? null : parseNode(v, raw['where'], 'where', t, 1, 0);
  const sort = parseSort(v, raw['sort'], t);
  return { v: FILTER_AST_VERSION, target: t, where, sort };
}

function parseSort(v: Validator, raw: Json, target: Target): readonly SortKey[] {
  if (raw === undefined) return DEFAULT_SORT;
  if (!Array.isArray(raw) || raw.length === 0) {
    v.issue('sort', 'sort must be a non-empty array');
    return DEFAULT_SORT;
  }
  if (raw.length > FILTER_LIMITS.maxSortKeys) {
    v.issue('sort', `at most ${FILTER_LIMITS.maxSortKeys} sort keys`);
  }
  const keys: SortKey[] = [];
  const seen = new Set<string>();
  raw.slice(0, FILTER_LIMITS.maxSortKeys).forEach((item: Json, i) => {
    const path = join('sort', i);
    if (!isPlainObject(item)) return v.issue(path, 'sort key must be an object');
    checkKeys(v, path, item, ['field', 'dir']);
    const field = item['field'];
    const dir = item['dir'];
    const def = typeof field === 'string' ? getField(target, field) : undefined;
    if (typeof field !== 'string' || !def)
      return v.issue(join(path, 'field'), `unknown field for ${target}`);
    if (!isSortable(def)) return v.issue(join(path, 'field'), `field "${field}" is not sortable`);
    if (dir !== 'asc' && dir !== 'desc')
      return v.issue(join(path, 'dir'), 'dir must be "asc" or "desc"');
    if (seen.has(field)) return v.issue(join(path, 'field'), `duplicate sort field "${field}"`);
    seen.add(field);
    keys.push({ field, dir });
  });
  return keys.length > 0 ? keys : DEFAULT_SORT;
}

function parseNode(
  v: Validator,
  raw: Json,
  path: string,
  target: Target,
  depth: number,
  relationNesting: number,
): IrNode | null {
  v.nodes += 1;
  if (v.nodes > FILTER_LIMITS.maxNodes) {
    v.issue(path, `filter has more than ${FILTER_LIMITS.maxNodes} nodes`);
    return null;
  }
  if (depth > FILTER_LIMITS.maxDepth) {
    v.issue(path, `filter is nested deeper than ${FILTER_LIMITS.maxDepth} levels`);
    return null;
  }
  if (!isPlainObject(raw)) {
    v.issue(path, 'node must be an object');
    return null;
  }

  if ('op' in raw) {
    const op = raw['op'];
    if (op === 'and' || op === 'or') {
      checkKeys(v, path, raw, ['op', 'items']);
      const items = raw['items'];
      if (!Array.isArray(items) || items.length === 0) {
        v.issue(join(path, 'items'), 'group must have a non-empty items array');
        return null;
      }
      const parsed = items.map((item: Json, i) =>
        parseNode(v, item, join(join(path, 'items'), i), target, depth + 1, relationNesting),
      );
      return parsed.every((p): p is IrNode => p !== null)
        ? { kind: 'group', op, items: parsed }
        : null;
    }
    if (op === 'not') {
      checkKeys(v, path, raw, ['op', 'item']);
      const item = parseNode(
        v,
        raw['item'],
        join(path, 'item'),
        target,
        depth + 1,
        relationNesting,
      );
      return item ? { kind: 'not', item } : null;
    }
    v.issue(join(path, 'op'), 'op must be "and", "or" or "not"');
    return null;
  }

  return parseCondition(v, raw, path, target, depth, relationNesting);
}

function parseCondition(
  v: Validator,
  raw: Record<string, Json>,
  path: string,
  target: Target,
  depth: number,
  relationNesting: number,
): IrCondition | null {
  const field = raw['field'];
  const def = typeof field === 'string' ? getField(target, field) : undefined;
  if (typeof field !== 'string' || !def) {
    v.issue(join(path, 'field'), `unknown field for ${target}`);
    return null;
  }

  const allowed =
    def.type === 'folder'
      ? ['field', 'cond', 'value', 'includeDescendants']
      : ['field', 'cond', 'value'];
  checkKeys(v, path, raw, allowed);

  const cond = raw['cond'];
  const ops = operatorsFor(def);
  if (typeof cond !== 'string' || !ops.includes(cond)) {
    v.issue(join(path, 'cond'), `operator for "${field}" must be one of: ${ops.join(', ')}`);
    return null;
  }

  const valuePath = join(path, 'value');
  const value = raw['value'];
  const base = { kind: 'cond' as const, field, nullable: def.nullable };

  // Operatory bez wartości.
  if (
    cond === 'isNull' ||
    cond === 'isNotNull' ||
    cond === 'isEmpty' ||
    cond === 'isNotEmpty' ||
    cond === 'isRoot'
  ) {
    if (value !== undefined) v.issue(valuePath, `operator "${cond}" takes no value`);
    const nullCond = cond as 'isNull' | 'isNotNull';
    switch (def.type) {
      case 'number':
        return { ...base, type: 'number', cond: nullCond };
      case 'date':
        return { ...base, type: 'date', cond: nullCond };
      case 'string':
        return { ...base, type: 'string', cond: nullCond };
      case 'tags':
        return { ...base, type: 'tags', cond: cond as 'isEmpty' | 'isNotEmpty' };
      case 'folder':
        return { ...base, type: 'folder', cond: 'isRoot' };
      default:
        return null;
    }
  }

  switch (def.type) {
    case 'enum': {
      const list = parseStringList(
        v,
        value,
        valuePath,
        (s) => def.values?.includes(s) ?? false,
        `allowed values: ${def.values?.join(', ')}`,
      );
      return list ? { ...base, type: 'enum', cond: cond as 'in' | 'notIn', value: list } : null;
    }
    case 'number': {
      if (cond === 'between') {
        const pair = parseNumberPair(v, value, valuePath);
        return pair ? { ...base, type: 'number', cond: 'between', value: pair } : null;
      }
      if (!isFiniteNumber(value)) {
        v.issue(valuePath, 'value must be a finite number');
        return null;
      }
      return {
        ...base,
        type: 'number',
        cond: cond as 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte',
        value,
      };
    }
    case 'date': {
      if (cond === 'between') {
        if (!Array.isArray(value) || value.length !== 2) {
          v.issue(valuePath, 'between expects [from, to]');
          return null;
        }
        const from = parseDateValue(v, value[0], join(valuePath, 0));
        const to = parseDateValue(v, value[1], join(valuePath, 1));
        if (!from || !to) return null;
        if (from.kind === 'abs' && to.kind === 'abs' && Date.parse(from.at) > Date.parse(to.at)) {
          v.issue(valuePath, 'between: from must not be after to');
          return null;
        }
        return { ...base, type: 'date', cond: 'between', value: [from, to] };
      }
      const date = parseDateValue(v, value, valuePath);
      return date
        ? { ...base, type: 'date', cond: cond as 'before' | 'onOrAfter', value: date }
        : null;
    }
    case 'text': {
      const text = parseText(v, value, valuePath);
      return text !== null
        ? { ...base, type: 'text', cond: cond as 'contains' | 'notContains', value: text }
        : null;
    }
    case 'string': {
      if (cond === 'in') {
        const list = parseStringList(
          v,
          value,
          valuePath,
          (s) => s.length > 0 && s.length <= FILTER_LIMITS.maxTextLength,
          'values must be 1–200 characters',
        );
        return list
          ? { ...base, type: 'string', cond: 'in', value: unique(list.map((s) => s.toLowerCase())) }
          : null;
      }
      const text = parseText(v, value, valuePath);
      return text !== null
        ? {
            ...base,
            type: 'string',
            cond: cond as 'equals' | 'startsWith',
            value: text.toLowerCase(),
          }
        : null;
    }
    case 'tags': {
      const ids = parseUuidList(v, value, valuePath);
      return ids
        ? { ...base, type: 'tags', cond: cond as 'hasAny' | 'hasAll' | 'hasNone', value: ids }
        : null;
    }
    case 'bool': {
      if (typeof value !== 'boolean') {
        v.issue(valuePath, 'value must be a boolean');
        return null;
      }
      return { ...base, type: 'bool', cond: 'is', value };
    }
    case 'folder': {
      const ids = parseUuidList(v, value, valuePath);
      const inc = raw['includeDescendants'];
      if (inc !== undefined && typeof inc !== 'boolean') {
        v.issue(join(path, 'includeDescendants'), 'includeDescendants must be a boolean');
      }
      return ids
        ? { ...base, type: 'folder', cond: 'in', value: ids, includeDescendants: inc !== false }
        : null;
    }
    case 'relation': {
      const relTarget = def.relationTarget;
      if (!relTarget) return null;
      if (relationNesting + 1 > FILTER_LIMITS.maxRelationNesting) {
        v.issue(
          valuePath,
          `relations can be nested at most ${FILTER_LIMITS.maxRelationNesting} levels`,
        );
        return null;
      }
      const node = parseNode(v, value, valuePath, relTarget, depth + 1, relationNesting + 1);
      return node
        ? {
            ...base,
            type: 'relation',
            cond: cond as 'matches' | 'anyMatch' | 'noneMatch',
            relationTarget: relTarget,
            value: node,
          }
        : null;
    }
  }
}

// ---------------------------------------------------------------------------
// Wartości
// ---------------------------------------------------------------------------

const isFiniteNumber = (x: Json): x is number => typeof x === 'number' && Number.isFinite(x);
const unique = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

function parseNumberPair(v: Validator, value: Json, path: string): [number, number] | null {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    !isFiniteNumber(value[0]) ||
    !isFiniteNumber(value[1])
  ) {
    v.issue(path, 'between expects [from, to] with finite numbers');
    return null;
  }
  const [from, to] = value as [number, number];
  if (from > to) {
    v.issue(path, 'between: from must not be greater than to');
    return null;
  }
  return [from, to];
}

function parseText(v: Validator, value: Json, path: string): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) {
    v.issue(path, 'value must be a non-empty string');
    return null;
  }
  if (value.length > FILTER_LIMITS.maxTextLength) {
    v.issue(path, `value must be at most ${FILTER_LIMITS.maxTextLength} characters`);
    return null;
  }
  return value;
}

function parseList(v: Validator, value: Json, path: string): Json[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    v.issue(path, 'value must be a non-empty array');
    return null;
  }
  if (value.length > FILTER_LIMITS.maxListValues) {
    v.issue(path, `at most ${FILTER_LIMITS.maxListValues} values`);
    return null;
  }
  return value;
}

function parseStringList(
  v: Validator,
  value: Json,
  path: string,
  valid: (s: string) => boolean,
  hint: string,
): string[] | null {
  const list = parseList(v, value, path);
  if (!list) return null;
  let ok = true;
  list.forEach((item, i) => {
    if (typeof item !== 'string' || !valid(item)) {
      v.issue(join(path, i), `invalid value (${hint})`);
      ok = false;
    }
  });
  return ok ? unique(list as string[]) : null;
}

function parseUuidList(v: Validator, value: Json, path: string): string[] | null {
  const list = parseStringList(
    v,
    value,
    path,
    (s) => uuidSchema.safeParse(s).success,
    'UUID expected',
  );
  return list ? unique(list.map((s) => s.toLowerCase())) : null;
}

function parseDateValue(v: Validator, value: Json, path: string): DateValue | null {
  if (!isPlainObject(value)) {
    v.issue(path, 'date must be {kind:"abs", at} or {kind:"rel", anchor, offsetDays?}');
    return null;
  }
  if (value['kind'] === 'abs') {
    checkKeys(v, path, value, ['kind', 'at']);
    const at = value['at'];
    if (typeof at !== 'string' || !isoWithOffset.safeParse(at).success) {
      v.issue(join(path, 'at'), 'at must be an ISO 8601 date-time with an explicit offset');
      return null;
    }
    return { kind: 'abs', at };
  }
  if (value['kind'] === 'rel') {
    checkKeys(v, path, value, ['kind', 'anchor', 'offsetDays']);
    const anchor = value['anchor'];
    if (typeof anchor !== 'string' || !(RELATIVE_ANCHORS as readonly string[]).includes(anchor)) {
      v.issue(join(path, 'anchor'), `anchor must be one of: ${RELATIVE_ANCHORS.join(', ')}`);
      return null;
    }
    const offset = value['offsetDays'];
    if (
      offset !== undefined &&
      (!Number.isInteger(offset) || Math.abs(offset as number) > FILTER_LIMITS.maxOffsetDays)
    ) {
      v.issue(
        join(path, 'offsetDays'),
        `offsetDays must be an integer within ±${FILTER_LIMITS.maxOffsetDays}`,
      );
      return null;
    }
    const rel = anchor as RelativeAnchor;
    return offset === undefined
      ? { kind: 'rel', anchor: rel }
      : { kind: 'rel', anchor: rel, offsetDays: offset as number };
  }
  v.issue(join(path, 'kind'), 'kind must be "abs" or "rel"');
  return null;
}
