import { v7 as uuidv7 } from 'uuid';
import { afterAll, describe, expect, it } from 'vitest';
import { ORIGIN, PASSWORD, registeredUser, signIn } from '../support/auth.js';
import { JobsService } from '../../src/jobs/jobs.module.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 1e: rate limiting w Redisie i limity liczby rekordów, na prawdziwej aplikacji.

const apps: TestApp[] = [];
const app = async (env: Record<string, string>): Promise<TestApp> => {
  const t = await createTestApp({ env });
  apps.push(t);
  return t;
};

afterAll(async () => {
  await Promise.all(apps.map((t) => t.close()));
});

type Res = { status: number; headers: Record<string, string>; body: { code?: string } };
const expectRateLimited = (res: Res) => {
  expect(res.status).toBe(429);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.body.code).toBe('RATE_LIMITED');
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  expect(res.headers['ratelimit-remaining']).toBe('0');
};

describe.skipIf(!e2eAvailable)('rate limiting', () => {
  it('auth routes: limited per IP; X-Forwarded-For is not trusted by default', async () => {
    const t = await app({ RATE_LIMIT_AUTH: '3' });
    const { email } = await registeredUser(t); // 2 żądania POST: rejestracja + logowanie
    const third = await signIn(t.agent(), email);
    expect(third.status).toBe(200);
    expect(third.headers['ratelimit-limit']).toBe('3');
    expectRateLimited(await signIn(t.agent(), email));
    // podrobiony nagłówek proxy nie omija limitu
    expectRateLimited(
      await t
        .agent()
        .post('/api/auth/sign-in/email')
        .set('origin', ORIGIN)
        .set('x-forwarded-for', '203.0.113.7')
        .send({ email, password: PASSWORD }),
    );
    // GET (sesja) nie jest limitowany limitem auth
    expect((await t.agent().get('/api/auth/get-session')).status).toBe(200);
  });

  it('auth routes with an e-mail: limited per account across IPs; key without the address', async () => {
    const t = await app({ RATE_LIMIT_ACCOUNT: '3', TRUST_PROXY: 'true' });
    const { email } = await registeredUser(t); // rejestracja + logowanie = 2 próby tego konta
    const from = (ip: string, e = email) =>
      t
        .agent()
        .post('/api/auth/sign-in/email')
        .set('origin', ORIGIN)
        .set('x-forwarded-for', ip)
        .send({ email: e, password: `${PASSWORD}-wrong` });
    expect((await from('198.51.100.1')).status).toBe(401);
    // Czwarta próba z kolejnego adresu IP: limit konta, także dla innej wielkości liter.
    expectRateLimited(await from('198.51.100.2', email.toUpperCase()));
    expectRateLimited(
      await t
        .agent()
        .post('/api/auth/request-password-reset')
        .set('origin', ORIGIN)
        .set('x-forwarded-for', '198.51.100.3')
        .send({ email, redirectTo: `${ORIGIN}/auth/reset` }),
    );
    // Inne konto i nieistniejące konto mają własne koszyki.
    expect((await from('198.51.100.4', `other${Date.now()}@example.test`)).status).toBe(401);
    const keys = await t.app.get(JobsService).keys(`${t.env.RATE_LIMIT_PREFIX}:account:*`);
    expect(keys.length).toBe(2);
    expect(keys.join(' ')).not.toContain('@');
  });

  it('API routes: limited per user (other users unaffected); healthcheck not limited', async () => {
    const t = await app({ RATE_LIMIT_API: '5' });
    const u1 = await registeredUser(t); // 1 × GET /me w helperze
    const u2 = await registeredUser(t);
    for (let i = 0; i < 4; i++) expect((await u1.agent.get('/api/v1/me')).status).toBe(200);
    expectRateLimited(await u1.agent.get('/api/v1/me'));
    expect((await u2.agent.get('/api/v1/me')).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await t.agent().get('/api/health')).status).toBe(200);
  });

  it('answers have their own per-user bucket', async () => {
    const t = await app({ RATE_LIMIT_ANSWERS: '2' });
    const { agent } = await registeredUser(t);
    const notes = [];
    for (let i = 0; i < 3; i++) {
      notes.push(
        (
          await agent
            .post('/api/v1/notes')
            .send({ template: 'basic', fields: { front: `Q${i}`, back: 'A' } })
        ).body,
      );
    }
    const answer = (cardId: string) =>
      agent
        .post('/api/v1/study/answer')
        .send({ cardId, logId: uuidv7(), rating: 3, reviewedAt: new Date().toISOString() });
    expect((await answer(notes[0].cards[0].id)).status).toBe(200);
    expect((await answer(notes[1].cards[0].id)).status).toBe(200);
    expectRateLimited(await answer(notes[2].cards[0].id));
    expect((await agent.get('/api/v1/study/counts')).status).toBe(200); // koszyk "api" osobno
  });

  it('fails open when Redis is unavailable (requests pass, health reports the outage)', async () => {
    const t = await app({
      REDIS_URL: 'redis://127.0.0.1:1',
      RATE_LIMIT_AUTH: '1',
      RATE_LIMIT_API: '1',
    });
    const { agent } = await registeredUser(t);
    // Przy zerwanym połączeniu limiter nie czeka na ponowne łączenie (bez sekund na żądanie).
    for (let i = 0; i < 3; i++) {
      const started = Date.now();
      expect((await agent.get('/api/v1/me')).status).toBe(200);
      expect(Date.now() - started).toBeLessThan(1000);
    }
    expect((await t.agent().get('/api/health')).status).toBe(503);
  });
});

describe.skipIf(!e2eAvailable)('record quotas', () => {
  it('blocks creation above the per-user limit; deleting frees a slot; other users unaffected', async () => {
    const t = await app({
      QUOTA_NOTES: '2',
      QUOTA_TAGS: '1',
      QUOTA_FOLDERS: '1',
      QUOTA_RESOURCES: '1',
      QUOTA_SAVED_FILTERS: '1',
    });
    const { agent } = await registeredUser(t);
    const other = await registeredUser(t);
    const note = () =>
      agent.post('/api/v1/notes').send({ template: 'basic', fields: { front: 'Q', back: 'A' } });
    const first = await note();
    expect(first.status).toBe(201);
    expect((await note()).status).toBe(201);
    const over = await note();
    expect(over.status).toBe(422);
    expect(over.body.code).toBe('QUOTA_EXCEEDED');
    expect((await agent.delete(`/api/v1/notes/${first.body.id}`)).status).toBe(204);
    expect((await note()).status).toBe(201);
    expect(
      (
        await other.agent
          .post('/api/v1/notes')
          .send({ template: 'basic', fields: { front: 'Q', back: 'A' } })
      ).status,
    ).toBe(201);

    for (const [path, firstBody, secondBody] of [
      ['/api/v1/tags', { name: 't1' }, { name: 't2' }],
      ['/api/v1/folders', { name: 'f1' }, { name: 'f2' }],
      ['/api/v1/resources', { type: 'document', title: 'r1' }, { type: 'document', title: 'r2' }],
      [
        '/api/v1/saved-filters',
        { name: 's1', definition: { v: 1, target: 'card' } },
        { name: 's2', definition: { v: 1, target: 'card' } },
      ],
    ] as const) {
      expect((await agent.post(path).send(firstBody)).status, path).toBe(201);
      const second = await agent.post(path).send(secondBody);
      expect(second.status, path).toBe(422);
      expect(second.body.code, path).toBe('QUOTA_EXCEEDED');
    }
  });
});
