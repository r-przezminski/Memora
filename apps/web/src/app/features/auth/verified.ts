import { Component, input } from '@angular/core';
import { AUTH_UI } from './auth-ui';

/** Strona docelowa linku weryfikacyjnego (Better Auth przekierowuje tu, z ?error= przy błędzie). */
@Component({
  selector: 'app-verified',
  imports: [...AUTH_UI],
  template: `
    <main class="form-page">
      <section hlmCard class="form-card" aria-labelledby="verified-title">
        @if (error()) {
          <div hlmCardHeader>
            <h1 hlmCardTitle id="verified-title" class="text-2xl">
              {{ 'auth.verified.failedTitle' | transloco }}
            </h1>
          </div>
          <div hlmCardContent class="grid gap-4">
            <p role="alert" class="m-0">{{ 'auth.verified.failed' | transloco }}</p>
            <div class="form-actions">
              <a hlmBtn variant="outline" routerLink="/auth/check-email">{{
                'auth.checkEmail.resend' | transloco
              }}</a>
            </div>
          </div>
        } @else {
          <div hlmCardHeader>
            <h1 hlmCardTitle id="verified-title" class="text-2xl">
              {{ 'auth.verified.title' | transloco }}
            </h1>
          </div>
          <div hlmCardContent class="grid gap-4">
            <p class="m-0">{{ 'auth.verified.body' | transloco }}</p>
            <div class="form-actions">
              <a hlmBtn routerLink="/auth/login">{{ 'auth.login.link' | transloco }}</a>
            </div>
          </div>
        }
      </section>
    </main>
  `,
})
export class VerifiedPage {
  readonly error = input<string>();
}
