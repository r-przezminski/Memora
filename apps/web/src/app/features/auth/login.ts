import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiProblem } from '../../core/api/problem';
import { safeReturnUrl } from '../../core/auth/guards';
import { SessionService } from '../../core/auth/session.service';
import { NotifyService } from '../../core/ui/notify.service';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';

@Component({
  selector: 'app-login',
  // Próba Spartana: ekran logowania na helm (pozostałe ekranu konta nadal na Material).
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslocoPipe,
    HlmCardImports,
    HlmFieldImports,
    HlmInputImports,
    HlmButtonImports,
  ],
  template: `
    <main class="grid place-items-start justify-center px-4 py-12">
      <section hlmCard class="w-[min(440px,100%)]" aria-labelledby="login-title">
        <div hlmCardHeader>
          <h1 hlmCardTitle id="login-title" class="text-2xl">
            {{ 'auth.login.title' | transloco }}
          </h1>
        </div>
        <div hlmCardContent>
          @if (pending()) {
            <div
              role="progressbar"
              class="mb-4 h-1 w-full overflow-hidden rounded-full bg-muted"
              [attr.aria-label]="'common.loading' | transloco"
            >
              <div class="h-full w-1/3 animate-pulse rounded-full bg-primary"></div>
            </div>
          }
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid gap-5">
            <div hlmField>
              <label hlmFieldLabel for="login-email">{{ 'auth.email' | transloco }}</label>
              <input
                hlmInput
                id="login-email"
                type="email"
                formControlName="email"
                autocomplete="email"
                required
              />
              <hlm-field-error validator="required">{{
                'validation.required' | transloco
              }}</hlm-field-error>
              @if (!form.controls.email.hasError('required')) {
                <hlm-field-error validator="email">{{
                  'validation.email' | transloco
                }}</hlm-field-error>
              }
            </div>
            <div hlmField>
              <label hlmFieldLabel for="login-password">{{ 'auth.password' | transloco }}</label>
              <input
                hlmInput
                id="login-password"
                type="password"
                formControlName="password"
                autocomplete="current-password"
                required
              />
              <hlm-field-error validator="required">{{
                'validation.required' | transloco
              }}</hlm-field-error>
            </div>
            @if (error()) {
              <p class="m-0 text-sm text-destructive" role="alert">{{ error() }}</p>
            }
            @if (unverified()) {
              <p class="m-0 text-sm">
                <a
                  class="underline underline-offset-4"
                  routerLink="/auth/check-email"
                  [queryParams]="{ email: form.controls.email.value }"
                >
                  {{ 'auth.login.resend' | transloco }}
                </a>
              </p>
            }
            <div class="flex flex-wrap items-center gap-3">
              <button hlmBtn type="submit" [disabled]="pending()">
                {{ 'auth.login.submit' | transloco }}
              </button>
              <a hlmBtn variant="link" routerLink="/auth/forgot">{{
                'auth.login.forgot' | transloco
              }}</a>
            </div>
          </form>
        </div>
        <div hlmCardFooter class="text-sm">
          <p class="m-0">
            {{ 'auth.login.noAccount' | transloco }}
            <a class="font-medium underline underline-offset-4" routerLink="/auth/register">{{
              'auth.register.link' | transloco
            }}</a>
          </p>
        </div>
      </section>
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
