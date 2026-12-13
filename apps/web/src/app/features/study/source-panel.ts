import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SourceAnchor } from '@memora/notes';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { ApiClient } from '../../core/api/api-client';
import { ResourceContributions, ResourceView } from '../../core/modules/resource-contributions';
import { AppIcon } from '../../core/ui/icon';
import { NotifyService } from '../../core/ui/notify.service';
import { ProgressLine } from '../../core/ui/progress-line';
import { TYPE_ICONS } from '../library/data/types';
import { playerUrl } from '../library/resources/embed';
import { MarkdownView } from '../library/shared/markdown';
import {
  formatSeconds,
  inlinePreview,
  pdfViewerUrl,
  sourceView,
  type SourceResource,
} from './source';

let nextId = 0;

/**
 * Panel źródła karty (pkt 6, D-84): zasób w widoku zależnym od typu, ustawiony na kotwicy
 * (nagłówek dokumentu, strona PDF, sekunda filmu). Niemodalny: sesja trwa obok, stan nauki zostaje.
 * Adresy do iframe wyłącznie z zaufanych wzorców (playerUrl, pdfViewerUrl z adresem z API).
 */
@Component({
  selector: 'app-source-panel',
  imports: [
    HlmButtonImports,
    HlmTooltipImports,
    AppIcon,
    ProgressLine,
    MarkdownView,
    ResourceView,
    RouterLink,
    TranslocoPipe,
  ],
  host: {
    class: 'source-panel',
    role: 'complementary',
    '[attr.aria-labelledby]': 'titleId',
  },
  template: `
    <header class="head">
      <app-icon [name]="icon()" class="mt-1" />
      <div class="min-w-0 flex-1">
        <h2 [id]="titleId" tabindex="-1" class="title">{{ resource().title }}</h2>
        @if (anchorLabel(); as a) {
          <p class="anchor">{{ a.key | transloco: a.params }}</p>
        }
      </div>
      <a
        hlmBtn
        variant="ghost"
        size="icon-sm"
        [routerLink]="links.editLink(resource().type, resource().id)"
        target="_blank"
        [attr.aria-label]="'study.sourcePanel.newTab' | transloco"
        [hlmTooltip]="'study.sourcePanel.newTab' | transloco"
      >
        <app-icon name="open_in_new" />
      </a>
      <button
        hlmBtn
        variant="ghost"
        size="icon-sm"
        type="button"
        (click)="closed.emit()"
        [attr.aria-label]="'study.sourcePanel.close' | transloco"
        [hlmTooltip]="'study.sourcePanel.close' | transloco"
        aria-keyshortcuts="Escape"
      >
        <app-icon name="close" />
      </button>
    </header>

    <div class="body">
      <!-- Widok z modułu obsługującego typ (D-86); bez niego widoki poniżej. -->
      <app-resource-view [resource]="resource()" [anchor]="anchor()" context="study">
        @switch (view()) {
          @case ('document') {
            <app-markdown [text]="resource().bodyMd ?? ''" [anchor]="headingSlug()" />
          }
          @case ('video') {
            @if (player(); as src) {
              <div class="player">
                <iframe
                  [src]="src"
                  [title]="resource().title"
                  sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                  referrerpolicy="strict-origin-when-cross-origin"
                  allow="fullscreen; picture-in-picture; encrypted-media"
                ></iframe>
              </div>
            } @else {
              <p class="hint">{{ 'study.sourcePanel.noPlayer' | transloco }}</p>
            }
            @if (resource().url; as url) {
              <a
                [href]="url"
                target="_blank"
                rel="noopener noreferrer nofollow"
                class="break-all"
                >{{ url }}</a
              >
            }
          }
          @case ('pdf') {
            @if (inlineUrl(); as src) {
              <iframe class="pdf" [src]="src" [title]="resource().title"></iframe>
            } @else if (loading()) {
              <app-progress-line [label]="'common.loading' | transloco" />
            }
          }
          @case ('image') {
            @if (imageUrl(); as src) {
              <img [src]="src" [alt]="resource().title" class="image" />
            } @else if (loading()) {
              <app-progress-line [label]="'common.loading' | transloco" />
            }
          }
          @case ('link') {
            @if (resource().link; as link) {
              @if (link.siteName) {
                <p class="hint">{{ link.siteName }}</p>
              }
              @if (link.description) {
                <p>{{ link.description }}</p>
              }
            }
            @if (resource().url; as url) {
              <a
                hlmBtn
                variant="outline"
                [href]="url"
                target="_blank"
                rel="noopener noreferrer nofollow"
              >
                <app-icon name="open_in_new" />{{ 'study.sourcePanel.openLink' | transloco }}
              </a>
              <p class="hint break-all">{{ url }}</p>
            }
          }
          @case ('diagram') {
            <p class="hint">{{ 'study.sourcePanel.diagramLater' | transloco }}</p>
            <pre class="code">{{ resource().bodyMd ?? '' }}</pre>
          }
          @default {
            @if (resource().file; as file) {
              <p class="hint">{{ file.originalName }} · {{ file.mime }}</p>
              <button hlmBtn variant="outline" type="button" (click)="download()">
                <app-icon name="download" />{{ 'library.resource.download' | transloco }}
              </button>
            }
          }
        }
      </app-resource-view>
      @if (resource().description; as d) {
        <p class="hint">{{ d }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      overflow: hidden;
    }
    .head {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 12px 12px 12px 16px;
      border-bottom: 1px solid var(--border);
    }
    .title {
      margin: 0;
      font: 600 1rem/1.5rem var(--font-sans);
      overflow-wrap: anywhere;
      outline: none;
    }
    .anchor {
      margin: 0;
      font: 400 0.875rem/1.25rem var(--font-sans);
      color: var(--muted-foreground);
    }
    .body {
      display: grid;
      align-content: start;
      gap: 12px;
      padding: 16px;
      overflow: auto;
      flex: 1;
    }
    .body p {
      margin: 0;
    }
    .hint {
      font: 400 0.875rem/1.25rem var(--font-sans);
      color: var(--muted-foreground);
    }
    .player {
      aspect-ratio: 16 / 9;
    }
    .player iframe,
    .pdf {
      width: 100%;
      height: 100%;
      border: 0;
      border-radius: var(--radius-md);
    }
    .pdf {
      height: 70vh;
      min-height: 400px;
    }
    .image {
      max-width: 100%;
      border-radius: var(--radius-md);
    }
    .code {
      margin: 0;
      padding: 12px;
      background: var(--muted);
      border-radius: var(--radius-md);
      font: 400 0.8125rem/1.25rem var(--font-mono);
      white-space: pre-wrap;
    }
  `,
})
export class SourcePanel {
  readonly resource = input.required<SourceResource>();
  readonly anchor = input<SourceAnchor | null>(null);
  readonly closed = output();

  private readonly api = inject(ApiClient);
  protected readonly links = inject(ResourceContributions);
  private readonly notify = inject(NotifyService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly titleId = `source-panel-title-${nextId++}`;
  protected readonly view = computed(() => sourceView(this.resource()));
  protected readonly icon = computed(() =>
    this.view() === 'video' ? 'smart_display' : TYPE_ICONS[this.resource().type],
  );
  protected readonly loading = signal(false);
  private readonly inline = signal<{ id: string; url: string } | null>(null);

  protected readonly headingSlug = computed(() => {
    const a = this.anchor();
    return a?.type === 'heading' ? a.slug : null;
  });
  protected readonly anchorLabel = computed(() => {
    const a = this.anchor();
    if (!a) return null;
    switch (a.type) {
      case 'page':
        return { key: 'study.sourcePanel.page', params: { page: a.page } };
      case 'time':
        return { key: 'study.sourcePanel.time', params: { time: formatSeconds(a.seconds) } };
      case 'heading':
        return { key: 'study.sourcePanel.heading', params: { slug: a.slug } };
      case 'node':
        return { key: 'study.sourcePanel.node', params: { id: a.id } };
    }
  });
  protected readonly player = computed<SafeResourceUrl | null>(() => {
    const a = this.anchor();
    const url = playerUrl(this.resource().embed ?? null, a?.type === 'time' ? a.seconds : null);
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });
  protected readonly inlineUrl = computed<SafeResourceUrl | null>(() => {
    const inline = this.current();
    const a = this.anchor();
    const url = inline ? pdfViewerUrl(inline, a?.type === 'page' ? a.page : null) : null;
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });
  protected readonly imageUrl = computed(() => {
    const inline = this.current();
    return inline && pdfViewerUrl(inline, null) ? inline : null;
  });
  /** Adres podglądu tylko dla bieżącego zasobu (bez migania poprzedniego po zmianie). */
  private readonly current = computed(() => {
    const inline = this.inline();
    return inline && inline.id === this.resource().id ? inline.url : null;
  });

  constructor() {
    // Podgląd PDF i obrazów: krótkotrwały adres z disposition=inline przy każdym otwarciu.
    effect(() => {
      const r = this.resource();
      if (!inlinePreview(this.view())) return;
      untracked(() => void this.loadInline(r.id));
    });
    // Fokus na tytule po otwarciu: czytnik ekranu ogłasza panel, Tab prowadzi dalej w jego treść.
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`#${this.titleId}`)?.focus(),
      { injector: this.injector },
    );
  }

  private async loadInline(id: string): Promise<void> {
    this.loading.set(true);
    try {
      const link = await this.api.get('/api/v1/resources/{id}/download', {
        params: { id },
        query: { disposition: 'inline' },
      });
      if (this.resource().id === id) this.inline.set({ id, url: link.url });
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.loading.set(false);
    }
  }

  protected async download(): Promise<void> {
    try {
      const link = await this.api.get('/api/v1/resources/{id}/download', {
        params: { id: this.resource().id },
      });
      const a = document.createElement('a');
      a.href = link.url;
      a.rel = 'noopener';
      a.click();
    } catch (err) {
      this.notify.error(err);
    }
  }
}
