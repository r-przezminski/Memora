import type { BodyOf, ResponseOf } from '../../../core/api/api-client';

// Model ekranu importu (D-103): czysta logika nad zadaniem importu z API (D-66, D-69).
// Raport zadania to JSON bez schematu w OpenAPI (zależy od etapu i formatu), więc odczytujemy go
// defensywnie: brakujące albo nieoczekiwane pola dają wartości puste, nie wyjątki.

export type ImportJob = ResponseOf<'/api/v1/imports/{id}', 'get'>;
export type ImportFormat = ImportJob['format'];
export type ImportStatus = ImportJob['status'];

export const IMPORT_FORMATS: readonly ImportFormat[] = [
  'csv',
  'tsv',
  'anki_text',
  'markdown',
  'native_json',
];

/** Typ deklarowany przy uploadzie (lista dozwolona w API) i rozszerzenia w polu wyboru pliku. */
export type ImportContentType = BodyOf<'/api/v1/imports/uploads', 'post'>['contentType'];

export const FORMAT_FILES: Record<
  ImportFormat,
  { readonly contentType: ImportContentType; readonly accept: string }
> = {
  csv: { contentType: 'text/csv', accept: '.csv,text/csv' },
  tsv: { contentType: 'text/tab-separated-values', accept: '.tsv,.txt' },
  anki_text: { contentType: 'text/plain', accept: '.txt' },
  markdown: { contentType: 'text/markdown', accept: '.md,.markdown,.txt' },
  native_json: { contentType: 'application/json', accept: '.json,application/json' },
};

/** Format z rozszerzenia pliku (podpowiedź; użytkownik może zmienić). */
export function guessFormat(fileName: string): ImportFormat | null {
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase();
  switch (ext) {
    case 'csv':
      return 'csv';
    case 'tsv':
      return 'tsv';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'json':
      return 'native_json';
    case 'txt':
      return 'anki_text';
    default:
      return null;
  }
}

/** Zadanie pracuje w workerze: ekran odpytuje API. */
export function isWorking(status: ImportStatus): boolean {
  return (
    status === 'uploaded' ||
    status === 'parsing' ||
    status === 'confirmed' ||
    status === 'importing'
  );
}

/** Stan końcowy (nic się już nie zmieni). */
export function isFinal(status: ImportStatus): boolean {
  return status === 'done' || status === 'failed' || status === 'cancelled';
}

/** Kodowania pliku (jak w API, `text.ts`). */
export const ENCODINGS = [
  'auto',
  'utf-8',
  'utf-16le',
  'utf-16be',
  'windows-1250',
  'iso-8859-2',
  'windows-1252',
] as const;

export const isTabular = (format: ImportFormat): boolean => format === 'csv' || format === 'tsv';

type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {};
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export interface PlanSummary {
  readonly create: number;
  readonly update: number;
  readonly skip: number;
  readonly cards: number;
  readonly skipReasons: Readonly<Record<string, number>>;
}

export interface RowError {
  readonly row: number;
  readonly message: string;
}

export interface SampleNote {
  readonly row: number;
  readonly template: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly tags: readonly string[];
}

export type Preview =
  | {
      readonly kind: 'text';
      readonly encoding: string | null;
      readonly notes: number;
      readonly errorCount: number;
      readonly plan: PlanSummary;
      readonly newTags: number;
      readonly folderPaths: number;
      readonly errors: readonly RowError[];
      readonly sample: readonly SampleNote[];
      /** CSV/TSV: nagłówek z pliku (null = bez nagłówka) i wykryte kolumny pól. */
      readonly header: readonly string[] | null;
      readonly mapping: Readonly<Record<string, number>>;
      readonly delimiter: string | null;
    }
  | {
      readonly kind: 'native';
      readonly counts: Readonly<Record<string, number>>;
      readonly existingIds: number;
      readonly fileResourcesSkipped: number;
      readonly exportedAt: string | null;
    };

function plan(v: unknown): PlanSummary {
  const p = obj(v);
  const reasons = obj(p['skipReasons']);
  return {
    create: num(p['create']),
    update: num(p['update']),
    skip: num(p['skip']),
    cards: num(p['cards']),
    skipReasons: Object.fromEntries(Object.entries(reasons).map(([k, n]) => [k, num(n)])),
  };
}

/** Podgląd z raportu zadania w stanie preview_ready (null, gdy go nie ma). */
export function previewOf(job: ImportJob): Preview | null {
  const r = obj(job.report);
  if (r['stage'] !== 'preview') return null;
  if (job.format === 'native_json') {
    const counts = obj(r['counts']);
    return {
      kind: 'native',
      counts: Object.fromEntries(Object.entries(counts).map(([k, n]) => [k, num(n)])),
      existingIds: num(r['existingIds']),
      fileResourcesSkipped: num(r['fileResourcesSkipped']),
      exportedAt: str(r['exportedAt']),
    };
  }
  const totals = obj(r['totals']);
  const detected = obj(r['detected']);
  const header = Array.isArray(detected['header'])
    ? (detected['header'] as unknown[]).map((h) => String(h))
    : null;
  return {
    kind: 'text',
    encoding: str(r['encoding']),
    notes: num(totals['notes']),
    errorCount: num(totals['errors']),
    plan: plan(r['plan']),
    newTags: num(r['newTags']),
    folderPaths: num(r['folderPaths']),
    errors: (Array.isArray(r['errors']) ? (r['errors'] as unknown[]) : []).map((e) => ({
      row: num(obj(e)['row']),
      message: String(obj(e)['message'] ?? ''),
    })),
    sample: (Array.isArray(r['sample']) ? (r['sample'] as unknown[]) : []).map((s) => {
      const n = obj(s);
      return {
        row: num(n['row']),
        template: String(n['template'] ?? ''),
        fields: Object.fromEntries(
          Object.entries(obj(n['fields'])).map(([k, v]) => [k, String(v ?? '')]),
        ),
        tags: Array.isArray(n['tags']) ? (n['tags'] as unknown[]).map(String) : [],
      };
    }),
    header,
    mapping: Object.fromEntries(
      Object.entries(obj(detected['mapping'])).map(([k, v]) => [k, num(v)]),
    ),
    delimiter: str(detected['delimiter']),
  };
}

/** Postęp zapisu (importing): przetworzone / wszystkie notatki (null, gdy nieznany). */
export function progressOf(job: ImportJob): { processed: number; total: number } | null {
  const p = obj(obj(job.report)['progress']);
  const total = num(p['total']);
  return total > 0 ? { processed: Math.min(num(p['processed']), total), total } : null;
}

/** Wynik zakończonego importu: liczby z raportu (różne dla tekstu i kopii natywnej). */
export function resultOf(job: ImportJob): Readonly<Record<string, number>> {
  const result = obj(obj(job.report)['result']);
  return Object.fromEntries(
    Object.entries(result)
      .filter(([, v]) => typeof v === 'number')
      .map(([k, v]) => [k, num(v)]),
  );
}

/** Problemy z pliku przy nieudanym parsowaniu (np. niepoprawna kopia natywna). */
export function issuesOf(job: ImportJob): readonly string[] {
  const issues = obj(job.report)['issues'];
  return Array.isArray(issues)
    ? (issues as unknown[]).map((i) => {
        const o = obj(i);
        return o['message']
          ? `${o['path'] ? `${String(o['path'])}: ` : ''}${String(o['message'])}`
          : String(i);
      })
    : [];
}

/** Pola notatki, które można przypisać do kolumn CSV/TSV (kolejność w formularzu). */
export const COLUMN_FIELDS = [
  'front',
  'back',
  'text',
  'extra',
  'tags',
  'folder',
  'externalId',
  'template',
] as const;
export type ColumnField = (typeof COLUMN_FIELDS)[number];

/**
 * Kolumny do wyboru przy mapowaniu: z nagłówka (nazwa i numer) albo, bez nagłówka, kolejne
 * numery (do największego użytego w mapowaniu, co najmniej 4).
 */
export function columnChoices(preview: Preview | null): { value: number; label: string }[] {
  if (!preview || preview.kind !== 'text') return [];
  if (preview.header)
    return preview.header.map((h, i) => ({ value: i, label: `${i + 1}: ${h || '—'}` }));
  const used = Object.values(preview.mapping);
  const count = Math.max(4, ...used.map((n) => n + 1));
  return Array.from({ length: count }, (_, i) => ({ value: i, label: `${i + 1}` }));
}

export interface ImportOptionsForm {
  readonly duplicatePolicy: 'skip' | 'update' | 'create';
  readonly folderId: string | null;
  readonly encoding: string;
  // CSV/TSV
  readonly delimiter: string;
  readonly hasHeader: boolean;
  readonly template: 'basic' | 'basic_reverse' | 'cloze';
  /** Numer kolumny albo null (pole nieprzypisane: serwer zgaduje z nagłówka). */
  readonly columns: Readonly<Partial<Record<ColumnField, number | null>>>;
  // kopia natywna
  readonly restoreSettings: boolean;
}

/** Formularz → opcje API dla formatu (tylko klucze, które schemat formatu przyjmuje). */
export function optionsFor(format: ImportFormat, form: ImportOptionsForm): Record<string, unknown> {
  if (format === 'native_json') return { restoreSettings: form.restoreSettings };
  const common = {
    duplicatePolicy: form.duplicatePolicy,
    folderId: form.folderId,
    encoding: form.encoding,
  };
  if (!isTabular(format)) return common;
  const columns = Object.fromEntries(
    Object.entries(form.columns).filter((e): e is [string, number] => typeof e[1] === 'number'),
  );
  return {
    ...common,
    delimiter: form.delimiter,
    hasHeader: form.hasHeader,
    template: form.template,
    columns,
  };
}

/** Opcje zadania → formularz (z wartościami domyślnymi API). */
export function formFrom(job: ImportJob): ImportOptionsForm {
  const o = obj(job.options);
  const columns = obj(o['columns']);
  const policy = str(o['duplicatePolicy']);
  const template = str(o['template']);
  return {
    duplicatePolicy: policy === 'update' || policy === 'create' ? policy : 'skip',
    folderId: str(o['folderId']),
    encoding: str(o['encoding']) ?? 'auto',
    delimiter: str(o['delimiter']) ?? (job.format === 'tsv' ? '\t' : 'auto'),
    hasHeader: o['hasHeader'] !== false,
    template: template === 'basic_reverse' || template === 'cloze' ? template : 'basic',
    columns: Object.fromEntries(
      COLUMN_FIELDS.map((f) => [f, typeof columns[f] === 'number' ? (columns[f] as number) : null]),
    ),
    restoreSettings: o['restoreSettings'] !== false,
  };
}
