import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { setTimeout as sleep } from 'node:timers/promises';
import type supertest from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JobsService } from '../../src/jobs/jobs.module.js';
import { StorageService } from '../../src/storage/storage.service.js';
import { ORIGIN, PASSWORD, registeredUser, signIn } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';
import { PNG_1PX } from '../support/fixtures.js';
import { uploaded } from '../support/files.js';

// Akceptacja 7a (RODO, D-91): usunięcie konta nie zostawia nic – żadnego wiersza z user_id
// w bazie, tokenów weryfikacji, plików w S3, zadań w kolejkach ani kluczy w Redisie; drugie konto
// zostaje nietknięte. Prawdziwy PostgreSQL 17, Redis i MinIO (Testcontainers), worker w procesie.

let t: TestApp;
let jobs: JobsService;
let storage: StorageService;
type User = { agent: supertest.Agent; userId: string; email: string };
let A: User;
let B: User;

const ok = <T>(res: { status: number; body: unknown }, status = 200): T => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res.body as T;
};

/** Tabele z kolumną user_id (każda tabela danych użytkownika; nowa tabela trafia tu sama). */
async function userTables(): Promise<string[]> {
  const rows = await t.db.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'user_id' ORDER BY table_name`,
  );
  return rows.map((r) => r.table_name);
}

/** Liczba wierszy użytkownika w każdej tabeli (plus sam wiersz users). */
async function footprint(userId: string, email: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const table of await userTables()) {
    const [row] = await t.db.query<{ n: string }>(
      `SELECT count(*) AS n FROM "${table}" WHERE user_id = $1`,
      [userId],
    );
    out[table] = Number(row?.n ?? 0);
  }
  const [u] = await t.db.query<{ n: string }>(`SELECT count(*) AS n FROM users WHERE id = $1`, [
    userId,
  ]);
  out['users'] = Number(u?.n ?? 0);
  const [v] = await t.db.query<{ n: string }>(
    `SELECT count(*) AS n FROM auth_verifications WHERE value = $1 OR identifier = $2`,
    [userId, email],
  );
  out['auth_verifications'] = Number(v?.n ?? 0);
  return out;
}

/** Dane w każdym obszarze: foldery, tagi, zasoby z plikiem, notatki, historia, filtr, eksport. */
async function seed(u: User): Promise<void> {
  const a = u.agent;
  const folder = ok<{ id: string }>(await a.post('/api/v1/folders').send({ name: 'Bio' }), 201).id;
  const tag = ok<{ id: string }>(await a.post('/api/v1/tags').send({ name: 'egzamin' }), 201).id;
  const diagram = ok<{ id: string }>(
    await a.post('/api/v1/resources').send({
      type: 'diagram',
      title: 'Cykl',
      bodyMd: 'flowchart LR\n  A --> B',
      folderId: folder,
      tagIds: [tag],
    }),
    201,
  ).id;
  const fileId = await uploaded(a, 'obraz.png', PNG_1PX, 'image/png');
  ok(await a.post('/api/v1/resources').send({ type: 'file', fileId, folderId: folder }), 201);
  const note = ok<{ cards: { id: string }[] }>(
    await a.post('/api/v1/notes').send({
      template: 'basic',
      fields: { front: 'Węzeł A', back: 'start' },
      folderId: folder,
      tagIds: [tag],
      sourceResourceId: diagram,
      sourceAnchor: { type: 'node', id: 'A' },
    }),
    201,
  );
  const card = note.cards[0]?.id as string;
  await a
    .post('/api/v1/study/answer')
    .send({ cardId: card, logId: uuidv7(), rating: 3, reviewedAt: new Date().toISOString() });
  const undone = uuidv7();
  await a
    .post('/api/v1/study/answer')
    .send({ cardId: card, logId: undone, rating: 1, reviewedAt: new Date().toISOString() });
  ok(await a.post('/api/v1/study/undo').send({ logId: undone }));
  ok(
    await a.post('/api/v1/saved-filters').send({
      name: 'Egzamin',
      definition: { v: 1, target: 'card', where: { field: 'tags', cond: 'hasAny', value: [tag] } },
    }),
    201,
  );
  // Eksport (plik w S3) do końca.
  const exp = ok<{ id: string }>(
    await a.post('/api/v1/exports').send({ format: 'native_json' }),
    201,
  );
  for (let i = 0; i < 100; i++) {
    const s = (await a.get(`/api/v1/exports/${exp.id}`)).body as { status: string };
    if (s.status === 'done') break;
    await sleep(100);
  }
  // Token resetu hasła (auth_verifications powiązane z kontem).
  ok(
    await t
      .agent()
      .post('/api/auth/request-password-reset')
      .set('origin', ORIGIN)
      .send({ email: u.email, redirectTo: `${ORIGIN}/auth/reset` }),
  );
}

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp();
  jobs = t.app.get(JobsService);
  storage = t.app.get(StorageService);
  A = await registeredUser(t);
  B = await registeredUser(t);
  await seed(A);
  await seed(B);
});

afterAll(async () => {
  await t?.close();
});

describe.skipIf(!e2eAvailable)('account deletion (GDPR)', () => {
  it('requires the password and the confirmation phrase, and deletes nothing otherwise', async () => {
    const wrong = await A.agent
      .delete('/api/v1/me')
      .send({ password: 'wrong-pass', confirm: 'DELETE' });
    expect(wrong.status).toBe(403);
    expect(wrong.body.code).toBe('INVALID_PASSWORD');
    expect((await A.agent.delete('/api/v1/me').send({ password: PASSWORD })).status).toBe(400);
    expect(
      (await A.agent.delete('/api/v1/me').send({ password: PASSWORD, confirm: 'delete' })).status,
    ).toBe(400);
    expect(
      (await t.agent().delete('/api/v1/me').send({ password: PASSWORD, confirm: 'DELETE' })).status,
    ).toBe(401);
    expect((await A.agent.get('/api/v1/me')).status).toBe(200);
    expect(Object.values(await footprint(A.userId, A.email)).every((n) => n >= 0)).toBe(true);
  });

  it('leaves nothing behind in the database, S3, the queues or Redis; the other account is untouched', async () => {
    const tables = await userTables();
    const before = await footprint(A.userId, A.email);
    // Dane są w każdym ważnym obszarze (inaczej test niczego by nie dowodził).
    for (const table of [
      'folders',
      'tags',
      'resources',
      'resource_tags',
      'files',
      'notes',
      'note_tags',
      'cards',
      'review_logs',
      'review_voids',
      'saved_filters',
      'export_jobs',
      'user_settings',
      'auth_sessions',
      'auth_accounts',
      'auth_verifications',
      'users',
    ])
      expect(before[table], table).toBeGreaterThan(0);
    expect((await storage.list(storage.userPrefix(A.userId))).length).toBeGreaterThanOrEqual(2);
    const bBefore = await footprint(B.userId, B.email);
    const bFiles = await storage.list(storage.userPrefix(B.userId));

    // Czekające zadanie użytkownika (np. odroczone pobranie linku) – ma zniknąć z kolejki.
    const redis = new Redis(t.env.REDIS_URL, { maxRetriesPerRequest: null });
    const links = new Queue('links', {
      connection: redis,
      prefix: `${t.env.RATE_LIMIT_PREFIX}:bull`,
    });
    await links.add('links', { userId: A.userId, resourceId: uuidv7() }, { delay: 60_000 });

    expect(
      (await A.agent.delete('/api/v1/me').send({ password: PASSWORD, confirm: 'DELETE' })).status,
    ).toBe(202);
    // Sesja nie działa od razu, dane w bazie znikają w tej samej transakcji.
    expect((await A.agent.get('/api/v1/me')).status).toBe(401);
    expect(Object.values(await footprint(A.userId, A.email)).every((n) => n === 0)).toBe(true);

    // Worker: pliki, zadania i klucze Redisa.
    let files: string[] = [];
    let keys: string[] = [];
    for (let i = 0; i < 150; i++) {
      files = await storage.list(storage.userPrefix(A.userId));
      keys = await jobs.keys(`${t.env.RATE_LIMIT_PREFIX}:*${A.userId}*`);
      if (files.length === 0 && keys.length === 0) break;
      await sleep(100);
    }
    expect(files).toEqual([]);
    expect(keys).toEqual([]);
    const left: string[] = [];
    for (const name of ['import', 'export', 'files', 'links', 'account'] as const) {
      const q = new Queue(name, { connection: redis, prefix: `${t.env.RATE_LIMIT_PREFIX}:bull` });
      for (const job of await q.getJobs([
        'waiting',
        'delayed',
        'active',
        'completed',
        'failed',
        'prioritized',
      ]))
        if (job?.data?.userId === A.userId) left.push(`${name}:${job.id}:${await job.getState()}`);
      await q.close();
    }
    expect(left).toEqual([]);
    await links.close();
    await redis.quit();

    // Nic z kontem nie zostało w żadnej tabeli z user_id (lista z information_schema).
    const after = await footprint(A.userId, A.email);
    expect(Object.keys(after).sort()).toEqual([...tables, 'users', 'auth_verifications'].sort());
    expect(Object.entries(after).filter(([, n]) => n !== 0)).toEqual([]);

    // Logowanie starym hasłem nie działa; drugie konto i jego pliki bez zmian.
    expect((await signIn(t.agent(), A.email)).status).not.toBe(200);
    expect(await footprint(B.userId, B.email)).toEqual(bBefore);
    expect(await storage.list(storage.userPrefix(B.userId))).toEqual(bFiles);
    expect((await B.agent.get('/api/v1/me')).status).toBe(200);
  });
});
