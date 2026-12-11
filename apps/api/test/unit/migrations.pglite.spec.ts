import { describe, expect, it } from 'vitest';
import { loadMigrations } from '../support/migrations.js';
import { createEmptyPglite } from '../support/pglite.js';

// Smoke test: migracje przechodzą up → down → up na pustej bazie (PGlite, bez Dockera).
// Nie zastępuje testów na PostgreSQL 17 (pnpm test:db).
describe('migrations (PGlite smoke)', () => {
  it('apply up, roll back fully and apply again', async () => {
    const db = await createEmptyPglite();
    const migrations = loadMigrations();
    expect(migrations.length).toBeGreaterThan(0);

    for (const m of migrations) {
      await expect(db.exec(m.up), `up ${m.file}`).resolves.toBeDefined();
    }
    const tables = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    expect(tables.rows.map((r) => r.tablename)).toEqual([
      'auth_accounts',
      'auth_sessions',
      'auth_verifications',
      'cards',
      'export_jobs',
      'files',
      'folder_closure',
      'folders',
      'import_jobs',
      'note_tags',
      'notes',
      'resource_extracts',
      'resource_tags',
      'resources',
      'review_logs',
      'review_voids',
      'saved_filters',
      'tags',
      'user_settings',
      'users',
    ]);

    for (const m of [...migrations].reverse()) {
      await expect(db.exec(m.down), `down ${m.file}`).resolves.toBeDefined();
    }

    const leftovers = await db.query<{ n: number }>(
      `SELECT (SELECT count(*) FROM pg_tables WHERE schemaname = 'public')
            + (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
               WHERE n.nspname = 'public' AND p.proname LIKE ANY (ARRAY['trg\\_%', 'f\\_%'])) AS n`,
    );
    expect(leftovers.rows[0]?.n).toBe(0);

    for (const m of migrations) {
      await db.exec(m.up);
    }
    await db.close();
  }, 60_000);

  it('migration versions are unique and sequential', () => {
    const versions = loadMigrations().map((m) => Number(m.version));
    versions.forEach((v, i) => expect(v).toBe(i + 1));
  });
});
