#!/usr/bin/env node
// Obciążenie współbieżne API (D-97): wirtualni użytkownicy w pętli typowej sesji nauki.
//   node scripts/load/api-load.mjs
// Zmienne: API_URL (http://localhost:3000), ORIGIN (http://localhost:4200), MAILPIT_URL
// (http://localhost:8025), USERS (20), DURATION_SEC (30), NOTES (50 na użytkownika).
// Tylko środowisko lokalne: konta zakładane przez API z weryfikacją z Mailpita, na końcu usuwane
// (DELETE /api/v1/me). API uruchomić z podniesionymi limitami (inaczej mierzymy limiter):
//   RATE_LIMIT_AUTH=100000 RATE_LIMIT_API=100000 RATE_LIMIT_ANSWERS=100000 RATE_LIMIT_ACCOUNT=100000
import { randomBytes } from 'node:crypto';

const API = process.env.API_URL ?? 'http://localhost:3000';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4200';
const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const USERS = Number(process.env.USERS ?? 20);
const DURATION = Number(process.env.DURATION_SEC ?? 30) * 1000;
const NOTES = Number(process.env.NOTES ?? 50);

/** UUIDv7 (logId odpowiedzi). */
function uuidv7() {
  const b = randomBytes(16);
  const ms = BigInt(Date.now());
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

class Client {
  cookie = '';
  async req(method, path, body) {
    const res = await fetch(`${API}${path}`, {
      method,
      redirect: 'manual',
      headers: {
        origin: ORIGIN,
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const set = res.headers.getSetCookie();
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    return { status: res.status, body: text ? safeJson(text) : null };
  }
}
const safeJson = (t) => {
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
};

async function mailLink(to) {
  for (let i = 0; i < 40; i++) {
    const s = await (
      await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)
    ).json();
    const id = s.messages?.[0]?.ID;
    if (id) {
      const m = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
      const link = /https?:\/\/\S+/.exec(m.Text)?.[0];
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no mail for ${to}`);
}

async function setupUser(i) {
  const c = new Client();
  const email = `load-${Date.now()}-${i}@memora.test`;
  const password = `pw-${randomBytes(9).toString('hex')}`;
  const ok = (r, what) => {
    if (r.status >= 300 && r.status !== 302)
      throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.body)}`);
    return r;
  };
  ok(
    await c.req('POST', '/api/auth/sign-up/email', { email, password, name: `Load ${i}` }),
    'sign-up',
  );
  const link = new URL(await mailLink(email));
  ok(await c.req('GET', `${link.pathname}${link.search}`), 'verify');
  ok(await c.req('POST', '/api/auth/sign-in/email', { email, password }), 'sign-in');
  const folder = ok(await c.req('POST', '/api/v1/folders', { name: 'Obciążenie' }), 'folder').body
    .id;
  for (let n = 0; n < NOTES; n++)
    ok(
      await c.req('POST', '/api/v1/notes', {
        template: n % 5 === 0 ? 'cloze' : 'basic',
        fields:
          n % 5 === 0
            ? { text: `Zdanie {{c1::${n}}} i {{c2::x}}` }
            : { front: `Pytanie ${n}`, back: `Odpowiedź ${n}` },
        folderId: folder,
      }),
      'note',
    );
  return { c, password, folder };
}

const stats = new Map();
function record(name, ms, status) {
  let s = stats.get(name);
  if (!s) stats.set(name, (s = { times: [], errors: 0, statuses: {} }));
  s.times.push(ms);
  s.statuses[status] = (s.statuses[status] ?? 0) + 1;
  if (status >= 400) s.errors++;
}
async function timed(name, fn) {
  const t0 = performance.now();
  const r = await fn();
  record(name, performance.now() - t0, r.status);
  return r;
}

async function session(u, until) {
  while (Date.now() < until) {
    await timed('GET /study/counts', () => u.c.req('GET', '/api/v1/study/counts'));
    await timed('POST /cards/query (z licznikiem)', () =>
      u.c.req('POST', '/api/v1/cards/query', {
        filter: { v: 1, target: 'card', where: { field: 'folder', cond: 'in', value: [u.folder] } },
        limit: 50,
        withCount: true,
      }),
    );
    const batch = await timed('GET /study/batch', () =>
      u.c.req('GET', '/api/v1/study/batch?limit=10'),
    );
    const card = Array.isArray(batch.body) ? batch.body[0] : undefined;
    if (card)
      await timed('POST /study/answer', () =>
        u.c.req('POST', '/api/v1/study/answer', {
          cardId: card.id,
          logId: uuidv7(),
          rating: 3,
          reviewedAt: new Date().toISOString(),
        }),
      );
    await timed('GET /folders', () => u.c.req('GET', '/api/v1/folders'));
  }
}

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? 0;
};

console.log(`setup: ${USERS} users × ${NOTES} notes`);
const t0 = Date.now();
const users = [];
for (let i = 0; i < USERS; i += 5)
  users.push(
    ...(await Promise.all(
      Array.from({ length: Math.min(5, USERS - i) }, (_, k) => setupUser(i + k)),
    )),
  );
console.log(
  `setup done in ${((Date.now() - t0) / 1000).toFixed(1)} s; load for ${DURATION / 1000} s`,
);

const started = Date.now();
await Promise.all(users.map((u) => session(u, started + DURATION)));
const seconds = (Date.now() - started) / 1000;

let total = 0;
let errors = 0;
const rows = [];
for (const [name, s] of stats) {
  total += s.times.length;
  errors += s.errors;
  rows.push(
    `| ${name} | ${s.times.length} | ${pct(s.times, 50).toFixed(0)} ms | ${pct(s.times, 95).toFixed(0)} ms | ${pct(s.times, 99).toFixed(0)} ms | ${s.errors} | ${JSON.stringify(s.statuses)} |`,
  );
}
console.log(
  `\n${USERS} users, ${seconds.toFixed(0)} s, ${total} requests, ${(total / seconds).toFixed(0)} req/s, errors: ${errors}\n`,
);
console.log('| Żądanie | Liczba | p50 | p95 | p99 | Błędy | Statusy |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: | --- |');
for (const r of rows) console.log(r);

// Sprzątanie: konta usuwane przez API (RODO, D-91).
let deleted = 0;
for (const u of users)
  if (
    (await u.c.req('DELETE', '/api/v1/me', { password: u.password, confirm: 'DELETE' })).status ===
    202
  )
    deleted++;
console.log(`\ncleanup: ${deleted}/${users.length} accounts deleted`);
process.exit(errors > 0 || deleted !== users.length ? 1 : 0);
