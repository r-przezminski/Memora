import { Component, inject, signal, type OnInit } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { ProgressLine } from '../../core/ui/progress-line';
import { AccountData } from './account-data';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/problem';
import { SessionService } from '../../core/auth/session.service';
import { applyProblemToForm } from '../../core/ui/form-errors';
import { NotifyService } from '../../core/ui/notify.service';

// Ustawienia: profil (nazwa, strefa czasowa, godzina początku dnia – podstawa „dzisiaj”, D-07)
// i nauka (limity dzienne, retencja FSRS, preferencje kolejki). Każda sekcja zapisywana osobno.
// „Twoje dane” (eksport i usunięcie konta, RODO): osobny komponent AccountData.

/**
 * Strefy do wyboru: UTC, bieżąca strefa użytkownika (gdyby przeglądarka jej nie znała) i lista
 * z Intl. Chrome nie zwraca "UTC" w supportedValuesOf, a to domyślna strefa nowego konta.
 */
export function zoneOptions(current: string | null, supported?: readonly string[]): string[] {
  const list =
    supported ??
    (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ??
    [];
  return [...new Set(['UTC', ...(current ? [current] : []), ...list])];
}

@Component({
  selector: 'app-settings',
  imports: [
    ReactiveFormsModule,
    TranslocoPipe,
    HlmCardImports,
    HlmFieldImports,
    HlmInputImports,
    HlmNativeSelectImports,
    HlmSelectImports,
    HlmSwitchImports,
    HlmButtonImports,
    ProgressLine,
    AccountData,
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
})
export class SettingsPage implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionService);
  private readonly notify = inject(NotifyService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly zones = signal(zoneOptions(null));
  protected readonly hours = Array.from({ length: 24 }, (_, h) => h);
  protected readonly orders = ['mix', 'after', 'before'] as const;
  protected readonly loading = signal(true);
  protected readonly savingProfile = signal(false);
  protected readonly savingStudy = signal(false);

  protected readonly profile = this.fb.group({
    displayName: ['', [Validators.required, Validators.maxLength(200)]],
    timezone: ['UTC', Validators.required],
    dayStartHour: [4, [Validators.required, Validators.min(0), Validators.max(23)]],
  });

  protected readonly study = this.fb.group({
    newPerDay: [20, [Validators.required, Validators.min(0), Validators.max(9999)]],
    reviewsPerDay: [200, [Validators.required, Validators.min(0), Validators.max(99999)]],
    desiredRetention: [0.9, [Validators.required, Validators.min(0.7), Validators.max(0.99)]],
    learnAheadMinutes: [20, [Validators.required, Validators.min(0), Validators.max(120)]],
    burySiblings: [true],
    newCardOrder: ['mix' as 'mix' | 'after' | 'before'],
  });

  async ngOnInit(): Promise<void> {
    try {
      const [me, settings] = await Promise.all([
        this.api.get('/api/v1/me'),
        this.api.get('/api/v1/me/settings'),
      ]);
      this.zones.set(zoneOptions(me.timezone));
      this.profile.setValue({
        displayName: me.displayName ?? '',
        timezone: me.timezone,
        dayStartHour: me.dayStartHour,
      });
      this.study.setValue({
        newPerDay: settings.newPerDay,
        reviewsPerDay: settings.reviewsPerDay,
        desiredRetention: settings.desiredRetention,
        learnAheadMinutes: settings.study.learnAheadMinutes,
        burySiblings: settings.study.burySiblings,
        newCardOrder: settings.study.newCardOrder,
      });
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.loading.set(false);
    }
  }

  protected async saveProfile(): Promise<void> {
    this.profile.markAllAsTouched();
    if (this.profile.invalid || this.savingProfile()) return;
    this.savingProfile.set(true);
    try {
      const v = this.profile.getRawValue();
      const me = await this.api.patch('/api/v1/me', {
        body: {
          displayName: v.displayName.trim(),
          timezone: v.timezone,
          dayStartHour: Number(v.dayStartHour),
        },
      });
      this.session.setProfile(me);
      this.profile.markAsPristine();
      this.notify.info('settings.saved');
    } catch (err) {
      if (
        !(err instanceof ApiProblem) ||
        applyProblemToForm(this.profile, err).length > 0 ||
        err.issues.length === 0
      )
        this.notify.error(err);
    } finally {
      this.savingProfile.set(false);
    }
  }

  protected async saveStudy(): Promise<void> {
    this.study.markAllAsTouched();
    if (this.study.invalid || this.savingStudy()) return;
    this.savingStudy.set(true);
    try {
      const v = this.study.getRawValue();
      await this.api.patch('/api/v1/me/settings', {
        body: {
          newPerDay: Number(v.newPerDay),
          reviewsPerDay: Number(v.reviewsPerDay),
          desiredRetention: Number(v.desiredRetention),
          study: {
            learnAheadMinutes: Number(v.learnAheadMinutes),
            burySiblings: v.burySiblings,
            newCardOrder: v.newCardOrder,
          },
        },
      });
      this.study.markAsPristine();
      this.notify.info('settings.saved');
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.savingStudy.set(false);
    }
  }
}
