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
      <section hlmCard class="form-card" aria-labelledby="forgot-title">
        <div hlmCardHeader>
          <h1 hlmCardTitle id="forgot-title" class="text-2xl">
            {{ 'auth.forgot.title' | transloco }}
          </h1>
        </div>
        <div hlmCardContent>
          @if (sent()) {
            <p role="status" class="m-0">{{ 'auth.forgot.sent' | transloco }}</p>
          } @else {
            <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid gap-5">
              <div hlmField>
                <label hlmFieldLabel for="forgot-email">{{ 'auth.email' | transloco }}</label>
                <input
                  hlmInput
                  id="forgot-email"
                  type="email"
                  formControlName="email"
                  autocomplete="email"
                  required
                />
                <hlm-field-error>{{ 'validation.email' | transloco }}</hlm-field-error>
              </div>
              <div class="form-actions">
                <button hlmBtn type="submit" [disabled]="pending()">
                  {{ 'auth.forgot.submit' | transloco }}
                </button>
              </div>
            </form>
          }
        </div>
        <div hlmCardFooter class="text-sm">
          <a routerLink="/auth/login">{{ 'auth.login.link' | transloco }}</a>
        </div>
      </section>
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
