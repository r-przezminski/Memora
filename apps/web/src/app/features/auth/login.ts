import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiProblem } from '../../core/api/problem';
import { safeReturnUrl } from '../../core/auth/guards';
import { SessionService } from '../../core/auth/session.service';
import { NotifyService } from '../../core/ui/notify.service';
import { AUTH_UI } from './auth-ui';

@Component({
  selector: 'app-login',
  imports: [...AUTH_UI],
  template: `
    <main class="form-page">
      <mat-card class="form-card" appearance="outlined">
        <h1>{{ 'auth.login.title' | transloco }}</h1>
        @if (pending()) {
          <mat-progress-bar mode="indeterminate" [attr.aria-label]="'common.loading' | transloco" />
        }
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <mat-form-field>
            <mat-label>{{ 'auth.email' | transloco }}</mat-label>
            <input matInput type="email" formControlName="email" autocomplete="email" required />
            @if (form.controls.email.hasError('required')) {
              <mat-error>{{ 'validation.required' | transloco }}</mat-error>
            } @else if (form.controls.email.hasError('email')) {
              <mat-error>{{ 'validation.email' | transloco }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'auth.password' | transloco }}</mat-label>
            <input
              matInput
              type="password"
              formControlName="password"
              autocomplete="current-password"
              required
            />
            @if (form.controls.password.hasError('required')) {
              <mat-error>{{ 'validation.required' | transloco }}</mat-error>
            }
          </mat-form-field>
          @if (error()) {
            <p class="form-error" role="alert">{{ error() }}</p>
          }
          @if (unverified()) {
            <p>
              <a
                routerLink="/auth/check-email"
                [queryParams]="{ email: form.controls.email.value }"
              >
                {{ 'auth.login.resend' | transloco }}
              </a>
            </p>
          }
          <div class="form-actions">
            <button mat-flat-button type="submit" [disabled]="pending()">
              {{ 'auth.login.submit' | transloco }}
            </button>
            <a mat-button routerLink="/auth/forgot">{{ 'auth.login.forgot' | transloco }}</a>
          </div>
        </form>
        <p>
          {{ 'auth.login.noAccount' | transloco }}
          <a routerLink="/auth/register">{{ 'auth.register.link' | transloco }}</a>
        </p>
      </mat-card>
    </main>
  `,
})
export class LoginPage {
  readonly returnUrl = input<string>();
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly unverified = signal(false);

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.pending()) return;
    this.pending.set(true);
    this.error.set(null);
    this.unverified.set(false);
    try {
      const { email, password } = this.form.getRawValue();
      await this.session.signIn(email, password);
      await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
    } catch (err) {
      this.unverified.set(err instanceof ApiProblem && err.code === 'EMAIL_NOT_VERIFIED');
      this.error.set(this.notify.message(err));
    } finally {
      this.pending.set(false);
    }
  }
}
