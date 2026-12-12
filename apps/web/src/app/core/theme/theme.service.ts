import { effect, Injectable, signal } from '@angular/core';

// Motyw (D-75): 'system' podąża za prefers-color-scheme, 'light'/'dark' wymuszają schemat.
// Motyw Material 3 jest zdefiniowany z `theme-type: color-scheme` (light-dark() w CSS), więc
// wystarczy ustawić `color-scheme` na <html>.

export type ThemeMode = 'system' | 'light' | 'dark';
const STORAGE_KEY = 'memora.theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly state = signal<ThemeMode>(this.read());
  readonly mode = this.state.asReadonly();

  constructor() {
    effect(() => {
      const mode = this.state();
      document.documentElement.style.colorScheme = mode === 'system' ? 'light dark' : mode;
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
