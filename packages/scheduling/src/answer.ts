import type { Rating, ReviewMode, Scheduler, SchedulingCard, SchedulingState } from './types.js';

// applyAnswer: czysta decyzja, co zrobić z odpowiedzią. Zapis (transakcja, blokada karty,
// idempotencja po logId) robi serwis w API.
//
// Reguły:
// - cram: tylko log (affectsSchedule = false), harmonogram bez zmian;
// - czas z przyszłości (zegar klienta przed serwerem) jest ucinany do "teraz";
// - odpowiedź "stale" (reviewedAt <= ostatnia powtórka karty, np. z drugiego urządzenia)
//   trafia do logu, ale NIE zmienia harmonogramu i nie liczy się do limitów;
// - harmonogram liczony od reviewedAt, nie od chwili dotarcia na serwer;
// - przy odpowiedzi zmieniającej harmonogram rodzeństwo karty jest odkładane do końca dnia
//   logicznego (jeśli użytkownik ma włączone burySiblings).

export interface AnswerInput {
  readonly card: SchedulingCard;
  readonly rating: Rating;
  /** Czas odpowiedzi według klienta. */
  readonly reviewedAt: Date;
  /** Czas serwera. */
  readonly now: Date;
  readonly mode: ReviewMode;
  readonly scheduler: Scheduler;
  /** Koniec bieżącego dnia logicznego (resolveDay(...).end dla reviewedAt). */
  readonly dayEnd: Date;
  readonly burySiblings: boolean;
}

export interface AnswerOutcome {
  /** reviewedAt po ucięciu przyszłości. */
  readonly reviewedAt: Date;
  readonly affectsSchedule: boolean;
  readonly stale: boolean;
  /** Nowy stan karty albo null, gdy harmonogram się nie zmienia. */
  readonly next: SchedulingState | null;
  /** Do kiedy odłożyć rodzeństwo (null = nie odkładać). */
  readonly buryUntil: Date | null;
}

export function applyAnswer(input: AnswerInput): AnswerOutcome {
  const reviewedAt =
    input.reviewedAt.getTime() > input.now.getTime()
      ? new Date(input.now.getTime())
      : new Date(input.reviewedAt.getTime());

  if (input.mode === 'cram') {
    return { reviewedAt, affectsSchedule: false, stale: false, next: null, buryUntil: null };
  }

  const last = input.card.lastReviewAt;
  if (last !== null && reviewedAt.getTime() <= last.getTime()) {
    return { reviewedAt, affectsSchedule: false, stale: true, next: null, buryUntil: null };
  }

  const next = input.scheduler.next(input.card, input.rating, reviewedAt);
  return {
    reviewedAt,
    affectsSchedule: true,
    stale: false,
    next,
    buryUntil: input.burySiblings ? new Date(input.dayEnd.getTime()) : null,
  };
}
