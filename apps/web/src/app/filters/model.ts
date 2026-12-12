import { InjectionToken } from '@angular/core';
import {
  FIELD_REGISTRY,
  FILTER_AST_VERSION,
  operatorsFor,
  isSortable,
  type FieldDef,
  type FilterIssue,
  type Target,
} from '@memora/filters';

// Model edytora filtrów (faza 4c, D-78). Stanem edytora jest sam AST (szkic): ten sam kształt,
// który waliduje parseFilter i przyjmuje API, więc nie ma osobnej reprezentacji do tłumaczenia,
// a ścieżki błędów (np. "where.items[1].value") wskazują wprost węzły edytora.
// Rejestr pól przychodzi przez token DI (domyślnie FIELD_REGISTRY): UI powstaje z rejestru.

export type Registry = Readonly<Record<Target, Readonly<Record<string, FieldDef>>>>;
export const FILTER_FIELDS = new InjectionToken<Registry>('FILTER_FIELDS', {
  factory: () => FIELD_REGISTRY,
});

export interface CondNode {
  readonly field: string;
  readonly cond: string;
  readonly value?: unknown;
  readonly includeDescendants?: boolean;
}
export interface GroupNode {
  readonly op: 'and' | 'or';
  readonly items: readonly FilterNode[];
}
export interface NotNode {
  readonly op: 'not';
  readonly item: FilterNode;
}
export type FilterNode = CondNode | GroupNode | NotNode;

export interface SortKey {
  readonly field: string;
  readonly dir: 'asc' | 'desc';
}

/** Szkic filtra: korzeń zawsze jest grupą (pusta = wszystko). */
export interface FilterDraft {
  readonly target: Target;
  readonly root: GroupNode;
  readonly sort: readonly SortKey[];
}

/**
 * Stałe puste wartości dla wiązań szablonu. Nowa tablica albo obiekt przy każdej detekcji zmian
 * w [ngModel]/[input] powodowałby (bez zone.js) nieskończoną pętlę aktualizacji.
 */
export const EMPTY_LIST: readonly never[] = Object.freeze([]);
export const EMPTY_GROUP: GroupNode = Object.freeze({ op: 'and', items: EMPTY_LIST }) as GroupNode;

export const isGroup = (n: FilterNode): n is GroupNode =>
  'op' in n && (n.op === 'and' || n.op === 'or');
export const isNot = (n: FilterNode): n is NotNode => 'op' in n && n.op === 'not';
export const isCond = (n: FilterNode): n is CondNode => 'field' in n;

export function emptyDraft(
  target: Target,
  sort: readonly SortKey[] = [{ field: 'updatedAt', dir: 'desc' }],
): FilterDraft {
  return { target, root: { op: 'and', items: [] }, sort };
}

export function fieldDef(registry: Registry, target: Target, field: string): FieldDef | undefined {
  const fields = registry[target];
  return Object.hasOwn(fields, field) ? fields[field] : undefined;
}

/** Operatory, które nie przyjmują wartości. */
export const NO_VALUE_OPS: ReadonlySet<string> = new Set([
  'isNull',
  'isNotNull',
  'isEmpty',
  'isNotEmpty',
  'isRoot',
]);

/** Domyślna wartość dla pola i operatora (szkic może być niepełny – parseFilter to wskaże). */
export function defaultValue(def: FieldDef, cond: string): unknown {
  if (NO_VALUE_OPS.has(cond)) return undefined;
  switch (def.type) {
    case 'enum':
      return [];
    case 'number':
      return cond === 'between' ? [0, 10] : 0;
    case 'date': {
      const rel = { kind: 'rel', anchor: 'startOfToday' };
      return cond === 'between' ? [rel, { kind: 'rel', anchor: 'endOfToday' }] : rel;
    }
    case 'text':
      return '';
    case 'string':
      return cond === 'in' ? [] : '';
    case 'tags':
    case 'folder':
      return [];
    case 'bool':
      return true;
    case 'relation':
      return { op: 'and', items: [] };
  }
}

export function newCondition(def: FieldDef, field: string): CondNode {
  const cond = operatorsFor(def)[0] ?? 'in';
  const value = defaultValue(def, cond);
  return {
    field,
    cond,
    ...(value === undefined ? {} : { value }),
    ...(def.type === 'folder' && cond === 'in' ? { includeDescendants: true } : {}),
  };
}

/** Zmiana operatora: wartość zostaje, gdy ma ten sam kształt, inaczej domyślna. */
export function withOperator(node: CondNode, def: FieldDef, cond: string): CondNode {
  const shape = (op: string) =>
    NO_VALUE_OPS.has(op)
      ? 'none'
      : op === 'between'
        ? 'pair'
        : `${def.type}:${op === 'in' && def.type === 'string' ? 'list' : 'one'}`;
  const keep = shape(node.cond) === shape(cond) && node.value !== undefined;
  const value = keep ? node.value : defaultValue(def, cond);
  const { value: _drop, includeDescendants, ...rest } = node;
  void _drop;
  return {
    ...rest,
    cond,
    ...(value === undefined ? {} : { value }),
    ...(def.type === 'folder' && cond === 'in'
      ? { includeDescendants: includeDescendants ?? true }
      : {}),
  };
}

// --- ścieżki w drzewie (te same, których używa parseFilter) ------------------------------------

/** Ścieżka dziecka: grupa → "items[i]", negacja → "item", relacja → "value". */
export type Step =
  | { readonly kind: 'items'; readonly index: number }
  | { readonly kind: 'item' }
  | { readonly kind: 'value' };

export function pathString(steps: readonly Step[]): string {
  return steps.reduce(
    (acc, s) => (s.kind === 'items' ? `${acc}.items[${s.index}]` : `${acc}.${s.kind}`),
    'where',
  );
}

/** Zastąpienie węzła pod ścieżką (niemutowalnie). */
export function replaceAt(
  node: FilterNode,
  steps: readonly Step[],
  next: FilterNode | null,
): FilterNode | null {
  if (steps.length === 0) return next;
  const [head, ...rest] = steps;
  if (!head) return node;
  if (head.kind === 'items' && isGroup(node)) {
    const child = node.items[head.index];
    if (!child) return node;
    const replaced = replaceAt(child, rest, next);
    const items = node.items.flatMap((c, i) =>
      i === head.index ? (replaced ? [replaced] : []) : [c],
    );
    return { ...node, items };
  }
  if (head.kind === 'item' && isNot(node)) {
    const replaced = replaceAt(node.item, rest, next);
    return replaced ? { ...node, item: replaced } : null; // usunięcie wnętrza usuwa negację
  }
  if (
    head.kind === 'value' &&
    isCond(node) &&
    node.value &&
    typeof node.value === 'object' &&
    !Array.isArray(node.value)
  ) {
    const replaced = replaceAt(node.value as FilterNode, rest, next);
    return { ...node, value: replaced ?? { op: 'and', items: [] } };
  }
  return node;
}

// --- AST ↔ szkic --------------------------------------------------------------------------------

/** AST do wysłania: pusta grupa korzenia = bez "where". */
export function toAst(draft: FilterDraft): Record<string, unknown> {
  return {
    v: FILTER_AST_VERSION,
    target: draft.target,
    ...(draft.root.items.length > 0 ? { where: draft.root } : {}),
    sort: draft.sort,
  };
}

/** AST (np. z adresu albo zapisanego filtra) → szkic; korzeń nie-grupa trafia do grupy AND. */
export function fromAst(ast: unknown, fallbackTarget: Target): FilterDraft {
  const raw = (ast && typeof ast === 'object' ? ast : {}) as Record<string, unknown>;
  const target: Target =
    raw['target'] === 'card' || raw['target'] === 'resource' ? raw['target'] : fallbackTarget;
  const where = raw['where'] as FilterNode | undefined;
  const root: GroupNode = !where
    ? { op: 'and', items: [] }
    : isGroup(where)
      ? where
      : { op: 'and', items: [where] };
  const sort = Array.isArray(raw['sort']) ? (raw['sort'] as SortKey[]) : emptyDraft(target).sort;
  return { target, root, sort };
}

/** Połączenie filtra użytkownika z warunkiem folderu biblioteki. */
export function withFolder(
  ast: Record<string, unknown>,
  folderId: string | null,
): Record<string, unknown> {
  if (!folderId) return ast;
  const folder: CondNode = {
    field: 'folder',
    cond: 'in',
    value: [folderId],
    includeDescendants: true,
  };
  const where = ast['where'] as FilterNode | undefined;
  return { ...ast, where: where ? { op: 'and', items: [folder, where] } : folder };
}

/** Problemy walidacji przypisane do ścieżek węzłów (problem dotyczy węzła i jego pól). */
export function issuesAt(issues: readonly FilterIssue[], path: string): string[] {
  return issues
    .filter((i) => i.path === path || i.path.startsWith(`${path}.`))
    .map((i) => i.message);
}

/** Problemy własne węzła (bez tych z węzłów potomnych). */
export function ownIssues(issues: readonly FilterIssue[], path: string): string[] {
  return issues
    .filter(
      (i) =>
        (i.path === path || i.path.startsWith(`${path}.`)) &&
        !/^\.(items\[\d+\]|item)(\.|$)/.test(i.path.slice(path.length)) &&
        !i.path.slice(path.length).startsWith('.value.'),
    )
    .map((i) => i.message);
}

export function sortableFields(registry: Registry, target: Target): string[] {
  return Object.keys(registry[target]).filter((k) => {
    const def = fieldDef(registry, target, k);
    return def ? isSortable(def) : false;
  });
}

// --- facety (poziom 1): warunki najwyższego poziomu korzenia ------------------------------------

/** Warunek facetu: pierwszy warunek korzenia na danym polu z danym operatorem. */
export function facetValue(draft: FilterDraft, field: string, cond: string): unknown {
  const node = draft.root.items.find((n) => isCond(n) && n.field === field && n.cond === cond) as
    CondNode | undefined;
  return node?.value;
}

/** Ustawienie facetu: pusta wartość usuwa warunek, inaczej podmienia albo dodaje na końcu. */
export function setFacet(
  draft: FilterDraft,
  field: string,
  cond: string,
  value: unknown,
): FilterDraft {
  const empty = value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
  const index = draft.root.items.findIndex(
    (n) => isCond(n) && n.field === field && n.cond === cond,
  );
  const items = [...draft.root.items];
  if (empty) {
    if (index >= 0) items.splice(index, 1);
  } else if (index >= 0) {
    items[index] = { ...(items[index] as CondNode), value };
  } else {
    items.push({ field, cond, value });
  }
  return { ...draft, root: { ...draft.root, items } };
}
