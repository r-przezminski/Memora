import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { dedupeKey } from '@memora/notes';
import { createHash } from 'node:crypto';
import { sql, type Selectable, type Transaction } from 'kysely';
import { invalidReference, newId, notFound } from '../common/api.js';
import { ENV, type Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import type { DB, ImportJobs } from '../db/schema.js';
import { ApiError } from '../http/problem.js';
import { SettingsService } from '../identity/settings.service.js';
import { DATABASE } from '../infra/infra.module.js';
import { JobsService, type UserJobData } from '../jobs/jobs.module.js';
import { LibraryService } from '../library/library.service.js';
import { NotesService, chunks, type ImportNoteRow } from '../cards/notes.service.js';
import { OrganizationService } from '../organization/organization.service.js';
import { StudyService } from '../scheduling/study.service.js';
import { StorageService, type PresignedUpload } from '../storage/storage.service.js';
import { CsvLimitError } from './csv.js';
import {
  addSummary,
  emptySummary,
  optionsSchemaFor,
  planImport,
  type ImportFormat,
  type NativeImportOptions,
  type PlanSummary,
  type TabularImportOptions,
  type TextImportOptions,
} from './import-plan.js';
import { parseNative, type NativeExport } from './native-format.js';
import { parseAnki } from './parse-anki.js';
import { parseMarkdown } from './parse-markdown.js';
import { MappingError, parseTabular } from './parse-tabular.js';
import type { ParseOutcome, ParsedNote, RowError } from './parsed.js';
import { decode } from './text.js';

// Import (pkt 8 specyfikacji, D-63, D-66). Przebieg:
//   POST upload → presigned POST do S3 → utworzenie zadania (uploaded) → worker: parsing → preview_ready
//   (raport: liczby, duplikaty, błędy wierszy) → [zmiana opcji/mapowania = ponowne parsowanie bez
//   ponownego uploadu] → confirm → worker: importing (partie w osobnych transakcjach; postęp zapisany
//   w tej samej transakcji co partia, więc ponowiona próba wznawia od ostatniej partii) → done.
// Idempotencja: idempotency_key zadania (to samo żądanie = to samo zadanie) + external_id notatek.

export type ImportJobRow = Selectable<ImportJobs>;

interface ImportJobData extends UserJobData {
  readonly jobId: string;
  readonly action: 'parse' | 'import';
}

export const IMPORT_CONTENT_TYPES = [
  'text/csv',
  'text/tab-separated-values',
  'text/plain',
  'text/markdown',
  'application/json',
  'application/vnd.ms-excel',
] as const;

/** Zadania czekające na worker (podgląd czeka na użytkownika, więc nie liczy się do limitu kolejki). */
const QUEUED = ['uploaded', 'parsing', 'confirmed', 'importing'] as const;

interface Loaded {
  readonly text: string;
  readonly encoding: string;
}

interface TextParse {
  readonly kind: 'text';
  readonly outcome: ParseOutcome;
  readonly detected: Record<string, unknown>;
}
interface NativeParse {
  readonly kind: 'native';
  readonly data: NativeExport;
}

/** Błąd całego pliku (format, limity, mapowanie) – zadanie kończy się jako failed z czytelnym powodem. */
class ImportFileError extends Error {
  constructor(
    message: string,
    readonly issues: readonly { path: string; message: string }[] = [],
  ) {
    super(message);
  }
}

@Injectable()
export class ImportService implements OnModuleInit {
  private readonly logger = new Logger('Import');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
    private readonly notes: NotesService,
    private readonly org: OrganizationService,
    private readonly library: LibraryService,
    private readonly study: StudyService,
    private readonly settings: SettingsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register<ImportJobData>('import', (data) => this.process(data));
  }

  // ---------------------------------------------------------------------------
  // API
  // ---------------------------------------------------------------------------

  /** Rekord pliku (pending) + presigned POST z limitem rozmiaru i typu. */
  async requestUpload(
    userId: string,
    input: { fileName: string; contentType: (typeof IMPORT_CONTENT_TYPES)[number] },
  ): Promise<{ fileId: string; upload: PresignedUpload; maxBytes: number }> {
    const fileId = newId();
    const key = this.storage.keyFor(userId, 'imports', fileId);
    await this.db
      .insertInto('files')
      .values({
        user_id: userId,
        id: fileId,
        storage_key: key,
        original_name: input.fileName,
        mime: input.contentType,
        size_bytes: 0,
        status: 'pending',
      })
      .execute();
    const upload = await this.storage.presignUpload(
      key,
      input.contentType,
      this.env.IMPORT_MAX_BYTES,
    );
    return { fileId, upload, maxBytes: this.env.IMPORT_MAX_BYTES };
  }

  async createJob(
    userId: string,
    input: { fileId: string; format: ImportFormat; options: unknown; idempotencyKey: string },
  ): Promise<ImportJobRow> {
    const existing = await this.db
      .selectFrom('import_jobs')
      .selectAll()
      .where('user_id', '=', userId)
      .where('idempotency_key', '=', input.idempotencyKey)
      .executeTakeFirst();
    if (existing) {
      if (existing.file_id !== input.fileId || existing.format !== input.format) {
        throw new ApiError(
          409,
          'IDEMPOTENCY_KEY_REUSED',
          'This idempotency key was used for a different import',
        );
      }
      return existing; // ponowienie tego samego żądania
    }

    const options = this.parseOptions(input.format, input.options);
    await this.assertRootFolder(userId, options);
    const file = await this.db
      .selectFrom('files')
      .select(['id', 'storage_key'])
      .where('user_id', '=', userId)
      .where('id', '=', input.fileId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!file) throw invalidReference([{ path: 'body.fileId', message: 'file does not exist' }]);
    const head = await this.storage.head(file.storage_key);
    if (!head) throw new ApiError(422, 'FILE_NOT_UPLOADED', 'The file has not been uploaded yet');

    const active = await this.db
      .selectFrom('import_jobs')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('user_id', '=', userId)
      .where('status', 'in', [...QUEUED])
      .executeTakeFirstOrThrow();
    if (active.n >= this.env.IMPORT_MAX_PENDING) {
      throw new ApiError(
        429,
        'TOO_MANY_IMPORTS',
        `At most ${this.env.IMPORT_MAX_PENDING} imports can be in progress`,
      );
    }

    const job = await this.db
      .insertInto('import_jobs')
      .values({
        user_id: userId,
        id: newId(),
        format: input.format,
        status: 'uploaded',
        file_id: input.fileId,
        options: JSON.stringify(options),
        idempotency_key: input.idempotencyKey,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.jobs.enqueue<ImportJobData>('import', `${job.id}-parse-${newId()}`, {
      userId,
      jobId: job.id,
      action: 'parse',
    });
    return job;
  }

  /** Zmiana opcji (np. mapowania kolumn) po podglądzie: ponowne parsowanie bez ponownego uploadu. */
  async updateOptions(userId: string, jobId: string, rawOptions: unknown): Promise<ImportJobRow> {
    const job = await this.get(userId, jobId);
    const options = this.parseOptions(job.format as ImportFormat, rawOptions);
    await this.assertRootFolder(userId, options);
    const updated = await this.db
      .updateTable('import_jobs')
      .set({
        options: JSON.stringify(options),
        status: 'uploaded',
        report: null,
        error: null,
        finished_at: null,
      })
      .where('user_id', '=', userId)
      .where('id', '=', jobId)
      .where('status', 'in', ['preview_ready', 'failed'])
      .returningAll()
      .executeTakeFirst();
    if (!updated) throw this.badState(job);
    await this.jobs.enqueue<ImportJobData>('import', `${jobId}-parse-${newId()}`, {
      userId,
      jobId,
      action: 'parse',
    });
    return updated;
  }

  async confirm(userId: string, jobId: string): Promise<ImportJobRow> {
    const job = await this.get(userId, jobId);
    const updated = await this.db
      .updateTable('import_jobs')
      .set({ status: 'confirmed' })
      .where('user_id', '=', userId)
      .where('id', '=', jobId)
      .where('status', '=', 'preview_ready')
      .returningAll()
      .executeTakeFirst();
    if (!updated) throw this.badState(job);
    await this.jobs.enqueue<ImportJobData>('import', `${jobId}-import`, {
      userId,
      jobId,
      action: 'import',
    });
    return updated;
  }

  /** Anulowanie przed rozpoczęciem zapisu (w trakcie zapisu partii – 409). */
  async cancel(userId: string, jobId: string): Promise<ImportJobRow> {
    const job = await this.get(userId, jobId);
    const updated = await this.db
      .updateTable('import_jobs')
      .set({ status: 'cancelled', finished_at: sql`now()` })
      .where('user_id', '=', userId)
      .where('id', '=', jobId)
      .where('status', 'in', ['uploaded', 'parsing', 'preview_ready', 'confirmed'])
      .returningAll()
      .executeTakeFirst();
    if (!updated) throw this.badState(job);
    return updated;
  }

  async get(userId: string, jobId: string): Promise<ImportJobRow> {
    const job = await this.db
      .selectFrom('import_jobs')
      .selectAll()
      .where('user_id', '=', userId)
      .where('id', '=', jobId)
      .executeTakeFirst();
    if (!job) throw notFound('Import');
    return job;
  }

  list(userId: string): Promise<ImportJobRow[]> {
    return this.db
      .selectFrom('import_jobs')
      .selectAll()
      .where('user_id', '=', userId)
      .orderBy('created_at', 'desc')
      .limit(50)
      .execute();
  }

  // ---------------------------------------------------------------------------
  // Worker
  // ---------------------------------------------------------------------------

  async process(data: ImportJobData): Promise<void> {
    const job = await this.db
      .selectFrom('import_jobs')
      .selectAll()
      .where('user_id', '=', data.userId)
      .where('id', '=', data.jobId)
      .executeTakeFirst();
    if (!job) return;
    if (data.action === 'parse') await this.runParse(job);
    else await this.runImport(job);
  }

  private async runParse(job: ImportJobRow): Promise<void> {
    const claimed = await this.transition(job, ['uploaded'], { status: 'parsing' });
    if (!claimed) return; // nieaktualne zadanie (anulowane albo ponownie sparsowane)
    try {
      const { loaded, parse } = await this.loadAndParse(job);
      const report =
        parse.kind === 'native'
          ? {
              stage: 'preview',
              encoding: loaded.encoding,
              native: await this.nativePreview(job.user_id, parse.data),
            }
          : await this.textPreview(job, parse, loaded);
      await this.transition(job, ['parsing'], {
        status: 'preview_ready',
        report: JSON.stringify(report),
      });
    } catch (err) {
      await this.failParse(job, err);
    }
  }

  private async runImport(job: ImportJobRow): Promise<void> {
    if (job.status === 'confirmed') {
      if (!(await this.transition(job, ['confirmed'], { status: 'importing' }))) return;
    } else if (job.status !== 'importing') {
      return; // anulowane albo już zakończone
    }
    try {
      const { parse } = await this.loadAndParse(job);
      if (parse.kind === 'native') await this.importNative(job, parse.data);
      else await this.importText(job, parse.outcome.notes);
      await this.db
        .updateTable('import_jobs')
        .set({ status: 'done', finished_at: sql`now()` })
        .where('user_id', '=', job.user_id)
        .where('id', '=', job.id)
        .where('status', '=', 'importing')
        .execute();
    } catch (err) {
      if (err instanceof ImportFileError || err instanceof ApiError) {
        await this.db
          .updateTable('import_jobs')
          .set({ status: 'failed', error: err.message, finished_at: sql`now()` })
          .where('user_id', '=', job.user_id)
          .where('id', '=', job.id)
          .execute();
        return;
      }
      throw err; // błąd przejściowy: BullMQ ponowi, import wznowi się od ostatniej partii
    }
  }

  // ---------------------------------------------------------------------------
  // Parsowanie i podgląd
  // ---------------------------------------------------------------------------

  private parseOptions(format: ImportFormat, raw: unknown) {
    const parsed = optionsSchemaFor(format).safeParse(raw ?? {});
    if (!parsed.success) {
      throw new ApiError(
        400,
        'INVALID_INPUT',
        'Invalid import options',
        parsed.error.issues.map((i) => ({
          path: `body.options.${i.path.map(String).join('.')}`,
          message: i.message,
        })),
      );
    }
    return parsed.data;
  }

  private async assertRootFolder(userId: string, options: object): Promise<void> {
    const folderId = (options as { folderId?: string | null }).folderId;
    if (folderId) await this.org.assertFolderOwned(userId, folderId, 'body.options.folderId');
  }

  private async loadAndParse(
    job: ImportJobRow,
  ): Promise<{ loaded: Loaded; parse: TextParse | NativeParse }> {
    const format = job.format as ImportFormat;
    const options = this.parseOptions(format, job.options);
    const loaded = await this.load(job, (options as { encoding?: 'auto' }).encoding ?? 'auto');
    const limits = { maxRows: this.env.IMPORT_MAX_ROWS, maxColumns: 100, maxFieldLength: 100_000 };
    try {
      switch (format) {
        case 'csv':
        case 'tsv': {
          const out = parseTabular(loaded.text, options as TabularImportOptions, limits);
          return {
            loaded,
            parse: {
              kind: 'text',
              outcome: out,
              detected: { delimiter: out.delimiter, header: out.header, mapping: out.mapping },
            },
          };
        }
        case 'anki_text': {
          const out = parseAnki(loaded.text, limits);
          return {
            loaded,
            parse: { kind: 'text', outcome: out, detected: { headers: out.headers } },
          };
        }
        case 'markdown':
          return {
            loaded,
            parse: {
              kind: 'text',
              outcome: parseMarkdown(loaded.text, this.env.IMPORT_MAX_ROWS),
              detected: {},
            },
          };
        case 'native_json': {
          const res = parseNative(loaded.text, this.env.QUOTA_NOTES);
          if (!res.ok)
            throw new ImportFileError('The file is not a valid Memora export', res.issues);
          return { loaded, parse: { kind: 'native', data: res.data } };
        }
      }
    } catch (err) {
      if (err instanceof MappingError) throw new ImportFileError(err.message);
      if (err instanceof CsvLimitError)
        throw new ImportFileError(err.line > 0 ? `${err.message} (line ${err.line})` : err.message);
      throw err;
    }
  }

  /** Czyta plik z S3 (z limitem), liczy sha256 i oznacza plik jako gotowy. */
  private async load(job: ImportJobRow, encoding: Parameters<typeof decode>[1]): Promise<Loaded> {
    if (!job.file_id) throw new ImportFileError('The import has no file');
    const file = await this.db
      .selectFrom('files')
      .select(['id', 'storage_key', 'status'])
      .where('user_id', '=', job.user_id)
      .where('id', '=', job.file_id)
      .executeTakeFirstOrThrow();
    const head = await this.storage.head(file.storage_key);
    if (!head) throw new ImportFileError('The file has not been uploaded');
    if (head.size > this.env.IMPORT_MAX_BYTES)
      throw new ImportFileError(`The file is larger than ${this.env.IMPORT_MAX_BYTES} bytes`);
    const parts: Buffer[] = [];
    let size = 0;
    for await (const chunk of await this.storage.read(file.storage_key)) {
      const buf = Buffer.from(chunk as Uint8Array);
      size += buf.length;
      if (size > this.env.IMPORT_MAX_BYTES)
        throw new ImportFileError(`The file is larger than ${this.env.IMPORT_MAX_BYTES} bytes`);
      parts.push(buf);
    }
    const bytes = Buffer.concat(parts);
    if (file.status !== 'ready') {
      await this.db
        .updateTable('files')
        .set({
          status: 'ready',
          size_bytes: bytes.length,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        })
        .where('user_id', '=', job.user_id)
        .where('id', '=', file.id)
        .execute();
    }
    const decoded = decode(new Uint8Array(bytes), encoding);
    return { text: decoded.text, encoding: decoded.encoding };
  }

  private async textPreview(job: ImportJobRow, parse: TextParse, loaded: Loaded) {
    const options = this.parseOptions(job.format as ImportFormat, job.options) as TextImportOptions;
    const notes = parse.outcome.notes;
    const matches = await this.notes.findImportMatches(
      this.db,
      job.user_id,
      notes.map((n) => dedupeKey(n.template, n.fields)),
      notes.flatMap((n) => (n.externalId ? [n.externalId] : [])),
    );
    const { summary } = planImport(notes, matches, options.duplicatePolicy);
    const tagNames = [...new Set(notes.flatMap((n) => n.tags.map((t) => t.toLowerCase())))];
    const existingTags =
      tagNames.length === 0
        ? 0
        : (
            await this.db
              .selectFrom('tags')
              .select(sql<number>`count(*)::int`.as('n'))
              .where('user_id', '=', job.user_id)
              .where('deleted_at', 'is', null)
              .where(sql<boolean>`lower(name) = ANY(${tagNames}::text[])`)
              .executeTakeFirstOrThrow()
          ).n;
    return {
      stage: 'preview',
      encoding: loaded.encoding,
      detected: parse.detected,
      totals: {
        notes: notes.length,
        errors: parse.outcome.errorCount,
        skippedBlocks: parse.outcome.skipped,
      },
      plan: summary,
      newTags: tagNames.length - existingTags,
      folderPaths: new Set(notes.map((n) => n.folderPath.join('/')).filter((p) => p !== '')).size,
      errors: parse.outcome.errors,
      sample: notes
        .slice(0, 5)
        .map((n) => ({ row: n.row, template: n.template, fields: n.fields, tags: n.tags })),
    };
  }

  private async nativePreview(userId: string, data: NativeExport) {
    const cardIds = data.notes.flatMap((n) => n.cards.map((c) => c.id));
    const existing = await this.notes.existingIds(
      this.db,
      userId,
      data.notes.map((n) => n.id),
      cardIds,
    );
    return {
      formatVersion: data.formatVersion,
      exportedAt: data.exportedAt,
      counts: {
        folders: data.folders.length,
        tags: data.tags.length,
        resources: data.resources.length,
        notes: data.notes.length,
        cards: cardIds.length,
        reviewLogs: data.reviewLogs.length,
        savedFilters: data.savedFilters.length,
      },
      /** Notatki i karty o id już istniejących na koncie – zostaną pominięte. */
      existingIds: existing.size,
      fileResourcesSkipped: data.resources.filter((r) => r.type === 'file').length,
    };
  }

  private async failParse(job: ImportJobRow, err: unknown): Promise<void> {
    if (!(err instanceof ImportFileError))
      this.logger.error({ err, jobId: job.id }, 'Import parse failed');
    const message =
      err instanceof ImportFileError ? err.message : 'Unexpected error while reading the file';
    const issues = err instanceof ImportFileError ? err.issues : [];
    await this.db
      .updateTable('import_jobs')
      .set({
        status: 'failed',
        error: message,
        report: JSON.stringify({ stage: 'preview', issues }),
        finished_at: sql`now()`,
      })
      .where('user_id', '=', job.user_id)
      .where('id', '=', job.id)
      .where('status', '=', 'parsing')
      .execute();
  }

  // ---------------------------------------------------------------------------
  // Zapis: tekstowe formaty
  // ---------------------------------------------------------------------------

  private async importText(job: ImportJobRow, notes: readonly ParsedNote[]): Promise<void> {
    const options = this.parseOptions(job.format as ImportFormat, job.options) as TextImportOptions;
    await this.assertRootFolder(job.user_id, options);
    const prev = (job.report ?? {}) as { progress?: { processed?: number }; result?: Result };
    const processed = prev.progress?.processed ?? 0;
    const result: Result = prev.result ?? { ...emptySummary(), foldersCreated: 0, tagsCreated: 0 };

    // Limit notatek: sprawdzany raz, przed pierwszą partią.
    if (processed === 0) await this.assertNotesQuota(job.user_id, notes.length);

    // Notatki z już zapisanych partii też wchodzą do wykrywania powtórzeń w pliku.
    const seen = { externalIds: new Set<string>(), dedupeKeys: new Set<string>() };
    planImport(
      notes.slice(0, processed),
      { byExternal: new Map(), byDedupe: new Map() },
      options.duplicatePolicy,
      seen,
    );

    for (let start = processed; start < notes.length; start += this.env.IMPORT_BATCH_SIZE) {
      const batch = notes.slice(start, start + this.env.IMPORT_BATCH_SIZE);
      await this.db.transaction().execute(async (trx) => {
        const matches = await this.notes.findImportMatches(
          trx,
          job.user_id,
          batch.map((n) => dedupeKey(n.template, n.fields)),
          batch.flatMap((n) => (n.externalId ? [n.externalId] : [])),
        );
        const { decisions, summary } = planImport(batch, matches, options.duplicatePolicy, seen);
        const needed = batch.filter((_, i) => decisions[i]?.kind !== 'skip');
        const folders = await this.org.ensureFolderPaths(
          trx,
          job.user_id,
          options.folderId,
          needed.map((n) => n.folderPath),
        );
        const tags = await this.org.ensureTags(
          trx,
          job.user_id,
          needed.flatMap((n) => n.tags),
        );
        const row = (n: ParsedNote): ImportNoteRow => ({
          template: n.template,
          fields: n.fields,
          folderId: folders.ids.get(n.folderPath.join('\u0000')) ?? options.folderId,
          tagIds: n.tags
            .map((t) => tags.ids.get(t.toLowerCase()))
            .filter((x): x is string => x !== undefined),
          externalId: n.externalId,
        });
        await this.notes.insertImported(
          trx,
          job.user_id,
          batch.filter((_, i) => decisions[i]?.kind === 'create').map(row),
        );
        for (const [i, d] of decisions.entries()) {
          const note = batch[i];
          if (d.kind === 'update' && note)
            await this.notes.updateImported(trx, job.user_id, d.noteId, row(note));
        }
        addSummary(result, summary);
        result.foldersCreated += folders.created;
        result.tagsCreated += tags.created;
        await this.saveProgress(
          trx,
          job,
          { processed: start + batch.length, total: notes.length },
          result,
        );
      });
    }
  }

  private async assertNotesQuota(userId: string, incoming: number): Promise<void> {
    const { n } = await this.db
      .selectFrom('notes')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null)
      .executeTakeFirstOrThrow();
    if (n + incoming > this.env.QUOTA_NOTES) {
      throw new ApiError(
        422,
        'QUOTA_EXCEEDED',
        `The import would exceed the limit of ${this.env.QUOTA_NOTES} notes`,
      );
    }
  }

  private async saveProgress(
    trx: Transaction<DB>,
    job: ImportJobRow,
    progress: Record<string, unknown>,
    result: unknown,
  ): Promise<void> {
    await trx
      .updateTable('import_jobs')
      .set({
        report: sql`coalesce(report, '{}'::jsonb) || ${JSON.stringify({ stage: 'import', progress, result })}::jsonb`,
      })
      .where('user_id', '=', job.user_id)
      .where('id', '=', job.id)
      .execute();
  }

  // ---------------------------------------------------------------------------
  // Zapis: format natywny
  // ---------------------------------------------------------------------------

  private async importNative(job: ImportJobRow, data: NativeExport): Promise<void> {
    const options = this.parseOptions('native_json', job.options) as NativeImportOptions;
    const prev = (job.report ?? {}) as {
      progress?: { phase?: string; index?: number };
      result?: NativeResult;
    };
    let phase = prev.progress?.phase ?? 'base';
    let index = prev.progress?.index ?? 0;
    const result: NativeResult = prev.result ?? {
      folders: 0,
      tags: 0,
      savedFilters: 0,
      resources: 0,
      notes: 0,
      cards: 0,
      reviewLogs: 0,
      skipped: 0,
    };
    const batch = this.env.IMPORT_BATCH_SIZE;
    const userId = job.user_id;

    if (phase === 'base') {
      await this.assertNotesQuota(userId, data.notes.length);
      await this.db.transaction().execute(async (trx) => {
        if (options.restoreSettings) await this.settings.restore(trx, userId, data.settings);
        const org = await this.org.insertNative(trx, userId, data);
        const lib = await this.library.insertNative(trx, userId, data.resources);
        Object.assign(result, {
          folders: org.folders,
          tags: org.tags,
          savedFilters: org.savedFilters,
          resources: lib.inserted.size,
        });
        result.skipped += org.skipped + lib.skipped;
        phase = 'notes';
        index = 0;
        await this.saveProgress(trx, job, { phase, index }, result);
      });
    }

    if (phase === 'notes') {
      // Odwołania do pominiętych obiektów (np. zasoby-pliki) zerujemy zamiast łamać FK.
      const live = await this.referencedIds(userId, data);
      for (; index < data.notes.length; index += batch) {
        const slice = data.notes.slice(index, index + batch);
        await this.db.transaction().execute(async (trx) => {
          const existing = await this.notes.existingIds(
            trx,
            userId,
            slice.map((n) => n.id),
            slice.flatMap((n) => n.cards.map((c) => c.id)),
          );
          const rows = slice
            .filter((n) => !existing.has(n.id) && n.cards.every((c) => !existing.has(c.id)))
            .map((n) => ({
              ...n,
              folderId: n.folderId && live.folders.has(n.folderId) ? n.folderId : null,
              tagIds: n.tagIds.filter((t) => live.tags.has(t)),
              sourceResourceId:
                n.sourceResourceId && live.resources.has(n.sourceResourceId)
                  ? n.sourceResourceId
                  : null,
            }));
          await this.notes.insertNative(trx, userId, rows);
          result.notes += rows.length;
          result.cards += rows.reduce((acc, n) => acc + n.cards.length, 0);
          result.skipped += slice.length - rows.length;
          await this.saveProgress(trx, job, { phase: 'notes', index: index + batch }, result);
        });
      }
      phase = 'logs';
      index = 0;
    }

    if (phase === 'logs') {
      const cardIds = new Set<string>();
      for (const part of chunks(
        data.notes.flatMap((n) => n.cards.map((c) => c.id)),
        1000,
      )) {
        for (const r of await this.db
          .selectFrom('cards')
          .select('id')
          .where('user_id', '=', userId)
          .where('id', 'in', part)
          .execute())
          cardIds.add(r.id);
      }
      const logs = data.reviewLogs.filter((l) => cardIds.has(l.cardId));
      for (; index < logs.length; index += batch * 5) {
        const slice = logs.slice(index, index + batch * 5);
        await this.db.transaction().execute(async (trx) => {
          result.reviewLogs += await this.study.insertNativeLogs(trx, userId, slice);
          await this.saveProgress(trx, job, { phase: 'logs', index: index + batch * 5 }, result);
        });
      }
    }
  }

  private async referencedIds(userId: string, data: NativeExport) {
    const pick = async (table: 'folders' | 'tags' | 'resources', ids: readonly string[]) => {
      const out = new Set<string>();
      for (const part of chunks([...new Set(ids)], 1000)) {
        for (const r of await this.db
          .selectFrom(table)
          .select('id')
          .where('user_id', '=', userId)
          .where('id', 'in', part)
          .execute())
          out.add(r.id);
      }
      return out;
    };
    return {
      folders: await pick(
        'folders',
        data.notes.flatMap((n) => (n.folderId ? [n.folderId] : [])),
      ),
      tags: await pick(
        'tags',
        data.notes.flatMap((n) => n.tagIds),
      ),
      resources: await pick(
        'resources',
        data.notes.flatMap((n) => (n.sourceResourceId ? [n.sourceResourceId] : [])),
      ),
    };
  }

  // ---------------------------------------------------------------------------

  private async transition(
    job: ImportJobRow,
    from: readonly string[],
    set: Record<string, unknown>,
  ): Promise<boolean> {
    const res = await this.db
      .updateTable('import_jobs')
      .set(set)
      .where('user_id', '=', job.user_id)
      .where('id', '=', job.id)
      .where('status', 'in', [...from])
      .executeTakeFirst();
    return res.numUpdatedRows > 0n;
  }

  private badState(job: ImportJobRow): ApiError {
    return new ApiError(409, 'INVALID_IMPORT_STATE', `The import is ${job.status}`);
  }
}

interface Result extends PlanSummary {
  foldersCreated: number;
  tagsCreated: number;
}

interface NativeResult {
  folders: number;
  tags: number;
  savedFilters: number;
  resources: number;
  notes: number;
  cards: number;
  reviewLogs: number;
  skipped: number;
}

export type { RowError };
