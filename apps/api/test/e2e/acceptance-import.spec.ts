import type supertest from 'supertest';
import { setTimeout as sleep } from 'node:timers/promises';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Akceptacja fazy 2 (specyfikacja, faza 2), w całości przez HTTP i worker:
// - duży plik (50 tys. wierszy) nie blokuje innych użytkowników,
// - raport podglądu zgodny z faktycznym zapisem.

const ROWS = 50_000;

let t: TestApp;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({
    env: { QUEUE_CONCURRENCY: '4', IMPORT_BATCH_SIZE: '1000', IMPORT_MAX_ROWS: String(ROWS) },
  });
});

afterAll(async () => {
  await t?.close();
});

type Job = {
  id: string;
  status: string;
  report: Record<string, unknown> | null;
  error: string | null;
};

async function uploadAndCreate(agent: supertest.Agent, csv: string): Promise<string> {
  const up = (
    await agent
      .post('/api/v1/imports/uploads')
      .send({ fileName: 'big.csv', contentType: 'text/csv' })
  ).body as {
    fileId: string;
    upload: { url: string; fields: Record<string, string> };
  };
  const form = new FormData();
  for (const [k, v] of Object.entries(up.upload.fields)) form.append(k, v);
  form.append('file', new Blob([csv], { type: 'text/csv' }));
  expect((await fetch(up.upload.url, { method: 'POST', body: form })).status).toBeLessThan(300);
  const res = await agent
    .post('/api/v1/imports')
    .send({ fileId: up.fileId, format: 'csv', idempotencyKey: uuidv7() });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as Job).id;
}

async function poll(
  agent: supertest.Agent,
  id: string,
  done: (j: Job) => boolean,
  timeoutMs = 240_000,
): Promise<Job> {
  const start = Date.now();
  for (;;) {
    const job = (await agent.get(`/api/v1/imports/${id}`)).body as Job;
    if (done(job)) return job;
    if (Date.now() - start > timeoutMs)
      throw new Error(`timeout: ${JSON.stringify(job).slice(0, 300)}`);
    await sleep(100);
  }
}

describe.skipIf(!e2eAvailable)('phase 2 acceptance: large import', () => {
  it(`${ROWS} rows import does not block another user; the preview matches what is written`, async () => {
    const a = await registeredUser(t);
    const b = await registeredUser(t);
    const big = `front,back,tags\n${Array.from({ length: ROWS }, (_, i) => `Pytanie ${i},Odpowiedź ${i},t${i % 20}`).join('\n')}\n`;

    const aJob = await uploadAndCreate(a.agent, big);
    const preview = await poll(
      a.agent,
      aJob,
      (j) => j.status !== 'uploaded' && j.status !== 'parsing',
    );
    expect(preview.status, preview.error ?? '').toBe('preview_ready');
    const plan = (
      preview.report as {
        plan: { create: number; skip: number; cards: number };
        totals: { notes: number; errors: number };
      }
    ).plan;
    expect(plan).toMatchObject({ create: ROWS, skip: 0, cards: ROWS });
    expect((await a.agent.post(`/api/v1/imports/${aJob}/confirm`)).status).toBe(200);

    // Czekamy, aż import A naprawdę trwa (zapisana co najmniej jedna partia).
    await poll(
      a.agent,
      aJob,
      (j) =>
        j.status === 'importing' &&
        ((j.report?.['progress'] as { processed?: number } | undefined)?.processed ?? 0) > 0,
    );

    // W tym czasie użytkownik B: zapytania API i własny mały import przechodzą od razu.
    const t0 = Date.now();
    const counts = await b.agent.get('/api/v1/study/counts');
    expect(counts.status).toBe(200);
    const apiLatency = Date.now() - t0;
    const bJob = await uploadAndCreate(b.agent, 'front,back\nB1,b\nB2,b\nB3,b\n');
    await poll(b.agent, bJob, (j) => j.status === 'preview_ready', 30_000);
    await b.agent.post(`/api/v1/imports/${bJob}/confirm`);
    const bDone = await poll(b.agent, bJob, (j) => j.status === 'done', 30_000);
    expect((bDone.report?.['result'] as { create: number }).create).toBe(3);
    const aWhileB = (await a.agent.get(`/api/v1/imports/${aJob}`)).body as Job;
    expect(aWhileB.status, 'A should still be importing when B is done').toBe('importing');
    expect(apiLatency).toBeLessThan(2000);

    // Zapis A zgodny z podglądem.
    const aDone = await poll(a.agent, aJob, (j) => j.status === 'done' || j.status === 'failed');
    expect(aDone.status, aDone.error ?? '').toBe('done');
    expect(aDone.report?.['result']).toMatchObject({
      create: plan.create,
      skip: plan.skip,
      cards: plan.cards,
      tagsCreated: 20,
    });
    const [n] = await t.db.query<{ notes: number; cards: number }>(
      `SELECT (SELECT count(*) FROM notes WHERE user_id = $1)::int AS notes, (SELECT count(*) FROM cards WHERE user_id = $1)::int AS cards`,
      [a.userId],
    );
    expect(n).toEqual({ notes: ROWS, cards: ROWS });
    console.info(`[acceptance] B API latency during A import: ${apiLatency} ms`);
  }, 300_000);
});
