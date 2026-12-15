import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { DelayedError, type Job, Queue, Worker } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { Gauge } from 'prom-client';
import { ENV, type Env } from '../config/env.js';
import { runAsUser } from '../db/context.js';
import { watchRedisErrors } from '../infra/redis-errors.js';
import { Metrics } from '../metrics/metrics.js';

// Kolejki zadań (BullMQ, D-64). Osobna kolejka na typ zadania (import, export). Każde zadanie
// niesie userId; procesor dostaje wyłączność per użytkownik (blokada w Redisie), więc jeden
// użytkownik ma najwyżej jedno aktywne zadanie danego typu, a pozostali użytkownicy nie czekają
// (współbieżność workera > 1). Zadanie, którego użytkownik jest zajęty, wraca do kolejki z
// opóźnieniem (DelayedError), nie blokując slotu workera.
//
// Proces API tylko dodaje zadania. Workery startują wyłącznie przy RUN_WORKERS=true
// (proces dist/worker.js; testy e2e uruchamiają je w tym samym procesie).

export const QUEUE_NAMES = [
  'import',
  'export',
  'files',
  'links',
  'account',
  'maintenance',
] as const;
export type QueueName = (typeof QUEUE_NAMES)[number];

export interface UserJobData {
  readonly userId: string;
}

/**
 * „Użytkownik” zadań systemowych (retencja, D-92): ta sama blokada wyłączności działa wtedy jak
 * globalna (najwyżej jedno takie zadanie naraz w całym klastrze). Nie jest UUID, więc nie koliduje
 * z żadnym kontem.
 */
export const SYSTEM_SUBJECT = 'system';

export type JobHandler<T extends UserJobData> = (data: T, job: Job<T>) => Promise<void>;

const LOCK_TTL_MS = 60_000;
const BUSY_RETRY_MS = 1_000;

// Zwolnienie blokady tylko przez jej właściciela (porównanie tokenu).
const RELEASE = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end`;
const EXTEND = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) else return 0 end`;

@Injectable()
export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Jobs');
  private readonly connection: Redis;
  private readonly queues = new Map<QueueName, Queue>();
  private readonly handlers = new Map<QueueName, JobHandler<UserJobData>>();
  private readonly workers: Worker[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly metrics: Metrics,
  ) {
    // BullMQ wymaga maxRetriesPerRequest: null dla połączeń blokujących (workery).
    this.connection = watchRedisErrors(
      new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true }),
      'jobs',
    );
  }

  /**
   * Stany kolejek w metrykach (D-95), zbierane przy odczycie metryk; tylko w procesie z workerami
   * (API i worker nie raportują tych samych liczb podwójnie).
   */
  private registerQueueGauge(): void {
    const counts = (name: QueueName) =>
      this.queue(name).getJobCounts('waiting', 'active', 'delayed', 'failed', 'prioritized');
    new Gauge({
      name: 'memora_queue_jobs',
      help: 'Jobs in each queue by state (collected by workers on scrape)',
      labelNames: ['queue', 'state'] as const,
      registers: [this.metrics.registry],
      async collect() {
        for (const name of QUEUE_NAMES)
          for (const [state, n] of Object.entries(await counts(name)))
            this.set({ queue: name, state }, n);
      },
    });
  }

  private queue(name: QueueName): Queue {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, {
        connection: this.connection,
        prefix: `${this.env.RATE_LIMIT_PREFIX}:bull`,
      });
      this.queues.set(name, q);
    }
    return q;
  }

  /** Rejestracja procesora (moduły domenowe w onModuleInit). */
  register<T extends UserJobData>(name: QueueName, handler: JobHandler<T>): void {
    this.handlers.set(name, handler as JobHandler<UserJobData>);
  }

  /** Dodaje zadanie; jobId (np. id rekordu zadania) chroni przed podwójnym dodaniem. Bez ":" (BullMQ). */
  async enqueue<T extends UserJobData>(
    name: QueueName,
    jobId: string,
    data: T,
    options: { removeOnComplete?: boolean } = {},
  ): Promise<void> {
    await this.queue(name).add(name, data, {
      jobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      // Zadania kont usuwanych (RODO) nie zostawiają śladu po wykonaniu.
      removeOnComplete: options.removeOnComplete ? true : 1000,
      removeOnFail: 5000,
    });
  }

  /**
   * Zadania użytkownika we wszystkich kolejkach (RODO, D-91): usuwa czekające, opóźnione, oczekujące na podzadania,
   * zakończone i nieudane; zwraca liczbę aktywnych (tych nie da się usunąć – trwają w workerze).
   * `except` pomija zadanie wywołującego (sprzątanie konta samo jest zadaniem).
   */
  async purgeUserJobs(
    userId: string,
    except?: string,
  ): Promise<{ removed: number; active: number }> {
    let removed = 0;
    let active = 0;
    for (const name of QUEUE_NAMES) {
      const q = this.queue(name);
      for (const job of await q.getJobs(['active'])) {
        if (job?.data?.userId === userId && job.id !== except) active++;
      }
      const states = [
        'waiting',
        'delayed',
        'prioritized',
        'waiting-children',
        'completed',
        'failed',
      ] as const;
      for (const job of await q.getJobs([...states])) {
        if (job?.data?.userId !== userId || job.id === except) continue;
        await job.remove().catch(() => undefined);
        removed++;
      }
    }
    return { removed, active };
  }

  /** Klucze Redisa z identyfikatorem użytkownika (blokady zadań, liczniki limitów). */
  async deleteUserKeys(userId: string): Promise<number> {
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('invalid user id');
    let deleted = 0;
    let cursor = '0';
    do {
      const [next, keys] = await this.connection.scan(
        cursor,
        'MATCH',
        `${this.env.RATE_LIMIT_PREFIX}:*${userId}*`,
        'COUNT',
        500,
      );
      cursor = next;
      if (keys.length) deleted += await this.connection.del(...keys);
    } while (cursor !== '0');
    return deleted;
  }

  /** Klucze Redisa pasujące do wzorca (testy braku pozostałości). */
  async keys(pattern: string): Promise<string[]> {
    const found: string[] = [];
    let cursor = '0';
    do {
      const [next, keys] = await this.connection.scan(cursor, 'MATCH', pattern, 'COUNT', 500);
      cursor = next;
      found.push(...keys);
    } while (cursor !== '0');
    return found;
  }

  /**
   * Zadanie cykliczne (harmonogram BullMQ, cron w UTC). Idempotentne: ten sam schedulerId
   * aktualizuje istniejący harmonogram, więc każdy proces workera może go zgłosić przy starcie.
   * Pusty wzorzec usuwa harmonogram.
   */
  async schedule(name: QueueName, schedulerId: string, pattern: string): Promise<void> {
    const q = this.queue(name);
    if (!pattern) {
      await q.removeJobScheduler(schedulerId);
      return;
    }
    await q.upsertJobScheduler(
      schedulerId,
      { pattern, tz: 'UTC' },
      {
        name,
        data: { userId: SYSTEM_SUBJECT },
        opts: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 60_000 },
          removeOnComplete: 30,
          removeOnFail: 100,
        },
      },
    );
  }

  /** Harmonogramy kolejki (testy, diagnostyka). */
  async schedulers(name: QueueName): Promise<{ id: string; pattern?: string | null }[]> {
    const list = await this.queue(name).getJobSchedulers();
    return list.map((s) => ({ id: s.key, pattern: s.pattern ?? null }));
  }

  onApplicationBootstrap(): void {
    if (!this.env.RUN_WORKERS) return;
    this.registerQueueGauge();
    for (const [name, handler] of this.handlers) {
      const worker = new Worker<UserJobData>(
        name,
        (job, token) => this.runExclusive(name, handler, job, token),
        {
          connection: this.connection,
          prefix: `${this.env.RATE_LIMIT_PREFIX}:bull`,
          concurrency: this.env.QUEUE_CONCURRENCY,
        },
      );
      worker.on('failed', (job, err) =>
        this.logger.warn({ err, queue: name, jobId: job?.id }, 'Job failed'),
      );
      this.workers.push(worker);
    }
    this.logger.log(`Workers started: ${[...this.handlers.keys()].join(', ') || 'none'}`);
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.close()));
    await Promise.all([...this.queues.values()].map((q) => q.close()));
    if (this.connection.status !== 'end' && this.connection.status !== 'wait')
      await this.connection.quit().catch(() => undefined);
  }

  private async runExclusive(
    name: QueueName,
    handler: JobHandler<UserJobData>,
    job: Job<UserJobData>,
    token?: string,
  ): Promise<void> {
    const key = `${this.env.RATE_LIMIT_PREFIX}:lock:${name}:${job.data.userId}`;
    const owner = randomUUID();
    const acquired = await this.connection.set(key, owner, 'PX', LOCK_TTL_MS, 'NX');
    if (acquired !== 'OK') {
      // Użytkownik ma już aktywne zadanie tego typu: wróć do kolejki później, nie zajmuj slotu.
      await job.moveToDelayed(Date.now() + BUSY_RETRY_MS, token);
      throw new DelayedError();
    }
    const renew = setInterval(() => {
      void this.connection.eval(EXTEND, 1, key, owner, String(LOCK_TTL_MS)).catch(() => undefined);
    }, LOCK_TTL_MS / 3);
    const end = this.metrics.jobDuration.startTimer({ queue: name });
    try {
      // RLS (D-96): zadanie widzi tylko dane swojego użytkownika; zadania systemowe bez użytkownika.
      const userId = job.data.userId === SYSTEM_SUBJECT ? null : job.data.userId;
      await runAsUser(userId, () => handler(job.data, job));
      end();
      this.metrics.jobs.inc({ queue: name, result: 'completed' });
    } catch (err) {
      if (err instanceof DelayedError) this.metrics.jobs.inc({ queue: name, result: 'delayed' });
      else {
        end();
        this.metrics.jobs.inc({ queue: name, result: 'failed' });
      }
      throw err;
    } finally {
      clearInterval(renew);
      await this.connection.eval(RELEASE, 1, key, owner).catch(() => undefined);
    }
  }
}

@Global()
@Module({ providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
