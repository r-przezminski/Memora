import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';
import {
  ORIGIN,
  PASSWORD,
  linkFrom,
  registeredUser,
  signIn,
  signUp,
  verifyEmail,
} from '../support/auth.js';

// Etap 1b: Better Auth na prawdziwej aplikacji (Postgres 17 + Redis), poczta w pamięci.

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let t: TestApp;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp();
});

afterAll(async () => {
  await t?.close();
});

const problem = (
  res: { status: number; headers: Record<string, string>; body: { code?: string } },
  status: number,
  code?: string,
) => {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  if (code) expect(res.body.code).toBe(code);
};

describe.skipIf(!e2eAvailable)('auth flow (Better Auth)', () => {
  it('sign-up creates the user in our users table with UUIDv7 ids and default settings', async () => {
    const agent = t.agent();
    const email = 'flow@example.test';
    const res = await signUp(t, agent, email);
    expect(res.status).toBe(200);
    const [user] = await t.db.query<{
      id: string;
      email_verified: boolean;
      display_name: string;
      timezone: string;
    }>(`SELECT id, email_verified, display_name, timezone FROM users WHERE email = $1`, [email]);
    expect(user?.id).toMatch(UUID_V7);
    expect(user).toMatchObject({
      email_verified: false,
      display_name: 'Test User',
      timezone: 'UTC',
    });
    const [account] = await t.db.query<{ id: string; provider_id: string; password: string }>(
      `SELECT id, provider_id, password FROM auth_accounts WHERE user_id = $1`,
      [user?.id],
    );
    expect(account?.id).toMatch(UUID_V7);
    expect(account?.provider_id).toBe('credential');
    expect(account?.password).not.toContain(PASSWORD);
    expect(
      (await t.db.query(`SELECT 1 FROM user_settings WHERE user_id = $1`, [user?.id])).length,
    ).toBe(1);
    expect(t.mailer.lastTo(email)?.subject).toContain('potwierdź');
  });

  it('cannot sign in before verifying the email; can after', async () => {
    const agent = t.agent();
    const email = 'verify@example.test';
    await signUp(t, agent, email);
    problem(await signIn(agent, email), 403, 'EMAIL_NOT_VERIFIED');
    await verifyEmail(t, agent, email);
    const res = await signIn(agent, email);
    expect(res.status).toBe(200);
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    expect(cookies.some((c) => c.startsWith('memora.session_token=') && /HttpOnly/i.test(c))).toBe(
      true,
    );
    const [session] = await t.db.query<{ id: string }>(
      `SELECT s.id FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE u.email = $1`,
      [email],
    );
    expect(session?.id).toMatch(UUID_V7);
  });

  it('auth errors use Problem Details', async () => {
    const { email } = await registeredUser(t);
    problem(await signIn(t.agent(), email, 'wrong password!!'), 401, 'INVALID_EMAIL_OR_PASSWORD');
    // Ponowna rejestracja na istniejący adres: 200 bez ujawniania, że konto istnieje
    // (ochrona przed enumeracją kont), i bez tworzenia drugiego użytkownika.
    const dup = await signUp(t, t.agent(), email);
    expect(dup.status).toBe(200);
    const [count] = await t.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM users WHERE lower(email) = lower($1)`,
      [email],
    );
    expect(count?.n).toBe(1);
    problem(await signUp(t, t.agent(), 'short@example.test', 'short'), 400, 'PASSWORD_TOO_SHORT');
  });

  it('protected routes require a session', async () => {
    problem(await t.agent().get('/api/v1/me'), 401, 'UNAUTHENTICATED');
    problem(
      await t.agent().get('/api/v1/me').set('cookie', 'memora.session_token=forged.value'),
      401,
      'UNAUTHENTICATED',
    );
  });

  it('sign-out ends the session', async () => {
    const { agent } = await registeredUser(t);
    const out = await agent.post('/api/auth/sign-out').set('origin', ORIGIN).send({});
    expect(out.status).toBe(200);
    problem(await agent.get('/api/v1/me'), 401, 'UNAUTHENTICATED');
  });

  it('password reset: mail link → new password works, old password and old sessions do not', async () => {
    const { agent, email } = await registeredUser(t);
    const req = await t
      .agent()
      .post('/api/auth/request-password-reset')
      .set('origin', ORIGIN)
      .send({ email, redirectTo: `${ORIGIN}/reset-password` });
    expect(req.status).toBe(200);
    const mail = t.mailer.lastTo(email);
    expect(mail?.subject).toContain('reset');
    // Link prowadzi przez API do strony frontendu z tokenem w query.
    const redirect = await t.agent().get(linkFrom(mail?.text ?? ''));
    expect(redirect.status).toBe(302);
    const token = new URL(redirect.headers['location'] ?? '').searchParams.get('token');
    expect(token).toBeTruthy();

    const reset = await t
      .agent()
      .post('/api/auth/reset-password')
      .set('origin', ORIGIN)
      .send({ token, newPassword: 'a brand new passphrase' });
    expect(reset.status).toBe(200);
    problem(await agent.get('/api/v1/me'), 401, 'UNAUTHENTICATED'); // stare sesje unieważnione
    problem(await signIn(t.agent(), email), 401, 'INVALID_EMAIL_OR_PASSWORD');
    expect((await signIn(t.agent(), email, 'a brand new passphrase')).status).toBe(200);
  });
});

describe.skipIf(!e2eAvailable)('auth surface', () => {
  it('only allow-listed Better Auth routes are reachable', async () => {
    for (const [method, path] of [
      ['post', '/api/auth/sign-in/social'],
      ['post', '/api/auth/delete-user'],
      ['post', '/api/auth/change-email'],
      ['post', '/api/auth/update-user'],
      ['get', '/api/auth/list-accounts'],
      ['get', '/api/auth/open-api/generate-schema'],
      ['get', '/api/auth/sign-up/email'],
    ] as const) {
      problem(await t.agent()[method](path).set('origin', ORIGIN).send({}), 404, 'NOT_FOUND');
    }
  });

  it('CORS preflight works for auth and API routes, only for trusted origins', async () => {
    for (const path of ['/api/auth/sign-in/email', '/api/v1/me']) {
      const ok = await t
        .agent()
        .options(path)
        .set('origin', ORIGIN)
        .set('access-control-request-method', 'POST')
        .set('access-control-request-headers', 'content-type');
      expect(ok.status, path).toBe(204);
      expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN);
      expect(ok.headers['access-control-allow-credentials']).toBe('true');
      const evil = await t
        .agent()
        .options(path)
        .set('origin', 'https://evil.example')
        .set('access-control-request-method', 'POST');
      expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('rejects cross-site sign-in from an untrusted origin (CSRF protection)', async () => {
    const { email } = await registeredUser(t);
    const res = await t
      .agent()
      .post('/api/auth/sign-in/email')
      .set('origin', 'https://evil.example')
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  });
});

describe.skipIf(!e2eAvailable)('profile and settings', () => {
  it('GET/PATCH /me with validation of IANA zones and unsafe day start in DST zones', async () => {
    const { agent, email, userId } = await registeredUser(t);
    const me = await agent.get('/api/v1/me');
    expect(me.body).toEqual({
      id: userId,
      email,
      emailVerified: true,
      displayName: 'Test User',
      timezone: 'UTC',
      dayStartHour: 4,
    });

    const ok = await agent
      .patch('/api/v1/me')
      .send({ timezone: 'Europe/Warsaw', displayName: 'Ania' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ timezone: 'Europe/Warsaw', displayName: 'Ania' });

    problem(
      await agent.patch('/api/v1/me').send({ timezone: 'Mars/Olympus' }),
      400,
      'INVALID_INPUT',
    );
    problem(await agent.patch('/api/v1/me').send({ dayStartHour: 2 }), 422, 'DAY_START_UNSAFE');
    const tokyo = await agent.patch('/api/v1/me').send({ timezone: 'Asia/Tokyo', dayStartHour: 2 });
    expect(tokyo.status).toBe(200);
    problem(await agent.patch('/api/v1/me').send({}), 400, 'INVALID_INPUT');
    problem(
      await agent.patch('/api/v1/me').send({ email: 'x@example.test' }),
      400,
      'INVALID_INPUT',
    );
  });

  it('GET/PATCH /me/settings merges study preferences without dropping other keys', async () => {
    const { agent, userId } = await registeredUser(t);
    await t.db.query(
      `UPDATE user_settings SET preferences = '{"ui":{"theme":"dark"}}' WHERE user_id = $1`,
      [userId],
    );
    const initial = await agent.get('/api/v1/me/settings');
    expect(initial.body).toEqual({
      newPerDay: 20,
      reviewsPerDay: 200,
      desiredRetention: 0.9,
      study: { learnAheadMinutes: 20, burySiblings: true, newCardOrder: 'mix' },
    });
    const patched = await agent
      .patch('/api/v1/me/settings')
      .send({ newPerDay: 5, study: { newCardOrder: 'after' } });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({
      newPerDay: 5,
      study: { newCardOrder: 'after', burySiblings: true },
    });
    const [row] = await t.db.query<{ preferences: unknown }>(
      `SELECT preferences FROM user_settings WHERE user_id = $1`,
      [userId],
    );
    expect(row?.preferences).toEqual({ ui: { theme: 'dark' }, study: { newCardOrder: 'after' } });

    problem(
      await agent.patch('/api/v1/me/settings').send({ desiredRetention: 0.5 }),
      400,
      'INVALID_INPUT',
    );
    problem(
      await agent.patch('/api/v1/me/settings').send({ study: { learnAheadMinutes: 999 } }),
      400,
      'INVALID_INPUT',
    );
  });
});
