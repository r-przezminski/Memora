import * as z from 'zod/mini';

// Ustawienia nauki (user_settings.preferences.study) i układanie kolejki sesji – czyste funkcje.

export const NEW_CARD_ORDERS = ['mix', 'after', 'before'] as const;
export type NewCardOrder = (typeof NEW_CARD_ORDERS)[number];

export interface StudyPreferences {
  /** Ile minut naprzód pokazywać karty w nauce (learning/relearning), 0–120. */
  readonly learnAheadMinutes: number;
  /** Odkładać rodzeństwo karty do końca dnia po odpowiedzi. */
  readonly burySiblings: boolean;
  /** Kolejność nowych kart względem powtórek. */
  readonly newCardOrder: NewCardOrder;
}

export const DEFAULT_STUDY_PREFERENCES: StudyPreferences = {
  learnAheadMinutes: 20,
  burySiblings: true,
  newCardOrder: 'mix',
};

/** Ścisły schemat do walidacji zapisu (API ustawień). zod/mini: API funkcyjne, dobrze się tree-shake'uje. */
export const studyPreferencesSchema = z.strictObject({
  learnAheadMinutes: z.int().check(z.minimum(0), z.maximum(120)),
  burySiblings: z.boolean(),
  newCardOrder: z.enum(NEW_CARD_ORDERS),
});

/**
 * Odczyt tolerancyjny: brakujące lub błędne pola zastępujemy domyślnymi, żeby uszkodzone
 * preferencje nie blokowały nauki. Zapis waliduje studyPreferencesSchema.
 */
export function readStudyPreferences(preferences: unknown): StudyPreferences {
  const study =
    typeof preferences === 'object' && preferences !== null
      ? (preferences as Record<string, unknown>)['study']
      : undefined;
  const raw = typeof study === 'object' && study !== null ? (study as Record<string, unknown>) : {};
  const pick = <K extends keyof StudyPreferences>(key: K): StudyPreferences[K] => {
    const parsed = studyPreferencesSchema.shape[key].safeParse(raw[key]);
    return parsed.success ? (parsed.data as StudyPreferences[K]) : DEFAULT_STUDY_PREFERENCES[key];
  };
  return {
    learnAheadMinutes: pick('learnAheadMinutes'),
    burySiblings: pick('burySiblings'),
    newCardOrder: pick('newCardOrder'),
  };
}

export interface QueueParts<T> {
  /** learning/relearning: zawsze pierwsze. */
  readonly learning: readonly T[];
  readonly review: readonly T[];
  readonly fresh: readonly T[];
}

/**
 * Kolejność wyświetlania: nauka, potem powtórki i nowe zgodnie z newCardOrder.
 * "mix" rozkłada nowe karty równomiernie między powtórki (pozycja względna (i+1)/(n+1)).
 */
export function orderQueue<T>(parts: QueueParts<T>, order: NewCardOrder, limit: number): T[] {
  let rest: T[];
  switch (order) {
    case 'after':
      rest = [...parts.review, ...parts.fresh];
      break;
    case 'before':
      rest = [...parts.fresh, ...parts.review];
      break;
    case 'mix': {
      const r = parts.review.length;
      const n = parts.fresh.length;
      const tagged = [
        ...parts.review.map((item, i) => ({ item, pos: (i + 1) / (r + 1), kind: 0 })),
        ...parts.fresh.map((item, j) => ({ item, pos: (j + 1) / (n + 1), kind: 1 })),
      ];
      tagged.sort((a, b) => a.pos - b.pos || a.kind - b.kind);
      rest = tagged.map((t) => t.item);
      break;
    }
  }
  return [...parts.learning, ...rest].slice(0, Math.max(0, limit));
}
