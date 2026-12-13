import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmToggleImports } from '@spartan-ng/helm/toggle';
import { TranslocoPipe } from '@jsverse/transloco';
import { FilterValidationError, parseFilter, type FilterIssue, type Target } from '@memora/filters';
import { ApiClient, type ResponseOf } from '../core/api/api-client';
import { LanguageService } from '../core/i18n/i18n';
import { AppIcon } from '../core/ui/icon';
import { NotifyService } from '../core/ui/notify.service';
import { AppPick, type PickOption } from '../core/ui/pick';
import { TagsStore } from '../features/library/data/tags.store';
import { confirm, prompt } from '../features/library/shared/dialogs';
import { FilterGroupEditor } from './filter-group';
import {
  EMPTY_LIST,
  FILTER_FIELDS,
  emptyDraft,
  facetValue,
  fieldDef,
  fromAst,
  setFacet,
  sortableFields,
  toAst,
  type FilterDraft,
  type GroupNode,
} from './model';

// Pasek filtra (pkt 4 specyfikacji, D-78):
// - poziom 1: facety-chipsy wygenerowane z rejestru (tekst → wyszukiwanie, enum → wybór wartości,
//   tagi → wybór tagów, bool → przełącznik); edytują warunki najwyższego poziomu AST;
// - poziom 2: pełny konstruktor grup AND/OR/NOT (FilterGroupEditor) i sortowanie;
// - zapisane filtry (wczytaj, zapisz, zapisz jako, usuń);
// - walidacja parseFilter na każdej zmianie; poprawny filtr jest stosowany (emitowany) od razu.

type SavedFilter = ResponseOf<'/api/v1/saved-filters', 'get'>[number];

interface Facet {
  readonly field: string;
  readonly kind: 'text' | 'enum' | 'tags' | 'bool';
  readonly cond: string;
  readonly label: string;
  readonly values: readonly string[];
}

const APPLY_DELAY_MS = 300;

@Component({
  selector: 'app-filter-bar',
  imports: [
    FormsModule,
    HlmButtonImports,
    HlmDropdownMenuImports,
    HlmInputGroupImports,
    HlmToggleImports,
    AppIcon,
    AppPick,
    TranslocoPipe,
    FilterGroupEditor,
  ],
  templateUrl: './filter-bar.html',
  styleUrl: './filter-bar.scss',
})
export class FilterBar {
  readonly target = input.required<Target>();
  /** Filtr początkowy (np. z adresu); zmiana z zewnątrz podmienia szkic. */
  readonly value = input<Record<string, unknown> | null>(null);
  /** Poprawny filtr (AST) albo null (brak warunków i domyślne sortowanie). */
  readonly applied = output<Record<string, unknown> | null>();

  private readonly registry = inject(FILTER_FIELDS);
  private readonly api = inject(ApiClient);
  private readonly notify = inject(NotifyService);
  private readonly dialog = inject(HlmDialogService);
  protected readonly tags = inject(TagsStore);
  private readonly lang = inject(LanguageService);

  protected readonly draft = signal<FilterDraft>(emptyDraft('resource'));
  protected readonly advanced = signal(false);
  protected readonly saved = signal<SavedFilter[]>([]);
  protected readonly current = signal<SavedFilter | null>(null);
  private lastEmitted = '';
  private timer: ReturnType<typeof setTimeout> | null = null;

  protected readonly issues = computed<readonly FilterIssue[]>(() => {
    try {
      parseFilter(toAst(this.draft()));
      return [];
    } catch (err) {
      return err instanceof FilterValidationError
        ? err.issues
        : [{ path: '', message: String(err) }];
    }
  });
  protected readonly conditionCount = computed(() => this.draft().root.items.length);

  /** Facety z rejestru dla bieżącego celu – bez wymieniania pól z nazwy. */
  protected readonly facets = computed<Facet[]>(() => {
    const target = this.target();
    return Object.keys(this.registry[target]).flatMap((field): Facet[] => {
      const def = fieldDef(this.registry, target, field);
      if (!def) return [];
      const base = { field, label: def.label, values: def.values ?? [] };
      switch (def.type) {
        case 'text':
          return [{ ...base, kind: 'text', cond: 'contains' }];
        case 'enum':
          return [{ ...base, kind: 'enum', cond: 'in' }];
        case 'tags':
          return [{ ...base, kind: 'tags', cond: 'hasAny' }];
        case 'bool':
          return [{ ...base, kind: 'bool', cond: 'is' }];
        default:
          return [];
      }
    });
  });
  protected readonly sortFields = computed(() => sortableFields(this.registry, this.target()));
  // Opcje list wyboru (stałe referencje; przeliczane przy zmianie danych albo języka).
  protected readonly enumOptions = computed(
    () =>
      new Map<string, PickOption[]>(
        this.facets().map((f) => [
          f.field,
          f.values.map((v) => ({ value: v, label: this.lang.t(`filters.value.${f.field}.${v}`) })),
        ]),
      ),
  );
  protected readonly tagOptions = computed<PickOption[]>(() =>
    this.tags.tags().map((t) => ({ value: t.id, label: t.name })),
  );
  protected readonly sortOptions = computed<PickOption[]>(() =>
    this.sortFields().map((f) => ({ value: f, label: this.lang.t(`filters.field.${f}`) })),
  );
  protected readonly dirOptions = computed<PickOption[]>(() => [
    { value: 'asc', label: this.lang.t('filters.asc') },
    { value: 'desc', label: this.lang.t('filters.desc') },
  ]);
  protected readonly noOptions: PickOption[] = [];
  protected pickDir(value: unknown): void {
    if (value === 'asc' || value === 'desc')
      this.setSort(this.draft().sort[0]?.field ?? 'updatedAt', value);
  }

  constructor() {
    // Wejście (adres, zapisany filtr) albo zmiana celu → nowy szkic.
    effect(() => {
      const target = this.target();
      const value = this.value();
      untracked(() => {
        const matching = value && value['target'] === target ? value : null;
        const targetChanged = this.draft().target !== target;
        if (targetChanged) void this.loadSaved();
        // Echo własnego filtra (wraca przez adres): szkic już go zawiera, a użytkownik mógł w tym
        // czasie pisać dalej – nie nadpisujemy.
        if (!targetChanged && JSON.stringify(matching) === this.lastEmitted) return;
        const next = matching ? fromAst(matching, target) : emptyDraft(target);
        this.lastEmitted = JSON.stringify(matching ? toAst(next) : null);
        this.draft.set(next);
      });
    });
    // Poprawny szkic → zastosowanie (z opóźnieniem przy pisaniu).
    effect(() => {
      const draft = this.draft();
      const valid = this.issues().length === 0;
      untracked(() => {
        if (!valid) return;
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => this.emit(draft), APPLY_DELAY_MS);
      });
    });
  }

  private emit(draft: FilterDraft): void {
    const ast = toAst(draft);
    const isDefault =
      draft.root.items.length === 0 &&
      JSON.stringify(draft.sort) === JSON.stringify(emptyDraft(draft.target).sort);
    const key = JSON.stringify(isDefault ? null : ast);
    if (key === this.lastEmitted) return;
    this.lastEmitted = key;
    this.applied.emit(isDefault ? null : ast);
  }

  // --- poziom 1 -----------------------------------------------------------------------------------

  protected facetValue(f: Facet): unknown {
    return facetValue(this.draft(), f.field, f.cond);
  }
  protected setFacetValue(f: Facet, value: unknown): void {
    this.draft.update((d) =>
      setFacet(d, f.field, f.cond, f.kind === 'bool' ? (value ? true : undefined) : value),
    );
  }
  protected asArray(value: unknown): readonly unknown[] {
    return Array.isArray(value) ? value : EMPTY_LIST;
  }

  // --- poziom 2 i sortowanie ------------------------------------------------------------------------

  protected setRoot(root: GroupNode): void {
    this.draft.update((d) => ({ ...d, root }));
  }
  protected setSort(field: string, dir: 'asc' | 'desc'): void {
    this.draft.update((d) => ({ ...d, sort: [{ field, dir }] }));
  }
  protected clear(): void {
    this.current.set(null);
    this.draft.set(emptyDraft(this.target()));
  }

  // --- zapisane filtry ------------------------------------------------------------------------------

  private async loadSaved(): Promise<void> {
    try {
      const all = await this.api.get('/api/v1/saved-filters');
      this.saved.set(all.filter((f) => f.target === this.target()));
    } catch {
      this.saved.set([]);
    }
  }

  protected use(filter: SavedFilter): void {
    this.current.set(filter);
    this.draft.set(fromAst(filter.definition, this.target()));
  }

  protected async saveAs(): Promise<void> {
    if (this.issues().length > 0) return;
    const name = await prompt(this.dialog, {
      titleKey: 'filters.saved.saveAs',
      labelKey: 'filters.saved.name',
      value: this.current()?.name ?? '',
    });
    if (!name) return;
    try {
      const created = await this.api.post('/api/v1/saved-filters', {
        body: { name, definition: toAst(this.draft()) },
      });
      this.current.set(created);
      await this.loadSaved();
      this.notify.info('filters.saved.done');
    } catch (err) {
      this.notify.error(err);
    }
  }

  protected async overwrite(): Promise<void> {
    const current = this.current();
    if (!current || this.issues().length > 0) return;
    try {
      this.current.set(
        await this.api.patch('/api/v1/saved-filters/{id}', {
          params: { id: current.id },
          body: { definition: toAst(this.draft()) },
        }),
      );
      await this.loadSaved();
      this.notify.info('filters.saved.done');
    } catch (err) {
      this.notify.error(err);
    }
  }

  protected async removeSaved(): Promise<void> {
    const current = this.current();
    if (!current) return;
    const ok = await confirm(this.dialog, {
      titleKey: 'filters.saved.deleteTitle',
      messageKey: 'filters.saved.deleteBody',
      params: { name: current.name },
      confirmKey: 'common.delete',
    });
    if (!ok) return;
    try {
      await this.api.delete('/api/v1/saved-filters/{id}', { params: { id: current.id } });
      this.current.set(null);
      await this.loadSaved();
    } catch (err) {
      this.notify.error(err);
    }
  }
}
