import { DestroyRef, effect, inject, Injectable, signal } from '@angular/core';

// Motyw (D-75, próba Spartana): 'system' podąża za prefers-color-scheme, 'light'/'dark' wymuszają
// schemat. Na <html> ustawiamy oba mechanizmy naraz:
// - `color-scheme` dla Material 3 (`theme-type: color-scheme`, kolory przez light-dark());
// - klasę `dark` dla Spartana/Tailwinda (zmienne w `:root.dark`).
// Schemat jest zawsze rozstrzygnięty do 'light' albo 'dark', żeby oba systemy pokazywały to samo.

export type ThemeMode = 'system' | 'light' | 'dark';
const STORAGE_KEY = 'memora.theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly state = signal<ThemeMode>(this.read());
  readonly mode = this.state.asReadonly();
  private readonly query = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  private readonly systemDark = signal(this.query?.matches ?? false);
  /** Schemat faktycznie pokazywany. */
  readonly dark = signal(false);

  constructor() {
    const onChange = (e: MediaQueryListEvent) => this.systemDark.set(e.matches);
    this.query?.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => this.query?.removeEventListener('change', onChange));

    effect(() => {
      const mode = this.state();
      const dark = mode === 'dark' || (mode === 'system' && this.systemDark());
      const root = document.documentElement;
      root.classList.toggle('dark', dark);
      root.style.colorScheme = dark ? 'dark' : 'light';
      this.dark.set(dark);
      globalThis.localStorage?.setItem(STORAGE_KEY, mode);
    });
  }

  set(mode: ThemeMode): void {
    this.state.set(mode);
  }

  private read(): ThemeMode {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  }
}
