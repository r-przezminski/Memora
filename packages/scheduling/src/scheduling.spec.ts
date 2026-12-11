import { beforeAll, describe, expect, it } from 'vitest';
import { applyAnswer } from './answer.js';
import { createFsrsScheduler } from './fsrs.js';
import {
  DEFAULT_STUDY_PREFERENCES,
  orderQueue,
  readStudyPreferences,
  studyPreferencesSchema,
} from './queue.js';
import type { Scheduler, SchedulingCard } from './types.js';

const NOW = new Date('2026-12-11T09:00:00.000Z');
const MIN = 60_000;
const DAY = 86_400_000;

const newCard = (over: Partial<SchedulingCard> = {}): SchedulingCard => ({
  id: '0190f5f6-0000-7000-8000-000000000001',
  state: 'new',
  due: NOW,
  stability: 0,
  difficulty: 0,
  scheduledDays: 0,
  learningSteps: 0,
  reps: 0,
  lapses: 0,
  lastReviewAt: null,
  ...over,
});

const reviewCard = (over: Partial<SchedulingCard> = {}): SchedulingCard =>
  newCard({
    state: 'review',
    due: NOW,
    stability: 10,
    difficulty: 5,
    scheduledDays: 10,
    reps: 5,
    lapses: 1,
    lastReviewAt: new Date(NOW.getTime() - 10 * DAY),
    ...over,
  });

let fsrs: Scheduler;

beforeAll(async () => {
  fsrs = await createFsrsScheduler({ retention: 0.9, enableFuzz: false });
});

describe('FSRS adapter (contract)', () => {
  it('new card + Good → learning, due in ~10 minutes', () => {
    const next = fsrs.next(newCard(), 3, NOW);
    expect(next.state).toBe('learning');
    expect(next.due.getTime() - NOW.getTime()).toBe(10 * MIN);
    expect(next.reps).toBe(1);
    expect(next.lastReviewAt?.toISOString()).toBe(NOW.toISOString());
    expect(next.stability).toBeGreaterThan(0);
  });

  it('review card + Again → relearning, lapses + 1', () => {
    const next = fsrs.next(reviewCard(), 1, NOW);
    expect(next.state).toBe('relearning');
    expect(next.lapses).toBe(2);
    expect(next.reps).toBe(6);
    expect(next.due.getTime() - NOW.getTime()).toBe(10 * MIN);
  });

  it('review card + Good → review with a whole-day interval', () => {
    const next = fsrs.next(reviewCard(), 3, NOW);
    expect(next.state).toBe('review');
    expect(Number.isInteger(next.scheduledDays)).toBe(true);
    expect(next.scheduledDays).toBeGreaterThan(10);
  });

  it('preview matches next for every rating when fuzz is off', () => {
    for (const card of [
      newCard(),
      reviewCard(),
      reviewCard({ state: 'relearning', learningSteps: 0 }),
    ]) {
      const preview = fsrs.preview(card, NOW);
      for (const rating of [1, 2, 3, 4] as const) {
        expect(preview[rating], `${card.state} / ${rating}`).toEqual(fsrs.next(card, rating, NOW));
      }
    }
  });

  it('does not mutate the input card', () => {
    const card = reviewCard();
    fsrs.next(card, 1, NOW);
    fsrs.preview(card, NOW);
    expect(card).toEqual(reviewCard()); // fabryka jest deterministyczna
  });

  it('results survive a millisecond-precision round trip (as stored in Postgres)', () => {
    const next = fsrs.next(newCard(), 4, NOW);
    expect(next.due.getTime() % 1).toBe(0);
    expect(new Date(next.due.toISOString()).getTime()).toBe(next.due.getTime());
  });

  it('higher retention gives shorter intervals', async () => {
    const strict = await createFsrsScheduler({ retention: 0.97, enableFuzz: false });
    expect(strict.next(reviewCard(), 3, NOW).scheduledDays).toBeLessThan(
      fsrs.next(reviewCard(), 3, NOW).scheduledDays,
    );
  });
});

describe('applyAnswer', () => {
  const base = {
    rating: 3 as const,
    now: NOW,
    mode: 'scheduled' as const,
    dayEnd: new Date('2026-12-12T03:00:00.000Z'),
    burySiblings: true,
  };

  it('scheduled answer: schedules from reviewedAt and buries siblings until end of day', () => {
    const reviewedAt = new Date(NOW.getTime() - 5 * MIN);
    const out = applyAnswer({ ...base, card: newCard(), reviewedAt, scheduler: fsrs });
    expect(out.affectsSchedule).toBe(true);
    expect(out.stale).toBe(false);
    expect(out.next?.lastReviewAt?.toISOString()).toBe(reviewedAt.toISOString());
    expect(out.next?.due.getTime()).toBe(reviewedAt.getTime() + 10 * MIN);
    expect(out.buryUntil?.toISOString()).toBe('2026-12-12T03:00:00.000Z');
  });

  it('does not bury siblings when the preference is off', () => {
    const out = applyAnswer({
      ...base,
      burySiblings: false,
      card: newCard(),
      reviewedAt: NOW,
      scheduler: fsrs,
    });
    expect(out.buryUntil).toBeNull();
  });

  it('clamps a future client time to server now', () => {
    const out = applyAnswer({
      ...base,
      card: newCard(),
      reviewedAt: new Date(NOW.getTime() + DAY),
      scheduler: fsrs,
    });
    expect(out.reviewedAt.toISOString()).toBe(NOW.toISOString());
    expect(out.next?.lastReviewAt?.toISOString()).toBe(NOW.toISOString());
  });

  it('cram: log only, schedule untouched', () => {
    const out = applyAnswer({
      ...base,
      mode: 'cram',
      card: reviewCard(),
      reviewedAt: NOW,
      scheduler: fsrs,
    });
    expect(out).toMatchObject({
      affectsSchedule: false,
      stale: false,
      next: null,
      buryUntil: null,
    });
  });

  it('stale answer (not newer than the last review) does not move the schedule', () => {
    const card = reviewCard({ lastReviewAt: NOW });
    for (const reviewedAt of [NOW, new Date(NOW.getTime() - MIN)]) {
      const out = applyAnswer({ ...base, card, reviewedAt, scheduler: fsrs });
      expect(out).toMatchObject({
        affectsSchedule: false,
        stale: true,
        next: null,
        buryUntil: null,
      });
    }
  });
});

describe('orderQueue', () => {
  const parts = { learning: ['L1', 'L2'], review: ['R1', 'R2', 'R3', 'R4'], fresh: ['N1', 'N2'] };

  it('learning always first; after / before', () => {
    expect(orderQueue(parts, 'after', 100)).toEqual([
      'L1',
      'L2',
      'R1',
      'R2',
      'R3',
      'R4',
      'N1',
      'N2',
    ]);
    expect(orderQueue(parts, 'before', 100)).toEqual([
      'L1',
      'L2',
      'N1',
      'N2',
      'R1',
      'R2',
      'R3',
      'R4',
    ]);
  });

  it('mix spreads new cards evenly between reviews', () => {
    expect(orderQueue(parts, 'mix', 100)).toEqual(['L1', 'L2', 'R1', 'N1', 'R2', 'R3', 'N2', 'R4']);
    expect(orderQueue({ learning: [], review: [], fresh: ['N1'] }, 'mix', 10)).toEqual(['N1']);
    expect(orderQueue({ learning: [], review: ['R1'], fresh: [] }, 'mix', 10)).toEqual(['R1']);
  });

  it('respects the batch limit', () => {
    expect(orderQueue(parts, 'mix', 3)).toEqual(['L1', 'L2', 'R1']);
    expect(orderQueue(parts, 'mix', 0)).toEqual([]);
  });
});

describe('study preferences', () => {
  it('defaults when missing or invalid; valid fields are kept', () => {
    expect(readStudyPreferences(null)).toEqual(DEFAULT_STUDY_PREFERENCES);
    expect(
      readStudyPreferences({
        study: { learnAheadMinutes: 500, burySiblings: false, newCardOrder: 'weird' },
      }),
    ).toEqual({
      learnAheadMinutes: 20,
      burySiblings: false,
      newCardOrder: 'mix',
    });
  });

  it('strict schema for writes', () => {
    expect(
      studyPreferencesSchema.safeParse({
        learnAheadMinutes: 10,
        burySiblings: true,
        newCardOrder: 'after',
      }).success,
    ).toBe(true);
    expect(
      studyPreferencesSchema.safeParse({
        learnAheadMinutes: 10,
        burySiblings: true,
        newCardOrder: 'after',
        x: 1,
      }).success,
    ).toBe(false);
  });
});
