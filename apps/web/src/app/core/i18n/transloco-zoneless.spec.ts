import { Component, Injectable, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  provideTransloco,
  TRANSLOCO_TRANSPILER,
  TranslocoPipe,
  TranslocoService,
  translateSignal,
  type Translation,
  type TranslocoLoader,
} from '@jsverse/transloco';
import { of } from 'rxjs';
import { IcuTranspiler } from './icu';

// Spike D-75: Transloco w aplikacji zoneless (Angular 22 bez zone.js): pipe i translateSignal
// odświeżają widok po zmianie języka; polska liczba mnoga przez transpiler ICU (icu.ts).

const DICT: Record<string, Translation> = {
  pl: {
    hello: 'Cześć',
    cards: '{count, plural, one {# karta} few {# karty} many {# kart} other {# karty}}',
  },
  en: { hello: 'Hello', cards: '{count, plural, one {# card} other {# cards}}' },
};

@Injectable()
class MemoryLoader implements TranslocoLoader {
  getTranslation(lang: string) {
    return of(DICT[lang] ?? {});
  }
}

@Component({
  imports: [TranslocoPipe],
  template: `<p id="pipe">{{ 'hello' | transloco }}</p>
    <p id="signal">{{ hello() }}</p>
    <p id="plural">{{ 'cards' | transloco: { count: n() } }}</p>`,
})
class Probe {
  readonly n = signal(5);
  readonly hello = translateSignal('hello');
}

describe('Transloco without zone.js', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTransloco({
          config: { availableLangs: ['pl', 'en'], defaultLang: 'pl', reRenderOnLangChange: true },
          loader: MemoryLoader,
        }),
        { provide: TRANSLOCO_TRANSPILER, useFactory: () => new IcuTranspiler().setLocale('pl') },
      ],
    });
  });

  it('renders, switches language and pluralizes (Polish forms)', async () => {
    const fixture = TestBed.createComponent(Probe);
    await fixture.whenStable();
    const text = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(`#${id}`)?.textContent?.trim();
    expect(typeof (globalThis as { Zone?: unknown }).Zone).toBe('undefined');
    expect(text('pipe')).toBe('Cześć');
    expect(text('signal')).toBe('Cześć');
    expect(text('plural')).toBe('5 kart');
    fixture.componentInstance.n.set(2);
    await fixture.whenStable();
    expect(text('plural')).toBe('2 karty');

    TestBed.inject(TranslocoService).setActiveLang('en');
    await fixture.whenStable();
    expect(text('pipe')).toBe('Hello');
    expect(text('signal')).toBe('Hello');
    expect(text('plural')).toBe('2 cards');
  });
});
