import {
  Component,
  computed,
  effect,
  HostListener,
  inject,
  input,
  signal,
  untracked,
  type OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/problem';
import { LanguageService } from '../../core/i18n/i18n';
import type { AnchorOption, ResourceDto } from '../../core/modules/registry';
import { AppIcon } from '../../core/ui/icon';
import { NotifyService } from '../../core/ui/notify.service';
import { AppPick, type PickOption } from '../../core/ui/pick';
import { FolderSelect } from '../library/shared/folder-select';
import { DiagramView } from './diagram-view';
import { flowchartNodes, MAX_SOURCE } from './mermaid';
import { newNoteLink } from './model';

/** Opóźnienie podglądu na żywo po ostatnim naciśnięciu klawisza. */
const PREVIEW_DELAY = 300;

const STARTER = 'flowchart LR\n  A[Początek] --> B[Koniec]\n';

/**
 * Edytor diagramu (D-88): źródło Mermaid po lewej, podgląd na żywo po prawej (ten sam widok, co
 * w bibliotece i nauce, z eksportem). Zapis jawny (przycisk albo Ctrl+S), znacznik niezapisanych
 * zmian; „Nowa fiszka z węzła” otwiera edytor notatki z kotwicą wybranego węzła.
 */
@Component({
  selector: 'app-diagram-edit',
  imports: [
    FormsModule,
    RouterLink,
    TranslocoPipe,
    HlmButtonImports,
    HlmFieldImports,
    HlmInputImports,
    HlmTextareaImports,
    AppIcon,
    AppPick,
    FolderSelect,
    DiagramView,
  ],
  template: `
    <a hlmBtn variant="ghost" size="sm" routerLink="/diagrams">
      <app-icon name="arrow_back" />{{ 'diagrams.title' | transloco }}
    </a>
    <div class="mt-2 flex flex-wrap items-center gap-3">
      <h1 class="m-0 flex-1">
        {{ (saved() ? 'diagrams.edit' : 'diagrams.new') | transloco }}
      </h1>
      @if (dirty()) {
        <span class="text-sm text-muted-foreground" role="status">{{
          'diagrams.unsaved' | transloco
        }}</span>
      }
      <button
        hlmBtn
        type="button"
        (click)="save()"
        [disabled]="saving()"
        aria-keyshortcuts="Control+S"
      >
        {{ 'common.save' | transloco }}
      </button>
    </div>

    <div class="layout mt-4">
      <form class="grid content-start gap-5" (ngSubmit)="save()" novalidate>
        <div hlmField>
          <label hlmFieldLabel for="diagram-title">{{ 'diagrams.titleLabel' | transloco }}</label>
          <input
            hlmInput
            id="diagram-title"
            name="title"
            [ngModel]="title()"
            (ngModelChange)="title.set($event)"
            maxlength="500"
            required
          />
          @if (titleError()) {
            <hlm-field-error forceShow>{{ titleError() }}</hlm-field-error>
          }
        </div>
        <app-folder-select [(value)]="folderId" />
        <div hlmField>
          <label hlmFieldLabel for="diagram-source">{{ 'diagrams.source' | transloco }}</label>
          <textarea
            hlmTextarea
            id="diagram-source"
            name="source"
            class="min-h-80 font-mono text-sm"
            spellcheck="false"
            [attr.maxlength]="maxSource"
            [ngModel]="source()"
            (ngModelChange)="source.set($event)"
          ></textarea>
          <p hlmFieldDescription>{{ 'diagrams.sourceHint' | transloco }}</p>
        </div>

        @if (saved(); as d) {
          <section class="grid gap-3" aria-labelledby="diagram-cards">
            <h2 id="diagram-cards" class="m-0">{{ 'diagrams.cards' | transloco }}</h2>
            @if (nodeOptions().length) {
              <div class="flex flex-wrap items-end gap-3">
                <app-pick
                  class="w-64"
                  [label]="'diagrams.node' | transloco"
                  [options]="nodeOptions()"
                  [value]="node()"
                  (valueChange)="node.set($any($event))"
                />
                @let link = noteLink();
                <a hlmBtn variant="outline" [routerLink]="link.path" [queryParams]="link.query">
                  <app-icon name="style" />{{ 'diagrams.newCard' | transloco }}
                </a>
              </div>
              @if (dirty()) {
                <p class="m-0 text-sm text-muted-foreground">
                  {{ 'diagrams.nodesFromSaved' | transloco }}
                </p>
              }
            } @else {
              <p class="m-0 text-sm text-muted-foreground">{{ 'diagrams.noNodes' | transloco }}</p>
            }
            <a [routerLink]="['/library/resources', d.id]">{{
              'diagrams.detailsInLibrary' | transloco
            }}</a>
          </section>
        }
      </form>

      <section class="preview" [attr.aria-label]="'diagrams.preview' | transloco">
        <app-diagram-view [resource]="draft()" [source]="previewSource()" context="library" />
      </section>
    </div>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      gap: 24px;
      align-items: start;
    }
    .preview {
      position: sticky;
      top: 72px;
      padding: 16px;
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      background: var(--card);
      min-height: 200px;
    }
    @media (max-width: 999px) {
      .layout {
        grid-template-columns: 1fr;
      }
      .preview {
        position: static;
      }
    }
  `,
})
export class DiagramEditPage implements OnInit {
  readonly id = input<string>();
  readonly folder = input<string>();

  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly lang = inject(LanguageService);

  protected readonly maxSource = MAX_SOURCE;
  protected readonly saved = signal<ResourceDto | null>(null);
  protected readonly title = signal('');
  protected readonly folderId = signal<string | null>(null);
  protected readonly source = signal(STARTER);
  protected readonly previewSource = signal(STARTER);
  protected readonly saving = signal(false);
  protected readonly titleError = signal<string | null>(null);
  protected readonly node = signal<string | null>(null);
  private readonly nodes = signal<readonly AnchorOption[]>([]);

  protected readonly nodeOptions = computed<PickOption[]>(() =>
    this.nodes().map((n) => ({ value: n.value, label: n.label })),
  );
  protected readonly dirty = computed(() => {
    const s = this.saved();
    return s
      ? s.title !== this.title() ||
          (s.bodyMd ?? '') !== this.source() ||
          s.folderId !== this.folderId()
      : this.source() !== STARTER || this.title() !== '';
  });
  /** Zasób do podglądu: zapisany albo szkic (widok czyta tylko tytuł i źródło). */
  protected readonly draft = computed(
    () =>
      ({
        ...(this.saved() ?? { id: '', type: 'diagram', file: null, embed: null, link: null }),
        title: this.title(),
        bodyMd: this.previewSource(),
      }) as ResourceDto,
  );
  protected readonly noteLink = computed(() => {
    const d = this.saved();
    return newNoteLink(d?.id ?? '', d?.folderId ?? null, this.node());
  });

  constructor() {
    // Podgląd na żywo z krótkim opóźnieniem (pisanie nie przerysowuje diagramu po każdym znaku).
    effect((onCleanup) => {
      const text = this.source();
      const timer = setTimeout(() => this.previewSource.set(text), PREVIEW_DELAY);
      onCleanup(() => clearTimeout(timer));
    });
    // Węzły do „Nowej fiszki z węzła” z zapisanej wersji (kotwica musi istnieć w zapisanym źródle).
    effect(() => {
      const body = this.saved()?.bodyMd ?? '';
      untracked(() => void this.loadNodes(body));
    });
  }

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) {
      this.folderId.set(this.folder() ?? null);
      return;
    }
    try {
      const r = await this.api.get('/api/v1/resources/{id}', { params: { id } });
      if (r.type !== 'diagram') {
        await this.router.navigate(['/library/resources', id], { replaceUrl: true });
        return;
      }
      this.saved.set(r);
      this.title.set(r.title);
      this.folderId.set(r.folderId);
      this.source.set(r.bodyMd ?? '');
      this.previewSource.set(r.bodyMd ?? '');
    } catch (err) {
      this.notify.error(err);
      if (err instanceof ApiProblem && err.status === 404)
        await this.router.navigateByUrl('/diagrams');
    }
  }

  private async loadNodes(body: string): Promise<void> {
    // Błąd składni zapisanej wersji: bez podpowiedzi węzłów.
    const nodes: readonly AnchorOption[] = await flowchartNodes(body).catch(() => []);
    if ((this.saved()?.bodyMd ?? '') !== body) return;
    this.nodes.set(nodes);
    if (!nodes.some((n) => n.value === this.node())) this.node.set(nodes[0]?.value ?? null);
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void this.save();
    }
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    const title = this.title().trim();
    if (!title) {
      this.titleError.set(this.lang.t('validation.required'));
      return;
    }
    this.titleError.set(null);
    this.saving.set(true);
    try {
      const existing = this.saved();
      const body = { title, bodyMd: this.source(), folderId: this.folderId() };
      if (existing) {
        this.saved.set(
          await this.api.patch('/api/v1/resources/{id}', { params: { id: existing.id }, body }),
        );
      } else {
        const created = await this.api.post('/api/v1/resources', {
          body: { type: 'diagram', ...body },
        });
        this.saved.set(created);
        await this.router.navigate(['/diagrams', created.id], { replaceUrl: true });
      }
      this.notify.info('diagrams.saved');
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.saving.set(false);
    }
  }
}
