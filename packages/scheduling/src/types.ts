// Typy harmonogramu niezależne od biblioteki FSRS (niezmiennik 9: FSRS tylko za interfejsem Scheduler).

export const CARD_STATES = ['new', 'learning', 'review', 'relearning'] as const;
export type CardState = (typeof CARD_STATES)[number];

/** 1 = Again, 2 = Hard, 3 = Good, 4 = Easy. */
export const RATINGS = [1, 2, 3, 4] as const;
export type Rating = (typeof RATINGS)[number];

export type ReviewMode = 'scheduled' | 'cram';

/** Stan harmonogramu karty (odpowiada kolumnom tabeli cards). */
export interface SchedulingState {
  readonly state: CardState;
  readonly due: Date;
  readonly stability: number;
  readonly difficulty: number;
  readonly scheduledDays: number;
  readonly learningSteps: number;
  readonly reps: number;
  readonly lapses: number;
  readonly lastReviewAt: Date | null;
}

export interface SchedulingCard extends SchedulingState {
  readonly id: string;
}

export type RatingPreview = Readonly<Record<Rating, SchedulingState>>;

/** Jedyny punkt styku z algorytmem powtórek. Serwer jest źródłem prawdy harmonogramu. */
export interface Scheduler {
  /** Stan karty po odpowiedzi `rating` udzielonej w chwili `at`. Nie mutuje wejścia. */
  next(card: SchedulingCard, rating: Rating, at: Date): SchedulingState;
  /** Stan po każdej z 4 ocen (etykiety przycisków). Nic nie zapisuje. */
  preview(card: SchedulingCard, at: Date): RatingPreview;
}
