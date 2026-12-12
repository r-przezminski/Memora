import type supertest from 'supertest';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StorageService } from '../../src/storage/storage.service.js';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';
import { docx, pdf, PNG_1PX } from '../support/fixtures.js';

// Etap 3a: upload plików, typ po zawartości, sha256 i duplikaty w workerze, limity, pobieranie.

const MAX = 1024 * 1024;
const QUOTA = 3_000_000;

let t: TestApp;
let A: { agent: supertest.Agent; userId: string };

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({
    env: { FILE_MAX_BYTES: String(MAX), FILE_QUOTA_BYTES: String(QUOTA) },
  });
  A = await registeredUser(t);
});

afterAll(async () => {
  await t?.close();
});

type Upload = { fileId: string; upload: { url: string; fields: Record<string, string> } };
type Resource = {
  id: string;
  title: string;
  processingStatus: string;
  duplicateOf: string | null;
  file: {
    id: string;
    mime: string;
    sizeBytes: number;
    sha256: string | null;
    status: string;
  } | null;
};

async function reserve(
  agent: supertest.Agent,
  fileName: string,
  sizeBytes: number,
  contentType = 'application/octet-stream',
) {
  return agent.post('/api/v1/resources/uploads').send({ fileName, contentType, sizeBytes });
}

async function put(
  up: Upload,
  bytes: Uint8Array,
  contentType = 'application/octet-stream',
): Promise<number> {
  const form = new FormData();
  for (const [k, v] of Object.entries(up.upload.fields)) form.append(k, v);
  form.append('file', new Blob([bytes], { type: contentType }));
  return (await fetch(up.upload.url, { method: 'POST', body: form })).status;
}

/** Rezerwacja + upload; zwraca fileId. */
async function uploaded(
  agent: supertest.Agent,
  fileName: string,
  bytes: Uint8Array,
  contentType = 'application/octet-stream',
): Promise<string> {
  const res = await reserve(agent, fileName, bytes.length, contentType);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const up = res.body as Upload;
  expect(await put(up, bytes, contentType)).toBeLessThan(300);
  return up.fileId;
}

async function settled(agent: supertest.Agent, id: string): Promise<Resource> {
  for (let i = 0; i < 100; i++) {
    const r = (await agent.get(`/api/v1/resources/${id}`)).body as Resource;
    if (r.processingStatus === 'done' || r.processingStatus === 'failed') return r;
    await sleep(100);
  }
  throw new Error('processing did not finish');
}

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

describe.skipIf(!e2eAvailable)('file resources', () => {
  it('upload → resource: type from content, sha256 in the worker, download with the detected type', async () => {
    const bytes = pdf(['Mitochondrium to centrum energetyczne komórki']);
    const fileId = await uploaded(A.agent, 'wyklad 1.pdf', bytes);
    const created = await A.agent.post('/api/v1/resources').send({ type: 'file', fileId });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const r0 = created.body as Resource;
    expect(r0.title).toBe('wyklad 1.pdf');
    expect(['pending', 'processing', 'done']).toContain(r0.processingStatus);
    expect(r0.file?.mime).toBe('application/pdf'); // zadeklarowano application/octet-stream

    const r = await settled(A.agent, r0.id);
    expect(r.processingStatus).toBe('done');
    expect(r.file).toMatchObject({ status: 'ready', sizeBytes: bytes.length, sha256: sha(bytes) });
    expect(r.duplicateOf).toBeNull();

    const link = await A.agent.get(`/api/v1/resources/${r.id}/download`);
    expect(link.status).toBe(200);
    const res = await fetch((link.body as { url: string }).url);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="wyklad_1.pdf"');
    expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true);
  });

  it('the same content again is marked as a duplicate of the older resource', async () => {
    const bytes = docx(['Ten sam dokument']);
    const first = (
      await A.agent
        .post('/api/v1/resources')
        .send({ type: 'file', fileId: await uploaded(A.agent, 'a.docx', bytes) })
    ).body as Resource;
    await settled(A.agent, first.id);
    const second = (
      await A.agent.post('/api/v1/resources').send({
        type: 'file',
        fileId: await uploaded(A.agent, 'kopia.docx', bytes),
        title: 'Kopia',
      })
    ).body as Resource;
    const r = await settled(A.agent, second.id);
    expect(r.duplicateOf).toBe(first.id);
    expect(r.title).toBe('Kopia');
    expect(r.file?.mime).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect((await A.agent.get(`/api/v1/resources/${first.id}`)).body).toMatchObject({
      duplicateOf: null,
    });
  });

  it('text files: Markdown by extension, UTF-8 required', async () => {
    const md = (
      await A.agent.post('/api/v1/resources').send({
        type: 'file',
        fileId: await uploaded(A.agent, 'notatki.md', Buffer.from('# Zażółć\n')),
      })
    ).body as Resource;
    expect(md.file?.mime).toBe('text/markdown');
    const png = (
      await A.agent
        .post('/api/v1/resources')
        .send({ type: 'file', fileId: await uploaded(A.agent, 'x.png', PNG_1PX, 'image/png') })
    ).body as Resource;
    expect(png.file?.mime).toBe('image/png');
  });

  it('a disguised executable is rejected and removed from storage; its fileId cannot be reused', async () => {
    const exe = Buffer.concat([Buffer.from('MZ\x90\x00', 'latin1'), Buffer.alloc(200, 0x90)]);
    const fileId = await uploaded(A.agent, 'zdjecie.png', exe, 'image/png');
    const res = await A.agent.post('/api/v1/resources').send({ type: 'file', fileId });
    expect(res.status).toBe(422);
    expect((res.body as { code: string }).code).toBe('UNSUPPORTED_FILE_TYPE');
    const [file] = await t.db.query<{ status: string; storage_key: string }>(
      `SELECT status, storage_key FROM files WHERE user_id = $1 AND id = $2`,
      [A.userId, fileId],
    );
    expect(file?.status).toBe('failed');
    expect(await t.app.get(StorageService).head(file?.storage_key ?? '')).toBeNull();
    const again = await A.agent.post('/api/v1/resources').send({ type: 'file', fileId });
    expect((again.body as { code: string }).code).toBe('INVALID_REFERENCE');
    const [n] = await t.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM resources WHERE user_id = $1 AND title = 'zdjecie.png'`,
      [A.userId],
    );
    expect(n?.n).toBe(0);
  });

  it('upload rules: not uploaded yet, larger than declared, over the per-file limit, used twice, import files', async () => {
    const res = await reserve(A.agent, 'a.txt', 10);
    const up = res.body as Upload;
    const early = await A.agent.post('/api/v1/resources').send({ type: 'file', fileId: up.fileId });
    expect((early.body as { code: string }).code).toBe('FILE_NOT_UPLOADED');
    expect(await put(up, Buffer.from('za długi plik ponad deklarację'))).toBe(400); // polityka POST
    expect(await put(up, Buffer.from('ok tekst'))).toBeLessThan(300);
    expect(
      (await A.agent.post('/api/v1/resources').send({ type: 'file', fileId: up.fileId })).status,
    ).toBe(201);
    const twice = await A.agent.post('/api/v1/resources').send({ type: 'file', fileId: up.fileId });
    expect(twice.status).toBe(422);
    expect((twice.body as { code: string }).code).toBe('INVALID_REFERENCE');

    const big = await reserve(A.agent, 'big.pdf', MAX + 1);
    expect(big.status).toBe(422);
    expect((big.body as { code: string }).code).toBe('FILE_TOO_LARGE');

    const imp = (
      await A.agent
        .post('/api/v1/imports/uploads')
        .send({ fileName: 'a.csv', contentType: 'text/csv' })
    ).body as Upload;
    await put(imp, Buffer.from('front,back\n'), 'text/csv');
    const fromImport = await A.agent
      .post('/api/v1/resources')
      .send({ type: 'file', fileId: imp.fileId });
    expect((fromImport.body as { code: string }).code).toBe('INVALID_REFERENCE');

    const doc = (await A.agent.post('/api/v1/resources').send({ type: 'document', title: 'd' }))
      .body as Resource;
    expect((await A.agent.get(`/api/v1/resources/${doc.id}/download`)).status).toBe(422);
    expect((await A.agent.post('/api/v1/resources').send({ type: 'file' })).status).toBe(400);
  });

  it('two concurrent requests for the same file create one resource', async () => {
    const fileId = await uploaded(A.agent, 'r.txt', Buffer.from('wyścig'));
    const results = await Promise.all(
      [0, 1, 2].map(() => A.agent.post('/api/v1/resources').send({ type: 'file', fileId })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    for (const r of results.filter((x) => x.status !== 201)) expect([409, 422]).toContain(r.status);
    const [n] = await t.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM resources WHERE user_id = $1 AND file_id = $2`,
      [A.userId, fileId],
    );
    expect(n?.n).toBe(1);
  });

  it('storage quota: reservations count, parallel reservations cannot exceed it, import files do not count', async () => {
    const q = await registeredUser(t);
    const results = await Promise.all([0, 1, 2, 3].map((i) => reserve(q.agent, `${i}.pdf`, MAX)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(2); // 3 × 1 MiB > 3 000 000
    const rejected = results.find((r) => r.status !== 201);
    expect((rejected?.body as { code: string }).code).toBe('STORAGE_QUOTA_EXCEEDED');
    expect((await reserve(q.agent, 'small.txt', QUOTA - 2 * MAX)).status).toBe(201);
    expect((await reserve(q.agent, 'one-more.txt', 1)).status).toBe(422);
    // stare rezerwacje bez zasobu przestają się liczyć
    await t.db.query(
      `UPDATE files SET created_at = now() - interval '2 hours' WHERE user_id = $1`,
      [q.userId],
    );
    expect((await reserve(q.agent, 'later.txt', MAX)).status).toBe(201);
    expect(
      (
        await q.agent
          .post('/api/v1/imports/uploads')
          .send({ fileName: 'a.csv', contentType: 'text/csv' })
      ).status,
    ).toBe(201);
  });

  it('another user cannot attach, read or download my file', async () => {
    const fileId = await uploaded(A.agent, 'prywatny.txt', Buffer.from('sekret'));
    const B = await registeredUser(t);
    const res = await B.agent
      .post('/api/v1/resources')
      .send({ type: 'file', fileId, id: uuidv7() });
    expect(res.status).toBe(422);
    expect((res.body as { code: string }).code).toBe('INVALID_REFERENCE');
    const mine = (await A.agent.post('/api/v1/resources').send({ type: 'file', fileId }))
      .body as Resource;
    expect((await B.agent.get(`/api/v1/resources/${mine.id}/download`)).status).toBe(404);
  });
});
