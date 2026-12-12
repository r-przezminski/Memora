import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { sql, type Selectable, type Transaction } from 'kysely';
import { createHash } from 'node:crypto';
import type { Job } from 'bullmq';
import { invalidReference, newId } from '../common/api.js';
import { ENV, type Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import type { DB, Files } from '../db/schema.js';
import {
  EXTRACTABLE_MIME,
  ExtractionError,
  runExtraction,
  type Extracted,
  type ExtractionFailure,
} from '../files/extract.js';
import { SNIFF_HEAD_BYTES, sniffFile, type AllowedMime } from '../files/sniff.js';
import { ApiError } from '../http/problem.js';
import { DATABASE } from '../infra/infra.module.js';
import { JobsService, type UserJobData } from '../jobs/jobs.module.js';
import { StorageService, type PresignedUpload } from '../storage/storage.service.js';

// Pliki zasobów (faza 3a, D-70, D-71):
// 1. POST /resources/uploads: rezerwacja miejsca w limicie użytkownika, rekord files (pending)
//    i presigned POST z górną granicą rozmiaru równą zadeklarowanej;
// 2. POST /resources {type:'file', fileId}: plik musi istnieć w S3; typ ustalany po zawartości
//    (magic bytes) – niedozwolony typ = 422 i usunięcie obiektu; zasób dostaje
//    processing_status 'pending';
// 3. worker (kolejka "files"): sha256 strumieniowo, files.status 'ready', wykrycie duplikatu
//    (ten sam sha256 u użytkownika → metadata.duplicateOf), ekstrakcja tekstu PDF/DOCX/TXT/MD
//    do resource_extracts w osobnym wątku z limitami (D-72), processing_status 'done'/'failed'.
// Pobranie: presigned GET z typem ustalonym po zawartości i Content-Disposition: attachment.

export type FileRow = Selectable<Files>;

interface FileJobData extends UserJobData {
  readonly fileId: string;
}

/** Plik sprawdzony przed utworzeniem zasobu. */
export interface InspectedFile {
  readonly id: string;
  readonly originalName: string;
  readonly mime: AllowedMime;
  readonly size: number;
}

/** Typy, które wolno otworzyć w przeglądarce zamiast pobrać (bez SVG i HTML). */
const INLINE_MIME: ReadonlySet<string> = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

/** Komunikaty dla użytkownika (bez szczegółów parsera). */
const EXTRACTION_MESSAGES: Record<ExtractionFailure, string> = {
  timeout: 'Text extraction took too long',
  memory: 'Text extraction needed too much memory',
  unreadable: 'The file is damaged or cannot be read',
};

/** Rezerwacje miejsca bez dokończonego uploadu przestają się liczyć po tym czasie. */
const PENDING_RESERVATION = sql`interval '1 hour'`;

@Injectable()
export class ResourceFilesService implements OnModuleInit {
  private readonly logger = new Logger('ResourceFiles');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register<FileJobData>('files', (data, job) => this.process(data, job));
  }

  private prefix(userId: string): string {
    return `${this.storage.keyFor(userId, 'files', '')}`;
  }

  async requestUpload(
    userId: string,
    input: { fileName: string; contentType: string; sizeBytes: number },
  ): Promise<{ fileId: string; upload: PresignedUpload; maxBytes: number }> {
    if (input.sizeBytes > this.env.FILE_MAX_BYTES) {
      throw new ApiError(
        422,
        'FILE_TOO_LARGE',
        `Files can have at most ${this.env.FILE_MAX_BYTES} bytes`,
        [{ path: 'body.sizeBytes', message: `at most ${this.env.FILE_MAX_BYTES}` }],
      );
    }
    const fileId = newId();
    const key = this.storage.keyFor(userId, 'files', fileId);
    await this.db.transaction().execute(async (trx) => {
      // Blokada per użytkownik: równoległe rezerwacje nie przekroczą limitu.
      await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`files:${userId}`}, 0))`.execute(
        trx,
      );
      const used = await this.usedBytes(trx, userId);
      if (used + input.sizeBytes > this.env.FILE_QUOTA_BYTES) {
        throw new ApiError(
          422,
          'STORAGE_QUOTA_EXCEEDED',
          'Not enough storage space for this file',
          [
            {
              path: 'body.sizeBytes',
              message: `${Math.max(0, this.env.FILE_QUOTA_BYTES - used)} bytes left`,
            },
          ],
        );
      }
      await trx
        .insertInto('files')
        .values({
          user_id: userId,
          id: fileId,
          storage_key: key,
          original_name: input.fileName,
          mime: input.contentType,
          size_bytes: input.sizeBytes,
          status: 'pending',
        })
        .execute();
    });
    const upload = await this.storage.presignUpload(key, input.contentType, input.sizeBytes);
    return { fileId, upload, maxBytes: input.sizeBytes };
  }

  /**
   * Zajęte miejsce: żywe pliki zasobów poza nieudanymi; rezerwacje (pending bez zasobu) tylko
   * świeże. Pliki importu i eksportu (inne kategorie kluczy) się nie liczą.
   */
  async usedBytes(db: Database | Transaction<DB>, userId: string): Promise<number> {
    const { used } = await db
      .selectFrom('files as f')
      .select(sql<string>`coalesce(sum(f.size_bytes), 0)`.as('used'))
      .where('f.user_id', '=', userId)
      .where('f.deleted_at', 'is', null)
      .where(sql<boolean>`starts_with(f.storage_key, ${this.prefix(userId)})`)
      .where('f.status', '<>', 'failed')
      .where(({ or, eb, exists, selectFrom }) =>
        or([
          eb('f.status', '<>', 'pending'),
          eb('f.created_at', '>', sql<Date>`now() - ${PENDING_RESERVATION}`),
          exists(
            selectFrom('resources as r')
              .select(sql`1`.as('one'))
              .whereRef('r.user_id', '=', 'f.user_id')
              .whereRef('r.file_id', '=', 'f.id'),
          ),
        ]),
      )
      .executeTakeFirstOrThrow();
    return Number(used);
  }

  /**
   * Sprawdza wgrany plik przed utworzeniem zasobu: własność, kategoria, brak zasobu, obecność w S3
   * i typ po zawartości. Niedozwolony typ: obiekt usuwany, plik 'failed', 422.
   */
  async inspect(userId: string, fileId: string): Promise<InspectedFile> {
    const file = await this.db
      .selectFrom('files as f')
      .selectAll('f')
      .where('f.user_id', '=', userId)
      .where('f.id', '=', fileId)
      .where('f.deleted_at', 'is', null)
      .where('f.status', '=', 'pending')
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom('resources as r')
              .select(sql`1`.as('one'))
              .whereRef('r.user_id', '=', 'f.user_id')
              .whereRef('r.file_id', '=', 'f.id'),
          ),
        ),
      )
      .executeTakeFirst();
    if (!file || !file.storage_key.startsWith(this.prefix(userId))) {
      throw invalidReference([
        { path: 'body.fileId', message: 'no uploaded file waiting for a resource' },
      ]);
    }
    const head = await this.storage.head(file.storage_key);
    if (!head) {
      throw new ApiError(422, 'FILE_NOT_UPLOADED', 'The file has not been uploaded yet', [
        { path: 'body.fileId', message: 'upload the file first' },
      ]);
    }
    const sample =
      head.size === 0
        ? new Uint8Array()
        : await this.storage.readRange(
            file.storage_key,
            0,
            Math.min(head.size, SNIFF_HEAD_BYTES) - 1,
          );
    const mime = await sniffFile(
      sample,
      head.size,
      (start, end) => this.storage.readRange(file.storage_key, start, end),
      file.original_name,
    );
    if (!mime) {
      await this.storage.remove(file.storage_key);
      await this.db
        .updateTable('files')
        .set({ status: 'failed', size_bytes: head.size })
        .where('user_id', '=', userId)
        .where('id', '=', file.id)
        .execute();
      throw new ApiError(422, 'UNSUPPORTED_FILE_TYPE', 'This file type is not supported', [
        {
          path: 'body.fileId',
          message: 'allowed: PDF, DOCX, plain text or Markdown (UTF-8), PNG, JPEG, GIF, WebP',
        },
      ]);
    }
    return { id: file.id, originalName: file.original_name, mime, size: head.size };
  }

  /** W transakcji tworzenia zasobu: typ i rozmiar ustalone przy sprawdzeniu. */
  async markInspected(trx: Transaction<DB>, userId: string, file: InspectedFile): Promise<void> {
    await trx
      .updateTable('files')
      .set({ mime: file.mime, size_bytes: file.size })
      .where('user_id', '=', userId)
      .where('id', '=', file.id)
      .where('status', '=', 'pending')
      .execute();
  }

  /** Po zatwierdzeniu transakcji: liczenie sha256 i dalsze przetwarzanie w workerze. */
  async enqueue(userId: string, fileId: string): Promise<void> {
    await this.jobs.enqueue<FileJobData>('files', `${fileId}-process`, { userId, fileId });
  }

  async fileOf(userId: string, fileId: string | null): Promise<FileRow | null> {
    if (!fileId) return null;
    return (
      (await this.db
        .selectFrom('files')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', fileId)
        .executeTakeFirst()) ?? null
    );
  }

  /**
   * Link do pobrania. `inline` (podgląd w panelu nauki, D-80) tylko dla PDF i obrazów, których typ
   * ustalono po zawartości; reszta zawsze jako załącznik.
   */
  async download(
    file: FileRow,
    disposition: 'attachment' | 'inline' = 'attachment',
  ): Promise<{ url: string; expiresAt: string; fileName: string }> {
    if (file.status !== 'ready')
      throw new ApiError(409, 'FILE_NOT_READY', `The file is ${file.status}`);
    if (disposition === 'inline' && !INLINE_MIME.has(file.mime)) {
      throw new ApiError(
        422,
        'INLINE_NOT_ALLOWED',
        'Only PDF files and images can be shown inline',
        [{ path: 'query.disposition', message: 'allowed for PDF and images only' }],
      );
    }
    const link = await this.storage.presignDownload(
      file.storage_key,
      file.original_name,
      file.mime,
      disposition,
    );
    return { ...link, fileName: file.original_name };
  }

  // ---------------------------------------------------------------------------
  // Worker
  // ---------------------------------------------------------------------------

  async process(data: FileJobData, job?: Job<FileJobData>): Promise<void> {
    const file = await this.fileOf(data.userId, data.fileId);
    const resource = await this.db
      .selectFrom('resources')
      .select(['id', 'metadata'])
      .where('user_id', '=', data.userId)
      .where('file_id', '=', data.fileId)
      .executeTakeFirst();
    if (!file || !resource || file.status === 'failed') return;
    try {
      await this.setStatus(data.userId, resource.id, 'processing');
      const extractable = EXTRACTABLE_MIME.has(file.mime);
      // Plik ma najwyżej FILE_MAX_BYTES, więc do ekstrakcji trzymamy go w pamięci (jeden odczyt).
      const chunks: Buffer[] = [];
      if (file.status === 'pending' || extractable) {
        const hash = createHash('sha256');
        let size = 0;
        for await (const chunk of await this.storage.read(file.storage_key)) {
          const buf = chunk as Buffer;
          hash.update(buf);
          size += buf.length;
          if (extractable) chunks.push(buf);
        }
        if (file.status === 'pending') {
          await this.db
            .updateTable('files')
            .set({ sha256: hash.digest('hex'), size_bytes: size, status: 'ready' })
            .where('user_id', '=', data.userId)
            .where('id', '=', file.id)
            .where('status', '=', 'pending')
            .execute();
        }
      }
      const duplicate = await this.findDuplicate(data.userId, file.id, resource.id);

      let extract: Extracted | null = null;
      let failure: ExtractionError | null = null;
      if (extractable) {
        try {
          extract = await runExtraction(Buffer.concat(chunks), file.mime, {
            timeoutMs: this.env.EXTRACT_TIMEOUT_MS,
            maxMemoryMb: this.env.EXTRACT_MAX_MEMORY_MB,
            maxChars: this.env.EXTRACT_MAX_CHARS,
          });
        } catch (err) {
          if (!(err instanceof ExtractionError)) throw err;
          failure = err; // treść pliku: bez ponawiania
          this.logger.warn({ fileId: file.id, reason: err.message }, 'Text extraction failed');
        }
      }

      const meta = {
        ...(duplicate ? { duplicateOf: duplicate } : {}),
        ...(extract
          ? {
              extract: {
                chars: extract.text.length,
                truncated: extract.truncated,
                pages: extract.pages,
              },
            }
          : {}),
      };
      await this.db.transaction().execute(async (trx) => {
        if (extract) {
          await trx
            .insertInto('resource_extracts')
            .values({ user_id: data.userId, resource_id: resource.id, content: extract.text })
            .onConflict((oc) =>
              oc.columns(['user_id', 'resource_id']).doUpdateSet({ content: extract.text }),
            )
            .execute();
        } else {
          // Nieudana ekstrakcja (albo typ bez tekstu) nie zostawia starego wyciągu.
          await trx
            .deleteFrom('resource_extracts')
            .where('user_id', '=', data.userId)
            .where('resource_id', '=', resource.id)
            .execute();
        }
        await trx
          .updateTable('resources')
          .set({
            processing_status: failure ? 'failed' : 'done',
            processing_error: failure ? EXTRACTION_MESSAGES[failure.reason] : null,
            metadata: sql`(metadata - 'duplicateOf' - 'extract') || ${JSON.stringify(meta)}::jsonb`,
          })
          .where('user_id', '=', data.userId)
          .where('id', '=', resource.id)
          .execute();
      });
    } catch (err) {
      const last = !job || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      this.logger.warn({ err, fileId: file.id, last }, 'File processing failed');
      if (!last) throw err;
      await this.db
        .updateTable('resources')
        .set({ processing_status: 'failed', processing_error: 'File processing failed' })
        .where('user_id', '=', data.userId)
        .where('id', '=', resource.id)
        .execute();
    }
  }

  /** Ponowne przetworzenie (np. po zmianie limitów albo po błędzie). */
  async reprocess(
    userId: string,
    resourceId: string,
    fileId: string,
    status: string,
  ): Promise<void> {
    if (status === 'pending' || status === 'processing') {
      throw new ApiError(409, 'ALREADY_PROCESSING', 'The file is being processed');
    }
    await this.db
      .updateTable('resources')
      .set({ processing_status: 'pending', processing_error: null })
      .where('user_id', '=', userId)
      .where('id', '=', resourceId)
      .execute();
    await this.jobs.enqueue<FileJobData>('files', `${fileId}-process-${newId()}`, {
      userId,
      fileId,
    });
  }

  private async setStatus(userId: string, resourceId: string, status: 'processing'): Promise<void> {
    await this.db
      .updateTable('resources')
      .set({ processing_status: status, processing_error: null })
      .where('user_id', '=', userId)
      .where('id', '=', resourceId)
      .execute();
  }

  /** Najstarszy inny żywy zasób użytkownika z plikiem o tej samej treści. */
  private async findDuplicate(
    userId: string,
    fileId: string,
    resourceId: string,
  ): Promise<string | null> {
    const row = await this.db
      .selectFrom('resources as r')
      .innerJoin('files as f', (j) =>
        j.onRef('f.user_id', '=', 'r.user_id').onRef('f.id', '=', 'r.file_id'),
      )
      .innerJoin('files as me', (j) =>
        j.onRef('me.user_id', '=', 'f.user_id').onRef('me.sha256', '=', 'f.sha256'),
      )
      .select('r.id')
      .where('r.user_id', '=', userId)
      .where('me.id', '=', fileId)
      .where('r.id', '<>', resourceId)
      .where('r.deleted_at', 'is', null)
      .where('f.deleted_at', 'is', null)
      .where('f.status', '=', 'ready')
      .orderBy('r.id')
      .limit(1)
      .executeTakeFirst();
    return row?.id ?? null;
  }
}
