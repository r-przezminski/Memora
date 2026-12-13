import { DatePipe } from '@angular/common';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ApiClient, type ResponseOf } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/problem';
import { forgetAccountData } from '../../core/auth/local-data';
import { LanguageService } from '../../core/i18n/i18n';
import { SessionService } from '../../core/auth/session.service';
import { AnswerOutbox } from '../../core/outbox/answer-outbox';
import { confirm } from '../../core/ui/confirm-dialog';
import { NotifyService } from '../../core/ui/notify.service';
import { ProgressLine } from '../../core/ui/progress-line';

// „Twoje dane” (RODO, D-91): pełna kopia konta (eksport natywny JSON – ten sam format, który
// przywraca import) i usunięcie konta. Usunięcie wymaga hasła, zaznaczenia „rozumiem” i
// potwierdzenia w dialogu; po nim znikają też dane konta w tej przeglądarce.

export type ExportJob = ResponseOf<'/api/v1/exports/{id}', 'get'>;

/** Czeka na koniec eksportu (status done/failed) albo limit czasu (zwraca ostatni stan). */
export async function waitForExport(
  load: () => Promise<ExportJob>,
  options: { intervalMs?: number; timeoutMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<ExportJob> {
  const interval = options.intervalMs ?? 1000;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const until = Date.now() + (options.timeoutMs ?? 5 * 60_000);
  let job = await load();
  while (job.status !== 'done' && job.status !== 'failed' && Date.now() < until) {
    await sleep(interval);
    job = await load();
  }
  return job;
}

/** Najnowszy eksport natywny z listy (lista z API: od najnowszych). */
export function latestNative(list: readonly ExportJob[]): ExportJob | null {
  return list.find((j) => j.format === 'native_json') ?? null;
}

@Component({
  selector: 'app-account-data',
  imports: [
    ReactiveFormsModule,
    TranslocoPipe,
    DatePipe,
    HlmButtonImports,
    HlmCardImports,
    HlmCheckboxImports,
    HlmFieldImports,
    HlmInputImports,
    ProgressLine,
  ],
  template: `
    <section hlmCard aria-labelledby="settings-data">
      <div hlmCardHeader>
        <h2 hlmCardTitle id="settings-data">{{ 'settings.data.title' | transloco }}</h2>
        <p hlmCardDescription>{{ 'settings.data.intro' | transloco }}</p>
      </div>
      <div hlmCardContent class="grid gap-6">
        <div class="grid gap-3">
          <h3 class="text-base font-medium">{{ 'settings.data.exportTitle' | transloco }}</h3>
          <p class="text-muted-foreground text-sm">
            {{ 'settings.data.exportHint' | transloco }}
          </p>
          @if (exporting()) {
            <app-progress-line [label]="'settings.data.exportRunning' | transloco" />
          }
          <div aria-live="polite" class="text-sm">
            @if (lastExport(); as job) {
              @if (job.status === 'done') {
                {{
                  'settings.data.exportReady'
                    | transloco
                      : {
                          date:
                            (job.finishedAt ?? job.createdAt | date: 'short' : undefined : lang()),
                        }
                }}
              } @else if (job.status === 'failed') {
                <span class="text-destructive">{{ 'settings.data.exportFailed' | transloco }}</span>
              }
            }
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="startExport()"
              [disabled]="exporting()"
            >
              {{ 'settings.data.exportStart' | transloco }}
            </button>
            @if (lastExport()?.status === 'done') {
              <button hlmBtn type="button" (click)="download()" [disabled]="exporting()">
                {{ 'settings.data.exportDownload' | transloco }}
              </button>
            }
          </div>
        </div>

        <form
          [formGroup]="deletion"
          (ngSubmit)="deleteAccount()"
          novalidate
          class="border-destructive/40 grid gap-4 rounded-md border p-4"
          aria-labelledby="settings-delete"
        >
          <h3 id="settings-delete" class="text-destructive text-base font-medium">
            {{ 'settings.data.deleteTitle' | transloco }}
          </h3>
          <p class="text-sm">{{ 'settings.data.deleteHint' | transloco }}</p>
          <div hlmField>
            <label hlmFieldLabel for="delete-password">{{ 'auth.password' | transloco }}</label>
            <input
              hlmInput
              id="delete-password"
              type="password"
              autocomplete="current-password"
              formControlName="password"
              required
            />
            <hlm-field-error validator="required">{{
              'validation.required' | transloco
            }}</hlm-field-error>
            <hlm-field-error validator="server">{{
              'settings.data.wrongPassword' | transloco
            }}</hlm-field-error>
          </div>
          <div hlmField orientation="horizontal">
            <hlm-checkbox inputId="delete-understand" formControlName="understand" />
            <label hlmFieldLabel for="delete-understand">{{
              'settings.data.deleteUnderstand' | transloco
            }}</label>
          </div>
          <div>
            <button
              hlmBtn
              variant="destructive"
              type="submit"
              [disabled]="deleting() || !deletion.controls.understand.value"
            >
              {{ 'settings.data.deleteSubmit' | transloco }}
            </button>
          </div>
        </form>
      </div>
    </section>
  `,
})
export class AccountData implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionService);
  private readonly outbox = inject(AnswerOutbox);
  private readonly notify = inject(NotifyService);
  private readonly dialog = inject(HlmDialogService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly lang = inject(LanguageService).lang;
  protected readonly lastExport = signal<ExportJob | null>(null);
  protected readonly exporting = signal(false);
  protected readonly deleting = signal(false);

  protected readonly deletion = this.fb.group({
    password: ['', Validators.required],
    understand: [false, Validators.requiredTrue],
  });

  async ngOnInit(): Promise<void> {
    try {
      const job = latestNative(await this.api.get('/api/v1/exports'));
      this.lastExport.set(job);
      // Eksport rozpoczęty wcześniej (np. przed odświeżeniem strony) – czekamy na niego.
      if (job && (job.status === 'queued' || job.status === 'running')) await this.follow(job.id);
    } catch (err) {
      this.notify.error(err);
    }
  }

  protected async startExport(): Promise<void> {
    if (this.exporting()) return;
    try {
      const job = await this.api.post('/api/v1/exports', { body: { format: 'native_json' } });
      this.lastExport.set(job);
      await this.follow(job.id);
    } catch (err) {
      this.notify.error(err);
    }
  }

  private async follow(id: string): Promise<void> {
    this.exporting.set(true);
    try {
      const job = await waitForExport(() =>
        this.api.get('/api/v1/exports/{id}', { params: { id } }),
      );
      this.lastExport.set(job);
    } finally {
      this.exporting.set(false);
    }
  }

  protected async download(): Promise<void> {
    const job = this.lastExport();
    if (!job) return;
    try {
      const link = await this.api.get('/api/v1/exports/{id}/download', {
        params: { id: job.id },
      });
      const a = document.createElement('a');
      a.href = link.url;
      a.rel = 'noopener';
      a.download = link.fileName;
      a.click();
    } catch (err) {
      this.notify.error(err);
    }
  }

  protected async deleteAccount(): Promise<void> {
    this.deletion.markAllAsTouched();
    if (this.deletion.invalid || this.deleting()) return;
    const ok = await confirm(this.dialog, {
      titleKey: 'settings.data.confirmTitle',
      messageKey: 'settings.data.confirmBody',
      confirmKey: 'settings.data.deleteSubmit',
      destructive: true,
    });
    if (!ok) return;
    this.deleting.set(true);
    const userId = this.session.profile()?.id;
    try {
      await this.api.delete('/api/v1/me', {
        body: { password: this.deletion.controls.password.value, confirm: 'DELETE' },
      });
    } catch (err) {
      this.deleting.set(false);
      if (err instanceof ApiProblem && err.status === 403) {
        this.deletion.controls.password.setErrors({ server: true });
        this.deletion.controls.password.markAsTouched();
      } else this.notify.error(err);
      return;
    }
    // Konto usunięte: niewysłane odpowiedzi nie mają już dokąd trafić.
    this.outbox.clear();
    if (userId) forgetAccountData(globalThis.localStorage, userId);
    this.session.clear();
    this.notify.info('settings.data.deleted');
    await this.router.navigateByUrl('/auth/login');
  }
}
