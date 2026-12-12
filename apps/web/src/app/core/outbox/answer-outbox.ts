import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ApiClient, type BodyOf } from '../api/api-client';
import type { ApiProblem } from '../api/problem';
import { toProblem } from '../api/problem';
import { SessionService } from '../auth/session.service';

export type AnswerBody = BodyOf<'/api/v1/study/answer', 'post'>;

// Skrzynka nadawcza odpowiedzi (faza 5c, D-80, D-82): „zero cichego gubienia”.
// - odpowiedź trafia najpierw tutaj (localStorage, osobno dla każdego konta), potem do API;
// - wysyłka po kolei (kolejność odpowiedzi tej samej karty ma znaczenie), zawsze z tym samym
//   logId – serwer jest idempotentny, więc ponowienie po zgubionej odpowiedzi HTTP nie tworzy
//   duplikatu (duplicate: true = sukces);
// - sieć, 408, 5xx: ponawianie z wykładniczym odstępem (do 60 s); 429: czeka Retry-After;
//   401: pauza do ponownego zalogowania; inne 4xx (np. 404 – karta usunięta gdzie indziej):
//   odpowiedź oznaczona jako odrzucona, widoczna do ręcznego usunięcia, nigdy nie znika sama;
// - po przeładowaniu strony niewysłane odpowiedzi są wczytywane i wysyłane dalej.

export type OutboxStatus = 'pending' | 'sending' | 'failed';

export interface OutboxEntry {
  readonly answer: AnswerBody;
  readonly status: OutboxStatus;
  readonly attempts: number;
  /** Najwcześniejsza chwila kolejnej próby (ms od epoki). */
  readonly nextAttemptAt: number;
  readonly error: { readonly status: number; readonly code: string } | null;
}

const KEY_PREFIX = 'memora.outbox.';
const MAX_DELAY_MS = 60_000;

/** Czy błąd oznacza, że ponowienie ma sens. */
export function retryable(problem: ApiProblem): boolean {
  return (
    problem.status === 0 ||
    problem.status === 408 ||
    problem.status === 429 ||
    problem.status >= 500
  );
}

export function backoffMs(attempts: number): number {
  return Math.min(MAX_DELAY_MS, 1000 * 2 ** Math.max(0, attempts - 1));
}

@Injectable({ providedIn: 'root' })
export class AnswerOutbox {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionService);

  private readonly state = signal<readonly OutboxEntry[]>([]);
  readonly entries = this.state.asReadonly();
  /** Odpowiedzi czekające na wysłanie (bez odrzuconych). */
  readonly pendingCount = computed(() => this.state().filter((e) => e.status !== 'failed').length);
  readonly failed = computed(() => this.state().filter((e) => e.status === 'failed'));
  readonly paused = signal(false);

  private userId: string | null = null;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Oczekujący na potwierdzenie (tylko w tej karcie przeglądarki; po przeładowaniu ich nie ma). */
  private readonly waiters = new Map<
    string,
    { resolve: () => void; reject: (e: unknown) => void }
  >();
  /** Potwierdzenia (logId) – nasłuch dla liczników i sesji. */
  readonly confirmed = signal(0);

  constructor() {
    // Skrzynka należy do zalogowanego konta: zmiana konta = inna skrzynka.
    effect(() => {
      const id = this.session.profile()?.id ?? null;
      untracked(() => this.switchUser(id));
    });
    globalThis.addEventListener?.('online', () => this.kick(true));
  }

  private storageKey(): string | null {
    return this.userId ? `${KEY_PREFIX}${this.userId}` : null;
  }

  private switchUser(id: string | null): void {
    if (id === this.userId) {
      // To samo konto zalogowane ponownie (np. po 401): wznowienie wysyłki.
      if (id && this.paused()) {
        this.paused.set(false);
        this.kick(true);
      }
      return;
    }
    this.userId = id;
    this.paused.set(false);
    const key = this.storageKey();
    let loaded: OutboxEntry[] = [];
    if (key) {
      try {
        const raw: unknown = JSON.parse(globalThis.localStorage?.getItem(key) ?? '[]');
        loaded = Array.isArray(raw)
          ? (raw as OutboxEntry[])
              .filter(
                (e) => e && typeof e === 'object' && e.answer && typeof e.answer.logId === 'string',
              )
              // „sending” z poprzedniej sesji przeglądarki: nie wiadomo, czy dotarło → ponów (idempotentne).
              .map((e) =>
                e.status === 'sending' ? { ...e, status: 'pending' as const, nextAttemptAt: 0 } : e,
              )
          : [];
      } catch {
        loaded = [];
      }
    }
    this.state.set(loaded);
    this.kick(true);
  }

  private persist(): void {
    const key = this.storageKey();
    if (!key) return;
    const entries = this.state();
    if (entries.length === 0) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, JSON.stringify(entries));
  }

  private update(fn: (list: readonly OutboxEntry[]) => readonly OutboxEntry[]): void {
    this.state.update(fn);
    this.persist();
  }

  /** Dodanie odpowiedzi; Promise rozwiązuje się po potwierdzeniu przez serwer. */
  enqueue(answer: AnswerBody): Promise<void> {
    const confirmed = new Promise<void>((resolve, reject) =>
      this.waiters.set(answer.logId, { resolve, reject }),
    );
    this.update((list) => [
      ...list,
      { answer, status: 'pending', attempts: 0, nextAttemptAt: 0, error: null },
    ]);
    this.kick(false);
    return confirmed;
  }

  isPending(cardId: string): boolean {
    return this.state().some((e) => e.answer.cardId === cardId && e.status !== 'failed');
  }

  find(logId: string): OutboxEntry | undefined {
    return this.state().find((e) => e.answer.logId === logId);
  }

  /**
   * Usunięcie odpowiedzi, która jeszcze nie poszła (cofnięcie przed wysłaniem albo odrzucenie
   * błędnej). Zwraca false, gdy właśnie jest wysyłana (wtedy cofamy przez API po potwierdzeniu).
   */
  remove(logId: string): boolean {
    const entry = this.find(logId);
    if (!entry || entry.status === 'sending') return false;
    this.update((list) => list.filter((e) => e.answer.logId !== logId));
    // Cofnięta/odrzucona ręcznie odpowiedź to nie błąd: obietnica potwierdzenia po prostu znika.
    this.waiters.delete(logId);
    return true;
  }

  /** Czeka, aż odpowiedź opuści stan „sending” (do cofania wysyłanej odpowiedzi). */
  async settled(logId: string): Promise<void> {
    for (let i = 0; i < 300 && this.find(logId)?.status === 'sending'; i++)
      await new Promise((r) => setTimeout(r, 50));
  }

  /** Wyślij teraz (przycisk w UI, powrót sieci, ponowne zalogowanie). */
  retryNow(): void {
    this.update((list) =>
      list.map((e) => (e.status === 'pending' ? { ...e, nextAttemptAt: 0 } : e)),
    );
    this.paused.set(false);
    this.kick(true);
  }

  /** Próba wysłania wszystkiego (np. przed wylogowaniem); zwraca liczbę niewysłanych. */
  async flush(timeoutMs = 5000): Promise<number> {
    this.retryNow();
    const until = Date.now() + timeoutMs;
    while (this.pendingCount() > 0 && Date.now() < until && !this.paused())
      await new Promise((r) => setTimeout(r, 100));
    return this.pendingCount();
  }

  /** Wyczyszczenie skrzynki bieżącego konta (świadome wylogowanie z odrzuceniem). */
  clear(): void {
    this.waiters.clear();
    this.update(() => []);
  }

  private kick(now: boolean): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (now) void this.run();
    else queueMicrotask(() => void this.run());
  }

  private schedule(): void {
    const next = this.state()
      .filter((e) => e.status === 'pending')
      .reduce((min, e) => Math.min(min, e.nextAttemptAt), Number.POSITIVE_INFINITY);
    if (!Number.isFinite(next) || this.paused()) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), Math.max(0, next - Date.now()));
  }

  private async run(): Promise<void> {
    if (this.running || this.paused() || !this.userId) return;
    this.running = true;
    try {
      for (;;) {
        const entry = this.state().find((e) => e.status === 'pending');
        if (!entry || entry.nextAttemptAt > Date.now()) break; // kolejność: najstarsza pierwsza
        const logId = entry.answer.logId;
        this.update((list) =>
          list.map((e) => (e.answer.logId === logId ? { ...e, status: 'sending' as const } : e)),
        );
        try {
          await this.api.post('/api/v1/study/answer', { body: entry.answer });
          this.update((list) => list.filter((e) => e.answer.logId !== logId));
          this.waiters.get(logId)?.resolve();
          this.waiters.delete(logId);
          this.confirmed.update((n) => n + 1);
        } catch (err) {
          const p = toProblem(err);
          if (p.status === 401) {
            // Sesja wygasła: wracamy do kolejki i czekamy na ponowne zalogowanie.
            this.update((list) =>
              list.map((e) =>
                e.answer.logId === logId ? { ...e, status: 'pending' as const } : e,
              ),
            );
            this.paused.set(true);
            break;
          }
          const attempts = entry.attempts + 1;
          const permanent = !retryable(p);
          const delay =
            p.status === 429 && p.retryAfterSeconds
              ? p.retryAfterSeconds * 1000
              : backoffMs(attempts);
          this.update((list) =>
            list.map((e) =>
              e.answer.logId === logId
                ? {
                    ...e,
                    status: permanent ? ('failed' as const) : ('pending' as const),
                    attempts,
                    nextAttemptAt: permanent ? 0 : Date.now() + delay,
                    error: { status: p.status, code: p.code },
                  }
                : e,
            ),
          );
          if (permanent) {
            this.waiters.get(logId)?.reject(p);
            this.waiters.delete(logId);
            continue; // odrzucona nie blokuje kolejnych
          }
          break; // błąd przejściowy: kolejne też by się nie udały – czekamy
        }
      }
    } finally {
      this.running = false;
      this.schedule();
    }
  }
}
