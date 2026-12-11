import { NOTE_TEMPLATES } from '@memora/notes';
import { z } from 'zod';

// Natywny format eksportu/importu Memora (D-63): pełny round-trip danych konta.
// Jedna definicja dla eksportera (2d) i importu (2c). Zasady:
// - tylko żywe (nieusunięte) rekordy; logi powtórek bez unieważnionych;
// - identyfikatory zachowane (PK (user_id, id) pozwala na te same UUID u różnych użytkowników);
// - czasy jako ISO UTC z mikrosekundami (pełna precyzja timestamptz);
// - pliki tylko jako referencje (metadane, bez bajtów);
// - wszystkie obiekty ściśle typowane (strictObject): nieznane klucze, w tym "__proto__", są błędem.

export const NATIVE_FORMAT_VERSION = 1 as const;

const id = z.uuid();
const ts = z.iso.datetime();
const tsNull = ts.nullable();
const states = z.enum(['new', 'learning', 'review', 'relearning']);

const folder = z.strictObject({
  id,
  parentId: id.nullable(),
  name: z.string().min(1).max(200),
  position: z.int(),
  createdAt: ts,
  updatedAt: ts,
});

const tag = z.strictObject({
  id,
  name: z.string().min(1).max(100),
  color: z.string().nullable(),
  createdAt: ts,
  updatedAt: ts,
});

const resource = z.strictObject({
  id,
  type: z.enum(['document', 'file', 'link', 'video', 'diagram']),
  title: z.string().min(1).max(500),
  description: z.string().max(10_000).nullable(),
  folderId: id.nullable(),
  url: z.string().max(2048).nullable(),
  bodyMd: z.string().max(2_000_000),
  metadata: z.record(z.string(), z.unknown()),
  tagIds: z.array(id),
  file: z
    .strictObject({
      originalName: z.string(),
      mime: z.string(),
      sizeBytes: z.int().min(0),
      sha256: z.string().nullable(),
    })
    .nullable(),
  createdAt: ts,
  updatedAt: ts,
});

const card = z.strictObject({
  id,
  ord: z.int().min(0).max(999),
  state: states,
  due: ts,
  stability: z.number().min(0),
  difficulty: z.number().min(0).max(10),
  scheduledDays: z.int().min(0),
  learningSteps: z.int().min(0),
  reps: z.int().min(0),
  lapses: z.int().min(0),
  lastReviewAt: tsNull,
  suspendedAt: tsNull,
  buriedUntil: tsNull,
  createdAt: ts,
  updatedAt: ts,
});

const note = z.strictObject({
  id,
  template: z.enum(NOTE_TEMPLATES),
  fields: z.record(z.string(), z.string()),
  folderId: id.nullable(),
  tagIds: z.array(id),
  sourceResourceId: id.nullable(),
  sourceAnchor: z.record(z.string(), z.unknown()).nullable(),
  sourceReveal: z.enum(['after_answer', 'always']),
  externalId: z.string().max(255).nullable(),
  dedupeKey: z.string().max(255).nullable(),
  cards: z.array(card),
  createdAt: ts,
  updatedAt: ts,
});

const reviewLog = z.strictObject({
  id,
  cardId: id,
  rating: z.int().min(1).max(4),
  reviewedAt: ts,
  receivedAt: ts,
  durationMs: z.int().min(0).nullable(),
  mode: z.enum(['scheduled', 'cram']),
  affectsSchedule: z.boolean(),
  stateBefore: states,
  dueBefore: ts,
  stabilityBefore: z.number(),
  difficultyBefore: z.number(),
  scheduledDaysBefore: z.int(),
  learningStepsBefore: z.int(),
  repsBefore: z.int(),
  lapsesBefore: z.int(),
  lastReviewBefore: tsNull,
  buriedSiblings: z.array(id),
  buriedUntilSet: tsNull,
});

const savedFilter = z.strictObject({
  id,
  target: z.enum(['card', 'resource']),
  name: z.string().min(1).max(200),
  definition: z.record(z.string(), z.unknown()),
  position: z.int(),
  createdAt: ts,
  updatedAt: ts,
});

const settings = z.strictObject({
  timezone: z.string(),
  dayStartHour: z.int().min(0).max(23),
  newPerDay: z.int().min(0),
  reviewsPerDay: z.int().min(0),
  desiredRetention: z.number(),
  fsrsParams: z.array(z.number()).nullable(),
  preferences: z.record(z.string(), z.unknown()),
});

export const nativeExportSchema = z.strictObject({
  formatVersion: z.literal(NATIVE_FORMAT_VERSION),
  app: z.literal('memora'),
  exportedAt: ts,
  settings,
  folders: z.array(folder),
  tags: z.array(tag),
  resources: z.array(resource),
  notes: z.array(note),
  reviewLogs: z.array(reviewLog),
  savedFilters: z.array(savedFilter),
});

export type NativeExport = z.infer<typeof nativeExportSchema>;

export interface NativeIssue {
  readonly path: string;
  readonly message: string;
}

export type NativeParseResult =
  | { readonly ok: true; readonly data: NativeExport }
  | { readonly ok: false; readonly issues: readonly NativeIssue[] };

const MAX_ISSUES = 100;

/** JSON → zweryfikowany eksport: schemat + spójność odwołań wewnątrz pliku. */
export function parseNative(text: string, maxNotes: number): NativeParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return {
      ok: false,
      issues: [{ path: '', message: `not valid JSON: ${(err as Error).message}` }],
    };
  }
  const parsed = nativeExportSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues
        .slice(0, MAX_ISSUES)
        .map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
    };
  }
  const data = parsed.data;
  const issues: NativeIssue[] = [];
  const push = (path: string, message: string) => {
    if (issues.length < MAX_ISSUES) issues.push({ path, message });
  };
  if (data.notes.length > maxNotes) push('notes', `more than ${maxNotes} notes`);

  const unique = (kind: string, ids: readonly string[]) => {
    const seen = new Set<string>();
    ids.forEach((x, i) => {
      if (seen.has(x)) push(`${kind}.${i}.id`, 'duplicate id');
      seen.add(x);
    });
    return seen;
  };
  const folderIds = unique(
    'folders',
    data.folders.map((f) => f.id),
  );
  const tagIds = unique(
    'tags',
    data.tags.map((t) => t.id),
  );
  const resourceIds = unique(
    'resources',
    data.resources.map((r) => r.id),
  );
  unique(
    'notes',
    data.notes.map((n) => n.id),
  );
  const cardIds = unique(
    'cards',
    data.notes.flatMap((n) => n.cards.map((c) => c.id)),
  );
  unique(
    'reviewLogs',
    data.reviewLogs.map((l) => l.id),
  );
  unique(
    'savedFilters',
    data.savedFilters.map((f) => f.id),
  );

  data.folders.forEach((f, i) => {
    if (f.parentId !== null && !folderIds.has(f.parentId))
      push(`folders.${i}.parentId`, 'unknown folder');
  });
  data.resources.forEach((r, i) => {
    if (r.folderId !== null && !folderIds.has(r.folderId))
      push(`resources.${i}.folderId`, 'unknown folder');
    r.tagIds.forEach((t, j) => tagIds.has(t) || push(`resources.${i}.tagIds.${j}`, 'unknown tag'));
  });
  data.notes.forEach((n, i) => {
    if (n.folderId !== null && !folderIds.has(n.folderId))
      push(`notes.${i}.folderId`, 'unknown folder');
    if (n.sourceResourceId !== null && !resourceIds.has(n.sourceResourceId))
      push(`notes.${i}.sourceResourceId`, 'unknown resource');
    n.tagIds.forEach((t, j) => tagIds.has(t) || push(`notes.${i}.tagIds.${j}`, 'unknown tag'));
    const ords = new Set<number>();
    n.cards.forEach((c, j) => {
      if (ords.has(c.ord)) push(`notes.${i}.cards.${j}.ord`, 'duplicate ord');
      ords.add(c.ord);
    });
  });
  data.reviewLogs.forEach((l, i) => {
    if (!cardIds.has(l.cardId)) push(`reviewLogs.${i}.cardId`, 'unknown card');
  });
  return issues.length > 0 ? { ok: false, issues } : { ok: true, data };
}
