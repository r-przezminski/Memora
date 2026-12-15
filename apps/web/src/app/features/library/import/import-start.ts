import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ApiClient } from '../../../core/api/api-client';
import { LanguageService } from '../../../core/i18n/i18n';
import { AppIcon } from '../../../core/ui/icon';
import { NotifyService } from '../../../core/ui/notify.service';
import { ProgressLine } from '../../../core/ui/progress-line';
import { FolderSelect } from '../shared/folder-select';
import {
  FORMAT_FILES,
  guessFormat,
  IMPORT_FORMATS,
  type ImportFormat,
  type ImportJob,
} from './import-model';
import { ImportService, ImportTooLargeError } from './import.service';

// Start importu (D-103): plik, format (podpowiedź z rozszerzenia), folder docelowy → upload →
// zadanie (worker przygotowuje podgląd) → ekran zadania. Niżej historia ostatnich importów.

@Component({
  selector: 'app-import-start',
  imports: [
    FormsModule,
    RouterLink,
    DatePipe,
    TranslocoPipe,
    HlmButtonImports,
    HlmCardImports,
    HlmFieldImports,
    HlmInputImports,
    HlmNativeSelectImports,
    AppIcon,
    FolderSelect,
    ProgressLine,
  ],
  template: `
    <a hlmBtn variant="ghost" size="sm" routerLink="/library">
      <app-icon name="arrow_back" />{{ 'nav.library' | transloco }}
    </a>
    <h1 class="mt-2">{{ 'library.import.title' | transloco }}</h1>

    <div class="grid max-w-3xl gap-6">
      <section hlmCard aria-labelledby="import-new">
        <div hlmCardHeader>
          <h2 hlmCardTitle id="import-new">{{ 'library.import.new' | transloco }}</h2>
          <p hlmCardDescription>{{ 'library.import.intro' | transloco }}</p>
        </div>
        <form hlmCardContent class="grid gap-5" (ngSubmit)="start()" novalidate>
          <div hlmField>
            <label hlmFieldLabel for="import-file">{{ 'library.import.file' | transloco }}</label>
            <input
              hlmInput
              id="import-file"
              type="file"
              [accept]="accept()"
              (change)="onFile($event)"
              [disabled]="busy()"
            />
            @if (tooLarge()) {
              <hlm-field-error forceShow>{{
                'library.import.tooLarge' | transloco: { mb: tooLarge() }
              }}</hlm-field-error>
            }
          </div>
          <div hlmField>
            <label hlmFieldLabel for="import-format">{{
              'library.import.format' | transloco
            }}</label>
            <hlm-native-select
              selectId="import-format"
              [value]="format()"
              (valueChange)="format.set($any($event))"
            >
              @for (f of formats; track f) {
                <option hlmNativeSelectOption [value]="f">
                  {{ 'library.import.formats.' + f | transloco }}
                </option>
              }
            </hlm-native-select>
            <p hlmFieldDescription>{{ 'library.import.formatHint.' + format() | transloco }}</p>
          </div>
          @if (format() !== 'native_json') {
            <app-folder-select [(value)]="folderId" labelKey="library.import.targetFolder" />
          }
          @if (progress() !== null) {
            <app-progress-line
              [value]="(progress() ?? 0) * 100"
              [label]="'library.import.uploading' | transloco"
            />
          }
          <div>
            <button hlmBtn type="submit" [disabled]="!file() || busy()">
              <app-icon name="cloud_upload" />{{ 'library.import.read' | transloco }}
            </button>
          </div>
        </form>
      </section>

      <section hlmCard aria-labelledby="import-history">
        <div hlmCardHeader>
          <h2 hlmCardTitle id="import-history">{{ 'library.import.history' | transloco }}</h2>
        </div>
        <div hlmCardContent>
          @if (history().length === 0) {
            <p class="text-sm text-muted-foreground">
              {{ 'library.import.noHistory' | transloco }}
            </p>
          } @else {
            <ul class="grid gap-2">
              @for (job of history(); track job.id) {
                <li class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <a [routerLink]="['/library/import', job.id]" class="font-medium">
                    {{ 'library.import.formats.' + job.format | transloco }}
                  </a>
                  <span>{{ 'library.import.status.' + job.status | transloco }}</span>
                  <span class="text-muted-foreground">{{
                    job.createdAt | date: 'short' : undefined : lang()
                  }}</span>
                </li>
              }
            </ul>
          }
        </div>
      </section>
    </div>
  `,
})
export class ImportStartPage implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly imports = inject(ImportService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  protected readonly lang = inject(LanguageService).lang;

  protected readonly formats = IMPORT_FORMATS;
  protected readonly file = signal<File | null>(null);
  protected readonly format = signal<ImportFormat>('csv');
  protected readonly folderId = signal<string | null>(null);
  protected readonly progress = signal<number | null>(null);
  protected readonly busy = signal(false);
  protected readonly tooLarge = signal<number | null>(null);
  protected readonly history = signal<ImportJob[]>([]);
  protected readonly accept = computed(() =>
    [...new Set(IMPORT_FORMATS.flatMap((f) => FORMAT_FILES[f].accept.split(',')))].join(','),
  );

  async ngOnInit(): Promise<void> {
    try {
      this.history.set(await this.api.get('/api/v1/imports'));
    } catch (err) {
      this.notify.error(err);
    }
  }

  protected onFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.file.set(file);
    this.tooLarge.set(null);
    const guess = file ? guessFormat(file.name) : null;
    if (guess) this.format.set(guess);
  }

  protected async start(): Promise<void> {
    const file = this.file();
    if (!file || this.busy()) return;
    this.busy.set(true);
    this.progress.set(0);
    const format = this.format();
    const options = format === 'native_json' ? {} : { folderId: this.folderId() };
    try {
      const job = await this.imports.start(file, format, options, (p) => this.progress.set(p));
      await this.router.navigate(['/library/import', job.id]);
    } catch (err) {
      if (err instanceof ImportTooLargeError)
        this.tooLarge.set(Math.floor(err.maxBytes / (1024 * 1024)));
      else this.notify.error(err);
      this.progress.set(null);
      this.busy.set(false);
    }
  }
}
