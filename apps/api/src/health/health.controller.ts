import { Controller, Get, Inject, Res, VERSION_NEUTRAL } from '@nestjs/common';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import { sql } from 'kysely';
import { Gauge } from 'prom-client';
import { z } from 'zod';
import type { Database } from '../db/database.js';
import { Endpoint } from '../http/endpoint.js';
import { DATABASE, REDIS } from '../infra/infra.module.js';
import { Metrics } from '../metrics/metrics.js';

// GET /api/health: sprawdza bazę i Redisa. 200 gdy wszystko działa, 503 gdy któryś element nie.

const CHECK_TIMEOUT_MS = 2000;

const checkSchema = z.enum(['ok', 'error']);
export const healthSchema = z
  .object({
    status: checkSchema,
    checks: z.object({ database: checkSchema, redis: checkSchema }),
  })
  .meta({ id: 'Health' });
type Health = z.infer<typeof healthSchema>;

async function within<T>(promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    metrics: Metrics,
  ) {
    // Stan zależności w metrykach (D-95), sprawdzany przy odczycie metryk.
    const check = () => this.checks();
    new Gauge({
      name: 'memora_dependency_up',
      help: 'Dependency reachable from the API (1) or not (0), checked on scrape',
      labelNames: ['dependency'] as const,
      registers: [metrics.registry],
      async collect() {
        const c = await check();
        for (const [dependency, state] of Object.entries(c))
          this.set({ dependency }, state === 'ok' ? 1 : 0);
      },
    });
  }

  private async checks(): Promise<{ database: 'ok' | 'error'; redis: 'ok' | 'error' }> {
    const [database, redis] = await Promise.all([
      within(sql`SELECT 1`.execute(this.db)).then(
        () => 'ok' as const,
        () => 'error' as const,
      ),
      within(this.pingRedis()).then(
        () => 'ok' as const,
        () => 'error' as const,
      ),
    ]);
    return { database, redis };
  }

  @Get()
  @Endpoint({
    summary: 'Liveness and dependency check',
    auth: false,
    rateLimit: false,
    response: healthSchema,
    errors: [503],
    tags: ['Health'],
  })
  async health(@Res({ passthrough: true }) res: Response): Promise<Health> {
    const { database, redis } = await this.checks();
    const status = database === 'ok' && redis === 'ok' ? 'ok' : 'error';
    if (status === 'error') res.status(503);
    return { status, checks: { database, redis } };
  }

  private async pingRedis(): Promise<void> {
    if (this.redis.status === 'wait') await this.redis.connect();
    await this.redis.ping();
  }
}
