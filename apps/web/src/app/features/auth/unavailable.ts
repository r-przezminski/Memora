import { Component, inject, input, signal, type OnDestroy, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { safeReturnUrl } from '../../core/auth/guards';
import { SessionService } from '../../core/auth/session.service';
import { AUTH_UI } from './auth-ui';

/** Odstępy kolejnych prób (ms): 2, 4, 8, 16, potem co 30 s. */
export function retryDelayMs(attempt: number): number {
  return Math.min(30_000, 2_000 * 2 ** attempt);
}

/**
 * Serwer niedostępny przy starcie (D-98): zamiast logowania (sesja może być ważna) – informacja,
 * ponawianie samo (rosnący odstęp, powrót sieci) i ręcznie; po odpowiedzi API powrót na żądaną
 * stronę (strażniki zdecydują: zalogowany czy logowanie). Niewysłane odpowiedzi zostają w
 * przeglądarce i pójdą po powrocie.
 */
@Component({
  selector: 'app-unavailable',
  imports: [...AUTH_UI],
  template: `
    <main class="form-page">
      <section hlmCard class="form-card" aria-labelledby="unavailable-title">
        <div hlmCardHeader>
          <h1 hlmCardTitle id="unavailable-title" class="text-2xl">
            {{ 'auth.unavailable.title' | transloco }}
          </h1>
        </div>
        <div hlmCardContent class="grid gap-4">
          <p class="m-0">{{ 'auth.unavailable.body' | transloco }}</p>
          <p class="m-0 text-sm text-muted-foreground">
            {{ 'auth.unavailable.saved' | transloco }}
          </p>
          <p class="m-0 text-sm" role="status" aria-live="polite">
            @if (checking()) {
              {{ 'auth.unavailable.checking' | transloco }}
            } @else {
              {{ 'auth.unavailable.next' | transloco: { seconds: nextIn() } }}
            }
          </p>
          <div class="form-actions">
            <button hlmBtn type="button" (click)="check()" [disabled]="checking()">
              {{ 'auth.unavailable.retry' | transloco }}
            </button>
          </div>
        </div>
      </section>
    </main>
  `,
})
export class UnavailablePage implements OnInit, OnDestroy {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  readonly returnUrl = input<string>();

  protected readonly checking = signal(false);
  protected readonly nextIn = signal(0);
  private attempt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly online = () => void this.check();

  ngOnInit(): void {
    globalThis.addEventListener?.('online', this.online);
    this.plan();
  }

  ngOnDestroy(): void {
    globalThis.removeEventListener?.('online', this.online);
    if (this.timer) clearInterval(this.timer);
  }

  private plan(): void {
    if (this.timer) clearInterval(this.timer);
    this.nextIn.set(Math.round(retryDelayMs(this.attempt) / 1000));
    this.timer = setInterval(() => {
      this.nextIn.update((s) => s - 1);
      if (this.nextIn() <= 0) void this.check();
    }, 1000);
  }

  protected async check(): Promise<void> {
    if (this.checking()) return;
    if (this.timer) clearInterval(this.timer);
    this.checking.set(true);
    try {
      await this.session.refresh();
    } catch {
      // nadal niedostępny (stan 'unavailable')
    }
    this.checking.set(false);
    if (this.session.status() !== 'unavailable') {
      await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
      return;
    }
    this.attempt++;
    this.plan();
  }
}
