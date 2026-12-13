import type { ElementRef } from '@angular/core';
import { Component, computed, inject, input, signal, viewChild, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmAutocompleteImports } from '@spartan-ng/helm/autocomplete';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  anchorKindFor,
  cardOrdinals,
  cardSides,
  checkAnchor,
  validateNoteFields,
  type AnchorTarget,
  type NoteFields,
  type NoteTemplate,
  type SourceAnchor,
} from '@memora/notes';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/problem';
import { AppIcon } from '../../../core/ui/icon';
import type { AnchorOption } from '../../../core/modules/registry';
import { ResourceContributions } from '../../../core/modules/resource-contributions';
import { NotifyService } from '../../../core/ui/notify.service';
import { FoldersStore } from '../data/folders.store';
import { TagsStore } from '../data/tags.store';
import { TYPE_ICONS, type Note, type Resource, type ResourceItem } from '../data/types';
import { confirm } from '../shared/dialogs';
import { FolderSelect } from '../shared/folder-select';
import { MarkdownView } from '../shared/markdown';
import { TagPicker } from '../shared/tag-picker';
import { anchorErrorKey, formatTime, parseTime, wrapCloze } from './note-utils';

// Notatka: szablon (basic / basic_reverse / cloze), pola, podgląd kart na żywo (te same funkcje
// co serwer: @memora/notes), źródło (zasób + kotwica według typu zasobu, D-74) i widoczność
// źródła w nauce (po odpowiedzi albo zawsze).

const TEMPLATES: readonly NoteTemplate[] = ['basic', 'basic_reverse', 'cloze'];

@Component({
  selector: 'app-note-edit',
  imports: [
    FormsModule,
    RouterLink,
    HlmAutocompleteImports,
    HlmButtonImports,
    HlmCardImports,
    HlmFieldImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSwitchImports,
    HlmTextareaImports,
    HlmToggleGroupImports,
    AppIcon,
    FolderSelect,
    TagPicker,
    MarkdownView,
    TranslocoPipe,
  ],
  templateUrl: './note-edit.html',
  styleUrl: './note-edit.scss',
})
export class NoteEditPage implements OnInit {
  readonly id = input<string>();
  readonly folder = input<string>();
  readonly source = input<string>();
  /**
   * Kotwica nowej notatki z adresu (?anchor=), w postaci wpisywanej w pole: id węzła, slug, numer
   * strony albo czas. Moduły (np. „Nowa fiszka z węzła” w diagramach) otwierają notatkę od razu
   * na właściwym miejscu źródła; poprawność sprawdza ta sama walidacja co przy wpisaniu ręcznym.
   */
  readonly anchorParam = input<string | undefined>(undefined, { alias: 'anchor' });

  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly dialog = inject(HlmDialogService);
  private readonly folders = inject(FoldersStore);
  private readonly tagsStore = inject(TagsStore);
  private readonly clozeArea = viewChild<ElementRef<HTMLTextAreaElement>>('clozeArea');

  protected readonly templates = TEMPLATES;
  protected readonly icons = TYPE_ICONS;
  protected readonly note = signal<Note | null>(null);
  protected readonly template = signal<NoteTemplate>('basic');
  protected readonly front = signal('');
  protected readonly back = signal('');
  protected readonly text = signal('');
  protected readonly extra = signal('');
  protected readonly folderId = signal<string | null>(null);
  protected readonly tagIds = signal<string[]>([]);
  protected readonly sourceResource = signal<Resource | null>(null);
  protected readonly anchorInput = signal('');
  protected readonly revealAlways = signal(false);
  protected readonly sourceQuery = signal('');
  protected readonly sourceOptions = signal<ResourceItem[]>([]);
  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<string[]>([]);

  protected readonly fields = computed<NoteFields>(() =>
    this.template() === 'cloze'
      ? { text: this.text(), ...(this.extra().trim() ? { extra: this.extra() } : {}) }
      : { front: this.front(), back: this.back() },
  );
  protected readonly fieldIssues = computed(() =>
    validateNoteFields(this.template(), this.fields()),
  );
  protected readonly previews = computed(() => {
    if (this.fieldIssues().length > 0) return [];
    const template = this.template();
    const fields = this.fields();
    return cardOrdinals(template, fields).map((ord) => ({
      ord,
      ...cardSides(template, fields, ord),
    }));
  });

  protected readonly anchorTarget = computed<AnchorTarget | null>(() => {
    const r = this.sourceResource();
    return r
      ? { resourceType: r.type, mime: r.file?.mime ?? null, pages: r.extract?.pages ?? null }
      : null;
  });
  protected readonly links = inject(ResourceContributions);
  /** Podpowiedzi kotwicy z modułu obsługującego typ źródła (nagłówki, węzły…; D-86). */
  protected readonly anchorOptions = signal<readonly AnchorOption[]>([]);
  protected readonly anchorKind = computed(() => {
    const t = this.anchorTarget();
    return t ? anchorKindFor(t) : null;
  });
  /** Kotwica z pola (null = brak) albo komunikat błędu. */
  protected readonly anchor = computed<{ value: SourceAnchor | null; error: string | null }>(() => {
    const kind = this.anchorKind();
    const raw = this.anchorInput().trim();
    const target = this.anchorTarget();
    if (!kind || !target || raw === '') return { value: null, error: null };
    const candidate =
      kind === 'page'
        ? { type: 'page', page: Number(raw) }
        : kind === 'time'
          ? { type: 'time', seconds: parseTime(raw) ?? -1 }
          : kind === 'node'
            ? { type: 'node', id: raw }
            : { type: 'heading', slug: raw };
    const check = checkAnchor(candidate, target);
    return check.ok ? { value: check.anchor, error: null } : { value: null, error: check.message };
  });

  protected readonly anchorError = computed(() => anchorErrorKey(this.anchor().error ?? ''));

  async ngOnInit(): Promise<void> {
    void this.folders.load().catch(() => undefined);
    void this.tagsStore.load().catch(() => undefined);
    const id = this.id();
    try {
      if (id) {
        const note = await this.api.get('/api/v1/notes/{id}', { params: { id } });
        this.fill(note);
      } else {
        this.folderId.set(this.folder() ?? null);
        const source = this.source();
        if (source) {
          await this.setSource(source);
          const anchor = this.anchorParam()?.trim();
          if (anchor) this.anchorInput.set(anchor.slice(0, 200));
        }
      }
    } catch (err) {
      this.notify.error(err);
      if (err instanceof ApiProblem && err.status === 404)
        await this.router.navigateByUrl('/library?tab=cards');
    }
  }

  private async fill(note: Note): Promise<void> {
    this.note.set(note);
    this.template.set(note.template);
    this.front.set(note.fields['front'] ?? '');
    this.back.set(note.fields['back'] ?? '');
    this.text.set(note.fields['text'] ?? '');
    this.extra.set(note.fields['extra'] ?? '');
    this.folderId.set(note.folderId);
    this.tagIds.set([...note.tagIds]);
    this.revealAlways.set(note.sourceReveal === 'always');
    if (note.sourceResourceId) await this.setSource(note.sourceResourceId, note.sourceAnchor);
  }

  private async setSource(id: string, anchor?: Record<string, unknown> | null): Promise<void> {
    const r = await this.api.get('/api/v1/resources/{id}', { params: { id } });
    this.sourceResource.set(r);
    this.anchorOptions.set([]);
    void this.links.anchorOptions(r).then((options) => {
      if (this.sourceResource()?.id === r.id) this.anchorOptions.set(options);
    });
    const a = anchor as
      | Partial<{ type: string; id: string; page: number; seconds: number; slug: string }>
      | null
      | undefined;
    this.anchorInput.set(
      !a
        ? ''
        : a.type === 'page'
          ? String(a.page ?? '')
          : a.type === 'time'
            ? formatTime(a.seconds ?? 0)
            : a.type === 'node'
              ? (a.id ?? '')
              : (a.slug ?? ''),
    );
  }

  protected async searchSources(query: string): Promise<void> {
    this.sourceQuery.set(query);
    const q = query.trim();
    if (q.length < 2) {
      this.sourceOptions.set([]);
      return;
    }
    try {
      const page = await this.api.post('/api/v1/resources/query', {
        body: {
          filter: {
            v: 1,
            target: 'resource',
            where: { field: 'text', cond: 'contains', value: q.slice(0, 200) },
          },
          limit: 10,
        },
      });
      if (this.sourceQuery() === query) this.sourceOptions.set([...page.items]);
    } catch {
      this.sourceOptions.set([]);
    }
  }

  /** Tytuł podpowiedzi źródła (tekst w polu po wyborze). */
  protected readonly sourceTitle = (id: string): string =>
    this.sourceOptions().find((r) => r.id === id)?.title ?? '';

  protected pickTemplate(value: unknown): void {
    const t = this.templates.find((x) => x === value);
    if (t) this.template.set(t);
  }

  protected async pickSource(id: string | null | undefined): Promise<void> {
    if (!id) return;
    this.sourceQuery.set('');
    this.sourceOptions.set([]);
    try {
      await this.setSource(id);
    } catch (err) {
      this.notify.error(err);
    }
  }

  protected clearSource(): void {
    this.sourceResource.set(null);
    this.anchorInput.set('');
  }

  protected insertCloze(same = false): void {
    const area = this.clozeArea()?.nativeElement;
    if (!area) return;
    const r = wrapCloze(this.text(), area.selectionStart, area.selectionEnd, same);
    this.text.set(r.text);
    area.value = r.text;
    area.focus();
    area.setSelectionRange(r.selectionStart, r.selectionEnd);
  }

  protected clozeKey(event: KeyboardEvent): void {
    // Ctrl+Shift+C – nowa luka; Ctrl+Shift+Alt+C – ta sama luka (jak w Anki).
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
      event.preventDefault();
      this.insertCloze(event.altKey);
    }
  }

  protected async save(): Promise<void> {
    if (this.saving() || this.fieldIssues().length > 0 || this.anchor().error) return;
    this.saving.set(true);
    this.serverErrors.set([]);
    const source = this.sourceResource();
    const body = {
      fields: { ...this.fields() } as Record<string, string>,
      folderId: this.folderId(),
      tagIds: this.tagIds(),
      sourceResourceId: source?.id ?? null,
      sourceAnchor: source ? (this.anchor().value as Record<string, unknown> | null) : null,
      sourceReveal: this.revealAlways() ? ('always' as const) : ('after_answer' as const),
    };
    try {
      const existing = this.note();
      if (existing) {
        await this.fill(
          await this.api.patch('/api/v1/notes/{id}', { params: { id: existing.id }, body }),
        );
        this.notify.info('settings.saved');
      } else {
        const created = await this.api.post('/api/v1/notes', {
          body: { template: this.template(), ...body },
        });
        await this.router.navigate(['/library/notes', created.id], { replaceUrl: true });
      }
    } catch (err) {
      if (err instanceof ApiProblem && err.issues.length > 0)
        this.serverErrors.set(err.issues.map((i) => `${i.path}: ${i.message}`));
      this.notify.error(err);
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const note = this.note();
    if (!note) return;
    const ok = await confirm(this.dialog, {
      titleKey: 'library.notes.deleteTitle',
      messageKey: 'library.notes.deleteBody',
      params: { count: note.cards.length },
      confirmKey: 'common.delete',
    });
    if (!ok) return;
    try {
      await this.api.delete('/api/v1/notes/{id}', { params: { id: note.id } });
      await this.router.navigate(['/library'], {
        queryParams: { folder: note.folderId, tab: 'cards' },
      });
    } catch (err) {
      this.notify.error(err);
    }
  }
}
