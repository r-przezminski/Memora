import { NOTE_TEMPLATES } from '@memora/notes';
import { z } from 'zod';
import { type CsvLimits, type Delimiter, detectDelimiter, parseDelimited } from './csv.js';
import { NoteCollector, splitFolderPath, splitTags, type ParseOutcome } from './parsed.js';

// CSV/TSV z mapowaniem kolumn → notatki. Mapowanie: indeks kolumny (od 0) albo nazwa z nagłówka.
// Bez mapowania kolumny są zgadywane z nagłówka (nazwy PL/EN), a bez nagłówka: 0 = przód/tekst,
// 1 = tył/extra. Podgląd zwraca nagłówek i użyte mapowanie, żeby UI mogło je zmienić bez
// ponownego uploadu.

const column = z.union([z.int().min(0).max(99), z.string().min(1).max(200)]);

export const tabularOptionsSchema = z.strictObject({
  delimiter: z.enum(['auto', ',', ';', '\t', '|']).default('auto'),
  hasHeader: z.boolean().default(true),
  template: z.enum(NOTE_TEMPLATES).default('basic'),
  columns: z
    .strictObject({
      front: column.optional(),
      back: column.optional(),
      text: column.optional(),
      extra: column.optional(),
      tags: column.optional(),
      folder: column.optional(),
      externalId: column.optional(),
    })
    .default({}),
});
export type TabularOptions = z.infer<typeof tabularOptionsSchema>;
type ColumnKey = keyof TabularOptions['columns'];

const HEADER_GUESSES: Record<ColumnKey, RegExp> = {
  front: /^(front|przód|przod|question|pytanie)$/i,
  back: /^(back|tył|tyl|answer|odpowiedź|odpowiedz)$/i,
  text: /^(text|tekst|cloze)$/i,
  extra: /^(extra|dodatkowe|notatka)$/i,
  tags: /^(tags?|tagi)$/i,
  folder: /^(folder|deck|talia)$/i,
  externalId: /^(id|external[_ ]?id|guid)$/i,
};

export interface TabularOutcome extends ParseOutcome {
  readonly delimiter: Delimiter;
  readonly header: string[] | null;
  /** Mapowanie faktycznie użyte (indeksy kolumn). */
  readonly mapping: Partial<Record<ColumnKey, number>>;
}

export function parseTabular(
  text: string,
  options: TabularOptions,
  limits: CsvLimits,
): TabularOutcome {
  const delimiter = options.delimiter === 'auto' ? detectDelimiter(text) : options.delimiter;
  const records = parseDelimited(text, delimiter, {
    ...limits,
    maxRows: limits.maxRows + (options.hasHeader ? 1 : 0),
  });
  const header = options.hasHeader ? (records.shift()?.cells.map((h) => h.trim()) ?? []) : null;

  const collector = new NoteCollector();
  const mapping: Partial<Record<ColumnKey, number>> = {};
  const resolve = (key: ColumnKey): number | undefined => {
    const spec = options.columns[key];
    if (typeof spec === 'number') return spec;
    if (typeof spec === 'string') {
      const idx = header?.findIndex((h) => h.toLowerCase() === spec.toLowerCase()) ?? -1;
      if (idx < 0) throw new MappingError(`column "${spec}" not found in the header`);
      return idx;
    }
    if (header) {
      const idx = header.findIndex((h) => HEADER_GUESSES[key].test(h));
      if (idx >= 0) return idx;
    }
    return undefined;
  };
  // Najpierw kolumny wskazane jawnie, potem zgadywane; jedna kolumna nie może pełnić dwóch ról.
  const keys = Object.keys(HEADER_GUESSES) as ColumnKey[];
  const used = new Set<number>();
  for (const key of [
    ...keys.filter((k) => options.columns[k] !== undefined),
    ...keys.filter((k) => options.columns[k] === undefined),
  ]) {
    const idx = resolve(key);
    if (idx === undefined) continue;
    if (used.has(idx) && options.columns[key] === undefined) continue;
    mapping[key] = idx;
    used.add(idx);
  }
  const cloze = options.template === 'cloze';
  const mainKey: ColumnKey = cloze ? 'text' : 'front';
  const secondKey: ColumnKey = cloze ? 'extra' : 'back';
  mapping[mainKey] ??= 0;
  if (mapping[secondKey] === undefined && !Object.values(mapping).includes(1))
    mapping[secondKey] = 1;

  for (const record of records) {
    const cell = (key: ColumnKey): string | undefined => {
      const idx = mapping[key];
      return idx === undefined ? undefined : record.cells[idx];
    };
    collector.add(
      record.line,
      options.template,
      cloze
        ? { text: cell('text'), extra: cell('extra') || undefined }
        : { front: cell('front'), back: cell('back') },
      {
        tags: splitTags(cell('tags') ?? ''),
        folderPath: splitFolderPath(cell('folder') ?? ''),
        externalId: cell('externalId') ?? null,
      },
    );
  }
  return { ...collector.outcome(), delimiter, header, mapping };
}

/** Błędne mapowanie kolumn (np. nazwa spoza nagłówka) – błąd całego importu, nie wiersza. */
export class MappingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MappingError';
  }
}
