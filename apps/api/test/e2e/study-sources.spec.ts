import type supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';
import { pdf } from '../support/fixtures.js';
import { settled, uploaded } from '../support/files.js';

// Etap 5a (D-80): folder jako źródło kolejki nauki; podgląd PDF i obrazów inline.

let t: TestApp;
let a: supertest.Agent;
const F: Record<string, string> = {};

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp();
  a = (await registeredUser(t)).agent;
  const folder = async (name: string, parentId?: string) =>
    (
      (await a.post('/api/v1/folders').send({ name, ...(parentId ? { parentId } : {}) })).body as {
        id: string;
      }
    ).id;
  F['bio'] = await folder('Biologia');
  F['cell'] = await folder('Komórka', F['bio']);
  F['chem'] = await folder('Chemia');
  const note = (front: string, folderId: string) =>
    a.post('/api/v1/notes').send({ template: 'basic', fields: { front, back: 'x' }, folderId });
  await note('B1', F['bio']);
  await note('B2', F['cell']);
  await note('C1', F['chem']);
  await a
    .post('/api/v1/notes')
    .send({ template: 'basic', fields: { front: 'bez folderu', back: 'x' } });
});

afterAll(async () => {
  await t?.close();
});

type Counts = { new: number };
type Card = { fields: { front: string } };

describe.skipIf(!e2eAvailable)('study source: folder', () => {
  it('counts and batch include the folder and its subfolders only', async () => {
    expect(((await a.get('/api/v1/study/counts')).body as Counts).new).toBe(4);
    expect(
      ((await a.get('/api/v1/study/counts').query({ folderId: F['bio'] })).body as Counts).new,
    ).toBe(2);
    expect(
      ((await a.get('/api/v1/study/counts').query({ folderId: F['cell'] })).body as Counts).new,
    ).toBe(1);
    const batch = (await a.get('/api/v1/study/batch').query({ folderId: F['bio'] })).body as Card[];
    expect(batch.map((c) => c.fields.front).sort()).toEqual(['B1', 'B2']);
  });

  it('folder and saved filter cannot be combined; foreign or unknown folders are rejected', async () => {
    const saved = (
      await a
        .post('/api/v1/saved-filters')
        .send({ name: 'x', definition: { v: 1, target: 'card' } })
    ).body as { id: string };
    const both = await a
      .get('/api/v1/study/batch')
      .query({ folderId: F['bio'], savedFilterId: saved.id });
    expect(both.status).toBe(400);
    const b = (await registeredUser(t)).agent;
    const foreign = await b.get('/api/v1/study/counts').query({ folderId: F['bio'] });
    expect(foreign.status).toBe(422);
    expect(foreign.body).toMatchObject({
      code: 'INVALID_REFERENCE',
      issues: [{ path: 'query.folderId' }],
    });
    expect((await a.get('/api/v1/study/counts').query({ folderId: 'nie-uuid' })).status).toBe(400);
  });
});

describe.skipIf(!e2eAvailable)('inline preview links', () => {
  it('PDF opens inline with the detected type; text files are attachment only', async () => {
    const r = (
      await a
        .post('/api/v1/resources')
        .send({ type: 'file', fileId: await uploaded(a, 'w.pdf', pdf(['Strona'])) })
    ).body as { id: string };
    await settled(a, r.id);
    const link = await a.get(`/api/v1/resources/${r.id}/download`).query({ disposition: 'inline' });
    expect(link.status).toBe(200);
    const res = await fetch((link.body as { url: string }).url);
    expect(res.headers.get('content-disposition')).toBe('inline; filename="w.pdf"');
    expect(res.headers.get('content-type')).toBe('application/pdf');
    const att = await fetch(
      ((await a.get(`/api/v1/resources/${r.id}/download`)).body as { url: string }).url,
    );
    expect(att.headers.get('content-disposition')).toBe('attachment; filename="w.pdf"');

    const txt = (
      await a
        .post('/api/v1/resources')
        .send({ type: 'file', fileId: await uploaded(a, 'a.txt', Buffer.from('tekst')) })
    ).body as { id: string };
    await settled(a, txt.id);
    const denied = await a
      .get(`/api/v1/resources/${txt.id}/download`)
      .query({ disposition: 'inline' });
    expect(denied.status).toBe(422);
    expect((denied.body as { code: string }).code).toBe('INLINE_NOT_ALLOWED');
    expect(
      (await a.get(`/api/v1/resources/${txt.id}/download`).query({ disposition: 'zly' })).status,
    ).toBe(400);
  });
});
