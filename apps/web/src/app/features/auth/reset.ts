import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { SessionService } from '../../core/auth/session.service';
import { NotifyService } from '../../core/ui/notify.service';
import { AUTH_UI, PASSWORD_MAX, PASSWORD_MIN } from './auth-ui';

/** Strona docelowa linku resetu hasła (?token=… albo ?error=INVALID_TOKEN). */
@Component({
  selector: 'app-reset',
  imports: [...AUTH_UI],
  template: `
    <main class="form-page">
      <section hlmCard class="form-card" aria-labelledby="reset-title">
        <div hlmCardHeader>
          <h1 hlmCardTitle id="reset-title" class="text-2xl">
            {{ 'auth.reset.title' | transloco }}
          </h1>
        </div>
        <div hlmCardContent>
          @if (error() || !token()) {
            <p role="alert" class="m-0">{{ 'auth.reset.invalid' | transloco }}</p>
            <div class="form-actions">
              <a hlmBtn variant="outline" routerLink="/auth/forgot">{{
                'auth.forgot.title' | transloco
              }}</a>
            </div>
          } @else if (done()) {
            <p role="status" class="m-0">{{ 'auth.reset.done' | transloco }}</p>
            <div class="form-actions">
              <a hlmBtn routerLink="/auth/login">{{ 'auth.login.link' | transloco }}</a>
            </div>
          } @else {
            <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid gap-5">
              <div hlmField>
                <label hlmFieldLabel for="reset-password">{{
                  'auth.newPassword' | transloco
                }}</label>
                <input
                  hlmInput
                  id="reset-password"
                  type="password"
                  formControlName="password"
                  autocomplete="new-password"
                  required
                />
                <p hlmFieldDescription>{{ 'auth.passwordHint' | transloco: { min: min } }}</p>
                <hlm-field-error>{{
                  'auth.passwordHint' | transloco: { min: min }
                }}</hlm-field-error>
              </div>
              @if (failure()) {
                <p class="form-error" role="alert">{{ failure() }}</p>
              }
              <div class="form-actions">
                <button hlmBtn type="submit" [disabled]="pending()">
                  {{ 'auth.reset.submit' | transloco }}
                </button>
              </div>
            </form>
          }
        </div>
      </section>
    </main>
  `,
})
export class ResetPage {
  readonly token = input<string>();
  readonly error = input<string>();
  private readonly session = inject(SessionService);
  private readonly notify = inject(NotifyService);
  protected readonly min = PASSWORD_MIN;
  protected readonly form = inject(NonNullableFormBuilder).group({
    password: [
      '',
      [Validators.required, Validators.minLength(PASSWORD_MIN), Validators.maxLength(PASSWORD_MAX)],
    ],
  });
  protected readonly pending = signal(false);
  protected readonly done = signal(false);
  protected readonly failure = signal<string | null>(null);

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    const token = this.token();
    if (this.form.invalid || this.pending() || !token) return;
    this.pending.set(true);
    this.failure.set(null);
    try {
      await this.session.resetPassword(token, this.form.getRawValue().password);
      this.done.set(true);
    } catch (err) {
      this.failure.set(this.notify.message(err));
    } finally {
      this.pending.set(false);
    }
  }
}
