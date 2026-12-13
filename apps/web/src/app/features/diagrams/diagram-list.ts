import { DatePipe } from '@angular/common';
import { Component, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { ApiClient, type ResponseOf } from '../../core/api/api-client';
import { LanguageService } from '../../core/i18n/i18n';
import { AppIcon } from '../../core/ui/icon';
import { NotifyService } from '../../core/ui/notify.service';
import { ProgressLine } from '../../core/ui/progress-line';
import { encodeFilter } from '../../filters/url-codec';
import { diagramsFilter } from './model';

type Item = ResponseOf<'/api/v1/resources/query', 'post'>['items'][number];
const PAGE = 50;
/** Ile diagramów bez fiszek oznaczamy na liście (jedno zapytanie). */
const NO_CARDS_LIMIT = 200;

/**
 * Lista diagramów (D-88): najnowsze na górze, znacznik „bez fiszek” (filtr cardCount = 0),
 * przełącznik „tylko bez fiszek” i ten sam filtr w bibliotece (edytor filtrów, stan w adresie).
 */
@Component({
  selector: 'app-diagram-list',
  imports: [
    RouterLink,
    DatePipe,
    TranslocoPipe,
    HlmButtonImports,
    HlmBadgeImports,
    HlmSwitchImports,
    HlmLabelImports,
    AppIcon,
    ProgressLine,
  ],
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="m-0 flex-1">{{ 'diagrams.title' | transloco }}</h1>
      <a hlmBtn routerLink="/diagrams/new"
        ><app-icon name="add" />{{ 'diagrams.new' | transloco }}</a
      >
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-4">
      <div class="flex items-center gap-2">
        <hlm-switch
          inputId="diagrams-no-cards"
          [checked]="onlyWithoutCards()"
          (checkedChange)="onlyWithoutCards.set($event)"
        />
        <label hlmLabel for="diagrams-no-cards">{{
          'diagrams.onlyWithoutCards' | transloco
        }}</label>
      </div>
      @if (libraryLink(); as f) {
        <a routerLink="/library" [queryParams]="{ f }">{{
          'diagrams.showInLibrary' | transloco
        }}</a>
      }
    </div>

    @if (loading() && items().length === 0) {
      <app-progress-line class="mt-4" [label]="'common.loading' | transloco" />
    }
    <ul class="mt-4 grid max-w-3xl list-none gap-1 p-0">
      @for (d of items(); track d.id) {
        <li>
          <a [routerLink]="['/diagrams', d.id]" class="row">
            <app-icon name="account_tree" size="20px" />
            <span class="grid min-w-0 flex-1">
              <span class="truncate font-medium">{{ d.title }}</span>
              <span class="text-sm text-muted-foreground">{{
                'diagrams.updated'
                  | transloco: { date: (d.updatedAt | date: 'short' : undefined : lang()) }
              }}</span>
            </span>
            @if (withoutCards().has(d.id)) {
              <span hlmBadge variant="outline">{{ 'diagrams.noCards' | transloco }}</span>
            }
          </a>
        </li>
      } @empty {
        @if (!loading()) {
          <li class="py-6 text-muted-foreground">
            {{
              (onlyWithoutCards() ? 'diagrams.emptyWithoutCards' : 'diagrams.emptyList') | transloco
            }}
          </li>
        }
      }
    </ul>
    @if (cursor()) {
      <button hlmBtn variant="outline" type="button" class="mt-2" (click)="more()">
        {{ 'diagrams.more' | transloco }}
      </button>
    }
  `,
  styles: `
    .row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border-radius: var(--radius-md);
      color: inherit;
      text-decoration: none;
    }
    .row:hover,
    .row:focus-visible {
      background: var(--muted);
    }
  `,
})
export class DiagramListPage {
  private readonly api = inject(ApiClient);
  private readonly notify = inject(NotifyService);
  protected readonly lang = inject(LanguageService).lang;

  protected readonly onlyWithoutCards = signal(false);
  protected readonly items = signal<readonly Item[]>([]);
  protected readonly withoutCards = signal<ReadonlySet<string>>(new Set());
  protected readonly cursor = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly libraryLink = signal<string | null>(null);
  private generation = 0;

  constructor() {
    effect(() => {
      const only = this.onlyWithoutCards();
      untracked(() => void this.reload(only));
    });
  }

  private async reload(only: boolean): Promise<void> {
    const gen = ++this.generation;
    this.loading.set(true);
    this.items.set([]);
    this.cursor.set(null);
    try {
      const [page, noCards, link] = await Promise.all([
        this.query(diagramsFilter(only), null, PAGE),
        this.query(diagramsFilter(true), null, NO_CARDS_LIMIT),
        encodeFilter(diagramsFilter(only)),
      ]);
      if (gen !== this.generation) return;
      this.items.set(page.items);
      this.cursor.set(page.nextCursor ?? null);
      this.withoutCards.set(new Set(noCards.items.map((d) => d.id)));
      this.libraryLink.set(link);
    } catch (err) {
      this.notify.error(err);
    } finally {
      if (gen === this.generation) this.loading.set(false);
    }
  }

  protected async more(): Promise<void> {
    const cursor = this.cursor();
    if (!cursor || this.loading()) return;
    this.loading.set(true);
    try {
      const page = await this.query(diagramsFilter(this.onlyWithoutCards()), cursor, PAGE);
      this.items.update((list) => [...list, ...page.items]);
      this.cursor.set(page.nextCursor ?? null);
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.loading.set(false);
    }
  }

  private query(filter: Record<string, unknown>, cursor: string | null, limit: number) {
    return this.api.post('/api/v1/resources/query', {
      body: { filter, limit, ...(cursor ? { cursor } : {}) },
    });
  }
}
