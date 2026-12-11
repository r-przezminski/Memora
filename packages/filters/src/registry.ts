// Rejestr pól filtra: jedyne źródło prawdy dla UI, walidacji i mapowania SQL (niezmiennik 7).
// Ten plik nie zna SQL-a. Mapa SQL po stronie API ma typ Record<FieldKey<T>, …>, więc dodanie
// pola tutaj bez dodania go do mapy jest błędem kompilacji.

export const TARGETS = ['card', 'resource'] as const;
export type Target = (typeof TARGETS)[number];

export type FieldType =
  'enum' | 'number' | 'date' | 'text' | 'string' | 'tags' | 'bool' | 'folder' | 'relation';

export interface FieldDef {
  readonly type: FieldType;
  /** Czy wartość może być NULL (wpływa na operatory isNull/isNotNull i semantykę negacji). */
  readonly nullable: boolean;
  /** Dozwolone wartości pola typu enum. */
  readonly values?: readonly string[];
  /** Encja docelowa pola typu relation. */
  readonly relationTarget?: Target;
  /** Etykieta do UI (klucz i18n). */
  readonly label: string;
}

export const CARD_TEMPLATES = ['basic', 'basic_reverse', 'cloze'] as const;
export const CARD_STATES = ['new', 'learning', 'review', 'relearning'] as const;
export const RESOURCE_TYPES = ['document', 'file', 'link', 'video', 'diagram'] as const;
export const PROCESSING_STATUSES = ['none', 'pending', 'processing', 'done', 'failed'] as const;

const COMMON_FIELDS = {
  folder: { type: 'folder', nullable: true, label: 'filters.field.folder' },
  tags: { type: 'tags', nullable: false, label: 'filters.field.tags' },
  text: { type: 'text', nullable: false, label: 'filters.field.text' },
  createdAt: { type: 'date', nullable: false, label: 'filters.field.createdAt' },
  updatedAt: { type: 'date', nullable: false, label: 'filters.field.updatedAt' },
} as const satisfies Record<string, FieldDef>;

export const CARD_FIELDS = {
  ...COMMON_FIELDS,
  template: {
    type: 'enum',
    nullable: false,
    values: CARD_TEMPLATES,
    label: 'filters.field.template',
  },
  ord: { type: 'number', nullable: false, label: 'filters.field.ord' },
  state: { type: 'enum', nullable: false, values: CARD_STATES, label: 'filters.field.state' },
  suspended: { type: 'bool', nullable: false, label: 'filters.field.suspended' },
  buried: { type: 'bool', nullable: false, label: 'filters.field.buried' },
  due: { type: 'date', nullable: false, label: 'filters.field.due' },
  lastReviewedAt: { type: 'date', nullable: true, label: 'filters.field.lastReviewedAt' },
  reps: { type: 'number', nullable: false, label: 'filters.field.reps' },
  lapses: { type: 'number', nullable: false, label: 'filters.field.lapses' },
  stability: { type: 'number', nullable: false, label: 'filters.field.stability' },
  difficulty: { type: 'number', nullable: false, label: 'filters.field.difficulty' },
  hasSource: { type: 'bool', nullable: false, label: 'filters.field.hasSource' },
  source: {
    type: 'relation',
    nullable: true,
    relationTarget: 'resource',
    label: 'filters.field.source',
  },
} as const satisfies Record<string, FieldDef>;

export const RESOURCE_FIELDS = {
  ...COMMON_FIELDS,
  type: { type: 'enum', nullable: false, values: RESOURCE_TYPES, label: 'filters.field.type' },
  domain: { type: 'string', nullable: true, label: 'filters.field.domain' },
  mime: { type: 'string', nullable: true, label: 'filters.field.mime' },
  sizeBytes: { type: 'number', nullable: true, label: 'filters.field.sizeBytes' },
  processingStatus: {
    type: 'enum',
    nullable: false,
    values: PROCESSING_STATUSES,
    label: 'filters.field.processingStatus',
  },
  cardCount: { type: 'number', nullable: false, label: 'filters.field.cardCount' },
  hasDueCards: { type: 'bool', nullable: false, label: 'filters.field.hasDueCards' },
  cards: {
    type: 'relation',
    nullable: false,
    relationTarget: 'card',
    label: 'filters.field.cards',
  },
} as const satisfies Record<string, FieldDef>;

export const FIELD_REGISTRY = {
  card: CARD_FIELDS,
  resource: RESOURCE_FIELDS,
} as const satisfies Record<Target, Record<string, FieldDef>>;

export type FieldKey<T extends Target> = keyof (typeof FIELD_REGISTRY)[T] & string;

/** Operatory dozwolone dla typu pola (isNull/isNotNull dochodzą dla pól nullable). */
export const OPERATORS_BY_TYPE = {
  enum: ['in', 'notIn'],
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between'],
  date: ['before', 'onOrAfter', 'between'],
  text: ['contains', 'notContains'],
  string: ['equals', 'in', 'startsWith'],
  tags: ['hasAny', 'hasAll', 'hasNone', 'isEmpty', 'isNotEmpty'],
  bool: ['is'],
  folder: ['in', 'isRoot'],
  relation: ['matches', 'anyMatch', 'noneMatch'],
} as const satisfies Record<FieldType, readonly string[]>;

export const NULL_OPERATORS = ['isNull', 'isNotNull'] as const;

/** Typy pól z operatorami NULL (gdy pole jest nullable). Folder ma własne isRoot, relacje własne operatory. */
const NULL_CHECKABLE: ReadonlySet<FieldType> = new Set(['number', 'date', 'string']);

/** Operatory relacji zależą od kierunku: source (karta → zasób) vs cards (zasób → karty). */
const RELATION_OPERATORS: Record<Target, readonly string[]> = {
  resource: ['matches'], // pole na karcie wskazujące zasób
  card: ['anyMatch', 'noneMatch'], // pole na zasobie wskazujące karty
};

/** Bezpieczne wyszukanie pola (odporne na klucze prototypu: __proto__, constructor…). */
export function getField(target: Target, key: string): FieldDef | undefined {
  const fields: Record<string, FieldDef> = FIELD_REGISTRY[target];
  return Object.hasOwn(fields, key) ? fields[key] : undefined;
}

export function fieldKeys<T extends Target>(target: T): FieldKey<T>[] {
  return Object.keys(FIELD_REGISTRY[target]) as FieldKey<T>[];
}

export function operatorsFor(field: FieldDef): readonly string[] {
  if (field.type === 'relation') {
    return field.relationTarget ? RELATION_OPERATORS[field.relationTarget] : [];
  }
  const base: readonly string[] = OPERATORS_BY_TYPE[field.type];
  return field.nullable && NULL_CHECKABLE.has(field.type) ? [...base, ...NULL_OPERATORS] : base;
}

/** Sortować można tylko po polach date/number, które nie są nullable. */
export function isSortable(field: FieldDef): boolean {
  return (field.type === 'date' || field.type === 'number') && !field.nullable;
}
