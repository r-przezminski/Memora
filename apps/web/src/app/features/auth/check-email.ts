import { Component, inject, input, signal } from '@angular/core';
import { SessionService } from '../../core/auth/session.service';
import { NotifyService } from '../../core/ui/notify.service';
import { AUTH_UI } from './auth-ui';

/** Po rejestracji (albo przy niezweryfikowanym koncie): informacja i ponowna wysyłka maila. */
@Component({
  selector: 'app-check-email',
  imports: [...AUTH_UI],
  template: `
    <main class="form-page">
      <section hlmCard class="form-card" aria-labelledby="check-title">
        <div hlmCardHeader>
          <h1 hlmCardTitle id="check-title" class="text-2xl">
            {{ 'auth.checkEmail.title' | transloco }}
          </h1>
        </div>
        <div hlmCardContent class="grid gap-4">
          <p class="m-0">{{ 'auth.checkEmail.body' | transloco: { email: email() ?? '' } }}</p>
          <div class="form-actions">
            @if (email()) {
              <button
                hlmBtn
                variant="outline"
                type="button"
                (click)="resend()"
                [disabled]="pending() || sent()"
              >
                {{ (sent() ? 'auth.checkEmail.sent' : 'auth.checkEmail.resend') | transloco }}
              </button>
            }
            <a hlmBtn variant="ghost" routerLink="/auth/login">{{
              'auth.login.link' | transloco
            }}</a>
          </div>
        </div>
      </section>
    </main>
  `,
})
export class CheckEmailPage {
  readonly email = input<string>();
  private readonly session = inject(SessionService);
  private readonly notify = inject(NotifyService);
  protected readonly pending = signal(false);
  protected readonly sent = signal(false);

  protected async resend(): Promise<void> {
    const email = this.email();
    if (!email) return;
    this.pending.set(true);
    try {
      await this.session.resendVerification(email);
      this.sent.set(true);
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.pending.set(false);
    }
  }
}
