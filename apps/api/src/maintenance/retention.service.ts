import { Inject, Injectable, Logger, Module, type OnModuleInit } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { ENV, type Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import { DATABASE } from '../infra/infra.module.js';
import { JobsService } from '../jobs/jobs.module.js';
import { Metrics } from '../metrics/metrics.js';
import { REDIS } from '../infra/infra.module.js';
import type { Redis } from 'ioredis';
import { Gauge } from 'prom-client';
import { StorageService } from '../storage/storage.service.js';

// Retencja i sprzątanie (D-92). Jedno przejście (codziennie w workerze, harmonogram BullMQ):
// 1. zakończone (i porzucone przed zatwierdzeniem) importy oraz zakończone eksporty starsze niż
//    RETENTION_TRANSFER_DAYS – wiersze zadań, potem ich pliki (krok 5);
// 2. miękko usunięte rekordy starsze niż RETENTION_DELETED_DAYS, od liści zależności: karty
//    (z historią powtórek, kaskada), notatki, zasoby (żywe notatki tracą źródło i kotwicę),
//    tagi, zapisane filtry, foldery (tylko bez dzieci i bez odwołań);
// 3. wygasłe sesje i tokeny weryfikacji;
// 4. pliki bez odwołań (zasób, import, eksport): usunięte dawno albo porzucone dłużej niż
//    UPLOAD_GRACE (rezerwacje bez zasobu, pliki zadań usuniętych w kroku 1) – najpierw wiersz,
//    potem obiekt w S3;
// 5. obiekty S3 bez wiersza `files` (także pod prefiksem konta, którego już nie ma, np. upload
//    presigned POST-em po usunięciu konta) starsze niż UPLOAD_GRACE.
// Każdy krok działa partiami i da się powtórzyć; przerwane przejście dokończy następne. Karencja
// UPLOAD_GRACE (24 h, dłużej niż najdłuższy presigned URL) chroni pliki w trakcie wgrywania
// i zapisu eksportu (obiekt powstaje przed wierszem).

const UPLOAD_GRACE_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 1000;
/** Klucze, którymi zarządza aplikacja: <uuid użytkownika>/<kategoria>/<nazwa>. Inne zostają. */
const MANAGED_KEY =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(files|imports|exports)\/[^/]+$/;

export interface RetentionReport {
  importJobs: number;
  exportJobs: number;
  cards: number;
  notes: number;
  resources: number;
  tags: number;
  savedFilters: number;
  folders: number;
  sessions: number;
  verifications: number;
  files: number;
  orphanObjects: number;
}

@Injectable()
export class RetentionService implements OnModuleInit {
  private readonly logger = new Logger('Retention');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly jobs: JobsService,
    private readonly storage: StorageService,
    private readonly metrics: Metrics,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  private get lastSuccessKey(): string {
    return `${this.env.RATE_LIMIT_PREFIX}:retention:last-success`;
  }

  /**
   * Czas ostatniej udanej retencji w metrykach: znacznik w Redisie (przeżywa restart workera,
   * więc alert „retencja nie działa” nie budzi się po każdym wdrożeniu), odczyt przy zbieraniu.
   */
  private registerLastSuccessGauge(): void {
    const read = async () => Number((await this.redis.get(this.lastSuccessKey)) ?? 0);
    new Gauge({
      name: 'memora_retention_last_success_timestamp_seconds',
      help: 'Unix time of the last finished retention pass (0 = never)',
      registers: [this.metrics.registry],
      async collect() {
        this.set(await read());
      },
    });
  }

  onModuleInit(): void {
    this.jobs.register('maintenance', async () => {
      await this.run();
    });
    // Harmonogram zgłasza tylko proces z workerami. Bez czekania: niedostępny Redis nie może
    // blokować startu (polecenie czeka w kolejce ioredis i wykona się po połączeniu).
    if (this.env.RUN_WORKERS) this.registerLastSuccessGauge();
    if (this.env.RUN_WORKERS)
      void this.jobs
        .schedule('maintenance', 'retention', this.env.RETENTION_CRON)
        .catch((err: unknown) => this.logger.error({ err }, 'Could not schedule retention'));
  }

  /** Jedno przejście sprzątania; `now` pozwala testom „przesunąć zegar”. */
  async run(options: { now?: Date } = {}): Promise<RetentionReport> {
    const now = options.now ?? new Date();
    const deletedBefore = new Date(now.getTime() - this.env.RETENTION_DELETED_DAYS * DAY_MS);
    const transferBefore = new Date(now.getTime() - this.env.RETENTION_TRANSFER_DAYS * DAY_MS);
    const graceBefore = new Date(now.getTime() - UPLOAD_GRACE_MS);

    const report: RetentionReport = {
      importJobs: await this.batched(
        sql`DELETE FROM import_jobs WHERE (user_id, id) IN (
              SELECT user_id, id FROM import_jobs
               WHERE (status IN ('done', 'failed', 'cancelled') AND finished_at < ${transferBefore})
                  OR (status IN ('uploaded', 'preview_ready') AND updated_at < ${transferBefore})
               LIMIT ${BATCH})`,
      ),
      exportJobs: await this.batched(
        sql`DELETE FROM export_jobs WHERE (user_id, id) IN (
              SELECT user_id, id FROM export_jobs
               WHERE status IN ('done', 'failed') AND finished_at < ${transferBefore}
               LIMIT ${BATCH})`,
      ),
      // Historia powtórek (review_logs, review_voids) znika kaskadą razem z kartą.
      cards: await this.batched(this.softDeleted('cards', deletedBefore)),
      notes: await this.batched(this.softDeleted('notes', deletedBefore)),
      // Żywe notatki wskazujące zasób tracą źródło (ON DELETE SET NULL) i kotwicę (wyzwalacz z 005).
      resources: await this.batched(this.softDeleted('resources', deletedBefore)),
      tags: await this.batched(this.softDeleted('tags', deletedBefore)),
      savedFilters: await this.batched(this.softDeleted('saved_filters', deletedBefore)),
      folders: await this.batched(
        sql`DELETE FROM folders WHERE (user_id, id) IN (
              SELECT x.user_id, x.id FROM folders x
               WHERE x.deleted_at < ${deletedBefore}
                 AND NOT EXISTS (SELECT 1 FROM folders c
                                  WHERE c.user_id = x.user_id AND c.parent_id = x.id)
                 AND NOT EXISTS (SELECT 1 FROM notes n
                                  WHERE n.user_id = x.user_id AND n.folder_id = x.id)
                 AND NOT EXISTS (SELECT 1 FROM resources r
                                  WHERE r.user_id = x.user_id AND r.folder_id = x.id)
               LIMIT ${BATCH})`,
        // Kolejne poziomy drzewa: rodzic staje się liściem po usunięciu dzieci.
        true,
      ),
      sessions: await this.batched(
        sql`DELETE FROM auth_sessions WHERE id IN (
              SELECT id FROM auth_sessions WHERE expires_at < ${now} LIMIT ${BATCH})`,
      ),
      verifications: await this.batched(
        sql`DELETE FROM auth_verifications WHERE id IN (
              SELECT id FROM auth_verifications WHERE expires_at < ${now} LIMIT ${BATCH})`,
      ),
      files: await this.purgeFiles(deletedBefore, graceBefore),
      orphanObjects: await this.purgeOrphanObjects(graceBefore),
    };
    for (const [kind, n] of Object.entries(report)) this.metrics.retentionDeleted.inc({ kind }, n);
    await this.redis.set(this.lastSuccessKey, String(Math.floor(Date.now() / 1000)));
    this.logger.log({ report }, 'Retention pass finished');
    return report;
  }

  private softDeleted(
    table: 'cards' | 'notes' | 'resources' | 'tags' | 'saved_filters',
    before: Date,
  ): RawBuilder<unknown> {
    const t = sql.table(table);
    return sql`DELETE FROM ${t} WHERE (user_id, id) IN (
                 SELECT user_id, id FROM ${t} WHERE deleted_at < ${before} LIMIT ${BATCH})`;
  }

  /**
   * Powtarza DELETE partiami aż do wyczerpania; zwraca liczbę usuniętych wierszy. `untilEmpty`
   * powtarza także niepełne partie (foldery: każda partia może odsłonić nowe liście).
   */
  private async batched(query: RawBuilder<unknown>, untilEmpty = false): Promise<number> {
    let total = 0;
    for (;;) {
      const res = await query.execute(this.db);
      const n = Number(res.numAffectedRows ?? 0n);
      total += n;
      if (n === 0 || (!untilEmpty && n < BATCH)) return total;
    }
  }

  /** Pliki bez odwołań: wiersz usuwany pierwszy, obiekt po nim (resztki zbierze krok S3). */
  private async purgeFiles(deletedBefore: Date, graceBefore: Date): Promise<number> {
    let total = 0;
    for (;;) {
      const rows = (
        await sql<{ storage_key: string }>`
          DELETE FROM files WHERE (user_id, id) IN (
            SELECT x.user_id, x.id FROM files x
             WHERE (x.deleted_at < ${deletedBefore} OR x.created_at < ${graceBefore})
               AND NOT EXISTS (SELECT 1 FROM resources r
                                WHERE r.user_id = x.user_id AND r.file_id = x.id)
               AND NOT EXISTS (SELECT 1 FROM import_jobs j
                                WHERE j.user_id = x.user_id AND j.file_id = x.id)
               AND NOT EXISTS (SELECT 1 FROM export_jobs e
                                WHERE e.user_id = x.user_id AND e.file_id = x.id)
             LIMIT ${BATCH})
          RETURNING storage_key`.execute(this.db)
      ).rows;
      await this.storage.removeKeys(rows.map((r) => r.storage_key));
      total += rows.length;
      if (rows.length < BATCH) return total;
    }
  }

  /** Obiekty starsze niż karencja bez wiersza `files` (w tym konta, których już nie ma). */
  private async purgeOrphanObjects(graceBefore: Date): Promise<number> {
    let total = 0;
    for await (const page of this.storage.pages('')) {
      const candidates = page.flatMap((o) => {
        const m = MANAGED_KEY.exec(o.key);
        return m?.[1] && o.lastModified < graceBefore ? [{ userId: m[1], key: o.key }] : [];
      });
      if (candidates.length === 0) continue;
      const known = new Set(
        (
          await sql<{ storage_key: string }>`
            SELECT f.storage_key FROM files f
              JOIN unnest(${candidates.map((c) => c.userId)}::uuid[],
                          ${candidates.map((c) => c.key)}::text[]) AS k(user_id, key)
                ON f.user_id = k.user_id AND f.storage_key = k.key`.execute(this.db)
        ).rows.map((r) => r.storage_key),
      );
      const orphans = candidates.filter((c) => !known.has(c.key)).map((c) => c.key);
      await this.storage.removeKeys(orphans);
      total += orphans.length;
    }
    return total;
  }
}

@Module({ providers: [RetentionService], exports: [RetentionService] })
export class MaintenanceModule {}
