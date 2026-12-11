import type { DateValue } from './dates.js';
import type { Target } from './registry.js';

// Dwie reprezentacje filtra:
// - AST (JSON z wersją "v"): format przechowywany w saved_filters i przesyłany w API; luźno typowany,
//   bo pochodzi od klienta i przechodzi przez parseFilter.
// - IR (postać wewnętrzna): wynik walidacji, ściśle typowany, z ustalonymi wartościami domyślnymi.
//   Kompilator SQL przyjmuje wyłącznie IR.

export const FILTER_AST_VERSION = 1 as const;

export type SortDirection = 'asc' | 'desc';

export interface SortKey {
  readonly field: string;
  readonly dir: SortDirection;
}

// ---------------------------------------------------------------------------
// IR
// ---------------------------------------------------------------------------

export interface IrGroup {
  readonly kind: 'group';
  readonly op: 'and' | 'or';
  readonly items: readonly IrNode[];
}

export interface IrNot {
  readonly kind: 'not';
  readonly item: IrNode;
}

interface CondBase {
  readonly kind: 'cond';
  readonly field: string;
  readonly nullable: boolean;
}

export type IrCondition =
  | (CondBase & {
      readonly type: 'enum';
      readonly cond: 'in' | 'notIn';
      readonly value: readonly string[];
    })
  | (CondBase & {
      readonly type: 'number';
      readonly cond: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte';
      readonly value: number;
    })
  | (CondBase & {
      readonly type: 'number';
      readonly cond: 'between';
      readonly value: readonly [number, number];
    })
  | (CondBase & {
      readonly type: 'date';
      readonly cond: 'before' | 'onOrAfter';
      readonly value: DateValue;
    })
  | (CondBase & {
      readonly type: 'date';
      readonly cond: 'between';
      readonly value: readonly [DateValue, DateValue];
    })
  | (CondBase & { readonly type: 'number'; readonly cond: 'isNull' | 'isNotNull' })
  | (CondBase & { readonly type: 'date'; readonly cond: 'isNull' | 'isNotNull' })
  | (CondBase & { readonly type: 'string'; readonly cond: 'isNull' | 'isNotNull' })
  | (CondBase & {
      readonly type: 'text';
      readonly cond: 'contains' | 'notContains';
      readonly value: string;
    })
  | (CondBase & {
      readonly type: 'string';
      readonly cond: 'equals' | 'startsWith';
      readonly value: string;
    })
  | (CondBase & { readonly type: 'string'; readonly cond: 'in'; readonly value: readonly string[] })
  | (CondBase & {
      readonly type: 'tags';
      readonly cond: 'hasAny' | 'hasAll' | 'hasNone';
      readonly value: readonly string[];
    })
  | (CondBase & { readonly type: 'tags'; readonly cond: 'isEmpty' | 'isNotEmpty' })
  | (CondBase & { readonly type: 'bool'; readonly cond: 'is'; readonly value: boolean })
  | (CondBase & {
      readonly type: 'folder';
      readonly cond: 'in';
      readonly value: readonly string[];
      readonly includeDescendants: boolean;
    })
  | (CondBase & { readonly type: 'folder'; readonly cond: 'isRoot' })
  | (CondBase & {
      readonly type: 'relation';
      readonly cond: 'matches' | 'anyMatch' | 'noneMatch';
      readonly relationTarget: Target;
      readonly value: IrNode;
    });

export type IrNode = IrGroup | IrNot | IrCondition;

export interface FilterIR<T extends Target = Target> {
  readonly v: typeof FILTER_AST_VERSION;
  readonly target: T;
  /** null = wszystkie rekordy użytkownika. */
  readonly where: IrNode | null;
  /** Zawsze niepuste: domyślnie [{ field: 'createdAt', dir: 'desc' }]; tiebreak po id dodaje kompilator. */
  readonly sort: readonly SortKey[];
}

export const DEFAULT_SORT: readonly SortKey[] = [{ field: 'createdAt', dir: 'desc' }];
