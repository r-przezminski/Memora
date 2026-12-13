import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { provideTranslocoScope, TranslocoPipe } from '@jsverse/transloco';
import type { SourceAnchor } from '@memora/notes';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import type { ResourceDto, ResourceViewContext } from '../../core/modules/registry';
import { ThemeService } from '../../core/theme/theme.service';
import { AppIcon } from '../../core/ui/icon';
import { NotifyService } from '../../core/ui/notify.service';
import { ProgressLine } from '../../core/ui/progress-line';
import { downloadPng, downloadSvg } from './export';
import { renderMermaid } from './mermaid';
import { highlightNode } from './nodes';
import { sanitizeSvg } from './sanitize';

/**
 * Widok diagramu (wkład modułu dla typu `diagram`, D-86/D-87): render Mermaida po stronie klienta,
 * oczyszczony SVG, motyw jak w aplikacji, podświetlenie węzła z kotwicy, eksport SVG/PNG.
 * Błąd składni nie kasuje ostatniego poprawnego rysunku.
 */
@Component({
  selector: 'app-diagram-view',
  imports: [HlmButtonImports, AppIcon, ProgressLine, TranslocoPipe],
  providers: [provideTranslocoScope('diagrams')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // SVG z innerHTML nie ma atrybutów enkapsulacji: style globalne z prefiksem selektora komponentu.
  encapsulation: ViewEncapsulation.None,
  host: { class: 'grid gap-3' },
  template: `
    @if (loading() && !svg()) {
      <app-progress-line [label]="'diagrams.rendering' | transloco" />
    }
    @if (error(); as e) {
      <p class="error" role="alert">{{ 'diagrams.error' | transloco }} {{ e }}</p>
    }
    @if (svg(); as s) {
      <div
        class="canvas"
        role="img"
        [attr.aria-label]="'diagrams.imageLabel' | transloco: { title: resource().title }"
        [innerHTML]="s"
      ></div>
    } @else if (!loading() && !error()) {
      <p class="hint">{{ 'diagrams.empty' | transloco }}</p>
    }
    @if (anchorMissing(); as id) {
      <p class="hint">
        {{
          (diagramType().startsWith('flowchart')
            ? 'diagrams.nodeMissing'
            : 'diagrams.nodesFlowchartOnly'
          ) | transloco: { id }
        }}
      </p>
    }
    @if (svg() && context() === 'library') {
      <div class="flex flex-wrap gap-2">
        <button hlmBtn variant="outline" size="sm" type="button" (click)="exportSvg()">
          <app-icon name="download" />{{ 'diagrams.exportSvg' | transloco }}
        </button>
        <button hlmBtn variant="outline" size="sm" type="button" (click)="exportPng()">
          <app-icon name="download" />{{ 'diagrams.exportPng' | transloco }}
        </button>
      </div>
    }
  `,
  styles: `
    app-diagram-view .canvas {
      overflow: auto;
      max-width: 100%;
      max-height: 75vh;
    }
    app-diagram-view .canvas svg {
      max-width: 100%;
      height: auto;
    }
    app-diagram-view .anchor-node :is(rect, circle, ellipse, polygon, path) {
      stroke: var(--chart-4) !important;
      stroke-width: 4px !important;
    }
    app-diagram-view .error {
      margin: 0;
      color: var(--destructive);
      font: 400 0.875rem/1.25rem var(--font-sans);
      white-space: pre-wrap;
    }
    app-diagram-view .hint {
      margin: 0;
      color: var(--muted-foreground);
      font: 400 0.875rem/1.25rem var(--font-sans);
    }
  `,
})
export class DiagramView {
  readonly resource = input.required<ResourceDto>();
  readonly anchor = input<SourceAnchor | null>(null);
  readonly context = input<ResourceViewContext>('library');
  /** Źródło z edytora (podgląd na żywo); domyślnie treść zasobu. */
  readonly source = input<string | null>(null);

  private readonly theme = inject(ThemeService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly notify = inject(NotifyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Ostatni poprawny, oczyszczony SVG (tekst do eksportu i HTML do wstawienia). */
  private readonly clean = signal<string | null>(null);
  protected readonly svg = computed<SafeHtml | null>(() => {
    const s = this.clean();
    // Wynik DOMPurify (sanitizeSvg); sanitizer Angulara usunąłby całe SVG.
    return s ? this.sanitizer.bypassSecurityTrustHtml(s) : null;
  });
  protected readonly anchorMissing = signal<string | null>(null);
  /** Typ ostatniego poprawnego diagramu (kotwice węzłów tylko w schematach blokowych). */
  protected readonly diagramType = signal('');
  private generation = 0;

  constructor() {
    effect(() => {
      const text = this.source() ?? this.resource().bodyMd ?? '';
      const dark = this.theme.dark();
      void this.render(text, dark);
    });
    afterRenderEffect(() => {
      this.clean();
      const a = this.anchor();
      const id = a?.type === 'node' ? a.id : null;
      const root = this.host.nativeElement.querySelector('svg');
      this.anchorMissing.set(root && id && !highlightNode(root, id) ? id : null);
    });
  }

  private async render(text: string, dark: boolean): Promise<void> {
    const gen = ++this.generation;
    this.loading.set(true);
    const result = await renderMermaid(text, dark);
    if (gen !== this.generation) return; // nowszy render w toku
    this.loading.set(false);
    if (result.ok) {
      this.clean.set(sanitizeSvg(result.svg));
      this.diagramType.set(result.type);
      this.error.set(null);
    } else {
      this.error.set(result.error || null);
      if (!text.trim()) this.clean.set(null);
    }
  }

  protected exportSvg(): void {
    const s = this.clean();
    if (s) downloadSvg(s, this.resource().title);
  }

  protected async exportPng(): Promise<void> {
    const s = this.clean();
    if (!s) return;
    try {
      await downloadPng(s, this.resource().title);
    } catch (err) {
      this.notify.error(err);
    }
  }
}
