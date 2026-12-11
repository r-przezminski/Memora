import { Kysely, PostgresDialect } from 'kysely';
import type pg from 'pg';
import type { DB } from './schema.js';

export type Database = Kysely<DB>;

/** Instancja Kysely na istniejącej puli pg (pulę tworzy i zamyka wywołujący). */
export function createDatabase(pool: pg.Pool): Database {
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}
