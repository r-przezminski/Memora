import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { parseFilter, type FilterIR } from '@memora/filters';
import { cardOrdinals, type NoteFields, type NoteTemplate } from '@memora/notes';
import { createHash } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { sql, type RawBuilder, type Selectable, type SqlBool } from 'kysely';
import { newId, notFound } from '../common/api.js';
import { ENV, type Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import type { ExportJobs } from '../db/schema.js';
import { compileNode, createCompileState, type FilterContext } from '../filters/compile.js';
import { ApiError } from '../http/problem.js';
import { SettingsService } from '../identity/settings.service.js';
import { DATABASE } from '../infra/infra.module.js';
import { JobsService, type UserJobData } from '../jobs/jobs.module.js';
import { StorageService } from '../storage/storage.service.js';
import { type Delimiter, formatRow } from './csv.js';
import { NATIVE_FORMAT_VERSION } from './native-format.js';

// Eksport (pkt 8, D-63, D-68): zadanie w kolejce "export", wynik strumieniowo do S3
// (<user_id>/exports/<job_id>.<ext>), pobranie wyłącznie przez krótkotrwały presigned URL.
// - native_json: pełne dane konta (backup / eksport RODO), tylko żywe rekordy, logi bez
//   unieważnionych, czasy z mikrosekundami; format = native-format.ts (round-trip z importem);
// - csv / tsv / markdown / anki_text: notatki (nie karty), opcjonalnie zawężone filtrem kart
//   (notatka trafia do eksportu, jeśli któraś jej karta pasuje). CSV/TSV z ochroną przed
//   CSV injection. external_id = istniejący albo "memora:<id>", więc ponowny import nie dubluje.

export const EXPORT_FORMATS = ['native_json', 'csv', 'tsv', 'markdown', 'anki_text'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export type ExportJobRow = Selectable<ExportJobs>;

interface ExportJobData extends UserJobData {
  readonly jobId: string;
}

const EXT: Record<ExportFormat, { ext: string; mime: string }> = {
  native_json: { ext: 'json', mime: 'application/json' },
  csv: { ext: 'csv', mime: 'text/csv' },
  tsv: { ext: 'tsv', mime: 'text/tab-separated-values' },
  markdown: { ext: 'md', mime: 'text/markdown' },
  anki_text: { ext: 'txt', mime: 'text/plain' },
};

/** timestamptz → ISO UTC z mikrosekundami (pełna precyzja; Date w JS ma tylko milisekundy). */
const isoUs = (column: string): RawBuilder<string> =>
  sql<string>`to_char(${sql.ref(column)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

@Injectable()
export class ExportService implements OnModuleInit {
  private readonly logger = new Logger('Export');
  /** Rozmiar strony odczytu (notatki; logi ×4) – ten sam parametr co partie importu. */
  private readonly page: number;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
    private readonly settings: SettingsService,
  ) {
    this.page = env.IMPORT_BATCH_SIZE;
  }

  onModuleInit(): void {
    this.jobs.register<ExportJobData>('export', (data) => this.process(data));
  }

  // ---------------------------------------------------------------------------
  // API
  // ---------------------------------------------------------------------------

  async create(
    userId: string,
    input: { format: ExportFormat; filter?: Record<string, unknown> | undefined },
  ): Promise<ExportJobRow> {
    if (input.format === 'native_json' && input.filter !== undefined) {
      throw new ApiError(
        400,
        'INVALID_INPUT',
        'The native export always contains the whole account',
        [{ path: 'body.filter', message: 'not allowed for native_json' }],
      );
    }
    if (input.filter !== undefined) {
      const ir = parseFilter(input.filter);
      if (ir.target !== 'card') {
        throw new ApiError(422, 'TARGET_MISMATCH', 'Exports are filtered by cards', [
          { path: 'body.filter.target', message: 'must be "card"' },
        ]);
      }
    }
    const { n } = await this.db
      .selectFrom('export_jobs')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('user_id', '=', userId)
      .where('status', 'in', ['queued', 'running'])
      .executeTakeFirstOrThrow();
    if (n >= this.env.IMPORT_MAX_PENDING) {
      throw new ApiError(
        429,
        'TOO_MANY_EXPORTS',
        `At most ${this.env.IMPORT_MAX_PENDING} exports can be in progress`,
      );
    }
    const job = await this.db
      .insertInto('export_jobs')
      .values({
        user_id: userId,
        id: newId(),
        format: input.format,
        status: 'queued',
        filter: input.filter ? JSON.stringify(input.filter) : null,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.jobs.enqueue<ExportJobData>('export', job.id, { userId, jobId: job.id });
    return job;
  }

  async get(userId: string, jobId: string): Promise<ExportJobRow> {
    const job = await this.db
      .selectFrom('export_jobs')
      .selectAll()
      .where('user_id', '=', userId)
      .where('id', '=', jobId)
      .executeTakeFirst();
    if (!job) throw notFound('Export');
    return job;
  }

  list(userId: string): Promise<ExportJobRow[]> {
    return this.db
      .selectFrom('export_jobs')
      .selectAll()
      .where('user_id', '=', userId)
      .orderBy('created_at', 'desc')
      .limit(50)
      .execute();
  }

  /** Krótkotrwały link do pobrania gotowego eksportu. */
  async download(
    userId: string,
    jobId: string,
  ): Promise<{ url: string; expiresAt: string; fileName: string }> {
    const job = await this.get(userId, jobId);
    if (job.status !== 'done' || !job.file_id)
      throw new ApiError(409, 'EXPORT_NOT_READY', `The export is ${job.status}`);
    const file = await this.db
      .selectFrom('files')
      .select(['storage_key', 'original_name'])
      .where('user_id', '=', userId)
      .where('id', '=', job.file_id)
      .executeTakeFirstOrThrow();
    return {
      ...(await this.storage.presignDownload(file.storage_key, file.original_name)),
      fileName: file.original_name,
    };
  }

  // ---------------------------------------------------------------------------
  // Worker
  // ---------------------------------------------------------------------------

  async process(data: ExportJobData): Promise<void> {
    const claimed = await this.db
      .updateTable('export_jobs')
      .set({ status: 'running' })
      .where('user_id', '=', data.userId)
      .where('id', '=', data.jobId)
      .where('status', 'in', ['queued', 'running']) // running: ponowienie po awarii zaczyna od nowa
      .returningAll()
      .executeTakeFirst();
    if (!claimed) return;
    const format = claimed.format as ExportFormat;
    const { ext, mime } = EXT[format];
    const fileId = newId();
    const key = this.storage.keyFor(data.userId, 'exports', `${claimed.id}.${ext}`);
    const fileName = `memora-${format.replace('_', '-')}-${new Date().toISOString().slice(0, 10)}.${ext}`;
    const report: Record<string, number> = {};
    try {
      const filter = claimed.filter ? parseFilter(claimed.filter) : null;
      const source =
        format === 'native_json'
          ? this.nativeChunks(data.userId, report)
          : this.textChunks(data.userId, format, filter, report);
      const hash = createHash('sha256');
      let size = 0;
      const counter = new Transform({
        transform(chunk: Buffer, _enc, done) {
          hash.update(chunk);
          size += chunk.length;
          done(null, chunk);
        },
      });
      await this.storage.write(
        key,
        Readable.from(source, { objectMode: false }).pipe(counter),
        mime,
      );
      await this.db.transaction().execute(async (trx) => {
        await trx
          .insertInto('files')
          .values({
            user_id: data.userId,
            id: fileId,
            storage_key: key,
            original_name: fileName,
            mime,
            size_bytes: size,
            sha256: hash.digest('hex'),
            status: 'ready',
          })
          .onConflict((oc) => oc.column('storage_key').doNothing())
          .execute();
        const file = await trx
          .selectFrom('files')
          .select('id')
          .where('storage_key', '=', key)
          .executeTakeFirstOrThrow();
        await trx
          .updateTable('export_jobs')
          .set({
            status: 'done',
            file_id: file.id,
            report: JSON.stringify({ ...report, bytes: size }),
            finished_at: sql`now()`,
          })
          .where('user_id', '=', data.userId)
          .where('id', '=', claimed.id)
          .execute();
      });
    } catch (err) {
      this.logger.error({ err, jobId: claimed.id }, 'Export failed');
      await this.db
        .updateTable('export_jobs')
        .set({ status: 'failed', error: 'Export failed', finished_at: sql`now()` })
        .where('user_id', '=', data.userId)
        .where('id', '=', claimed.id)
        .execute();
    }
  }

  // ---------------------------------------------------------------------------
  // Format natywny (strumieniowo: nagłówek, potem strony notatek i logów)
  // ---------------------------------------------------------------------------

  private async *nativeChunks(
    userId: string,
    report: Record<string, number>,
  ): AsyncGenerator<Buffer> {
    const json = (v: unknown) => JSON.stringify(v);
    const settings = await this.settings.read(userId);

    const folders = await this.db
      .selectFrom('folders')
      .select([
        'id',
        'parent_id',
        'name',
        'position',
        isoUs('created_at').as('created_at'),
        isoUs('updated_at').as('updated_at'),
      ])
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null)
      .orderBy('id')
      .execute();
    const tags = await this.db
      .selectFrom('tags')
      .select([
        'id',
        'name',
        'color',
        isoUs('created_at').as('created_at'),
        isoUs('updated_at').as('updated_at'),
      ])
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null)
      .orderBy('id')
      .execute();
    const folderIds = new Set(folders.map((f) => f.id));
    const tagIds = new Set(tags.map((t) => t.id));

    const resources = await this.db
      .selectFrom('resources as r')
      .leftJoin('files as f', (j) =>
        j.onRef('f.user_id', '=', 'r.user_id').onRef('f.id', '=', 'r.file_id'),
      )
      .select([
        'r.id',
        'r.type',
        'r.title',
        'r.description',
        'r.folder_id',
        'r.url',
        'r.body_md',
        'r.metadata',
        'f.original_name',
        'f.mime',
        'f.size_bytes',
        'f.sha256',
        isoUs('r.created_at').as('created_at'),
        isoUs('r.updated_at').as('updated_at'),
        sql<
          string[]
        >`coalesce((SELECT array_agg(rt.tag_id ORDER BY rt.tag_id) FROM resource_tags rt WHERE rt.user_id = r.user_id AND rt.resource_id = r.id), '{}')`.as(
          'tag_ids',
        ),
      ])
      .where('r.user_id', '=', userId)
      .where('r.deleted_at', 'is', null)
      .orderBy('r.id')
      .execute();
    const resourceIds = new Set(resources.map((r) => r.id));

    const savedFilters = await this.db
      .selectFrom('saved_filters')
      .select([
        'id',
        'target',
        'name',
        'definition',
        'position',
        isoUs('created_at').as('created_at'),
        isoUs('updated_at').as('updated_at'),
      ])
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null)
      .orderBy('id')
      .execute();

    const head = {
      formatVersion: NATIVE_FORMAT_VERSION,
      app: 'memora',
      exportedAt: new Date().toISOString(),
      settings,
      folders: folders.map((f) => ({
        id: f.id,
        parentId: f.parent_id,
        name: f.name,
        position: f.position,
        createdAt: f.created_at,
        updatedAt: f.updated_at,
      })),
      tags: tags.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        createdAt: t.created_at,
        updatedAt: t.updated_at,
      })),
      resources: resources.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        description: r.description,
        folderId: r.folder_id && folderIds.has(r.folder_id) ? r.folder_id : null,
        url: r.url,
        bodyMd: r.body_md,
        metadata: r.metadata,
        tagIds: r.tag_ids.filter((id) => tagIds.has(id)),
        file: r.original_name
          ? {
              originalName: r.original_name,
              mime: r.mime ?? '',
              sizeBytes: Number(r.size_bytes ?? 0),
              sha256: r.sha256,
            }
          : null,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
      savedFilters: savedFilters.map((f) => ({
        id: f.id,
        target: f.target,
        name: f.name,
        definition: f.definition,
        position: f.position,
        createdAt: f.created_at,
        updatedAt: f.updated_at,
      })),
    };
    Object.assign(report, {
      folders: folders.length,
      tags: tags.length,
      resources: resources.length,
      savedFilters: savedFilters.length,
    });
    // Nagłówek bez zamykającego "}" – notatki i logi dopisujemy stronami.
    yield Buffer.from(`${json(head).slice(0, -1)},"notes":[`);

    let notes = 0;
    let cards = 0;
    let after: string | null = null;
    for (;;) {
      let q = this.db
        .selectFrom('notes as n')
        .select([
          'n.id',
          'n.template',
          'n.fields',
          'n.folder_id',
          'n.source_resource_id',
          'n.source_anchor',
          'n.source_reveal',
          'n.external_id',
          'n.dedupe_key',
          isoUs('n.created_at').as('created_at'),
          isoUs('n.updated_at').as('updated_at'),
          sql<
            string[]
          >`coalesce((SELECT array_agg(nt.tag_id ORDER BY nt.tag_id) FROM note_tags nt WHERE nt.user_id = n.user_id AND nt.note_id = n.id), '{}')`.as(
            'tag_ids',
          ),
        ])
        .where('n.user_id', '=', userId)
        .where('n.deleted_at', 'is', null)
        .orderBy('n.id')
        .limit(this.page);
      if (after) q = q.where('n.id', '>', after);
      const page = await q.execute();
      if (page.length === 0) break;
      const pageCards = await this.db
        .selectFrom('cards')
        .select([
          'id',
          'note_id',
          'ord',
          'state',
          isoUs('due').as('due'),
          'stability',
          'difficulty',
          'scheduled_days',
          'learning_steps',
          'reps',
          'lapses',
          sql<
            string | null
          >`CASE WHEN last_review_at IS NULL THEN NULL ELSE ${isoUs('last_review_at')} END`.as(
            'last_review_at',
          ),
          sql<
            string | null
          >`CASE WHEN suspended_at IS NULL THEN NULL ELSE ${isoUs('suspended_at')} END`.as(
            'suspended_at',
          ),
          sql<
            string | null
          >`CASE WHEN buried_until IS NULL THEN NULL ELSE ${isoUs('buried_until')} END`.as(
            'buried_until',
          ),
          isoUs('created_at').as('created_at'),
          isoUs('updated_at').as('updated_at'),
        ])
        .where('user_id', '=', userId)
        .where(
          'note_id',
          'in',
          page.map((n) => n.id),
        )
        .where('deleted_at', 'is', null)
        .orderBy('note_id')
        .orderBy('ord')
        .execute();
      const byNote = new Map<string, typeof pageCards>();
      for (const c of pageCards) byNote.set(c.note_id, [...(byNote.get(c.note_id) ?? []), c]);
      const out = page.map((n) => {
        const noteCards = byNote.get(n.id) ?? [];
        cards += noteCards.length;
        return {
          id: n.id,
          template: n.template,
          fields: n.fields,
          folderId: n.folder_id && folderIds.has(n.folder_id) ? n.folder_id : null,
          tagIds: n.tag_ids.filter((id) => tagIds.has(id)),
          sourceResourceId:
            n.source_resource_id && resourceIds.has(n.source_resource_id)
              ? n.source_resource_id
              : null,
          sourceAnchor:
            n.source_resource_id && resourceIds.has(n.source_resource_id) ? n.source_anchor : null,
          sourceReveal: n.source_reveal,
          externalId: n.external_id,
          dedupeKey: n.dedupe_key,
          cards: noteCards.map((c) => ({
            id: c.id,
            ord: c.ord,
            state: c.state,
            due: c.due,
            stability: c.stability,
            difficulty: c.difficulty,
            scheduledDays: c.scheduled_days,
            learningSteps: c.learning_steps,
            reps: c.reps,
            lapses: c.lapses,
            lastReviewAt: c.last_review_at,
            suspendedAt: c.suspended_at,
            buriedUntil: c.buried_until,
            createdAt: c.created_at,
            updatedAt: c.updated_at,
          })),
          createdAt: n.created_at,
          updatedAt: n.updated_at,
        };
      });
      yield Buffer.from(`${notes > 0 ? ',' : ''}${out.map(json).join(',')}`);
      notes += page.length;
      after = page.at(-1)?.id ?? null;
    }
    yield Buffer.from('],"reviewLogs":[');

    // Logi tylko żywych kart żywych notatek (te są w eksporcie), bez unieważnionych.
    let logs = 0;
    let afterLog: string | null = null;
    for (;;) {
      let q = this.db
        .selectFrom('review_logs as l')
        .innerJoin('cards as c', (j) =>
          j.onRef('c.user_id', '=', 'l.user_id').onRef('c.id', '=', 'l.card_id'),
        )
        .innerJoin('notes as n', (j) =>
          j.onRef('n.user_id', '=', 'c.user_id').onRef('n.id', '=', 'c.note_id'),
        )
        .select([
          'l.id',
          'l.card_id',
          'l.rating',
          isoUs('l.reviewed_at').as('reviewed_at'),
          isoUs('l.received_at').as('received_at'),
          'l.duration_ms',
          'l.mode',
          'l.affects_schedule',
          'l.state_before',
          isoUs('l.due_before').as('due_before'),
          'l.stability_before',
          'l.difficulty_before',
          'l.scheduled_days_before',
          'l.learning_steps_before',
          'l.reps_before',
          'l.lapses_before',
          sql<
            string | null
          >`CASE WHEN l.last_review_before IS NULL THEN NULL ELSE ${isoUs('l.last_review_before')} END`.as(
            'last_review_before',
          ),
          'l.buried_siblings',
          sql<
            string | null
          >`CASE WHEN l.buried_until_set IS NULL THEN NULL ELSE ${isoUs('l.buried_until_set')} END`.as(
            'buried_until_set',
          ),
        ])
        .where('l.user_id', '=', userId)
        .where('c.deleted_at', 'is', null)
        .where('n.deleted_at', 'is', null)
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom('review_voids as v')
                .select('v.log_id')
                .whereRef('v.user_id', '=', 'l.user_id')
                .whereRef('v.log_id', '=', 'l.id'),
            ),
          ),
        )
        .orderBy('l.id')
        .limit(this.page * 4);
      if (afterLog) q = q.where('l.id', '>', afterLog);
      const page = await q.execute();
      if (page.length === 0) break;
      const out = page.map((l) => ({
        id: l.id,
        cardId: l.card_id,
        rating: l.rating,
        reviewedAt: l.reviewed_at,
        receivedAt: l.received_at,
        durationMs: l.duration_ms,
        mode: l.mode,
        affectsSchedule: l.affects_schedule,
        stateBefore: l.state_before,
        dueBefore: l.due_before,
        stabilityBefore: l.stability_before,
        difficultyBefore: l.difficulty_before,
        scheduledDaysBefore: l.scheduled_days_before,
        learningStepsBefore: l.learning_steps_before,
        repsBefore: l.reps_before,
        lapsesBefore: l.lapses_before,
        lastReviewBefore: l.last_review_before,
        buriedSiblings: l.buried_siblings,
        buriedUntilSet: l.buried_until_set,
      }));
      yield Buffer.from(`${logs > 0 ? ',' : ''}${out.map(json).join(',')}`);
      logs += page.length;
      afterLog = page.at(-1)?.id ?? null;
    }
    yield Buffer.from(']}');
    Object.assign(report, { notes, cards, reviewLogs: logs });
  }

  // ---------------------------------------------------------------------------
  // Formaty tekstowe (notatki, opcjonalnie filtr kart)
  // ---------------------------------------------------------------------------

  private async *textChunks(
    userId: string,
    format: ExportFormat,
    filter: FilterIR | null,
    report: Record<string, number>,
  ): AsyncGenerator<Buffer> {
    const ctx = await this.filterContext(userId);
    const delimiter: Delimiter = format === 'csv' ? ',' : '\t';
    let notes = 0;
    let cards = 0;
    let extrasDropped = 0;

    if (format === 'csv' || format === 'tsv') {
      yield Buffer.from(
        formatRow(
          ['template', 'front', 'back', 'text', 'extra', 'tags', 'folder', 'external_id'],
          delimiter,
        ),
      );
    } else if (format === 'anki_text') {
      yield Buffer.from(
        '#separator:tab\n#html:false\n#guid column:1\n#notetype column:2\n#deck column:3\n#tags column:6\n',
      );
    }

    let currentFolder: string | null = null;
    let after: { path: string; id: string } | null = null;
    // Ścieżka folderu notatki ("A::B"; '' = korzeń) – klucz sortowania i keyset razem z id.
    const folderPath = sql<string>`coalesce((SELECT string_agg(f.name, '::' ORDER BY fc.depth DESC) FROM folder_closure fc JOIN folders f ON f.user_id = fc.user_id AND f.id = fc.ancestor_id WHERE fc.user_id = n.user_id AND fc.descendant_id = n.folder_id), '')`;
    for (;;) {
      const st = createCompileState(ctx);
      const cardWhere: RawBuilder<SqlBool> = filter?.where
        ? compileNode(filter.where, 'card', { kind: 'card', c: 'c', n: 'n' }, st, ctx)
        : sql<SqlBool>`TRUE`;
      let q = this.db
        .selectFrom('notes as n')
        .select([
          'n.id',
          'n.template',
          'n.fields',
          'n.external_id',
          folderPath.as('folder_path'),
          sql<
            string[]
          >`coalesce((SELECT array_agg(t.name ORDER BY lower(t.name)) FROM note_tags nt JOIN tags t ON t.user_id = nt.user_id AND t.id = nt.tag_id WHERE nt.user_id = n.user_id AND nt.note_id = n.id AND t.deleted_at IS NULL), '{}')`.as(
            'tags',
          ),
        ])
        .where('n.user_id', '=', userId)
        .where('n.deleted_at', 'is', null)
        .where(({ exists, selectFrom }) =>
          exists(
            selectFrom('cards as c')
              .select(sql`1`.as('one'))
              .whereRef('c.user_id', '=', 'n.user_id')
              .whereRef('c.note_id', '=', 'n.id')
              .where('c.deleted_at', 'is', null)
              .where(cardWhere),
          ),
        )
        .orderBy(folderPath)
        .orderBy('n.id')
        .limit(this.page);
      if (after)
        q = q.where(sql<SqlBool>`(${folderPath}, n.id) > (${after.path}::text, ${after.id}::uuid)`);
      const page = await q.execute();
      if (page.length === 0) break;

      let out = '';
      for (const n of page) {
        const template = n.template as NoteTemplate;
        const fields = n.fields as unknown as NoteFields & Record<string, string>;
        const externalId = n.external_id ?? `memora:${n.id}`;
        const tags = n.tags;
        cards += cardOrdinals(template, fields).length;
        if (format === 'csv' || format === 'tsv') {
          out += formatRow(
            [
              template,
              fields['front'] ?? '',
              fields['back'] ?? '',
              fields['text'] ?? '',
              fields['extra'] ?? '',
              tags.join(' '),
              n.folder_path,
              externalId,
            ],
            delimiter,
          );
        } else if (format === 'anki_text') {
          const notetype =
            template === 'cloze'
              ? 'Cloze'
              : template === 'basic_reverse'
                ? 'Basic (and reversed card)'
                : 'Basic';
          const f1 = template === 'cloze' ? (fields['text'] ?? '') : (fields['front'] ?? '');
          const f2 = template === 'cloze' ? (fields['extra'] ?? '') : (fields['back'] ?? '');
          // Anki nie jest arkuszem: bez neutralizacji formuł, tylko cudzysłowy przy separatorze/nowej linii.
          out +=
            [
              externalId,
              notetype,
              n.folder_path,
              f1,
              f2,
              tags.map((t) => t.replace(/\s+/g, '_')).join(' '),
            ]
              .map(ankiCell)
              .join('\t') + '\n';
        } else {
          if (n.folder_path !== currentFolder) {
            currentFolder = n.folder_path;
            out += `# ${currentFolder === '' ? 'Bez folderu' : currentFolder.replace(/::/g, ' / ')}\n\n`;
          }
          const tagText =
            tags.length > 0 ? ` ${tags.map((t) => `#${t.replace(/\s+/g, '_')}`).join(' ')}` : '';
          if (template === 'cloze') {
            if ((fields['extra'] ?? '').trim() !== '') extrasDropped++;
            out += `${fields['text'] ?? ''}${tagText}\n\n`;
          } else {
            const front = fields['front'] ?? '';
            const back = fields['back'] ?? '';
            const single =
              !/[\n]/.test(front + back) &&
              !front.includes('::') &&
              !back.includes('::') &&
              front.trim() !== '' &&
              back.trim() !== '';
            out += single
              ? `${front} ${template === 'basic_reverse' ? ':::' : '::'} ${back}${tagText}\n\n`
              : `${front}${tagText}\n${template === 'basic_reverse' ? '??' : '?'}\n${back}\n\n`;
          }
        }
      }
      yield Buffer.from(out);
      notes += page.length;
      const last = page.at(-1);
      if (!last || page.length < this.page) break;
      after = { path: last.folder_path, id: last.id };
    }
    Object.assign(report, { notes, cards, ...(format === 'markdown' ? { extrasDropped } : {}) });
  }

  private async filterContext(userId: string): Promise<FilterContext> {
    const u = await this.db
      .selectFrom('users')
      .select(['timezone', 'day_start_hour'])
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    return { userId, timezone: u.timezone, dayStartHour: u.day_start_hour, now: new Date() };
  }
}

function ankiCell(value: string): string {
  return /["\t\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
