import { DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  type OnDestroy,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/problem';
import { LanguageService } from '../../../core/i18n/i18n';
import { AppIcon } from '../../../core/ui/icon';
import { NotifyService } from '../../../core/ui/notify.service';
import { ProgressLine } from '../../../core/ui/progress-line';
import { FolderSelect } from '../shared/folder-select';
import {
  COLUMN_FIELDS,
  columnChoices,
  ENCODINGS,
  formFrom,
  isFinal,
  isTabular,
  isWorking,
  issuesOf,
  optionsFor,
  previewOf,
  progressOf,
  resultOf,
  type ColumnField,
  type ImportJob,
  type ImportOptionsForm,
} from './import-model';

// Zadanie importu (D-103): podgląd z planu workera, opcje (mapowanie kolumn, polityka duplikatów,
// folder, kodowanie) z ponownym podglądem bez ponownego uploadu, zatwierdzenie z postępem, wynik.
// Stan zadania odpytywany co sekundę, dopóki pracuje worker.

const POLL_MS = 1000;
const MAX_ERRORS_SHOWN = 20;

@Component({
  selector: 'app-import-job',
  imports: [
    RouterLink,
    DecimalPipe,
    TranslocoPipe,
    HlmButtonImports,
    HlmCardImports,
    HlmCheckboxImports,
    HlmFieldImports,
    HlmNativeSelectImports,
    AppIcon,
    FolderSelect,
    ProgressLine,
  ],
  styles: `
    dl.summary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
      gap: 0.75rem 1.5rem;
      margin: 0;
    }
    dl.summary dt {
      font-size: 0.875rem;
      color: var(--muted-foreground);
    }
    dl.summary dd {
      margin: 0;
      font-size: 1.5rem;
      font-weight: 600;
    }
    table.sample {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.875rem;
    }
    table.sample th,
    table.sample td {
      text-align: left;
      padding: 0.375rem 0.5rem;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
      overflow-wrap: anywhere;
    }
  `,
  template: `
    <a hlmBtn variant="ghost" size="sm" routerLink="/library/import">
      <app-icon name="arrow_back" />{{ 'library.import.title' | transloco }}
    </a>
    @if (job(); as j) {
      <h1 class="mt-2">
        {{
          'library.import.jobTitle'
            | transloco: { format: ('library.import.formats.' + j.format | transloco) }
        }}
      </h1>
      <p class="text-sm" role="status" aria-live="polite">
        {{ 'library.import.status.' + j.status | transloco }}
      </p>

      <div class="grid max-w-4xl gap-6">
        @if (working()) {
          <app-progress-line
            [value]="progressPct() ?? undefined"
            [label]="'library.import.status.' + j.status | transloco"
          />
          @if (progress(); as p) {
            <p class="text-sm">
              {{
                'library.import.progress' | transloco: { processed: p.processed, total: p.total }
              }}
            </p>
          }
        }

        @if (j.status === 'preview_ready' && preview(); as pv) {
          <section hlmCard aria-labelledby="import-preview">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="import-preview">{{ 'library.import.preview' | transloco }}</h2>
            </div>
            <div hlmCardContent class="grid gap-5">
              @if (pv.kind === 'text') {
                <dl class="summary">
                  <div>
                    <dt>{{ 'library.import.notes' | transloco }}</dt>
                    <dd>{{ pv.notes | number }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'library.import.plan.create' | transloco }}</dt>
                    <dd>{{ pv.plan.create | number }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'library.import.plan.update' | transloco }}</dt>
                    <dd>{{ pv.plan.update | number }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'library.import.plan.skip' | transloco }}</dt>
                    <dd>{{ pv.plan.skip | number }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'library.import.plan.cards' | transloco }}</dt>
                    <dd>{{ pv.plan.cards | number }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'library.import.rowErrors' | transloco }}</dt>
                    <dd>{{ pv.errorCount | number }}</dd>
                  </div>
                </dl>
                @if (skipReasons().length > 0) {
                  <ul class="text-sm">
                    @for (r of skipReasons(); track r.key) {
                      <li>{{ 'library.import.skipReason.' + r.key | transloco: { n: r.n } }}</li>
                    }
                  </ul>
                }
                <p class="text-sm text-muted-foreground">
                  {{
                    'library.import.extras'
                      | transloco: { tags: pv.newTags, folders: pv.folderPaths }
                  }}
                </p>
                @if (pv.sample.length > 0) {
                  <div class="overflow-x-auto">
                    <table class="sample">
                      <caption class="sr-only">
                        {{
                          'library.import.sample' | transloco
                        }}
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">{{ 'library.import.row' | transloco }}</th>
                          <th scope="col">{{ 'library.import.templateLabel' | transloco }}</th>
                          <th scope="col">{{ 'library.import.fields' | transloco }}</th>
                          <th scope="col">{{ 'library.tags.title' | transloco }}</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (s of pv.sample; track s.row) {
                          <tr>
                            <td>{{ s.row }}</td>
                            <td>{{ 'library.template.' + s.template | transloco }}</td>
                            <td>
                              @for (f of fieldEntries(s.fields); track f[0]) {
                                <div>
                                  <span class="text-muted-foreground">{{ f[0] }}:</span> {{ f[1] }}
                                </div>
                              }
                            </td>
                            <td>{{ s.tags.join(', ') }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
                @if (pv.errors.length > 0) {
                  <div>
                    <h3 class="text-base font-medium">
                      {{ 'library.import.rowErrors' | transloco }}
                    </h3>
                    <ul class="text-sm">
                      @for (e of shownErrors(); track $index) {
                        <li>
                          {{
                            'library.import.rowError'
                              | transloco: { row: e.row, message: e.message }
                          }}
                        </li>
                      }
                    </ul>
                    @if (pv.errors.length > maxErrors) {
                      <p class="text-sm text-muted-foreground">
                        {{
                          'library.import.moreErrors'
                            | transloco: { n: pv.errors.length - maxErrors }
                        }}
                      </p>
                    }
                  </div>
                }
              } @else {
                <dl class="summary">
                  @for (c of nativeCounts(); track c[0]) {
                    <div>
                      <dt>{{ 'library.import.native.' + c[0] | transloco }}</dt>
                      <dd>{{ c[1] | number }}</dd>
                    </div>
                  }
                </dl>
                @if (pv.existingIds > 0) {
                  <p class="text-sm">
                    {{ 'library.import.native.existing' | transloco: { n: pv.existingIds } }}
                  </p>
                }
                @if (pv.fileResourcesSkipped > 0) {
                  <p class="text-sm">
                    {{
                      'library.import.native.filesSkipped'
                        | transloco: { n: pv.fileResourcesSkipped }
                    }}
                  </p>
                }
              }
            </div>
          </section>

          @if (form(); as f) {
            <section hlmCard aria-labelledby="import-options">
              <div hlmCardHeader>
                <h2 hlmCardTitle id="import-options">{{ 'library.import.options' | transloco }}</h2>
                <p hlmCardDescription>{{ 'library.import.optionsHint' | transloco }}</p>
              </div>
              <div hlmCardContent class="grid gap-5 sm:grid-cols-2">
                @if (j.format === 'native_json') {
                  <div hlmField orientation="horizontal" class="sm:col-span-2">
                    <hlm-checkbox
                      inputId="import-restore-settings"
                      [checked]="f.restoreSettings"
                      (checkedChange)="patch('restoreSettings', $event)"
                    />
                    <label hlmFieldLabel for="import-restore-settings">{{
                      'library.import.restoreSettings' | transloco
                    }}</label>
                  </div>
                } @else {
                  <div hlmField>
                    <label hlmFieldLabel for="import-policy">{{
                      'library.import.duplicates' | transloco
                    }}</label>
                    <hlm-native-select
                      selectId="import-policy"
                      [value]="f.duplicatePolicy"
                      (valueChange)="patch('duplicatePolicy', $any($event))"
                    >
                      @for (p of policies; track p) {
                        <option hlmNativeSelectOption [value]="p">
                          {{ 'library.import.policy.' + p | transloco }}
                        </option>
                      }
                    </hlm-native-select>
                  </div>
                  <app-folder-select
                    [value]="f.folderId"
                    (valueChange)="patch('folderId', $event)"
                    labelKey="library.import.targetFolder"
                  />
                  <div hlmField>
                    <label hlmFieldLabel for="import-encoding">{{
                      'library.import.encoding' | transloco
                    }}</label>
                    <hlm-native-select
                      selectId="import-encoding"
                      [value]="f.encoding"
                      (valueChange)="patch('encoding', $event ?? 'auto')"
                    >
                      @for (e of encodings; track e) {
                        <option hlmNativeSelectOption [value]="e">
                          {{ e === 'auto' ? ('library.import.auto' | transloco) : e }}
                        </option>
                      }
                    </hlm-native-select>
                  </div>
                  @if (tabular()) {
                    <div hlmField>
                      <label hlmFieldLabel for="import-delimiter">{{
                        'library.import.delimiter' | transloco
                      }}</label>
                      <hlm-native-select
                        selectId="import-delimiter"
                        [value]="f.delimiter"
                        (valueChange)="patch('delimiter', $event ?? 'auto')"
                      >
                        @for (d of delimiters; track d.value) {
                          <option hlmNativeSelectOption [value]="d.value">
                            {{ 'library.import.delimiters.' + d.key | transloco }}
                          </option>
                        }
                      </hlm-native-select>
                    </div>
                    <div hlmField>
                      <label hlmFieldLabel for="import-template">{{
                        'library.import.templateLabel' | transloco
                      }}</label>
                      <hlm-native-select
                        selectId="import-template"
                        [value]="f.template"
                        (valueChange)="patch('template', $any($event))"
                      >
                        @for (t of templates; track t) {
                          <option hlmNativeSelectOption [value]="t">
                            {{ 'library.template.' + t | transloco }}
                          </option>
                        }
                      </hlm-native-select>
                    </div>
                    <div hlmField orientation="horizontal">
                      <hlm-checkbox
                        inputId="import-has-header"
                        [checked]="f.hasHeader"
                        (checkedChange)="patch('hasHeader', $event)"
                      />
                      <label hlmFieldLabel for="import-has-header">{{
                        'library.import.hasHeader' | transloco
                      }}</label>
                    </div>
                    <fieldset class="grid gap-3 sm:col-span-2 sm:grid-cols-2">
                      <legend class="mb-2 text-sm font-medium">
                        {{ 'library.import.columns' | transloco }}
                      </legend>
                      @for (field of columnFields; track field) {
                        <div hlmField>
                          <label hlmFieldLabel [for]="'import-col-' + field">{{
                            'library.import.column.' + field | transloco
                          }}</label>
                          <hlm-native-select
                            [selectId]="'import-col-' + field"
                            [value]="columnValue(field)"
                            (valueChange)="setColumn(field, $event ?? '')"
                          >
                            <option hlmNativeSelectOption value="">
                              {{ detectedLabel(field) }}
                            </option>
                            @for (c of columns(); track c.value) {
                              <option hlmNativeSelectOption [value]="'' + c.value">
                                {{ c.label }}
                              </option>
                            }
                          </hlm-native-select>
                        </div>
                      }
                    </fieldset>
                  }
                }
              </div>
              <div hlmCardFooter class="flex flex-wrap gap-2">
                <button hlmBtn type="button" (click)="confirm()" [disabled]="busy() || dirty()">
                  {{ confirmLabel() }}
                </button>
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  (click)="applyOptions()"
                  [disabled]="busy() || !dirty()"
                >
                  {{ 'library.import.apply' | transloco }}
                </button>
                <button hlmBtn variant="ghost" type="button" (click)="cancel()" [disabled]="busy()">
                  {{ 'library.import.cancel' | transloco }}
                </button>
              </div>
            </section>
          }
        }

        @if (j.status === 'done') {
          <section hlmCard aria-labelledby="import-done">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="import-done">{{ 'library.import.done' | transloco }}</h2>
            </div>
            <div hlmCardContent>
              <dl class="summary">
                @for (r of result(); track r[0]) {
                  <div>
                    <dt>{{ 'library.import.result.' + r[0] | transloco }}</dt>
                    <dd>{{ r[1] | number }}</dd>
                  </div>
                }
              </dl>
            </div>
            <div hlmCardFooter>
              <a hlmBtn routerLink="/library">{{ 'library.import.toLibrary' | transloco }}</a>
            </div>
          </section>
        }

        @if (j.status === 'failed') {
          <section hlmCard aria-labelledby="import-failed">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="import-failed" class="text-destructive">
                {{ 'library.import.failed' | transloco }}
              </h2>
            </div>
            <div hlmCardContent class="grid gap-2" role="alert">
              <p class="m-0">{{ j.error }}</p>
              @for (i of issues(); track $index) {
                <p class="m-0 text-sm text-muted-foreground">{{ i }}</p>
              }
            </div>
            <div hlmCardFooter>
              <a hlmBtn variant="outline" routerLink="/library/import">{{
                'library.import.again' | transloco
              }}</a>
            </div>
          </section>
        }

        @if (j.status === 'cancelled') {
          <p>{{ 'library.import.cancelledInfo' | transloco }}</p>
        }
      </div>
    } @else {
      <app-progress-line class="mt-4" [label]="'common.loading' | transloco" />
    }
  `,
})
export class ImportJobPage implements OnDestroy {
  private readonly api = inject(ApiClient);
  private readonly notify = inject(NotifyService);
  readonly id = input.required<string>();

  protected readonly job = signal<ImportJob | null>(null);
  protected readonly form = signal<ImportOptionsForm | null>(null);
  private readonly savedForm = signal<string>('');
  protected readonly busy = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  protected readonly policies = ['skip', 'update', 'create'] as const;
  protected readonly templates = ['basic', 'basic_reverse', 'cloze'] as const;
  protected readonly encodings = ENCODINGS;
  protected readonly columnFields = COLUMN_FIELDS;
  protected readonly maxErrors = MAX_ERRORS_SHOWN;
  protected readonly delimiters = [
    { value: 'auto', key: 'auto' },
    { value: ',', key: 'comma' },
    { value: ';', key: 'semicolon' },
    { value: '\t', key: 'tab' },
    { value: '|', key: 'pipe' },
  ] as const;

  protected readonly working = computed(() => {
    const j = this.job();
    return !!j && isWorking(j.status);
  });
  protected readonly preview = computed(() => {
    const j = this.job();
    return j ? previewOf(j) : null;
  });
  protected readonly progress = computed(() => {
    const j = this.job();
    return j?.status === 'importing' ? progressOf(j) : null;
  });
  protected readonly progressPct = computed(() => {
    const p = this.progress();
    return p ? (p.processed / p.total) * 100 : null;
  });
  protected readonly result = computed(() => {
    const j = this.job();
    if (!j) return [];
    const order = [
      'create',
      'update',
      'skip',
      'skipped',
      'cards',
      'notes',
      'foldersCreated',
      'tagsCreated',
    ];
    const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
    return Object.entries(resultOf(j)).sort(([a], [b]) => rank(a) - rank(b));
  });
  protected readonly issues = computed(() => {
    const j = this.job();
    return j ? issuesOf(j) : [];
  });
  protected readonly tabular = computed(() => {
    const j = this.job();
    return !!j && isTabular(j.format);
  });
  protected readonly columns = computed(() => columnChoices(this.preview()));
  protected readonly skipReasons = computed(() => {
    const p = this.preview();
    return p?.kind === 'text'
      ? Object.entries(p.plan.skipReasons)
          .filter(([, n]) => n > 0)
          .map(([key, n]) => ({ key, n }))
      : [];
  });
  protected readonly shownErrors = computed(() => {
    const p = this.preview();
    return p?.kind === 'text' ? p.errors.slice(0, MAX_ERRORS_SHOWN) : [];
  });
  protected readonly nativeCounts = computed(() => {
    const p = this.preview();
    return p?.kind === 'native' ? Object.entries(p.counts) : [];
  });
  /** Zmiany opcji, których podgląd jeszcze nie uwzględnia (zatwierdzenie zablokowane). */
  protected readonly dirty = computed(() => {
    const f = this.form();
    return !!f && JSON.stringify(f) !== this.savedForm();
  });
  private readonly lang = inject(LanguageService);
  protected readonly confirmLabel = computed(() => {
    const p = this.preview();
    const n = p?.kind === 'text' ? p.plan.create + p.plan.update : (p?.counts['notes'] ?? 0);
    return this.lang.t('library.import.confirm', { n });
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private async load(id: string): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    try {
      const job = await this.api.get('/api/v1/imports/{id}', { params: { id } });
      this.setJob(job);
      if (!isFinal(job.status) && !this.destroyed && isWorking(job.status))
        this.timer = setTimeout(() => void this.load(id), POLL_MS);
    } catch (err) {
      this.notify.error(err);
    }
  }

  private setJob(job: ImportJob): void {
    const previous = this.job();
    this.job.set(job);
    // Formularz z opcji zadania przy pierwszym podglądzie i po każdym nowym podglądzie.
    if (job.status === 'preview_ready' && (previous?.status !== 'preview_ready' || !this.form())) {
      const f = formFrom(job);
      this.form.set(f);
      this.savedForm.set(JSON.stringify(f));
    }
  }

  protected patch<K extends keyof ImportOptionsForm>(key: K, value: ImportOptionsForm[K]): void {
    const f = this.form();
    if (f) this.form.set({ ...f, [key]: value });
  }

  protected columnValue(field: ColumnField): string {
    const v = this.form()?.columns[field];
    return typeof v === 'number' ? String(v) : '';
  }

  protected setColumn(field: ColumnField, value: string): void {
    const f = this.form();
    if (!f) return;
    this.form.set({
      ...f,
      columns: { ...f.columns, [field]: value === '' ? null : Number(value) },
    });
  }

  /** Etykieta „bez wyboru”: kolumna wykryta przez serwer (z nagłówka) albo brak. */
  protected detectedLabel(field: ColumnField): string {
    const p = this.preview();
    const idx = p?.kind === 'text' ? p.mapping[field] : undefined;
    if (idx === undefined) return this.lang.t('library.import.column.none');
    const label = this.columns().find((c) => c.value === idx)?.label ?? String(idx + 1);
    return this.lang.t('library.import.column.detected', { column: label });
  }

  /** Pola próbki w kolejności szablonu (przód, tył, tekst, dodatkowe), z etykietami. */
  protected fieldEntries(fields: Readonly<Record<string, string>>): [string, string][] {
    const order = ['front', 'back', 'text', 'extra'];
    const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
    return Object.entries(fields)
      .filter(([, v]) => v !== '')
      .sort(([a], [b]) => rank(a) - rank(b))
      .map(([k, v]): [string, string] => [
        order.includes(k) ? this.lang.t('library.import.column.' + k) : k,
        v,
      ]);
  }

  protected async applyOptions(): Promise<void> {
    const j = this.job();
    const f = this.form();
    if (!j || !f || this.busy()) return;
    this.busy.set(true);
    try {
      const job = await this.api.patch('/api/v1/imports/{id}/options', {
        params: { id: j.id },
        body: { options: optionsFor(j.format, f) },
      });
      this.job.set(job);
      void this.load(j.id);
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.busy.set(false);
    }
  }

  protected async confirm(): Promise<void> {
    const j = this.job();
    if (!j || this.busy()) return;
    this.busy.set(true);
    try {
      const job = await this.api.post('/api/v1/imports/{id}/confirm', { params: { id: j.id } });
      this.job.set(job);
      void this.load(j.id);
    } catch (err) {
      if (err instanceof ApiProblem && err.status === 409) void this.load(j.id);
      else this.notify.error(err);
    } finally {
      this.busy.set(false);
    }
  }

  protected async cancel(): Promise<void> {
    const j = this.job();
    if (!j || this.busy()) return;
    this.busy.set(true);
    try {
      this.job.set(await this.api.post('/api/v1/imports/{id}/cancel', { params: { id: j.id } }));
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.busy.set(false);
    }
  }
}
