import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { SessionService } from '../../core/auth/session.service';
import { NotifyService } from '../../core/ui/notify.service';
import { AUTH_UI } from './auth-ui';

/** Prośba o reset hasła. Odpowiedź zawsze ta sama (bez ujawniania, czy konto istnieje). */
@Component({
  selector: 'app-forgot',
  imports: [...AUTH_UI],
  template: `
    <main class="form-page">
      <mat-card class="form-card" appearance="outlined">
        <h1>{{ 'auth.forgot.title' | transloco }}</h1>
        @if (sent()) {
          <p role="status">{{ 'auth.forgot.sent' | transloco }}</p>
        } @else {
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <mat-form-field>
              <mat-label>{{ 'auth.email' | transloco }}</mat-label>
              <input matInput type="email" formControlName="email" autocomplete="email" required />
              @if (form.controls.email.invalid) {
                <mat-error>{{ 'validation.email' | transloco }}</mat-error>
              }
            </mat-form-field>
            <div class="form-actions">
              <button mat-flat-button type="submit" [disabled]="pending()">
                {{ 'auth.forgot.submit' | transloco }}
              </button>
            </div>
          </form>
        }
        <p>
          <a routerLink="/auth/login">{{ 'auth.login.link' | transloco }}</a>
        </p>
      </mat-card>
    </main>
  `,
})
export class ForgotPage {
  private readonly session = inject(SessionService);
  private readonly notify = inject(NotifyService);
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
  });
  protected readonly pending = signal(false);
  protected readonly sent = signal(false);

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.pending()) return;
    this.pending.set(true);
    try {
      await this.session.requestPasswordReset(this.form.getRawValue().email);
      this.sent.set(true);
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.pending.set(false);
    }
  }
}
