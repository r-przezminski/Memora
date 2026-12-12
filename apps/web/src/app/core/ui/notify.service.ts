import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoService } from '@jsverse/transloco';
import { ApiProblem, toProblem } from '../api/problem';

// Komunikaty dla użytkownika. Błędy API tłumaczone po kodzie (errors.<CODE>), z ogólnym
// komunikatem jako zapasem; 429 z czasem oczekiwania.

@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly snack = inject(MatSnackBar);
  private readonly t = inject(TranslocoService);

  info(key: string, params?: Record<string, unknown>): void {
    this.snack.open(this.t.translate(key, params), undefined, { duration: 4000 });
  }

  /** Tekst błędu dla użytkownika (także do wyświetlenia w formularzu). */
  message(error: unknown): string {
    const p = error instanceof ApiProblem ? error : toProblem(error);
    if (p.status === 429 && p.retryAfterSeconds)
      return this.t.translate('errors.RATE_LIMITED', { seconds: p.retryAfterSeconds });
    const key = `errors.${p.code}`;
    const translated = this.t.translate(key);
    if (translated !== key) return translated;
    if (p.status === 0) return this.t.translate('errors.NETWORK');
    return p.status >= 500 ? this.t.translate('errors.SERVER') : (p.detail ?? p.title);
  }

  error(error: unknown): void {
    this.snack.open(this.message(error), this.t.translate('common.close'), {
      duration: 8000,
      politeness: 'assertive',
    });
  }
}
