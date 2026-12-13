import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiClient, type ResponseOf } from '../api/api-client';
import { ApiProblem } from '../api/problem';

// Sesja użytkownika (D-47, D-49): ciasteczko HttpOnly ustawia Better Auth, front zna tylko
// profil z GET /api/v1/me. Stan: 'unknown' (przed pierwszym sprawdzeniem) → 'authenticated'
// albo 'anonymous'. Linki z maili wracają na strony frontu (callbackURL / redirectTo).

export type Profile = ResponseOf<'/api/v1/me', 'get'>;
/** 'unavailable': API nie odpowiada (sieć, 5xx) – nie wiadomo, czy sesja jest (D-98). */
export type SessionStatus = 'unknown' | 'anonymous' | 'authenticated' | 'unavailable';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(ApiClient);
  private readonly profileState = signal<Profile | null>(null);
  private readonly statusState = signal<SessionStatus>('unknown');

  readonly profile = this.profileState.asReadonly();
  readonly status = this.statusState.asReadonly();
  readonly isAuthenticated = computed(() => this.statusState() === 'authenticated');

  /** Adres strony frontu (do linków w mailach). */
  private url(path: string): string {
    return new URL(path, window.location.origin).toString();
  }

  /**
   * Sprawdza sesję (przy starcie i po zalogowaniu). 401 = brak sesji; sieć albo błąd serwera =
   * 'unavailable' (bez wylogowania i bez kierowania na logowanie, D-98); błąd propaguje.
   */
  async refresh(): Promise<void> {
    try {
      this.setProfile(await this.api.get('/api/v1/me'));
    } catch (err) {
      if (err instanceof ApiProblem && err.status === 401) this.clear();
      else {
        if (this.statusState() !== 'authenticated') this.statusState.set('unavailable');
        throw err;
      }
    }
  }

  setProfile(profile: Profile): void {
    this.profileState.set(profile);
    this.statusState.set('authenticated');
  }

  /** Lokalne wyczyszczenie (np. po 401 z dowolnego żądania). */
  clear(): void {
    this.profileState.set(null);
    this.statusState.set('anonymous');
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.api.post('/api/auth/sign-in/email', {
      body: { email, password, callbackURL: this.url('/auth/verified') },
    });
    await this.refresh();
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    await this.api.post('/api/auth/sign-up/email', {
      body: { name, email, password, callbackURL: this.url('/auth/verified') },
    });
  }

  async resendVerification(email: string): Promise<void> {
    await this.api.post('/api/auth/send-verification-email', {
      body: { email, callbackURL: this.url('/auth/verified') },
    });
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.api.post('/api/auth/request-password-reset', {
      body: { email, redirectTo: this.url('/auth/reset') },
    });
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    await this.api.post('/api/auth/reset-password', { body: { token, newPassword } });
  }

  async signOut(): Promise<void> {
    try {
      await this.api.post('/api/auth/sign-out', { body: {} });
    } finally {
      this.clear();
    }
  }
}
