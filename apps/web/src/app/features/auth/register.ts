import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiProblem } from '../../core/api/problem';
import { SessionService } from '../../core/auth/session.service';
import { applyProblemToForm } from '../../core/ui/form-errors';
import { NotifyService } from '../../core/ui/notify.service';
import { AUTH_UI, PASSWORD_MAX, PASSWORD_MIN } from './auth-ui';

@Component({
  selector: 'app-register',
  imports: [...AUTH_UI],
  template: `
    <main class="form-page">
      <mat-card class="form-card" appearance="outlined">
        <h1>{{ 'auth.register.title' | transloco }}</h1>
        @if (pending()) {
          <mat-progress-bar mode="indeterminate" [attr.aria-label]="'common.loading' | transloco" />
        }
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <mat-form-field>
            <mat-label>{{ 'auth.name' | transloco }}</mat-label>
            <input matInput formControlName="name" autocomplete="name" required />
            @if (form.controls.name.hasError('required')) {
              <mat-error>{{ 'validation.required' | transloco }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'auth.email' | transloco }}</mat-label>
            <input matInput type="email" formControlName="email" autocomplete="email" required />
            @if (form.controls.email.hasError('required')) {
              <mat-error>{{ 'validation.required' | transloco }}</mat-error>
            } @else if (form.controls.email.hasError('email')) {
              <mat-error>{{ 'validation.email' | transloco }}</mat-error>
            } @else if (form.controls.email.hasError('server')) {
              <mat-error>{{ form.controls.email.getError('server') }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'auth.password' | transloco }}</mat-label>
            <input
              matInput
              type="password"
              formControlName="password"
              autocomplete="new-password"
              required
            />
            <mat-hint>{{ 'auth.passwordHint' | transloco: { min: min } }}</mat-hint>
            @if (form.controls.password.hasError('required')) {
              <mat-error>{{ 'validation.required' | transloco }}</mat-error>
            } @else if (form.controls.password.hasError('minlength')) {
              <mat-error>{{ 'auth.passwordHint' | transloco: { min: min } }}</mat-error>
            } @else if (form.controls.password.hasError('server')) {
              <mat-error>{{ form.controls.password.getError('server') }}</mat-error>
            }
          </mat-form-field>
          @if (error()) {
            <p class="form-error" role="alert">{{ error() }}</p>
          }
          <div class="form-actions">
            <button mat-flat-button type="submit" [disabled]="pending()">
              {{ 'auth.register.submit' | transloco }}
            </button>
          </div>
        </form>
        <p>
          {{ 'auth.register.haveAccount' | transloco }}
          <a routerLink="/auth/login">{{ 'auth.login.link' | transloco }}</a>
        </p>
      </mat-card>
    </main>
  `,
})
export class RegisterPage {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  protected readonly min = PASSWORD_MIN;
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
    email: ['', [Validators.required, Validators.email]],
    password: [
      '',
      [Validators.required, Validators.minLength(PASSWORD_MIN), Validators.maxLength(PASSWORD_MAX)],
    ],
  });
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.pending()) return;
    this.pending.set(true);
    this.error.set(null);
    try {
      const { name, email, password } = this.form.getRawValue();
      await this.session.signUp(name.trim(), email, password);
      await this.router.navigate(['/auth/check-email'], { queryParams: { email } });
    } catch (err) {
      const rest = err instanceof ApiProblem ? applyProblemToForm(this.form, err) : [];
      if (!(err instanceof ApiProblem) || err.issues.length === 0 || rest.length > 0)
        this.error.set(this.notify.message(err));
    } finally {
      this.pending.set(false);
    }
  }
}
