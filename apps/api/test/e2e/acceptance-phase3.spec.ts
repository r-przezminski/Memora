import type supertest from 'supertest';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { inject } from 'vitest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';
import { docx, pdf } from '../support/fixtures.js';
import { settled, uploaded } from '../support/files.js';

// Akceptacja fazy 3 (specyfikacja): SSRF, uszkodzony PDF nie wywala workera, filtr "text"
// znajduje treść z PDF, izolacja cudzych file_id. Zadania wykonuje PRAWDZIWY, osobny proces
// workera (node dist/worker.js) z produkcyjną polityką adresów; API działa w procesie testu
// bez workerów. Limit pamięci ekstrakcji obniżony, żeby bomba pamięciowa naprawdę go przekroczyła.

const API_DIR = fileURLToPath(new URL('../..', import.meta.url));

let t: TestApp;
let worker: ChildProcess;
let workerLog = '';
let server: Server;
let port = 0;
let hits = 0;
let A: { agent: supertest.Agent; userId: string };

beforeAll(async () => {
  if (!e2eAvailable) return;
  server = createServer((_req, res) => {
    hits++;
    res.writeHead(200, { 'content-type': 'text/html' }).end('<title>wewnętrzny</title>');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;

  t = await createTestApp({ env: { RUN_WORKERS: 'false', LINK_FETCH_ENABLED: 'true' } });
  A = await registeredUser(t);

  execFileSync(
    process.execPath,
    [createRequire(import.meta.url).resolve('typescript/bin/tsc'), '-p', 'tsconfig.build.json'],
    {
      cwd: API_DIR,
      stdio: 'pipe',
    },
  );
  const s3 = inject('s3');
  worker = spawn(process.execPath, ['dist/worker.js'], {
    cwd: API_DIR,
    env: {
      PATH: process.env['PATH'] ?? '',
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: t.db.url ?? '',
      REDIS_URL: inject('redisUrl') ?? '',
      AUTH_SECRET: 'test-secret-0123456789abcdef-0123456789',
      MAIL_TRANSPORT: 'memory',
      S3_ENDPOINT: s3?.endpoint ?? '',
      S3_ACCESS_KEY: s3?.accessKey ?? '',
      S3_SECRET_KEY: s3?.secretKey ?? '',
      S3_BUCKET: 'memora-test',
      RATE_LIMIT_PREFIX: t.env.RATE_LIMIT_PREFIX, // ten sam prefiks kolejek co API
      LINK_FETCH_ENABLED: 'true',
      LINK_FETCH_TIMEOUT_MS: '2000',
      EXTRACT_MAX_MEMORY_MB: '32',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  worker.stdout?.on('data', (d: Buffer) => (workerLog += d.toString()));
  worker.stderr?.on('data', (d: Buffer) => (workerLog += d.toString()));
  for (let i = 0; i < 300 && !workerLog.includes('Workers started'); i++)
    await new Promise((r) => setTimeout(r, 100));
  expect(workerLog, workerLog.slice(-2000)).toContain('Workers started');
}, 180_000);

afterAll(async () => {
  worker?.kill('SIGTERM');
  await t?.close();
  server?.closeAllConnections();
  await new Promise((r) => (server ? server.close(r) : r(undefined)));
});

const alive = () => worker.exitCode === null && worker.signalCode === null;

async function file(name: string, bytes: Uint8Array) {
  const res = await A.agent
    .post('/api/v1/resources')
    .send({ type: 'file', fileId: await uploaded(A.agent, name, bytes) });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return settled(A.agent, (res.body as { id: string }).id);
}

async function linkStatus(url: string) {
  const res = await A.agent.post('/api/v1/resources').send({ type: 'link', url });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return settled(A.agent, (res.body as { id: string }).id);
}

describe.skipIf(!e2eAvailable)('phase 3 acceptance (separate worker process)', () => {
  it('damaged and hostile files do not take the worker down; the text filter finds PDF content', async () => {
    const broken = await file('zepsuty.pdf', Buffer.from(`%PDF-1.7\n${'smieci '.repeat(300)}`));
    expect(broken).toMatchObject({
      processingStatus: 'failed',
      processingError: 'The file is damaged or cannot be read',
    });
    const bomb = await file(
      'bomba.docx',
      docx(Array.from({ length: 20_000 }, (_, i) => `akapit ${i} ${'slowo '.repeat(200)}`)),
    );
    expect(bomb).toMatchObject({
      processingStatus: 'failed',
      processingError: 'Text extraction needed too much memory',
    });
    expect(alive(), workerLog.slice(-2000)).toBe(true);

    const good = await file(
      'wyklad.pdf',
      pdf(['Wstep', 'Mitochondria wytwarzaja ATP w procesie oddychania']),
    );
    expect(good).toMatchObject({ processingStatus: 'done', extract: { pages: 2 } });
    const found = await A.agent.post('/api/v1/resources/query').send({
      filter: {
        v: 1,
        target: 'resource',
        where: { field: 'text', cond: 'contains', value: 'wytwarzaja atp' },
      },
    });
    expect((found.body as { items: { id: string }[] }).items.map((i) => i.id)).toEqual([good.id]);
    expect(alive()).toBe(true);
  }, 120_000);

  it('SSRF: with the production policy internal targets are blocked and never contacted', async () => {
    hits = 0;
    for (const url of [
      `http://127.0.0.1:${port}/`,
      `http://[::1]:${port}/`,
      `http://2130706433:${port}/`,
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.1/',
      `http://localhost:${port}/`,
    ]) {
      const r = await linkStatus(url);
      expect(r.processingStatus, url).toBe('failed');
      expect(r.processingError, url).toMatch(/not allowed/);
    }
    expect(hits).toBe(0);
    expect(alive()).toBe(true);
  }, 120_000);

  it("another user's file_id cannot be attached or downloaded", async () => {
    const fileId = await uploaded(A.agent, 'prywatny.txt', Buffer.from('sekret A'));
    const B = await registeredUser(t);
    const res = await B.agent.post('/api/v1/resources').send({ type: 'file', fileId });
    expect(res.status).toBe(422);
    expect((res.body as { code: string }).code).toBe('INVALID_REFERENCE');
    const mine = await file('jawny.txt', Buffer.from('tekst A'));
    expect((await B.agent.get(`/api/v1/resources/${mine.id}/download`)).status).toBe(404);
    expect((await B.agent.get(`/api/v1/resources/${mine.id}`)).status).toBe(404);
  });
});
