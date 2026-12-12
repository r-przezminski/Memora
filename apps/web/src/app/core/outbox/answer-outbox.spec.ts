import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SessionService } from '../auth/session.service';
import { AnswerOutbox, backoffMs, type AnswerBody } from './answer-outbox';

const USER = '00000000-0000-7000-8000-0000000000aa';
const profile = {
  id: USER,
  email: 'a@example.com',
  emailVerified: true,
  displayName: null,
  timezone: 'UTC',
  dayStartHour: 4,
};
const answer = (n: number, cardId = `card-${n}`): AnswerBody => ({
  cardId,
  logId: `01a26958-0000-7000-8000-${String(n).padStart(12, '0')}`,
  rating: 3,
  reviewedAt: '2026-12-12T10:00:00.000Z',
  durationMs: 1000,
  mode: 'scheduled',
});
const tick = () => new Promise((r) => setTimeout(r, 0));

async function nextAnswerRequest(http: HttpTestingController) {
  for (let i = 0; i < 50; i++) {
    const [req] = http.match('/api/v1/study/answer');
    if (req) return req;
    await tick();
  }
  throw new Error('no answer request');
}

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const http = TestBed.inject(HttpTestingController);
  TestBed.inject(SessionService).setProfile(profile);
  const outbox = TestBed.inject(AnswerOutbox);
  TestBed.tick(); // efekt powiązania z kontem
  return { http, outbox };
}

describe('AnswerOutbox', () => {
  beforeEach(() => localStorage.clear());

  it('sends in order with the same logId, retries after a network error, resolves on confirmation', async () => {
    const { http, outbox } = setup();
    const confirmed = outbox.enqueue(answer(1));
    outbox.enqueue(answer(2));
    expect(outbox.pendingCount()).toBe(2);
    expect(outbox.isPending('card-1')).toBe(true);

    const first = await nextAnswerRequest(http);
    expect(first.request.body).toMatchObject({ logId: answer(1).logId });
    first.error(new ProgressEvent('error')); // zerwana sieć
    await tick();
    expect(outbox.entries()[0]).toMatchObject({ status: 'pending', attempts: 1 });
    expect(http.match('/api/v1/study/answer')).toHaveLength(0); // druga czeka za pierwszą

    outbox.retryNow();
    const again = await nextAnswerRequest(http);
    expect(again.request.body.logId).toBe(answer(1).logId); // ten sam logId
    again.flush({
      logId: answer(1).logId,
      duplicate: true,
      stale: false,
      affectsSchedule: true,
      card: {},
    });
    await expect(confirmed).resolves.toBeUndefined(); // duplikat = sukces
    const second = await nextAnswerRequest(http);
    second.flush({
      logId: answer(2).logId,
      duplicate: false,
      stale: false,
      affectsSchedule: true,
      card: {},
    });
    await tick();
    expect(outbox.pendingCount()).toBe(0);
    expect(localStorage.getItem(`memora.outbox.${USER}`)).toBeNull();
  });

  it('persists across reloads: a new instance picks up unsent answers (also ones that were in flight)', async () => {
    const stored = [
      { answer: answer(7), status: 'sending', attempts: 0, nextAttemptAt: 0, error: null },
      {
        answer: answer(8),
        status: 'failed',
        attempts: 1,
        nextAttemptAt: 0,
        error: { status: 404, code: 'CARD_NOT_FOUND' },
      },
    ];
    localStorage.setItem(`memora.outbox.${USER}`, JSON.stringify(stored));
    const { http, outbox } = setup();
    const req = await nextAnswerRequest(http);
    expect(req.request.body.logId).toBe(answer(7).logId);
    req.flush({
      logId: answer(7).logId,
      duplicate: true,
      stale: false,
      affectsSchedule: true,
      card: {},
    });
    await tick();
    expect(outbox.pendingCount()).toBe(0);
    expect(outbox.failed()).toHaveLength(1); // odrzucona zostaje widoczna
    expect(JSON.parse(localStorage.getItem(`memora.outbox.${USER}`) ?? '[]')).toHaveLength(1);
  });

  it('permanent errors are kept as failed (never silently dropped) and do not block the queue', async () => {
    const { http, outbox } = setup();
    const rejected = outbox.enqueue(answer(1)).catch((e: unknown) => e);
    outbox.enqueue(answer(2));
    (await nextAnswerRequest(http)).flush(
      { code: 'CARD_NOT_FOUND', title: 'Not found' },
      { status: 404, statusText: 'x' },
    );
    expect(await rejected).toMatchObject({ status: 404 });
    (await nextAnswerRequest(http)).flush({
      logId: answer(2).logId,
      duplicate: false,
      stale: false,
      affectsSchedule: true,
      card: {},
    });
    await tick();
    expect(outbox.failed().map((e) => e.answer.logId)).toEqual([answer(1).logId]);
    expect(outbox.remove(answer(1).logId)).toBe(true);
    expect(outbox.entries()).toHaveLength(0);
  });

  it('401 pauses until the same account signs in again; 429 waits for Retry-After', async () => {
    const { http, outbox } = setup();
    outbox.enqueue(answer(1));
    (await nextAnswerRequest(http)).flush(
      { code: 'UNAUTHORIZED' },
      { status: 401, statusText: 'x' },
    );
    await tick();
    expect(outbox.paused()).toBe(true);
    expect(outbox.entries()[0]?.status).toBe('pending');
    TestBed.inject(SessionService).setProfile({ ...profile }); // ponowne zalogowanie
    TestBed.tick();
    const resumed = await nextAnswerRequest(http);
    resumed.flush(
      { code: 'RATE_LIMITED' },
      { status: 429, statusText: 'x', headers: { 'Retry-After': '30' } },
    );
    await tick();
    const entry = outbox.entries()[0];
    expect(entry?.status).toBe('pending');
    expect((entry?.nextAttemptAt ?? 0) - Date.now()).toBeGreaterThan(25_000);
    expect(backoffMs(1)).toBe(1000);
    expect(backoffMs(10)).toBe(60_000);
  });

  it('remove() drops an unsent answer (undo before sending) but not one in flight', async () => {
    const { http, outbox } = setup();
    outbox.enqueue(answer(1));
    outbox.enqueue(answer(2));
    await nextAnswerRequest(http); // answer(1) w locie
    expect(outbox.remove(answer(1).logId)).toBe(false);
    expect(outbox.remove(answer(2).logId)).toBe(true);
    expect(outbox.isPending('card-2')).toBe(false);
  });
});
