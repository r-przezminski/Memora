import { registerLocaleData } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import localePl from '@angular/common/locales/pl';
import {
  inject,
  Injectable,
  signal,
  type EnvironmentProviders,
  type Provider,
} from '@angular/core';
import {
  provideTransloco,
  TRANSLOCO_TRANSPILER,
  TranslocoService,
  type Translation,
  type TranslocoLoader,
} from '@jsverse/transloco';
import { catchError, forkJoin, map, of, type Observable } from 'rxjs';
import { MODULE_REGISTRY } from '../modules/registry';
import { IcuTranspiler } from './icu';

// i18n PL/EN (D-75): Transloco w czasie działania, słowniki w public/i18n/<lang>.json, liczba
// mnoga w stylu ICU przez własny transpiler (polskie formy one/few/many). Język: zapamiętany wybór → język przeglądarki
// → polski. Klucze w kropki (np. "auth.login.title", "filters.field.text").

// Dane locale Angulara (DatePipe, DecimalPipe) dla obsługiwanych języków; angielski jest wbudowany.
registerLocaleData(localePl);

export const LANGS = ['pl', 'en'] as const;
export type Lang = (typeof LANGS)[number];
const STORAGE_KEY = 'memora.lang';

export function initialLang(): Lang {
  const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
  if (stored === 'pl' || stored === 'en') return stored;
  const nav = globalThis.navigator?.language?.toLowerCase() ?? '';
  return nav.startsWith('en') ? 'en' : 'pl';
}

/**
 * Słowniki z /i18n. Główny słownik języka dostaje od razu zakresy zadeklarowane przez moduły
 * w rejestrze (`i18nScope`, D-88): klucze „<zakres>.*” działają wszędzie (np. etykieta modułu
 * w menu powłoki), a pliki zostają w module. Brak pliku zakresu nie blokuje aplikacji.
 * Zapytania o sam zakres ("diagrams/pl", provideTranslocoScope) idą wprost do pliku.
 */
@Injectable({ providedIn: 'root' })
class HttpTranslationLoader implements TranslocoLoader {
  private readonly http = inject(HttpClient);
  private readonly scopes = [
    ...new Set(
      (inject(MODULE_REGISTRY, { optional: true }) ?? []).flatMap((m) =>
        m.i18nScope ? [m.i18nScope] : [],
      ),
    ),
  ];
  getTranslation(lang: string): Observable<Translation> {
    const main = this.http.get<Translation>(`/i18n/${lang}.json`);
    if (lang.includes('/') || this.scopes.length === 0) return main;
    const scoped = this.scopes.map((scope) =>
      this.http.get<Translation>(`/i18n/${scope}/${lang}.json`).pipe(
        map((dict) => ({ scope, dict })),
        catchError(() => of(null)),
      ),
    );
    return forkJoin([main, ...scoped]).pipe(
      map(([dict, ...parts]) => {
        const merged: Translation = { ...(dict as Translation) };
        for (const part of parts as ({ scope: string; dict: Translation } | null)[])
          if (part && !(part.scope in merged)) merged[part.scope] = part.dict;
        return merged;
      }),
    );
  }
}

export function provideI18n(lang: Lang = initialLang()): (Provider | EnvironmentProviders)[] {
  return [
    provideTransloco({
      config: {
        availableLangs: [...LANGS],
        defaultLang: lang,
        fallbackLang: 'pl',
        reRenderOnLangChange: true,
        prodMode: true,
        // Pokrycie kluczy pilnuje scripts/check-i18n.mjs; brak klucza widać w UI jako sam klucz.
        missingHandler: { logMissingKey: false },
      },
      loader: HttpTranslationLoader,
    }),
    // Liczba mnoga i parametry w stylu ICU (icu.ts); język startowy, dalej zmiana języka.
    { provide: TRANSLOCO_TRANSPILER, useFactory: () => new IcuTranspiler().setLocale(lang) },
  ];
}

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly transloco = inject(TranslocoService);
  private readonly current = signal<Lang>(this.transloco.getActiveLang() as Lang);
  readonly lang = this.current.asReadonly();
  private readonly loaded = signal(0);
  /**
   * Zmienia się po każdym wczytaniu słownika. Odczyt w `computed` sprawia, że tłumaczenia
   * liczone w kodzie (np. etykiety opcji list wyboru) odświeżą się po wczytaniu i zmianie języka.
   */
  readonly revision = this.loaded.asReadonly();

  constructor() {
    // Atrybut lang od startu zgodny z językiem interfejsu (czytniki ekranu, a11y).
    document.documentElement.lang = this.current();
    // Słownik bywa wczytany synchronicznie w trakcie renderowania (pipe), a wtedy zapis do sygnału
    // jest zabroniony (NG0600): licznik podbijamy w mikrozadaniu.
    this.transloco.events$.subscribe((e) => {
      if (e.type === 'translationLoadSuccess')
        queueMicrotask(() => this.loaded.update((n) => n + 1));
    });
  }

  /** Tłumaczenie do użycia w `computed` (zależy od języka i wczytania słownika). */
  t(key: string, params?: Record<string, unknown>): string {
    this.current();
    this.loaded();
    return this.transloco.translate(key, params);
  }

  set(lang: Lang): void {
    this.transloco.setActiveLang(lang);
    this.current.set(lang);
    globalThis.localStorage?.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  }
}
