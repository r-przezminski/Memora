import { parseFilter } from '@memora/filters';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDatabase, type Database } from '../../src/db/database.js';
import { StudyError, type StudyErrorCode } from '../../src/scheduling/study-errors.js';
import { StudyService } from '../../src/scheduling/study.service.js';
import { createUser, newId, openTestDb, type TestDb } from '../support/test-db.js';

// Moduł nauki na prawdziwym PostgreSQL 17. Na PGlite pomijane.

const onPostgres = inject('pgTemplate') !== null;

const NOW = new Date('2026-12-11T09:00:00.000Z'); // 10:00 w Warszawie
const DAY_END = '2026-12-12T03:00:00.000Z'; // koniec dnia logicznego (04:00 lokalnie)
const MIN = 60_000;
const at = (offsetMs: number): Date => new Date(NOW.getTime() + offsetMs);

let db: TestDb;
let kdb: Database;
let service: StudyService;

beforeAll(async () => {
  if (!onPostgres) return;
  db = await openTestDb();
  if (!db.pool) throw new Error('postgres backend without pool');
  kdb = createDatabase(db.pool);
  service = new StudyService(kdb, { enableFuzz: false });
});

afterAll(async () => {
  await db?.close();
});

async function newUser(
  settings: { newPerDay?: number; reviewsPerDay?: number; prefs?: object } = {},
): Promise<string> {
  const user = await createUser(db);
  await db.query(
    `UPDATE user_settings SET new_per_day = $2, reviews_per_day = $3, preferences = $4 WHERE user_id = $1`,
    [
      user,
      settings.newPerDay ?? 20,
      settings.reviewsPerDay ?? 200,
      JSON.stringify({ study: settings.prefs ?? {} }),
    ],
  );
  return user;
}

interface CardSpec {
  state?: 'new' | 'learning' | 'review' | 'relearning';
  due?: string | Date;
  suspended?: boolean;
  buriedUntil?: string | Date;
  lastReviewAt?: string | Date | null;
}

/** Notatka (domyślnie z jedną kartą); zwraca id kart w kolejności ord. */
async function note(
  user: string,
  cards: CardSpec[] = [{}],
  opts: { folderId?: string } = {},
): Promise<string[]> {
  const noteId = uuidv7();
  await db.query(
    `INSERT INTO notes (user_id, id, folder_id, template, fields) VALUES ($1, $2, $3, $4, '{"front":"Q","back":"A"}')`,
    [user, noteId, opts.folderId ?? null, cards.length > 1 ? 'basic_reverse' : 'basic'],
  );
  const ids: string[] = [];
  for (const [ord, spec] of cards.entries()) {
    const id = newId();
    const state = spec.state ?? 'new';
    const lastReview =
      spec.lastReviewAt !== undefined
        ? spec.lastReviewAt
        : state === 'new'
          ? null
          : at(-3 * 86_400_000);
    await db.query(
      `INSERT INTO cards (user_id, id, note_id, ord, state, due, stability, difficulty, scheduled_days, reps, lapses,
                          last_review_at, suspended_at, buried_until)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, $11, $12, $13)`,
      [
        user,
        id,
        noteId,
        ord,
        state,
        spec.due ?? NOW,
        state === 'new' ? 0 : 5,
        state === 'new' ? 0 : 5,
        state === 'review' ? 3 : 0,
        state === 'new' ? 0 : 3,
        lastReview,
        spec.suspended ? NOW : null,
        spec.buriedUntil ?? null,
      ],
    );
    ids.push(id);
  }
  return ids;
}

async function cardRow(user: string, id: string) {
  const [row] = await db.query<Record<string, unknown>>(
    `SELECT state, due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, last_review_at, buried_until
     FROM cards WHERE user_id = $1 AND id = $2`,
    [user, id],
  );
  return row;
}

async function logCount(user: string): Promise<number> {
  const [row] = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM review_logs WHERE user_id = $1`,
    [user],
  );
  return row?.n ?? -1;
}

async function expectStudyError(promise: Promise<unknown>, code: StudyErrorCode): Promise<void> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err, `expected StudyError ${code}`).toBeInstanceOf(StudyError);
  expect((err as StudyError).code).toBe(code);
}

const answer = (
  user: string,
  cardId: string,
  extra: Partial<{
    rating: 1 | 2 | 3 | 4;
    reviewedAt: Date;
    logId: string;
    mode: 'scheduled' | 'cram';
  }> = {},
) =>
  service.answerCard(
    {
      userId: user,
      cardId,
      logId: extra.logId ?? uuidv7(),
      rating: extra.rating ?? 3,
      reviewedAt: extra.reviewedAt ?? at(-MIN),
      mode: extra.mode ?? 'scheduled',
    },
    NOW,
  );

describe.skipIf(!onPostgres)('study queue', () => {
  it('counts and batch: learning first, limits, mixing, exclusions', async () => {
    const user = await newUser({ newPerDay: 3, reviewsPerDay: 4 });
    for (let i = 0; i < 6; i++) await note(user, [{ state: 'new' }]);
    for (let i = 0; i < 6; i++)
      await note(user, [{ state: 'review', due: at(-86_400_000 + i * MIN) }]);
    await note(user, [{ state: 'review', due: '2026-12-12T05:00:00Z' }]); // jutro (po końcu dnia logicznego)
    const [learnSoon] = await note(user, [{ state: 'learning', due: at(5 * MIN) }]);
    await note(user, [{ state: 'relearning', due: at(60 * MIN) }]); // poza learnAhead (20 min)
    await note(user, [{ state: 'review', due: at(-MIN), suspended: true }]);
    await note(user, [{ state: 'review', due: at(-MIN), buriedUntil: DAY_END }]);
    const [deletedCard] = await note(user, [{ state: 'review', due: at(-MIN) }]);
    await db.query(`UPDATE cards SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
      user,
      deletedCard,
    ]);

    const counts = await service.getStudyCounts(user, NOW);
    expect(counts).toEqual({
      learning: 1,
      review: 4,
      new: 3,
      doneToday: { new: 0, review: 0 },
      limits: { newPerDay: 3, reviewsPerDay: 4 },
    });

    const batch = await service.getStudyBatch(user, NOW);
    expect(batch.map((c) => c.queue)).toEqual([
      'learning',
      'review',
      'new',
      'review',
      'new',
      'review',
      'new',
      'review',
    ]);
    expect(batch[0]?.id).toBe(learnSoon);
    // powtórki od najbardziej zaległej
    const reviewDues = batch.filter((c) => c.queue === 'review').map((c) => c.due.getTime());
    expect(reviewDues).toEqual([...reviewDues].sort((a, b) => a - b));
    expect(await service.getStudyBatch(user, NOW, { limit: 2 })).toHaveLength(2);
  });

  it('newCardOrder after/before', async () => {
    const user = await newUser({ prefs: { newCardOrder: 'before' } });
    await note(user, [{ state: 'review', due: at(-MIN) }]);
    await note(user, [{ state: 'new' }]);
    expect((await service.getStudyBatch(user, NOW)).map((c) => c.queue)).toEqual(['new', 'review']);
    await db.query(
      `UPDATE user_settings SET preferences = '{"study":{"newCardOrder":"after"}}' WHERE user_id = $1`,
      [user],
    );
    expect((await service.getStudyBatch(user, NOW)).map((c) => c.queue)).toEqual(['review', 'new']);
  });

  it('daily limits count today’s logs only and skip voided (undone) answers', async () => {
    const user = await newUser({ newPerDay: 3, reviewsPerDay: 10 });
    const fresh = [];
    for (let i = 0; i < 5; i++) fresh.push(...(await note(user, [{ state: 'new' }])));
    const first = await answer(user, fresh[0] as string);
    await answer(user, fresh[1] as string);
    // odpowiedź z wczoraj (poprzedni dzień logiczny) nie liczy się do dzisiejszego limitu
    await answer(user, fresh[2] as string, { reviewedAt: new Date('2026-12-11T02:00:00Z') });

    let counts = await service.getStudyCounts(user, NOW);
    expect(counts.doneToday).toEqual({ new: 2, review: 0 });
    expect(counts.new).toBe(1);

    await service.undoReview(user, first.logId);
    counts = await service.getStudyCounts(user, NOW);
    expect(counts.doneToday).toEqual({ new: 1, review: 0 });
    expect(counts.new).toBe(2);
  });

  it('a card filter narrows the queue but cannot bypass global limits', async () => {
    const user = await newUser({ newPerDay: 3 });
    const folder = newId();
    await db.query(`INSERT INTO folders (user_id, id, name) VALUES ($1, $2, 'F')`, [user, folder]);
    const inFolder = [
      ...(await note(user, [{}], { folderId: folder })),
      ...(await note(user, [{}], { folderId: folder })),
    ];
    const outside = [...(await note(user)), ...(await note(user))];
    const filter = parseFilter({
      v: 1,
      target: 'card',
      where: { field: 'folder', cond: 'in', value: [folder] },
    });

    expect((await service.getStudyBatch(user, NOW, { filter })).map((c) => c.id).sort()).toEqual(
      [...inFolder].sort(),
    );
    await answer(user, outside[0] as string);
    await answer(user, outside[1] as string);
    expect((await service.getStudyCounts(user, NOW, filter)).new).toBe(1);
    expect(await service.getStudyBatch(user, NOW, { filter })).toHaveLength(1);
  });
});

describe.skipIf(!onPostgres)('answerCard', () => {
  it('schedules from reviewedAt and stores a full "before" snapshot', async () => {
    const user = await newUser();
    const [card] = await note(user);
    const before = await cardRow(user, card as string);
    const reviewedAt = at(-2 * MIN);
    const res = await answer(user, card as string, { reviewedAt });
    expect(res).toMatchObject({ duplicate: false, stale: false, affectsSchedule: true });
    expect(res.card.state).toBe('learning');
    expect(res.card.due.toISOString()).toBe(
      new Date(reviewedAt.getTime() + 10 * MIN).toISOString(),
    );

    // stan w bazie = stan zwrócony (precyzja po zapisie i odczycie)
    const after = await cardRow(user, card as string);
    expect((after?.['due'] as Date).toISOString()).toBe(res.card.due.toISOString());
    expect(after?.['stability']).toBe(res.card.stability);
    expect(after?.['difficulty']).toBe(res.card.difficulty);

    const [log] = await db.query<Record<string, unknown>>(
      `SELECT * FROM review_logs WHERE user_id = $1 AND id = $2`,
      [user, res.logId],
    );
    expect(log).toMatchObject({
      state_before: 'new',
      reps_before: 0,
      mode: 'scheduled',
      affects_schedule: true,
      rating: 3,
    });
    expect((log?.['due_before'] as Date).toISOString()).toBe(
      (before?.['due'] as Date).toISOString(),
    );
    expect((log?.['reviewed_at'] as Date).toISOString()).toBe(reviewedAt.toISOString());
  });

  it('is idempotent per logId (retry returns the current state, nothing changes)', async () => {
    const user = await newUser();
    const [card] = await note(user);
    const logId = uuidv7();
    const first = await answer(user, card as string, { logId });
    const second = await answer(user, card as string, { logId, rating: 1 });
    expect(second.duplicate).toBe(true);
    expect(second.card).toEqual(first.card);
    expect(await logCount(user)).toBe(1);
    // ten sam logId dla innej karty to błąd
    const [other] = await note(user);
    await expectStudyError(answer(user, other as string, { logId }), 'INVALID_INPUT');
  });

  it('two concurrent requests with the same logId: one write, one duplicate', async () => {
    const user = await newUser();
    const [card] = await note(user);
    const logId = uuidv7();
    const results = await Promise.all([
      answer(user, card as string, { logId }),
      answer(user, card as string, { logId }),
    ]);
    expect(results.map((r) => r.duplicate).sort()).toEqual([false, true]);
    expect(await logCount(user)).toBe(1);
    expect((await cardRow(user, card as string))?.['reps']).toBe(1);
  });

  it('the same logId sent concurrently for two different cards: one write, one INVALID_INPUT', async () => {
    const user = await newUser();
    const [c1] = await note(user);
    const [c2] = await note(user);
    const logId = uuidv7();
    const results = await Promise.allSettled([
      answer(user, c1 as string, { logId }),
      answer(user, c2 as string, { logId }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected');
    expect((rejected as PromiseRejectedResult).reason).toMatchObject({ code: 'INVALID_INPUT' });
    expect(await logCount(user)).toBe(1);
  });

  it('two concurrent different answers on one card: no lost update', async () => {
    const user = await newUser();
    const [card] = await note(user, [{ state: 'review', due: at(-MIN) }]);
    const t1 = at(-2 * MIN);
    const t2 = at(-MIN);
    await Promise.all([
      answer(user, card as string, { reviewedAt: t1, rating: 3 }),
      answer(user, card as string, { reviewedAt: t2, rating: 1 }),
    ]);
    const logs = await db.query<{ affects_schedule: boolean; reviewed_at: Date }>(
      `SELECT affects_schedule, reviewed_at FROM review_logs WHERE user_id = $1 ORDER BY received_at`,
      [user],
    );
    expect(logs).toHaveLength(2);
    const affecting = logs.filter((l) => l.affects_schedule).length;
    const row = await cardRow(user, card as string);
    // reps rosną dokładnie o liczbę odpowiedzi, które zmieniły harmonogram (druga mogła okazać się "stale")
    expect(row?.['reps']).toBe(3 + affecting);
    expect((row?.['last_review_at'] as Date).toISOString()).toBe(t2.toISOString());
  });

  it('cram: log only, schedule and daily counts untouched', async () => {
    const user = await newUser();
    const [card] = await note(user, [{ state: 'review', due: at(5 * 86_400_000) }]);
    const before = await cardRow(user, card as string);
    const res = await answer(user, card as string, { mode: 'cram', rating: 1 });
    expect(res).toMatchObject({ affectsSchedule: false, stale: false });
    expect(await cardRow(user, card as string)).toEqual(before);
    expect((await service.getStudyCounts(user, NOW)).doneToday).toEqual({ new: 0, review: 0 });
    expect(await logCount(user)).toBe(1);
  });

  it('stale answer (from another device) is logged but does not move the schedule', async () => {
    const user = await newUser();
    const [card] = await note(user, [
      { state: 'review', due: at(-MIN), lastReviewAt: at(-30 * MIN) },
    ]);
    const before = await cardRow(user, card as string);
    const res = await answer(user, card as string, { reviewedAt: at(-60 * MIN), rating: 1 });
    expect(res).toMatchObject({ stale: true, affectsSchedule: false });
    expect(await cardRow(user, card as string)).toEqual(before);
  });

  it('a future client time is clamped to server time', async () => {
    const user = await newUser();
    const [card] = await note(user);
    const res = await answer(user, card as string, { reviewedAt: at(86_400_000) });
    const [log] = await db.query<{ reviewed_at: Date }>(
      `SELECT reviewed_at FROM review_logs WHERE user_id = $1 AND id = $2`,
      [user, res.logId],
    );
    expect(log?.reviewed_at.toISOString()).toBe(NOW.toISOString());
  });

  it('buries siblings until the end of the logical day (and they leave the queue)', async () => {
    const user = await newUser();
    const [front, back] = await note(user, [{ state: 'new' }, { state: 'new' }]);
    const res = await answer(user, front as string);
    expect(((await cardRow(user, back as string))?.['buried_until'] as Date).toISOString()).toBe(
      DAY_END,
    );
    const [log] = await db.query<{ buried_siblings: string[]; buried_until_set: Date }>(
      `SELECT buried_siblings, buried_until_set FROM review_logs WHERE user_id = $1 AND id = $2`,
      [user, res.logId],
    );
    expect(log?.buried_siblings).toEqual([back]);
    expect((await service.getStudyBatch(user, NOW)).map((c) => c.id)).not.toContain(back);
  });

  it('does not bury siblings when the preference is off', async () => {
    const user = await newUser({ prefs: { burySiblings: false } });
    const [front, back] = await note(user, [{ state: 'new' }, { state: 'new' }]);
    await answer(user, front as string);
    expect((await cardRow(user, back as string))?.['buried_until']).toBeNull();
  });

  it('errors: unknown user, another user’s card, invalid input', async () => {
    const user = await newUser();
    const other = await newUser();
    const [othersCard] = await note(other);
    await expectStudyError(answer(newId(), othersCard as string), 'USER_NOT_FOUND');
    await expectStudyError(answer(user, othersCard as string), 'CARD_NOT_FOUND');
    await expectStudyError(
      answer(user, othersCard as string, { logId: newId() /* v4, nie v7 */ }),
      'INVALID_INPUT',
    );
    await expectStudyError(answer(user, othersCard as string, { rating: 5 as 1 }), 'INVALID_INPUT');
    expect(await logCount(other)).toBe(0);
  });
});

describe.skipIf(!onPostgres)('undoReview', () => {
  it('restores the exact snapshot; second undo is ALREADY_UNDONE', async () => {
    const user = await newUser();
    const [card] = await note(user, [{ state: 'review', due: at(-MIN) }]);
    const before = await cardRow(user, card as string);
    const res = await answer(user, card as string, { rating: 1 });
    expect((await cardRow(user, card as string))?.['state']).toBe('relearning');
    const undone = await service.undoReview(user, res.logId);
    expect(await cardRow(user, card as string)).toEqual(before);
    expect(undone.state).toBe('review');
    await expectStudyError(service.undoReview(user, res.logId), 'ALREADY_UNDONE');
  });

  it('only the latest active answer of a card can be undone', async () => {
    const user = await newUser();
    const [card] = await note(user);
    const original = await cardRow(user, card as string);
    const a1 = await answer(user, card as string, { reviewedAt: at(-10 * MIN) });
    const a2 = await answer(user, card as string, { reviewedAt: at(-MIN) });
    await expectStudyError(service.undoReview(user, a1.logId), 'UNDO_NOT_LATEST');
    await service.undoReview(user, a2.logId);
    await service.undoReview(user, a1.logId);
    expect(await cardRow(user, card as string)).toEqual(original);
  });

  it('un-buries siblings only if the bury set by that answer is still in place', async () => {
    const user = await newUser();
    const [front, back, third] = await note(user, [
      { state: 'new' },
      { state: 'new' },
      { state: 'new' },
    ]);
    const res = await answer(user, front as string);
    // trzecia karta została w międzyczasie odłożona ręcznie na dłużej
    await db.query(
      `UPDATE cards SET buried_until = '2026-12-20T00:00:00Z' WHERE user_id = $1 AND id = $2`,
      [user, third],
    );
    await service.undoReview(user, res.logId);
    expect((await cardRow(user, back as string))?.['buried_until']).toBeNull();
    expect(((await cardRow(user, third as string))?.['buried_until'] as Date).toISOString()).toBe(
      '2026-12-20T00:00:00.000Z',
    );
  });

  it('errors: unknown log, another user’s log', async () => {
    const user = await newUser();
    const other = await newUser();
    const [card] = await note(other);
    const res = await answer(other, card as string);
    await expectStudyError(service.undoReview(user, res.logId), 'LOG_NOT_FOUND');
    await expectStudyError(service.undoReview(user, uuidv7()), 'LOG_NOT_FOUND');
    await expectStudyError(service.undoReview(user, 'nope'), 'INVALID_INPUT');
  });
});

describe.skipIf(!onPostgres)('previewCard and cram batch', () => {
  it('preview returns the state after each rating and writes nothing', async () => {
    const user = await newUser();
    const [card] = await note(user);
    const preview = await service.previewCard(user, card as string, NOW);
    expect(preview[1].state).toBe('learning');
    expect(preview[3].due.toISOString()).toBe(at(10 * MIN).toISOString());
    expect(preview[4].state).toBe('review');
    expect(preview[4].scheduledDays).toBeGreaterThan(0);
    expect(await logCount(user)).toBe(0);
    const other = await newUser();
    await expectStudyError(service.previewCard(other, card as string, NOW), 'CARD_NOT_FOUND');
  });

  it('cram batch ignores due dates and limits but respects the filter and suspension', async () => {
    const user = await newUser({ newPerDay: 0, reviewsPerDay: 0 });
    const [future] = await note(user, [{ state: 'review', due: at(30 * 86_400_000) }]);
    const [fresh] = await note(user);
    await note(user, [{ state: 'review', due: at(-MIN), suspended: true }]);
    expect(await service.getStudyBatch(user, NOW)).toHaveLength(0);
    const all = parseFilter({ v: 1, target: 'card' });
    expect(
      (await service.getCramBatch(user, all, { order: 'due' })).map((c) => c.id).sort(),
    ).toEqual([future, fresh].sort());
    const onlyReview = parseFilter({
      v: 1,
      target: 'card',
      where: { field: 'state', cond: 'in', value: ['review'] },
    });
    expect((await service.getCramBatch(user, onlyReview)).map((c) => c.id)).toEqual([future]);
  });
});
