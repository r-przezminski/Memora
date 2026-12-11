import { validateNoteFields, type NoteFields, type NoteTemplate } from '@memora/notes';
import { stripControlChars } from '../common/api.js';

// Wspólny wynik parserów importu: notatki gotowe do zapisu + błędy wierszy (numer + powód).
// Notatki przechodzą tę samą walidację pól co API (@memora/notes), więc podgląd mówi prawdę
// o tym, co zostanie zapisane.

export interface ParsedNote {
  /** Numer wiersza/linii źródła (od 1) – do raportu błędów i duplikatów. */
  readonly row: number;
  readonly template: NoteTemplate;
  readonly fields: NoteFields;
  readonly tags: readonly string[];
  /** Ścieżka folderów od korzenia (pusta = korzeń). */
  readonly folderPath: readonly string[];
  readonly externalId: string | null;
}

export interface RowError {
  readonly row: number;
  readonly message: string;
}

export interface ParseOutcome {
  readonly notes: ParsedNote[];
  /** Najwyżej MAX_REPORTED_ERRORS pierwszych błędów. */
  readonly errors: RowError[];
  readonly errorCount: number;
  /** Fragmenty źródła bez fiszek (np. zwykły tekst w Markdown) – nie są błędami. */
  readonly skipped: number;
}

export const MAX_REPORTED_ERRORS = 1000;
const MAX_TAGS = 50;
const MAX_FOLDER_DEPTH = 10;

export function cleanTag(raw: string): string | null {
  const tag = stripControlChars(raw).replace(/^#+/, '').trim();
  return tag.length >= 1 && tag.length <= 100 ? tag : null;
}

/** Tagi rozdzielone spacjami lub przecinkami (konwencja Anki: spacje). */
export function splitTags(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\s,]+/)
        .map(cleanTag)
        .filter((t): t is string => t !== null),
    ),
  ];
}

/** Ścieżka folderu: separator "::" (talie Anki) albo "/". */
export function splitFolderPath(raw: string): string[] {
  return raw
    .split(/::|\//)
    .map((p) => stripControlChars(p).trim())
    .filter((p) => p.length > 0)
    .map((p) => p.slice(0, 200));
}

export class NoteCollector {
  readonly notes: ParsedNote[] = [];
  readonly errors: RowError[] = [];
  errorCount = 0;
  skipped = 0;

  error(row: number, message: string): void {
    this.errorCount++;
    if (this.errors.length < MAX_REPORTED_ERRORS) this.errors.push({ row, message });
  }

  add(
    row: number,
    template: NoteTemplate,
    rawFields: Record<string, string | undefined>,
    opts: {
      tags?: readonly string[];
      folderPath?: readonly string[];
      externalId?: string | null;
    } = {},
  ): void {
    const fields = Object.fromEntries(
      Object.entries(rawFields)
        .filter((e): e is [string, string] => e[1] !== undefined)
        .map(([k, v]) => [k, stripControlChars(v).trim()]),
    );
    if (template !== 'cloze' && fields['back'] === undefined) fields['back'] = '';
    const issues = validateNoteFields(template, fields);
    if (issues.length > 0) {
      this.error(row, issues.map((i) => `${i.path}: ${i.message}`).join('; '));
      return;
    }
    const tags = [...new Set(opts.tags ?? [])];
    if (tags.length > MAX_TAGS) {
      this.error(row, `more than ${MAX_TAGS} tags`);
      return;
    }
    const folderPath = opts.folderPath ?? [];
    if (folderPath.length > MAX_FOLDER_DEPTH) {
      this.error(row, `folder path deeper than ${MAX_FOLDER_DEPTH} levels`);
      return;
    }
    const externalId = opts.externalId
      ? stripControlChars(opts.externalId).trim().slice(0, 255) || null
      : null;
    this.notes.push({
      row,
      template,
      fields: fields as unknown as NoteFields,
      tags,
      folderPath,
      externalId,
    });
  }

  outcome(): ParseOutcome {
    return {
      notes: this.notes,
      errors: this.errors,
      errorCount: this.errorCount,
      skipped: this.skipped,
    };
  }
}
