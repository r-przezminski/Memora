import { expect } from 'vitest';
import type supertest from 'supertest';
import type { TestApp } from './e2e.js';

// Pomocnicze kroki auth dla testów e2e (prawdziwe trasy Better Auth).

export const ORIGIN = 'http://localhost:4200';
export const PASSWORD = 'correct horse battery';

/** Ścieżka + query z linku w mailu (link ma APP_URL z konfiguracji). */
export function linkFrom(text: string): string {
  const match = /https?:\/\/\S+/.exec(text);
  if (!match) throw new Error(`no link in: ${text}`);
  const url = new URL(match[0]);
  return `${url.pathname}${url.search}`;
}

export async function signUp(
  _t: TestApp,
  agent: supertest.Agent,
  email: string,
  password = PASSWORD,
): Promise<supertest.Response> {
  return agent
    .post('/api/auth/sign-up/email')
    .set('origin', ORIGIN)
    .send({ email, password, name: 'Test User' });
}

export async function verifyEmail(
  t: TestApp,
  agent: supertest.Agent,
  email: string,
): Promise<void> {
  const mail = t.mailer.lastTo(email);
  expect(mail?.subject).toContain('potwierdź');
  const res = await agent.get(linkFrom(mail?.text ?? ''));
  expect(res.status).toBeLessThan(400);
}

export async function signIn(
  agent: supertest.Agent,
  email: string,
  password = PASSWORD,
): Promise<supertest.Response> {
  return agent.post('/api/auth/sign-in/email').set('origin', ORIGIN).send({ email, password });
}

/** Nowy, zweryfikowany i zalogowany użytkownik (osobny agent z ciasteczkiem sesji). */
export async function registeredUser(
  t: TestApp,
  email = `u${Date.now()}${Math.random().toString(36).slice(2, 8)}@example.test`,
) {
  const agent = t.agent();
  expect((await signUp(t, agent, email)).status).toBe(200);
  await verifyEmail(t, agent, email);
  expect((await signIn(agent, email)).status).toBe(200);
  const me = await agent.get('/api/v1/me');
  expect(me.status).toBe(200);
  return { agent, email, userId: me.body.id as string };
}
