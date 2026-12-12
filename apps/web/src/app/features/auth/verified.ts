import { Component, input } from '@angular/core';
import { AUTH_UI } from './auth-ui';

/** Strona docelowa linku weryfikacyjnego (Better Auth przekierowuje tu, z ?error= przy błędzie). */
@Component({
  selector: 'app-verified',
  imports: [...AUTH_UI],
  template: `
    <main class="form-page">
      <mat-card class="form-card" appearance="outlined">
        @if (error()) {
          <h1>{{ 'auth.verified.failedTitle' | transloco }}</h1>
          <p role="alert">{{ 'auth.verified.failed' | transloco }}</p>
          <div class="form-actions">
            <a mat-stroked-button routerLink="/auth/check-email">{{
              'auth.checkEmail.resend' | transloco
            }}</a>
          </div>
        } @else {
          <h1>{{ 'auth.verified.title' | transloco }}</h1>
          <p>{{ 'auth.verified.body' | transloco }}</p>
          <div class="form-actions">
            <a mat-flat-button routerLink="/auth/login">{{ 'auth.login.link' | transloco }}</a>
          </div>
        }
      </mat-card>
    </main>
  `,
})
export class VerifiedPage {
  readonly error = input<string>();
}
