import { computed, signal } from '@angular/core';
import { v7 as uuidv7 } from 'uuid';
import type { AnswerBody, Rating, StudyCard } from './study-types';

// Sesja nauki (faza 5b): kolejka kart z dociąganiem partii, odsłanianie odpowiedzi, ocena.
// Logika bez Angulara poza sygnałami (testowalna), dostęp do API przez wstrzyknięte funkcje.
// - partie po BATCH kart; dociąganie, gdy w kolejce zostaje < REFILL_AT;
// - karta oceniona w sesji nie wraca z partii, o którą zapytano przed potwierdzeniem jej
//   odpowiedzi (serwer mógł podać stary stan); po potwierdzeniu może wrócić (np. „Powtórz”);
// - rodzeństwo notatki (nowe/powtórki) odkładane lokalnie jak na serwerze (burySiblings);
// - cram: jedna partia bez dociągania, odpowiedzi z mode "cram" (bez wpływu na harmonogram).

export const BATCH = 30;
export const REFILL_AT = 10;

export interface SessionDeps {
  /** Następna partia kart (dla cramu jedna, dla nauki kolejne). */
  readonly fetchBatch: (limit: number) => Promise<readonly StudyCard[]>;
  /** Przekazanie odpowiedzi do wysyłki (5b: od razu; 5c: skrzynka nadawcza). */
  readonly submit: (answer: AnswerBody) => Promise<void>;
  /** Czy karta ma jeszcze niewysłaną odpowiedź. */
  readonly isPending: (cardId: string) => boolean;
  readonly mode: 'scheduled' | 'cram';
  readonly burySiblings: boolean;
  readonly now?: () => Date;
}

export interface AnsweredEntry {
  readonly card: StudyCard;
  readonly answer: AnswerBody;
  /** Rodzeństwo zdjęte z kolejki przy tej odpowiedzi (wraca przy cofnięciu). */
  readonly buried: readonly StudyCard[];
}

export class StudySession {
  readonly queue = signal<readonly StudyCard[]>([]);
  readonly revealed = signal(false);
  readonly loading = signal(false);
  /** Serwer nie ma już kart (w tej sesji). */
  readonly exhausted = signal(false);
  readonly answered = signal<readonly AnsweredEntry[]>([]);
  readonly error = signal<unknown>(null);
  readonly current = computed(() => this.queue()[0] ?? null);
  readonly done = computed(() => !this.current() && this.exhausted() && !this.loading());

  private shownAt = 0;
  /**
   * Karta → numer zdarzenia potwierdzenia odpowiedzi (undefined = jeszcze nie). Licznik zamiast
   * zegara: potwierdzenie i zapytanie w tej samej milisekundzie byłyby nierozróżnialne.
   */
  private readonly confirmedAt = new Map<string, number | undefined>();
  private seq = 0;
  private refilling: Promise<void> | null = null;
  private readonly now: () => Date;

  constructor(private readonly deps: SessionDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async start(): Promise<void> {
    this.queue.set([]);
    this.exhausted.set(false);
    await this.refill();
    this.markShown();
  }

  reveal(): void {
    if (this.current()) this.revealed.set(true);
  }

  /** Ocena bieżącej karty: odpowiedź z nowym logId do wysyłki, następna karta od razu. */
  async rate(rating: Rating): Promise<AnswerBody | null> {
    const card = this.current();
    if (!card || !this.revealed()) return null;
    const now = this.now();
    const answer: AnswerBody = {
      cardId: card.id,
      logId: uuidv7(),
      rating,
      reviewedAt: now.toISOString(),
      durationMs: Math.max(0, Math.min(3_600_000, now.getTime() - this.shownAt)),
      mode: this.deps.mode,
    };
    const rest = this.queue().slice(1);
    const bury = this.deps.mode === 'scheduled' && this.deps.burySiblings;
    const isSibling = (c: StudyCard) =>
      bury && c.noteId === card.noteId && (c.state === 'new' || c.state === 'review');
    const buried = rest.filter(isSibling);
    this.answered.update((list) => [...list, { card, answer, buried }]);
    this.queue.set(rest.filter((c) => !isSibling(c)));
    this.revealed.set(false);
    this.markShown();
    this.confirmedAt.set(card.id, undefined);
    const sent = this.deps
      .submit(answer)
      .then(() => {
        if (this.confirmedAt.has(card.id)) this.confirmedAt.set(card.id, ++this.seq);
      })
      .catch((err: unknown) => this.error.set(err));
    void sent; // nauka nie czeka na sieć (skrzynka nadawcza, D-82)
    if (this.queue().length < REFILL_AT) void this.refill();
    return answer;
  }

  /** Usunięcie wpisu z historii bez przywracania (np. serwer odmówił cofnięcia: 409). */
  forget(entry: AnsweredEntry): void {
    this.answered.update((list) => list.filter((e) => e !== entry));
  }

  /** Ostatnia odpowiedź tej sesji (do cofnięcia). */
  lastAnswered(): AnsweredEntry | null {
    return this.answered().at(-1) ?? null;
  }

  /**
   * Cofnięcie ostatniej odpowiedzi w sesji: karta wraca na początek kolejki (w stanie sprzed
   * odpowiedzi), a za nią rodzeństwo zdjęte przy tej odpowiedzi.
   */
  restore(entry: AnsweredEntry): void {
    if (this.answered().at(-1) !== entry) return;
    this.confirmedAt.delete(entry.card.id);
    const back = [entry.card, ...entry.buried];
    const ids = new Set(back.map((c) => c.id));
    this.queue.update((list) => [...back, ...list.filter((c) => !ids.has(c.id))]);
    this.answered.update((list) => list.slice(0, -1));
    this.revealed.set(false);
    this.markShown();
  }

  /** Dociągnięcie partii (jedno naraz); cram ma tylko pierwszą partię. */
  refill(): Promise<void> {
    if (this.refilling) return this.refilling;
    if (this.exhausted()) return Promise.resolve();
    this.refilling = (async () => {
      this.loading.set(true);
      const requestedAt = ++this.seq;
      try {
        const batch = await this.deps.fetchBatch(BATCH);
        const inQueue = new Set(this.queue().map((c) => c.id));
        const stale = (id: string) => {
          if (!this.confirmedAt.has(id)) return false;
          const at = this.confirmedAt.get(id);
          return at === undefined || at > requestedAt;
        };
        const fresh = batch.filter(
          (c) => !inQueue.has(c.id) && !this.deps.isPending(c.id) && !stale(c.id),
        );
        this.queue.update((list) => [...list, ...fresh]);
        if (this.deps.mode === 'cram' || fresh.length === 0) this.exhausted.set(true);
      } catch (err) {
        this.error.set(err);
      } finally {
        this.loading.set(false);
        this.refilling = null;
      }
    })();
    return this.refilling;
  }

  /** Ponowne sprawdzenie serwera, gdy kolejka się skończyła (np. karty w nauce dojrzały). */
  async checkAgain(): Promise<void> {
    this.exhausted.set(false);
    await this.refill();
    this.markShown();
  }

  private markShown(): void {
    this.shownAt = this.now().getTime();
  }
}
