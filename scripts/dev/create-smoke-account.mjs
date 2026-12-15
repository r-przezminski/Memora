#!/usr/bin/env node
// Konto smoke na lokalnym stacku (D-102): rejestracja przez API, weryfikacja linkiem z Mailpita,
// logowanie i kilka danych (folder, notatki), żeby próba odtworzenia kopii (drill.sh) i ręczne
// testy miały na czym pracować. Idempotentne: istniejące konto tylko się loguje.
//   node --env-file=.env scripts/dev/create-smoke-account.mjs
// Zmienne: SMOKE_EMAIL, SMOKE_PASSWORD (z .env), API_URL (http://localhost:3000),
// WEB_URL (origin frontu, http://localhost:4200), MAILPIT_URL (http://localhost:8025).
// Tylko środowisko lokalne lub CI (Mailpit); nigdy na produkcji.

const API = process.env.API_URL ?? 'http://localhost:3000';
const ORIGIN = process.env.WEB_URL ?? 'http://localhost:4200';
const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const email = process.env.SMOKE_EMAIL;
const password = process.env.SMOKE_PASSWORD;
if (!email || !password) throw new Error('SMOKE_EMAIL and SMOKE_PASSWORD are required');

let cookie = '';
async function req(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    redirect: 'manual',
    headers: {
      origin: ORIGIN,
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const set = res.headers.getSetCookie();
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function mailLink(to) {
  for (let i = 0; i < 40; i++) {
    const search = await (
      await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)
    ).json();
    const id = search.messages?.[0]?.ID;
    if (id) {
      const message = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
      const link = /https?:\/\/\S+/.exec(message.Text)?.[0];
      if (link) return new URL(link);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no verification mail for ${to}`);
}

let signIn = await req('POST', '/api/auth/sign-in/email', { email, password });
if (signIn.status !== 200) {
  const signUp = await req('POST', '/api/auth/sign-up/email', {
    email,
    password,
    name: 'Smoke Tester',
  });
  if (signUp.status !== 200) throw new Error(`sign-up: HTTP ${signUp.status}`);
  const link = await mailLink(email);
  const verify = await req('GET', `${link.pathname}${link.search}`);
  if (verify.status >= 400) throw new Error(`verify: HTTP ${verify.status}`);
  signIn = await req('POST', '/api/auth/sign-in/email', { email, password });
  if (signIn.status !== 200) throw new Error(`sign-in: HTTP ${signIn.status}`);
  const folder = await req('POST', '/api/v1/folders', { name: 'Biologia' });
  for (const [front, back] of [
    ['Mitochondrium', 'centrum energetyczne komórki'],
    ['Rybosom', 'synteza białek'],
    ['Stolica Polski', 'Warszawa'],
  ])
    await req('POST', '/api/v1/notes', {
      template: 'basic',
      fields: { front, back },
      folderId: folder.body?.id ?? null,
    });
  console.log(`smoke account created with 3 notes`);
} else {
  console.log('smoke account exists');
}
