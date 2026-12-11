import { DefaultScheduler } from 'ts-fsrs';
import type {
  CardState,
  Rating,
  RatingPreview,
  Scheduler,
  SchedulingCard,
  SchedulingState,
} from './types.js';

// Adapter ts-fsrs → Scheduler. Jedyny plik w repo, który importuje ts-fsrs.
// Używamy jawnie modelu FSRS-6 (decyzja D-26): schemat ze specyfikacji przechowuje stability,
// difficulty i całkowite scheduled_days; FSRS-7 (domyślny w ts-fsrs 6) wymaga dodatkowego stanu
// (stabilityFast) i ułamkowych interwałów.

export interface FsrsOptions {
  /** Docelowa retencja 0.70–0.99 (user_settings.desired_retention). */
  readonly retention: number;
  /** Wagi modelu (user_settings.fsrs_params); brak = domyślne wagi FSRS-6. */
  readonly params?: readonly number[] | null;
  /** Losowe rozrzucenie długich interwałów. Klient offline: zawsze false. */
  readonly enableFuzz: boolean;
  readonly maximumInterval?: number;
}

/** ts-fsrs: State 0 New, 1 Learning, 2 Review, 3 Relearning. */
const STATE_TO_NUM: Record<CardState, number> = { new: 0, learning: 1, review: 2, relearning: 3 };
const NUM_TO_STATE: readonly CardState[] = ['new', 'learning', 'review', 'relearning'];
const SCHEDULE_STATUS: Record<CardState, string> = {
  new: 'new',
  learning: 'learning',
  review: 'review',
  relearning: 'learning',
};

interface FsrsCard {
  cardId: string;
  state: number;
  scheduleStatus: string;
  dueAt: Date;
  lastReviewAt: Date | null;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  scheduledDays: number;
  learningStep: number;
}

function toFsrs(card: SchedulingCard): FsrsCard {
  return {
    cardId: card.id,
    state: STATE_TO_NUM[card.state],
    scheduleStatus: SCHEDULE_STATUS[card.state],
    dueAt: card.due,
    lastReviewAt: card.lastReviewAt,
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    scheduledDays: card.scheduledDays,
    learningStep: card.learningSteps,
  };
}

function fromFsrs(card: FsrsCard): SchedulingState {
  const state = NUM_TO_STATE[card.state];
  if (!state) throw new Error(`Unknown FSRS state ${card.state}`);
  return {
    state,
    due: new Date(card.dueAt.getTime()),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: Math.round(card.scheduledDays),
    learningSteps: card.learningStep,
    reps: card.reps,
    lapses: card.lapses,
    lastReviewAt: card.lastReviewAt ? new Date(card.lastReviewAt.getTime()) : null,
  };
}

export async function createFsrsScheduler(options: FsrsOptions): Promise<Scheduler> {
  const engine = await DefaultScheduler({
    version: 'FSRS-6',
    desiredRetention: options.retention,
    enableFuzz: options.enableFuzz,
    enableShortTerm: true,
    learningSteps: ['1m', '10m'],
    relearningSteps: ['10m'],
    maximumInterval: options.maximumInterval ?? 36_500,
    ...(options.params ? { weights: [...options.params] } : {}),
  });

  // Typy ts-fsrs 6 są generyczne względem wersji modelu; adapter operuje na jawnym kształcie FsrsCard.
  const review = engine.review as unknown as (input: {
    card: FsrsCard;
    grade: number;
    now: Date;
  }) => {
    card: FsrsCard;
  };
  const preview = engine.preview as unknown as (input: { card: FsrsCard; now: Date }) => Iterable<{
    grade: number;
    card: FsrsCard;
  }>;

  return {
    next(card, rating, at) {
      return fromFsrs(review.call(engine, { card: toFsrs(card), grade: rating, now: at }).card);
    },
    preview(card, at) {
      const out: Partial<Record<Rating, SchedulingState>> = {};
      for (const item of preview.call(engine, { card: toFsrs(card), now: at })) {
        out[item.grade as Rating] = fromFsrs(item.card);
      }
      if (!out[1] || !out[2] || !out[3] || !out[4])
        throw new Error('FSRS preview did not return 4 ratings');
      return out as RatingPreview;
    },
  };
}
