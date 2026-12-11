import type supertest from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 1d: POST /cards/query, /resources/query oraz /study/* i /cards/:id/preview przez HTTP.

let t: TestApp;
let a: supertest.Agent;
let b: supertest.Agent;

type Res = {
  status: number;
  body: Record<string, unknown> & { code?: string; issues?: { path: string }[] };
};
const ok = <T = Record<string, unknown>>(res: Res, status = 200): T => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res.body as T;
};
const expectProblem = (res: Res, status: number, code: string) => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(res.body.code).toBe(code);
};

const createNote = async (agent: supertest.Agent, body: Record<string, unknown>) =>
  ok<{ id: string; cards: { id: string; ord: number }[] }>(
    await agent
      .post('/api/v1/notes')
      .send({ template: 'basic', fields: { front: 'Q', back: 'A' }, ...body }),
    201,
  );

let tagA: string;
let notesA: { id: string; cards: { id: string }[] }[] = [];

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp();
  ({ agent: a } = await registeredUser(t));
  ({ agent: b } = await registeredUser(t));
  tagA = ok<{ id: string }>(await a.post('/api/v1/tags').send({ name: 'egzamin' }), 201).id;
  for (let i = 0; i < 7; i++) {
    notesA.push(
      await createNote(a, {
        fields: { front: `Pytanie ${i} mitochondrium`, back: 'A' },
        tagIds: i % 2 === 0 ? [tagA] : [],
      }),
    );
  }
  notesA = [...notesA];
  await createNote(b, { fields: { front: 'Pytanie B mitochondrium', back: 'A' } });
});

afterAll(async () => {
  await t?.close();
});

describe.skipIf(!e2eAvailable)('POST /cards/query and /resources/query', () => {
  it('filters, paginates with a cursor and counts (only own data)', async () => {
    const filter = {
      v: 1,
      target: 'card',
      where: {
        op: 'and',
        items: [
          { field: 'text', cond: 'contains', value: 'MITOCHONDRIUM' },
          { field: 'tags', cond: 'hasAny', value: [tagA] },
        ],
      },
      sort: [{ field: 'createdAt', dir: 'asc' }],
    };
    const first = ok<{
      items: { id: string; fields: { front: string } }[];
      nextCursor: string | null;
      count: { count: number; capped: boolean };
    }>(await a.post('/api/v1/cards/query').send({ filter, limit: 3, withCount: true }));
    expect(first.items).toHaveLength(3);
    expect(first.count).toEqual({ count: 4, capped: false });
    expect(first.items[0]?.fields.front).toBe('Pytanie 0 mitochondrium');
    const second = ok<{ items: { id: string }[]; nextCursor: string | null }>(
      await a.post('/api/v1/cards/query').send({ filter, limit: 3, cursor: first.nextCursor }),
    );
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();

    const all = ok<{ items: unknown[] }>(await b.post('/api/v1/cards/query').send({}));
    expect(all.items).toHaveLength(1); // B widzi tylko swoją kartę
    const bWithATag = ok<{ items: unknown[] }>(
      await b
        .post('/api/v1/cards/query')
        .send({
          filter: { v: 1, target: 'card', where: { field: 'tags', cond: 'hasAny', value: [tagA] } },
        }),
    );
    expect(bWithATag.items).toHaveLength(0);
  });

  it('works with saved filters; target and references are checked', async () => {
    const saved = ok<{ id: string }>(
      await a
        .post('/api/v1/saved-filters')
        .send({
          name: 'Egzamin',
          definition: {
            v: 1,
            target: 'card',
            where: { field: 'tags', cond: 'hasAll', value: [tagA] },
          },
        }),
      201,
    );
    expect(
      ok<{ items: unknown[] }>(
        await a.post('/api/v1/cards/query').send({ savedFilterId: saved.id }),
      ).items,
    ).toHaveLength(4);
    expectProblem(
      await a.post('/api/v1/resources/query').send({ savedFilterId: saved.id }),
      422,
      'TARGET_MISMATCH',
    );
    expectProblem(
      await b.post('/api/v1/cards/query').send({ savedFilterId: saved.id }),
      422,
      'INVALID_REFERENCE',
    );
    expectProblem(
      await a
        .post('/api/v1/cards/query')
        .send({ savedFilterId: saved.id, filter: { v: 1, target: 'card' } }),
      400,
      'INVALID_INPUT',
    );
  });

  it('reports invalid filters and cursors as problems', async () => {
    const bad = await a
      .post('/api/v1/cards/query')
      .send({ filter: { v: 1, target: 'card', where: { field: 'nope', cond: 'in', value: [] } } });
    expectProblem(bad, 400, 'INVALID_FILTER');
    expect(bad.body.issues?.[0]?.path).toBe('where.field');
    expectProblem(
      await a.post('/api/v1/cards/query').send({ cursor: 'garbage!' }),
      400,
      'INVALID_CURSOR',
    );
    expectProblem(await a.post('/api/v1/cards/query').send({ limit: 500 }), 400, 'INVALID_INPUT');
    expectProblem(
      await a.post('/api/v1/cards/query').send({ filter: { v: 1, target: 'resource' } }),
      422,
      'TARGET_MISMATCH',
    );
  });

  it('resources query', async () => {
    await a
      .post('/api/v1/resources')
      .send({ type: 'diagram', title: 'Cykl Krebsa', bodyMd: 'graph TD; A-->B' });
    await b
      .post('/api/v1/resources')
      .send({ type: 'diagram', title: 'Cykl Krebsa B', bodyMd: 'graph TD; A-->B' });
    const res = ok<{ items: { title: string }[] }>(
      await a
        .post('/api/v1/resources/query')
        .send({
          filter: {
            v: 1,
            target: 'resource',
            where: { field: 'type', cond: 'in', value: ['diagram'] },
          },
        }),
    );
    expect(res.items.map((r) => r.title)).toEqual(['Cykl Krebsa']);
  });
});

describe.skipIf(!e2eAvailable)('study API', () => {
  it('counts → batch → answer → duplicate → undo → already undone', async () => {
    const counts = ok<{ new: number; doneToday: { new: number } }>(
      await a.get('/api/v1/study/counts'),
    );
    expect(counts.new).toBe(7);
    const batch = ok<
      { id: string; queue: string; fields: { front: string }; sourceReveal: string }[]
    >(await a.get('/api/v1/study/batch?limit=5'));
    expect(batch).toHaveLength(5);
    expect(batch[0]).toMatchObject({ queue: 'new', sourceReveal: 'after_answer' });

    const card = batch[0]?.id as string;
    const preview = ok<Record<string, { state: string }>>(
      await a.get(`/api/v1/cards/${card}/preview`),
    );
    expect(preview['3']?.state).toBe('learning');

    const logId = uuidv7();
    const answer = { cardId: card, logId, rating: 3, reviewedAt: new Date().toISOString() };
    const res = ok<{ duplicate: boolean; card: { state: string; reps: number } }>(
      await a.post('/api/v1/study/answer').send(answer),
    );
    expect(res).toMatchObject({ duplicate: false, card: { state: 'learning', reps: 1 } });
    expect(
      ok<{ duplicate: boolean }>(await a.post('/api/v1/study/answer').send(answer)).duplicate,
    ).toBe(true);
    expect(
      ok<{ doneToday: { new: number } }>(await a.get('/api/v1/study/counts')).doneToday.new,
    ).toBe(1);

    const undone = ok<{ state: string; reps: number }>(
      await a.post('/api/v1/study/undo').send({ logId }),
    );
    expect(undone).toMatchObject({ state: 'new', reps: 0 });
    expectProblem(await a.post('/api/v1/study/undo').send({ logId }), 409, 'ALREADY_UNDONE');
    expect(
      ok<{ doneToday: { new: number } }>(await a.get('/api/v1/study/counts')).doneToday.new,
    ).toBe(0);
  });

  it('validates answers (logId must be UUIDv7, rating 1–4, ISO time with offset)', async () => {
    const card = notesA[1]?.cards[0]?.id;
    const base = { cardId: card, logId: uuidv7(), rating: 3, reviewedAt: new Date().toISOString() };
    expectProblem(
      await a
        .post('/api/v1/study/answer')
        .send({ ...base, logId: '0190f5f6-0000-4000-8000-000000000001' }),
      400,
      'INVALID_INPUT',
    );
    expectProblem(
      await a.post('/api/v1/study/answer').send({ ...base, rating: 5 }),
      400,
      'INVALID_INPUT',
    );
    expectProblem(
      await a.post('/api/v1/study/answer').send({ ...base, reviewedAt: '2026-12-11 10:00' }),
      400,
      'INVALID_INPUT',
    );
    expectProblem(
      await a.post('/api/v1/study/answer').send({ ...base, userId: 'x' }),
      400,
      'INVALID_INPUT',
    );
  });

  it('cram from a filter does not change the schedule', async () => {
    const cram = ok<{ id: string }[]>(
      await a
        .post('/api/v1/study/cram')
        .send({
          filter: { v: 1, target: 'card', where: { field: 'tags', cond: 'hasAny', value: [tagA] } },
          order: 'due',
        }),
    );
    expect(cram).toHaveLength(4);
    const res = ok<{ affectsSchedule: boolean; card: { state: string } }>(
      await a
        .post('/api/v1/study/answer')
        .send({
          cardId: cram[0]?.id,
          logId: uuidv7(),
          rating: 1,
          reviewedAt: new Date().toISOString(),
          mode: 'cram',
        }),
    );
    expect(res).toMatchObject({ affectsSchedule: false, card: { state: 'new' } });
  });

  it('study batch honours a saved filter but keeps global limits', async () => {
    const saved = ok<{ id: string }>(
      await a
        .post('/api/v1/saved-filters')
        .send({
          name: 'Nauka egzamin',
          definition: {
            v: 1,
            target: 'card',
            where: { field: 'tags', cond: 'hasAny', value: [tagA] },
          },
        }),
      201,
    );
    await a.patch('/api/v1/me/settings').send({ newPerDay: 2 });
    const batch = ok<unknown[]>(await a.get(`/api/v1/study/batch?savedFilterId=${saved.id}`));
    expect(batch).toHaveLength(2);
    await a.patch('/api/v1/me/settings').send({ newPerDay: 20 });
  });

  it('isolation: another user cannot answer, preview or undo A’s cards and logs', async () => {
    const card = notesA[2]?.cards[0]?.id as string;
    const logId = uuidv7();
    ok(
      await a
        .post('/api/v1/study/answer')
        .send({ cardId: card, logId, rating: 3, reviewedAt: new Date().toISOString() }),
    );
    expectProblem(
      await b
        .post('/api/v1/study/answer')
        .send({ cardId: card, logId: uuidv7(), rating: 1, reviewedAt: new Date().toISOString() }),
      404,
      'CARD_NOT_FOUND',
    );
    expectProblem(await b.get(`/api/v1/cards/${card}/preview`), 404, 'CARD_NOT_FOUND');
    expectProblem(await b.post('/api/v1/study/undo').send({ logId }), 404, 'LOG_NOT_FOUND');
    expect(
      ok<unknown[]>(await b.get('/api/v1/study/batch')).map((c) => (c as { id: string }).id),
    ).not.toContain(card);
  });
});
