import type supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_SECURITY_HEADERS, HSTS } from '../../src/http/security-headers.js';
import { ORIGIN, PASSWORD, linkFrom, registeredUser, signIn, signUp } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 7c (D-93): nagłówki bezpieczeństwa na każdym rodzaju odpowiedzi API, atrybuty ciasteczka
// sesji, HSTS i Secure przy publicznym https, brak wyliczania kont przy rejestracji i resecie.

let t: TestApp;
let tls: TestApp;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp();
  // Publiczny adres https (np. za reverse proxy) poza produkcją: ciasteczka Secure i HSTS.
  tls = await createTestApp({ env: { APP_URL: 'https://api.memora.test' } });
});

afterAll(async () => {
  await t?.close();
  await tls?.close();
});

const expectHeaders = (res: supertest.Response, what: string) => {
  for (const [name, value] of Object.entries(API_SECURITY_HEADERS))
    expect(res.headers[name.toLowerCase()], `${what}: ${name}`).toBe(value);
  expect(res.headers['x-powered-by'], what).toBeUndefined();
};

/** Atrybuty ciasteczka sesji z nagłówka Set-Cookie. */
const sessionCookie = (res: supertest.Response): string => {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = (raw ?? []).find((c) => /session_token=/.test(c));
  expect(cookie, JSON.stringify(raw)).toBeDefined();
  return cookie as string;
};

describe.skipIf(!e2eAvailable)('security headers and session cookies (D-93)', () => {
  it('sends the security headers on every kind of response', async () => {
    const { agent } = await registeredUser(t);
    expectHeaders(await t.http.get('/api/health'), 'health');
    expectHeaders(await agent.get('/api/v1/me'), 'json 200');
    expectHeaders(await t.http.get('/api/v1/me'), 'problem 401');
    expectHeaders(await agent.get('/api/v1/nope'), 'problem 404');
    expectHeaders(await agent.post('/api/v1/folders').send({}), 'problem 400');
    expectHeaders(
      await t.agent().post('/api/v1/folders').set('origin', 'https://evil.test').send({}),
      'csrf 403',
    );
    expectHeaders(
      await t.agent().post('/api/auth/sign-in/email').set('origin', ORIGIN).send({}),
      'auth',
    );
    expectHeaders(await t.agent().get('/api/auth/not-allowed'), 'auth 404');
    // Bez HSTS na zwykłym http.
    expect((await t.http.get('/api/health')).headers['strict-transport-security']).toBeUndefined();
  });

  it('keeps CORS strict: listed origin only, with credentials', async () => {
    const ok = await t.http
      .options('/api/v1/me')
      .set('origin', ORIGIN)
      .set('access-control-request-method', 'GET');
    expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const evil = await t.http
      .options('/api/v1/me')
      .set('origin', 'https://evil.test')
      .set('access-control-request-method', 'GET');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('session cookie: HttpOnly, SameSite=Lax, path /, not Secure on plain http', async () => {
    const email = `c${Date.now()}@example.test`;
    const agent = t.agent();
    expect((await signUp(t, agent, email)).status).toBe(200);
    await agent.get(linkFrom(t.mailer.lastTo(email)?.text ?? ''));
    const cookie = sessionCookie(await signIn(agent, email));
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
    expect(cookie).toMatch(/;\s*Path=\//i);
    expect(cookie).not.toMatch(/;\s*Secure/i);
  });

  it('over public https: Secure cookie (with the __Secure- prefix) and HSTS', async () => {
    const email = `s${Date.now()}@example.test`;
    const agent = tls.agent();
    expect((await signUp(tls, agent, email)).status).toBe(200);
    await agent.get(linkFrom(tls.mailer.lastTo(email)?.text ?? ''));
    const cookie = sessionCookie(await signIn(agent, email));
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/^__Secure-/);
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect((await tls.http.get('/api/health')).headers['strict-transport-security']).toBe(HSTS);
  });

  it('auth links never redirect to foreign sites (open redirect)', async () => {
    const { email } = await registeredUser(t);
    const evil = 'https://evil.test/steal';
    const reset = await t
      .agent()
      .post('/api/auth/request-password-reset')
      .set('origin', ORIGIN)
      .send({ email, redirectTo: evil });
    expect(reset.status).toBe(403);
    const signup = await t
      .agent()
      .post('/api/auth/sign-up/email')
      .set('origin', ORIGIN)
      .send({
        email: `r${Date.now()}@example.test`,
        password: PASSWORD,
        name: 'X',
        callbackURL: evil,
      });
    expect(signup.status).toBe(403);
    // Link z maila z podmienionym callbackURL nie prowadzi poza zaufane originy.
    const fresh = `v${Date.now()}@example.test`;
    await signUp(t, t.agent(), fresh);
    const link = new URL(linkFrom(t.mailer.lastTo(fresh)?.text ?? ''), 'http://x');
    link.searchParams.set('callbackURL', evil);
    const res = await t.agent().get(`${link.pathname}${link.search}`);
    expect(res.headers['location'] ?? '').not.toContain('evil.test');
  });

  it('does not reveal whether an account exists (sign-up and password reset)', async () => {
    const { email } = await registeredUser(t);
    const fresh = `n${Date.now()}@example.test`;
    const again = await signUp(t, t.agent(), email);
    const created = await signUp(t, t.agent(), fresh);
    expect(again.status).toBe(created.status);
    expect(Object.keys(again.body as object).sort()).toEqual(
      Object.keys(created.body as object).sort(),
    );
    // Istniejące konto dostaje maila (informacja trafia tylko do właściciela skrzynki).
    const reset = (e: string) =>
      t
        .agent()
        .post('/api/auth/request-password-reset')
        .set('origin', ORIGIN)
        .send({ email: e, redirectTo: `${ORIGIN}/auth/reset` });
    const r1 = await reset(email);
    const r2 = await reset(`nobody${Date.now()}@example.test`);
    expect(r1.status).toBe(r2.status);
    expect(r1.body).toEqual(r2.body);
    // Logowanie: ten sam błąd dla złego hasła i nieistniejącego konta.
    const wrong = await signIn(t.agent(), email, `${PASSWORD}-x`);
    const missing = await signIn(t.agent(), `ghost${Date.now()}@example.test`);
    expect(wrong.status).toBe(missing.status);
    expect(wrong.body.code).toBe(missing.body.code);
  });
});
