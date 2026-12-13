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
      <section hlmCard class="form-card" aria-labelledby="register-title">
        <div hlmCardHeader>
          <h1 hlmCardTitle id="register-title" class="text-2xl">
            {{ 'auth.register.title' | transloco }}
          </h1>
        </div>
        <div hlmCardContent>
          @if (pending()) {
            <app-progress-line [label]="'common.loading' | transloco" />
          }
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid gap-5">
            <div hlmField>
              <label hlmFieldLabel for="register-name">{{ 'auth.name' | transloco }}</label>
              <input
                hlmInput
                id="register-name"
                formControlName="name"
                autocomplete="name"
                required
              />
              <hlm-field-error validator="required">{{
                'validation.required' | transloco
              }}</hlm-field-error>
            </div>
            <div hlmField>
              <label hlmFieldLabel for="register-email">{{ 'auth.email' | transloco }}</label>
              <input
                hlmInput
                id="register-email"
                type="email"
                formControlName="email"
                autocomplete="email"
                required
              />
              <hlm-field-error validator="required">{{
                'validation.required' | transloco
              }}</hlm-field-error>
              <hlm-field-error validator="email">{{
                'validation.email' | transloco
              }}</hlm-field-error>
              <hlm-field-error validator="server">{{
                form.controls.email.getError('server')
              }}</hlm-field-error>
            </div>
            <div hlmField>
              <label hlmFieldLabel for="register-password">{{ 'auth.password' | transloco }}</label>
              <input
                hlmInput
                id="register-password"
                type="password"
                formControlName="password"
                autocomplete="new-password"
                required
              />
              <p hlmFieldDescription>{{ 'auth.passwordHint' | transloco: { min: min } }}</p>
              <hlm-field-error validator="required">{{
                'validation.required' | transloco
              }}</hlm-field-error>
              <hlm-field-error validator="minlength">{{
                'auth.passwordHint' | transloco: { min: min }
              }}</hlm-field-error>
              <hlm-field-error validator="server">{{
                form.controls.password.getError('server')
              }}</hlm-field-error>
            </div>
            @if (error()) {
              <p class="form-error" role="alert">{{ error() }}</p>
            }
            <div class="form-actions">
              <button hlmBtn type="submit" [disabled]="pending()">
                {{ 'auth.register.submit' | transloco }}
              </button>
            </div>
          </form>
        </div>
        <div hlmCardFooter class="text-sm">
          <p class="m-0">
            {{ 'auth.register.haveAccount' | transloco }}
            <a routerLink="/auth/login">{{ 'auth.login.link' | transloco }}</a>
          </p>
        </div>
      </section>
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
