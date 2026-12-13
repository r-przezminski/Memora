import { inject, Injectable } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { toast } from '@spartan-ng/brain/sonner';
import { ApiProblem, toProblem } from '../api/problem';

// Komunikaty dla użytkownika. Błędy API tłumaczone po kodzie (errors.<CODE>), z ogólnym
// komunikatem jako zapasem; 429 z czasem oczekiwania. Próba Spartana: toasty Sonner
// (`<hlm-toaster>` w korzeniu aplikacji); błędy jako `important` (aria-live assertive).

@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly t = inject(TranslocoService);

  info(key: string, params?: Record<string, unknown>): void {
    toast(this.t.translate(key, params), { duration: 4000 });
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
    toast.error(this.message(error), { duration: 8000, important: true, closeButton: true });
  }
}
