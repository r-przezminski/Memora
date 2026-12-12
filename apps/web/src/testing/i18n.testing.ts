import { Injectable } from '@angular/core';
import {
  provideTransloco,
  TRANSLOCO_TRANSPILER,
  type Translation,
  type TranslocoLoader,
} from '@jsverse/transloco';
import { of } from 'rxjs';
import { IcuTranspiler } from '../app/core/i18n/icu';

// Transloco do testów: słownik w pamięci, transpiler jak w aplikacji. Brakujące klucze zwracane
// jako klucz (łatwe asercje).

let dictionary: Translation = {};

@Injectable()
class MemoryLoader implements TranslocoLoader {
  getTranslation() {
    return of(dictionary);
  }
}

export function provideTestI18n(dict: Translation = {}) {
  dictionary = dict;
  return [
    provideTransloco({
      config: {
        availableLangs: ['pl', 'en'],
        defaultLang: 'pl',
        missingHandler: { logMissingKey: false },
      },
      loader: MemoryLoader,
    }),
    { provide: TRANSLOCO_TRANSPILER, useFactory: () => new IcuTranspiler().setLocale('pl') },
  ];
}
