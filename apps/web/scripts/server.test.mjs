// Test serwera obrazu web (D-99): node --test scripts/server.test.mjs (w pnpm test).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { LOCAL_HEADER_OPTIONS, webSecurityHeaders } from '../security-headers.mts';

const root = mkdtempSync(join(tmpdir(), 'memora-web-'));
writeFileSync(join(root, 'index.html'), '<!doctype html><title>Memora</title>');
const js = 'console.log("x");'.repeat(100);
writeFileSync(join(root, 'main-ABCDEFGH.js'), js);
writeFileSync(join(root, 'main-ABCDEFGH.js.br'), brotliCompressSync(js));
writeFileSync(join(root, 'main-ABCDEFGH.js.gz'), gzipSync(js));
mkdirSync(join(root, 'i18n'));
writeFileSync(join(root, 'i18n', 'pl.json'), '{"a":"b"}');
writeFileSync(join(tmpdir(), 'memora-secret.txt'), 'secret');

let upstreamSeen;
const upstream = createServer((req, res) => {
  upstreamSeen = { url: req.url, headers: req.headers };
  res.writeHead(200, { 'content-type': 'application/json', 'x-api': '1' }).end('{"status":"ok"}');
});
let server;
let base;
let upstreamPort;

async function start(env) {
  const port = 18000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [join(import.meta.dirname, '..', 'server.mjs')], {
    env: { ...process.env, PORT: String(port), STATIC_ROOT: root, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  return { child, base: `http://127.0.0.1:${port}` };
}

before(async () => {
  await new Promise((r) => upstream.listen(0, r));
  upstreamPort = upstream.address().port;
  ({ child: server, base } = await start({
    API_UPSTREAM: `http://127.0.0.1:${upstreamPort}`,
    S3_PUBLIC_ORIGIN: LOCAL_HEADER_OPTIONS.s3Origin,
  }));
});
after(() => {
  server?.kill();
  upstream.close();
});

test('index and SPA routes: security headers from security-headers.mts, no-cache', async () => {
  for (const path of ['/', '/library/notes/123']) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /<title>Memora/);
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    for (const [k, v] of Object.entries(webSecurityHeaders(LOCAL_HEADER_OPTIONS)))
      assert.equal(res.headers.get(k), v, k);
  }
});

test('hashed assets: brotli or gzip, immutable cache, ETag and 304', async () => {
  const br = await fetch(`${base}/main-ABCDEFGH.js`, { headers: { 'accept-encoding': 'br' } });
  assert.equal(br.headers.get('content-encoding'), 'br');
  assert.equal(br.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(await br.text(), js); // fetch dekoduje
  const gz = await fetch(`${base}/main-ABCDEFGH.js`, { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(gz.headers.get('content-encoding'), 'gzip');
  const plain = await fetch(`${base}/main-ABCDEFGH.js`, {
    headers: { 'accept-encoding': 'identity' },
  });
  assert.equal(plain.headers.get('content-encoding'), null);
  const again = await fetch(`${base}/main-ABCDEFGH.js`, {
    headers: { 'if-none-match': br.headers.get('etag') },
  });
  assert.equal(again.status, 304);
  const i18n = await fetch(`${base}/i18n/pl.json`);
  assert.equal(i18n.headers.get('cache-control'), 'no-cache');
});

test('missing files, traversal and unsupported methods', async () => {
  assert.equal((await fetch(`${base}/missing-ABCDEFGH.js`)).status, 404);
  for (const path of ['/..%2f..%2fmemora-secret.txt', '/%2e%2e/%2e%2e/memora-secret.txt', '/%00'])
    assert.ok([400, 404].includes((await fetch(`${base}${path}`)).status), path);
  assert.equal((await fetch(`${base}/`, { method: 'POST' })).status, 405);
  assert.equal(await (await fetch(`${base}/healthz`)).text(), 'ok');
});

test('/api is proxied with X-Forwarded-*, API headers untouched; 502 when the API is down', async () => {
  const res = await fetch(`${base}/api/health?x=1`, {
    headers: { 'x-forwarded-for': '203.0.113.9' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-api'), '1');
  assert.equal(res.headers.get('content-security-policy'), null); // nagłówki ustawia samo API
  assert.equal(upstreamSeen.url, '/api/health?x=1');
  assert.match(upstreamSeen.headers['x-forwarded-for'], /^203\.0\.113\.9, /);
  assert.equal(upstreamSeen.headers['x-forwarded-proto'], 'http');

  const down = await start({
    API_UPSTREAM: 'http://127.0.0.1:1',
    S3_PUBLIC_ORIGIN: LOCAL_HEADER_OPTIONS.s3Origin,
  });
  try {
    const r = await fetch(`${down.base}/api/health`);
    assert.equal(r.status, 502);
    assert.equal((await r.json()).code, 'UPSTREAM');
  } finally {
    down.child.kill();
  }
});

test('public https: HSTS and upgrade-insecure-requests', async () => {
  const s = await start({
    API_UPSTREAM: `http://127.0.0.1:${upstreamPort}`,
    S3_PUBLIC_ORIGIN: 'https://files.memora.example',
    PUBLIC_HTTPS: 'true',
  });
  try {
    const res = await fetch(`${s.base}/`);
    assert.match(res.headers.get('strict-transport-security') ?? '', /max-age=31536000/);
    assert.match(res.headers.get('content-security-policy') ?? '', /upgrade-insecure-requests/);
    assert.match(
      res.headers.get('content-security-policy') ?? '',
      /https:\/\/files\.memora\.example/,
    );
  } finally {
    s.child.kill();
  }
});
