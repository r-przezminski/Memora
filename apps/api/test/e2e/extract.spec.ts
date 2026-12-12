import type supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';
import { docx, pdf, PNG_1PX } from '../support/fixtures.js';
import { settled, uploaded, type Resource } from '../support/files.js';

// Etap 3b: ekstrakcja tekstu w workerze, statusy, ponowne przetworzenie, filtr "text".

const MAX_CHARS = 2000;

let t: TestApp;
let A: { agent: supertest.Agent; userId: string };

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({ env: { EXTRACT_MAX_CHARS: String(MAX_CHARS) } });
  A = await registeredUser(t);
});

afterAll(async () => {
  await t?.close();
});

async function fileResource(
  agent: supertest.Agent,
  name: string,
  bytes: Uint8Array,
  title?: string,
): Promise<Resource> {
  const res = await agent
    .post('/api/v1/resources')
    .send({ type: 'file', fileId: await uploaded(agent, name, bytes), title });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return settled(agent, (res.body as Resource).id);
}

async function searchText(agent: supertest.Agent, phrase: string): Promise<string[]> {
  const res = await agent.post('/api/v1/resources/query').send({
    filter: { v: 1, target: 'resource', where: { field: 'text', cond: 'contains', value: phrase } },
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as { items: { id: string }[] }).items.map((i) => i.id);
}

describe.skipIf(!e2eAvailable)('text extraction', () => {
  it('the "text" filter finds content inside a PDF and a DOCX (not in the title)', async () => {
    const p = await fileResource(
      A.agent,
      'wyklad.pdf',
      pdf(['Wstep', 'Fotosynteza zachodzi w chloroplastach']),
      'Wykład 3',
    );
    expect(p).toMatchObject({
      processingStatus: 'done',
      processingError: null,
      extract: { pages: 2, truncated: false },
    });
    const d = await fileResource(
      A.agent,
      'notatki.docx',
      docx(['Cykl Krebsa zachodzi w mitochondriach']),
      'Notatki',
    );
    expect(d.extract?.chars).toBeGreaterThan(10);

    expect(await searchText(A.agent, 'CHLOROPLASTACH')).toEqual([p.id]);
    expect(await searchText(A.agent, 'cykl krebsa')).toEqual([d.id]);
    const [row] = await t.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM resource_extracts WHERE user_id = $1`,
      [A.userId],
    );
    expect(row?.n).toBe(2);
  });

  it('a damaged PDF fails cleanly and does not stop the worker', async () => {
    const broken = await fileResource(
      A.agent,
      'zepsuty.pdf',
      Buffer.from(`%PDF-1.7\n${'smieci '.repeat(300)}`),
    );
    expect(broken).toMatchObject({
      processingStatus: 'failed',
      processingError: 'The file is damaged or cannot be read',
      extract: null,
    });
    expect(broken.file?.status).toBe('ready'); // sam plik jest w porządku, można go pobrać
    const truncated = await fileResource(
      A.agent,
      'ucięty.pdf',
      pdf(['Jakis tekst']).subarray(0, 60),
    );
    expect(truncated.processingStatus).toBe('failed');
    // następne pliki przetwarzają się normalnie
    const next = await fileResource(A.agent, 'ok.pdf', pdf(['Po awarii dalej dziala']));
    expect(next.processingStatus).toBe('done');
    expect(await searchText(A.agent, 'po awarii')).toEqual([next.id]);
  });

  it('long text is truncated and flagged; images have no extract', async () => {
    const long = await fileResource(A.agent, 'dlugi.txt', Buffer.from('ala ma kota '.repeat(500)));
    expect(long.extract).toEqual({ chars: MAX_CHARS, truncated: true, pages: null });
    const img = await fileResource(A.agent, 'obraz.png', PNG_1PX);
    expect(img).toMatchObject({ processingStatus: 'done', extract: null });
  });

  it('reprocess: runs the pipeline again; 409 while in progress; 422 for non-files', async () => {
    const r = await fileResource(A.agent, 'r.md', Buffer.from('# Powtorka\nOsmoza'));
    const first = await A.agent.post(`/api/v1/resources/${r.id}/reprocess`);
    expect(first.status).toBe(200);
    expect(['pending', 'processing', 'done']).toContain((first.body as Resource).processingStatus);
    expect((await settled(A.agent, r.id)).extract?.chars).toBe('# Powtorka\nOsmoza'.length);
    // 409 w trakcie przetwarzania: stan ustawiony jawnie (bez wyścigu z workerem).
    for (const status of ['pending', 'processing']) {
      await t.db.query(
        `UPDATE resources SET processing_status = $3 WHERE user_id = $1 AND id = $2`,
        [A.userId, r.id, status],
      );
      expect((await A.agent.post(`/api/v1/resources/${r.id}/reprocess`)).status).toBe(409);
    }
    const doc = (await A.agent.post('/api/v1/resources').send({ type: 'document', title: 'd' }))
      .body as Resource;
    expect((await A.agent.post(`/api/v1/resources/${doc.id}/reprocess`)).status).toBe(422);
  });

  it('another user never finds my extracted text and cannot reprocess my file', async () => {
    const mine = await fileResource(A.agent, 'tajne.txt', Buffer.from('Haslo do sejfu: ryba'));
    const B = await registeredUser(t);
    expect(await searchText(B.agent, 'sejfu')).toEqual([]);
    expect((await B.agent.post(`/api/v1/resources/${mine.id}/reprocess`)).status).toBe(404);
  });
});
