import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import pg from 'pg';
import { ENV, type Env } from '../config/env.js';
import { createDatabase, type Database } from '../db/database.js';
import { watchRedisErrors } from './redis-errors.js';

// Infrastruktura współdzielona przez moduły: pula Postgresa + Kysely, klient Redisa.
// Połączenia są leniwe (pg łączy przy pierwszym zapytaniu, ioredis z lazyConnect), dzięki czemu
// aplikację da się zbudować bez bazy, np. do wygenerowania openapi.json.

export const PG_POOL = Symbol('PG_POOL');
export const DATABASE = Symbol('DATABASE');
/** Rola właściciela, bez RLS (D-96): tylko Better Auth, retencja i usuwanie konta. */
export const SYSTEM_DATABASE = Symbol('SYSTEM_DATABASE');
export const REDIS = Symbol('REDIS');

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ENV],
      useFactory: (env: Env) =>
        new pg.Pool({ connectionString: env.DATABASE_URL, max: env.DATABASE_POOL_MAX }),
    },
    {
      provide: DATABASE,
      inject: [PG_POOL],
      useFactory: (pool: pg.Pool): Database => createDatabase(pool),
    },
    {
      provide: SYSTEM_DATABASE,
      inject: [PG_POOL],
      useFactory: (pool: pg.Pool): Database => createDatabase(pool, 'system'),
    },
    {
      provide: REDIS,
      inject: [ENV],
      useFactory: (env: Env) =>
        watchRedisErrors(
          new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 2 }),
          'app',
        ),
    },
  ],
  exports: [PG_POOL, DATABASE, SYSTEM_DATABASE, REDIS],
})
export class InfraModule implements OnApplicationShutdown {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    // Kysely.destroy() zamknąłby tę samą pulę; zamykamy ją raz, tutaj.
    await this.pool.end();
    if (this.redis.status !== 'end') this.redis.disconnect();
  }
}
