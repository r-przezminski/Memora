import { cardOrdinals, dedupeKey } from '@memora/notes';
import { z } from 'zod';
import type { ImportMatches } from '../cards/notes.service.js';
import { tabularOptionsSchema } from './parse-tabular.js';
import type { ParsedNote } from './parsed.js';
import { ENCODINGS } from './text.js';

// Opcje importu per format oraz plan zapisu (czysta funkcja). Ten sam plan liczy podgląd
// (preview_ready) i zapis (importing), więc raport podglądu zgadza się z faktycznym wynikiem,
// o ile dane konta nie zmienią się między podglądem a zatwierdzeniem.

export const IMPORT_FORMATS = ['csv', 'tsv', 'anki_text', 'markdown', 'native_json'] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

export const DUPLICATE_POLICIES = ['skip', 'update', 'create'] as const;
export type DuplicatePolicy = (typeof DUPLICATE_POLICIES)[number];

const common = {
  encoding: z.enum(ENCODINGS).default('auto'),
  duplicatePolicy: z.enum(DUPLICATE_POLICIES).default('skip'),
  /** Folder docelowy; ścieżki folderów z pliku powstają pod nim (null = korzeń). */
  folderId: z.uuid().nullable().default(null),
};

export const textImportOptionsSchema = z.strictObject({ ...common });
export const tabularImportOptionsSchema = tabularOptionsSchema.extend(common);
export const nativeImportOptionsSchema = z.strictObject({
  /** Odtworzyć strefę, początek dnia i ustawienia nauki z kopii. */
  restoreSettings: z.boolean().default(true),
});

export type TextImportOptions = z.infer<typeof textImportOptionsSchema>;
export type TabularImportOptions = z.infer<typeof tabularImportOptionsSchema>;
export type NativeImportOptions = z.infer<typeof nativeImportOptionsSchema>;
export type ImportOptions = TextImportOptions | TabularImportOptions | NativeImportOptions;

export function optionsSchemaFor(format: ImportFormat) {
  switch (format) {
    case 'csv':
      return tabularImportOptionsSchema.extend({
        delimiter: tabularOptionsSchema.shape.delimiter.default('auto'),
      });
    case 'tsv':
      return tabularImportOptionsSchema.extend({
        delimiter: tabularOptionsSchema.shape.delimiter.default('\t'),
      });
    case 'anki_text':
    case 'markdown':
      return textImportOptionsSchema;
    case 'native_json':
      return nativeImportOptionsSchema;
  }
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

export type SkipReason =
  'duplicate' | 'duplicate_in_file' | 'external_id_exists' | 'template_mismatch';

export type Decision =
  | { readonly kind: 'create' }
  | { readonly kind: 'update'; readonly noteId: string }
  | { readonly kind: 'skip'; readonly reason: SkipReason };

export interface PlanSummary {
  create: number;
  update: number;
  skip: number;
  cards: number;
  skipReasons: Record<SkipReason, number>;
}

export const emptySummary = (): PlanSummary => ({
  create: 0,
  update: 0,
  skip: 0,
  cards: 0,
  skipReasons: { duplicate: 0, duplicate_in_file: 0, external_id_exists: 0, template_mismatch: 0 },
});

/**
 * Decyzja dla każdej notatki:
 * - external_id już istnieje → update (polityka "update", ta sama notatka żywa i ten sam szablon)
 *   albo skip; external_id jest unikalny, więc "create" nigdy go nie zdubluje;
 * - powtórzony external_id albo dedupe_key wcześniej w pliku → skip (poza "create" dla dedupe);
 * - dedupe_key pasuje do żywej notatki → skip / update / create według polityki;
 * - w pozostałych przypadkach → create.
 */
export function planImport(
  notes: readonly ParsedNote[],
  matches: ImportMatches,
  policy: DuplicatePolicy,
  seen: { externalIds: Set<string>; dedupeKeys: Set<string> } = {
    externalIds: new Set(),
    dedupeKeys: new Set(),
  },
): { decisions: Decision[]; summary: PlanSummary } {
  const summary = emptySummary();
  const skip = (reason: SkipReason): Decision => {
    summary.skip++;
    summary.skipReasons[reason]++;
    return { kind: 'skip', reason };
  };
  const decisions = notes.map((note): Decision => {
    const key = dedupeKey(note.template, note.fields);
    if (note.externalId !== null) {
      if (seen.externalIds.has(note.externalId)) return skip('duplicate_in_file');
      seen.externalIds.add(note.externalId);
      const existing = matches.byExternal.get(note.externalId);
      if (existing) {
        if (policy !== 'update') return skip('external_id_exists');
        if (!existing.live) return skip('external_id_exists');
        if (existing.template !== note.template) return skip('template_mismatch');
        summary.update++;
        return { kind: 'update', noteId: existing.id };
      }
    }
    const inFile = seen.dedupeKeys.has(key);
    seen.dedupeKeys.add(key);
    if (inFile && policy !== 'create') return skip('duplicate_in_file');
    const dup = matches.byDedupe.get(key);
    if (dup && policy === 'skip') return skip('duplicate');
    if (dup && policy === 'update') {
      summary.update++;
      return { kind: 'update', noteId: dup.id };
    }
    summary.create++;
    summary.cards += cardOrdinals(note.template, note.fields).length;
    return { kind: 'create' };
  });
  return { decisions, summary };
}

export function addSummary(into: PlanSummary, add: PlanSummary): void {
  into.create += add.create;
  into.update += add.update;
  into.skip += add.skip;
  into.cards += add.cards;
  for (const k of Object.keys(add.skipReasons) as SkipReason[])
    into.skipReasons[k] += add.skipReasons[k];
}
