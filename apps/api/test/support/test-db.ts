import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, inject } from 'vitest';
import { createMigratedPglite } from './pglite.js';

// Wspólny interfejs bazy dla testów schematu: te same testy działają na PostgreSQL 17
// (domyślnie, Testcontainers) i na PGlite (tylko podgląd, TEST_DB_BACKEND=pglite).

export interface TestDb {
  readonly backend: 'postgres' | 'pglite';
  query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<R[]>;
  /** Kolejne zapytania w jednej transakcji (na Postgresie na jednym połączeniu z puli). */
  transaction<T>(fn: (tx: Pick<TestDb, 'query'>) => Promise<T>): Promise<T>;
  /** Osobne połączenie (testy współbieżności); niedostępne na PGlite. */
  connect?(): Promise<pg.PoolClient>;
  /** Pula pg dla Kysely (kod aplikacji); niedostępna na PGlite. */
  readonly pool?: pg.Pool;
  /** Connection string bazy testowej (aplikacja e2e); niedostępny na PGlite. */
  readonly url?: string;
  close(): Promise<void>;
}

export async function openTestDb(): Promise<TestDb> {
  const info = inject('pgTemplate');
  if (info === null) {
    return openPglite();
  }

  const dbName = `t_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ ...info, database: 'postgres' });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${dbName} TEMPLATE ${info.templateDb}`);
  } finally {
    await admin.end();
  }

  const pool = new pg.Pool({ ...info, database: dbName, max: 10 });
  return {
    backend: 'postgres',
    async query<R>(sql: string, params: unknown[] = []): Promise<R[]> {
      const res = await pool.query(sql, params);
      return res.rows as R[];
    },
    async transaction<T>(fn: (tx: Pick<TestDb, 'query'>) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({
          async query<R>(sql: string, params: unknown[] = []): Promise<R[]> {
            return (await client.query(sql, params)).rows as R[];
          },
        });
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    connect: () => pool.connect(),
    pool,
    url: `postgres://${encodeURIComponent(info.user)}:${encodeURIComponent(info.password)}@${info.host}:${info.port}/${dbName}?sslmode=disable`,
    async close(): Promise<void> {
      await pool.end();
      const cleanup = new pg.Client({ ...info, database: 'postgres' });
      await cleanup.connect();
      await cleanup.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
      await cleanup.end();
    },
  };
}

async function openPglite(): Promise<TestDb> {
  const db = await createMigratedPglite();
  return {
    backend: 'pglite',
    async query<R>(sql: string, params: unknown[] = []): Promise<R[]> {
      return (await db.query<R>(sql, params)).rows;
    },
    async transaction<T>(fn: (tx: Pick<TestDb, 'query'>) => Promise<T>): Promise<T> {
      return db.transaction(async (tx) =>
        fn({
          async query<R>(sql: string, params: unknown[] = []): Promise<R[]> {
            return (await tx.query<R>(sql, params)).rows;
          },
        }),
      );
    },
    async close(): Promise<void> {
      await db.close();
    },
  };
}

// ---------------------------------------------------------------------------
// Pomocnicze
// ---------------------------------------------------------------------------

export const newId = (): string => randomUUID();

export async function createUser(
  db: Pick<TestDb, 'query'>,
  email = `${newId()}@example.test`,
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `INSERT INTO users (id, email, timezone) VALUES ($1, $2, 'Europe/Warsaw') RETURNING id`,
    [newId(), email],
  );
  if (!row) throw new Error('user insert returned no row');
  return row.id;
}

export async function createFolder(
  db: Pick<TestDb, 'query'>,
  userId: string,
  name: string,
  parentId: string | null = null,
): Promise<string> {
  const id = newId();
  await db.query(`INSERT INTO folders (user_id, id, parent_id, name) VALUES ($1, $2, $3, $4)`, [
    userId,
    id,
    parentId,
    name,
  ]);
  return id;
}

export async function createNote(
  db: Pick<TestDb, 'query'>,
  userId: string,
  opts: { folderId?: string | null; fields?: Record<string, string>; template?: string } = {},
): Promise<string> {
  const id = newId();
  await db.query(
    `INSERT INTO notes (user_id, id, folder_id, template, fields) VALUES ($1, $2, $3, $4, $5)`,
    [
      userId,
      id,
      opts.folderId ?? null,
      opts.template ?? 'basic',
      JSON.stringify(opts.fields ?? { front: 'Q', back: 'A' }),
    ],
  );
  return id;
}

export async function createCard(
  db: Pick<TestDb, 'query'>,
  userId: string,
  noteId: string,
  ord = 0,
): Promise<string> {
  const id = newId();
  await db.query(`INSERT INTO cards (user_id, id, note_id, ord) VALUES ($1, $2, $3, $4)`, [
    userId,
    id,
    noteId,
    ord,
  ]);
  return id;
}

interface PgLikeError {
  code?: string;
  constraint?: string;
  message?: string;
}

/** Oczekuje błędu Postgresa o danym SQLSTATE (i opcjonalnie nazwie ograniczenia). */
export async function expectPgError(
  promise: Promise<unknown>,
  expected: { code: string; constraint?: string },
): Promise<void> {
  let caught: PgLikeError | undefined;
  try {
    await promise;
  } catch (err) {
    caught = err as PgLikeError;
  }
  expect(
    caught,
    `expected SQLSTATE ${expected.code}${expected.constraint ? ` (${expected.constraint})` : ''}`,
  ).toBeDefined();
  expect(caught?.code, caught?.message).toBe(expected.code);
  if (expected.constraint !== undefined) {
    expect(caught?.constraint, caught?.message).toBe(expected.constraint);
  }
}

export const SQLSTATE = {
  uniqueViolation: '23505',
  foreignKeyViolation: '23503',
  checkViolation: '23514',
  notNullViolation: '23502',
} as const;
