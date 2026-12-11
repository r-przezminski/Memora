import { PGlite } from '@electric-sql/pglite';
import { btree_gin } from '@electric-sql/pglite/contrib/btree_gin';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { loadMigrations } from './migrations.js';

// PGlite = Postgres w WASM (inna wersja niż produkcyjna, jedno połączenie).
// Służy WYŁĄCZNIE do szybkiego smoke testu migracji bez Dockera. Wszystko, co dotyka
// semantyki SQL, testujemy na prawdziwym PostgreSQL 17 (pnpm test:db).
export async function createMigratedPglite(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pg_trgm, unaccent, btree_gin } });
  for (const m of loadMigrations()) {
    await db.exec(m.up);
  }
  return db;
}

export async function createEmptyPglite(): Promise<PGlite> {
  return PGlite.create({ extensions: { pg_trgm, unaccent, btree_gin } });
}
