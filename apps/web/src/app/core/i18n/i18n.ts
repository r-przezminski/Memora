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
import type { Observable } from 'rxjs';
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

@Injectable({ providedIn: 'root' })
class HttpTranslationLoader implements TranslocoLoader {
  private readonly http = inject(HttpClient);
  getTranslation(lang: string): Observable<Translation> {
    return this.http.get<Translation>(`/i18n/${lang}.json`);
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

  constructor() {
    // Atrybut lang od startu zgodny z językiem interfejsu (czytniki ekranu, a11y).
    document.documentElement.lang = this.current();
  }

  set(lang: Lang): void {
    this.transloco.setActiveLang(lang);
    this.current.set(lang);
    globalThis.localStorage?.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  }
}
