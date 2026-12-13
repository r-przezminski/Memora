import type { ElementRef } from '@angular/core';
import {
  Component,
  computed,
  effect,
  HostListener,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  type OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { AppIcon } from '../../core/ui/icon';
import { ProgressLine } from '../../core/ui/progress-line';
import { cardSides, type NoteFields } from '@memora/notes';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/problem';
import { LanguageService } from '../../core/i18n/i18n';
import { NotifyService } from '../../core/ui/notify.service';
import { MarkdownView } from '../library/shared/markdown';
import { intervalLabel } from './intervals';
import { AnswerOutbox } from '../../core/outbox/answer-outbox';
import { StudySession } from './session';
import { readAnchor, sourceVisible, type SourceResource } from './source';
import { SourcePanel } from './source-panel';
import {
  cramSource,
  parseSource,
  RATINGS,
  sourceQuery,
  type CramOrder,
  type Rating,
  type RatingPreview,
  type StudyCounts,
} from './study-types';

// Sesja nauki (pkt 5): przód → odsłonięcie (spacja/Enter) → 4 oceny (1–4) z interwałami z preview.
// Cram wyraźnie oznaczony (nie zmienia harmonogramu). Odpowiedzi wysyła StudySession (5c:
// skrzynka nadawcza z ponawianiem), więc nauka nie czeka na sieć.

@Component({
  selector: 'app-study-session',
  imports: [
    HlmButtonImports,
    HlmCardImports,
    AppIcon,
    ProgressLine,
    RouterLink,
    MarkdownView,
    SourcePanel,
    TranslocoPipe,
  ],
  templateUrl: './session-page.html',
  styleUrl: './session-page.scss',
})
export class StudySessionPage implements OnInit {
  readonly source = input<string>();
  readonly mode = input<string>();
  readonly order = input<string>();
  readonly limit = input<string>();

  private readonly api = inject(ApiClient);
  private readonly notify = inject(NotifyService);
  protected readonly outbox = inject(AnswerOutbox);
  protected readonly undoing = signal(false);
  protected readonly lang = inject(LanguageService).lang;

  protected readonly ratings = RATINGS;
  protected readonly cram = computed(() => this.mode() === 'cram');
  protected readonly counts = signal<StudyCounts | null>(null);
  protected readonly previews = signal<ReadonlyMap<string, RatingPreview>>(new Map());
  protected readonly session = signal<StudySession | null>(null);

  // Źródło bieżącej karty (5d, D-84): link widoczny po odsłonięciu (albo zawsze, jeśli notatka tak
  // ustawia), panel obok karty; zasoby pobierane raz na sesję.
  private readonly resources = signal<ReadonlyMap<string, SourceResource | 'missing'>>(new Map());
  protected readonly sourceOpen = signal(false);
  private panelCardId: string | undefined;
  private readonly sourceButton = viewChild<ElementRef<HTMLButtonElement>>('sourceButton');
  protected readonly sourceShown = computed(() => {
    const s = this.session();
    return sourceVisible(s?.current(), s?.revealed() ?? false);
  });
  protected readonly sourceEntry = computed(() => {
    const id = this.session()?.current()?.sourceResourceId;
    return id ? this.resources().get(id) : undefined;
  });
  protected readonly sourceResource = computed(() => {
    const entry = this.sourceEntry();
    return entry && entry !== 'missing' ? entry : null;
  });
  protected readonly sourceAnchor = computed(() =>
    readAnchor(this.session()?.current()?.sourceAnchor),
  );

  protected readonly sides = computed(() => {
    const card = this.session()?.current();
    return card
      ? cardSides(card.template, card.fields as unknown as NoteFields, card.ord, {
          markAnswer: true,
        })
      : null;
  });
  protected readonly labels = computed(() => {
    const card = this.session()?.current();
    const preview = card ? this.previews().get(card.id) : undefined;
    const now = new Date();
    return Object.fromEntries(
      this.ratings.map((r) => [r, preview ? intervalLabel(preview[r].due, now, this.lang()) : '']),
    ) as Record<Rating, string>;
  });

  constructor() {
    // Interwały do przycisków: podgląd bieżącej i następnej karty (bez zapisu po stronie serwera).
    effect(() => {
      const queue = this.session()?.queue() ?? [];
      untracked(() => {
        for (const card of queue.slice(0, 2)) void this.loadPreview(card.id);
      });
    });
    // Liczniki po każdym potwierdzeniu odpowiedzi przez serwer.
    effect(() => {
      if (this.outbox.confirmed() > 0) untracked(() => void this.refreshCounts());
    });
    // Zasób źródła pobierany, gdy link ma się pokazać (nie wcześniej: tytuł też może zdradzać).
    effect(() => {
      const id = this.session()?.current()?.sourceResourceId;
      if (!id || !this.sourceShown()) return;
      untracked(() => void this.loadResource(id));
    });
    // Nowa karta zamyka panel: źródło następnej karty mogłoby zdradzić jej odpowiedź.
    effect(() => {
      const cardId = this.session()?.current()?.id;
      untracked(() => {
        if (cardId !== this.panelCardId) this.sourceOpen.set(false);
        this.panelCardId = cardId;
      });
    });
    effect(() => {
      const err = this.session()?.error();
      if (err) untracked(() => this.notify.error(err));
    });
  }

  async ngOnInit(): Promise<void> {
    const source = parseSource(this.source());
    const cram = this.cram();
    let burySiblings = true;
    try {
      burySiblings = (await this.api.get('/api/v1/me/settings')).study.burySiblings;
    } catch {
      // domyślnie jak na serwerze
    }
    const order = (['random', 'due', 'lapses'] as const).includes(this.order() as CramOrder)
      ? (this.order() as CramOrder)
      : 'random';
    const limit = Math.max(1, Math.min(200, Math.trunc(Number(this.limit())) || 50));
    const session = new StudySession({
      mode: cram ? 'cram' : 'scheduled',
      burySiblings,
      fetchBatch: (batch) =>
        cram
          ? this.api.post('/api/v1/study/cram', { body: { ...cramSource(source), order, limit } })
          : this.api.get('/api/v1/study/batch', {
              query: { ...sourceQuery(source), limit: batch },
            }),
      submit: (answer) => this.outbox.enqueue(answer),
      isPending: (cardId) => this.outbox.isPending(cardId),
    });
    this.session.set(session);
    await Promise.all([session.start(), this.refreshCounts()]);
  }

  private async refreshCounts(): Promise<void> {
    if (this.cram()) return;
    try {
      this.counts.set(
        await this.api.get('/api/v1/study/counts', {
          query: sourceQuery(parseSource(this.source())),
        }),
      );
    } catch {
      // liczniki są pomocnicze
    }
  }

  private async loadPreview(cardId: string): Promise<void> {
    if (this.previews().has(cardId)) return;
    try {
      const preview = await this.api.get('/api/v1/cards/{id}/preview', { params: { id: cardId } });
      this.previews.update((m) => new Map(m).set(cardId, preview));
    } catch {
      // bez interwałów przyciski nadal działają
    }
  }

  private async loadResource(id: string): Promise<void> {
    if (this.resources().has(id)) return;
    let entry: SourceResource | 'missing';
    try {
      entry = await this.api.get('/api/v1/resources/{id}', { params: { id } });
    } catch {
      entry = 'missing'; // usunięty albo niedostępny: link zastępuje komunikat
    }
    this.resources.update((m) => new Map(m).set(id, entry));
  }

  protected toggleSource(): void {
    if (this.sourceOpen()) this.closeSource();
    // Zasób może się jeszcze wczytywać: panel pokaże się, gdy dotrze (szablon czeka na zasób).
    else if (this.sourceShown()) this.sourceOpen.set(true);
  }

  /** Zamknięcie panelu; fokus wraca na przycisk źródła (jeśli karta go jeszcze ma). */
  protected closeSource(): void {
    this.sourceOpen.set(false);
    this.sourceButton()?.nativeElement.focus();
  }

  protected reveal(): void {
    this.session()?.reveal();
  }

  protected async rate(rating: Rating): Promise<void> {
    const card = this.session()?.current();
    await this.session()?.rate(rating);
    if (card)
      this.previews.update((m) => {
        const next = new Map(m);
        next.delete(card.id); // stan karty się zmienił; nowy podgląd przy ewentualnym powrocie
        return next;
      });
  }

  /**
   * Cofnięcie ostatniej odpowiedzi (klawisz z): niewysłana – usunięcie ze skrzynki bez API;
   * wysłana – POST /study/undo (409, gdy nie najnowsza albo już cofnięta). Karta wraca na
   * początek kolejki w stanie sprzed odpowiedzi, razem z odłożonym rodzeństwem.
   */
  protected async undo(): Promise<void> {
    const s = this.session();
    const entry = s?.lastAnswered();
    if (!s || !entry || this.undoing()) return;
    const logId = entry.answer.logId;
    this.undoing.set(true);
    try {
      if (!this.outbox.remove(logId)) {
        await this.outbox.settled(logId); // właśnie wysyłana: czekamy na wynik
        const left = this.outbox.find(logId);
        if (left && !this.outbox.remove(logId)) return;
        if (!left) await this.api.post('/api/v1/study/undo', { body: { logId } });
      }
      s.restore(entry);
      this.previews.update((m) => {
        const next = new Map(m);
        next.delete(entry.card.id);
        return next;
      });
      this.notify.info('study.undone');
      void this.refreshCounts();
    } catch (err) {
      const code = err instanceof ApiProblem ? err.code : '';
      this.notify.error(err);
      if (code === 'UNDO_NOT_LATEST' || code === 'ALREADY_UNDONE') s.forget(entry);
    } finally {
      this.undoing.set(false);
    }
  }

  protected async checkAgain(): Promise<void> {
    await this.session()?.checkAgain();
    void this.refreshCounts();
  }

  /**
   * Skróty: spacja/Enter – odsłoń, 1–4 – ocena, z – cofnij, s – źródło, Esc – zamknij źródło.
   * Nie działają w polach tekstowych, z modyfikatorami ani w panelu źródła (tam spacja przewija).
   */
  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    const s = this.session();
    if (!s || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const target = event.target instanceof Element ? event.target : null;
    if (event.key === 'Escape' && this.sourceOpen() && !target?.closest('.cdk-overlay-container')) {
      event.preventDefault();
      this.closeSource();
      return;
    }
    if (target?.closest('app-source-panel')) return;
    if (
      target?.closest('input, textarea, select, [contenteditable="true"], .cdk-overlay-container')
    )
      return;
    if ((event.key === ' ' || event.key === 'Enter') && !s.revealed() && s.current()) {
      if (target?.closest('button, a') && event.key === 'Enter') return; // Enter na przycisku: jego akcja
      event.preventDefault();
      s.reveal();
      return;
    }
    if ((event.key === 's' || event.key === 'S') && this.sourceShown()) {
      event.preventDefault();
      this.toggleSource();
      return;
    }
    if (event.key === 'z' || event.key === 'Z') {
      event.preventDefault();
      void this.undo();
      return;
    }
    if (s.revealed() && /^[1-4]$/.test(event.key)) {
      event.preventDefault();
      void this.rate(Number(event.key) as Rating);
    }
  }
}
