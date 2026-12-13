import { Kysely, PostgresDialect } from 'kysely';
import type pg from 'pg';
import { dbUser } from './context.js';
import type { DB } from './schema.js';

export type Database = Kysely<DB>;

/** Rola aplikacji z migracji 012 (bez BYPASSRLS). */
export const APP_ROLE = 'memora_app';

/**
 * Jedno zapytanie przy każdym pobraniu połączenia z puli (połączenia są współdzielone, więc
 * ustawiamy oba parametry zawsze): rola i bieżący użytkownik na poziomie sesji.
 */
const SETUP = `SELECT set_config('role', $1, false), set_config('app.user_id', $2, false)`;

/**
 * Instancja Kysely na istniejącej puli pg (pulę tworzy i zamyka wywołujący).
 * - `context` (domyślnie): w żądaniu albo zadaniu rola memora_app z app.user_id z kontekstu
 *   (pusty = żadnych wierszy); poza nimi rola właściciela;
 * - `system`: zawsze rola właściciela (Better Auth, retencja, usuwanie konta).
 */
export function createDatabase(pool: pg.Pool, mode: 'context' | 'system' = 'context'): Database {
  const scoped = {
    async connect() {
      const client = await pool.connect();
      const store = mode === 'context' ? dbUser.getStore() : undefined;
      try {
        await client.query(SETUP, store ? [APP_ROLE, store.userId ?? ''] : ['none', '']);
      } catch (err) {
        client.release(err as Error);
        throw err;
      }
      return client;
    },
    options: pool.options,
    end: () => Promise.resolve(),
  };
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool: scoped }) });
}
