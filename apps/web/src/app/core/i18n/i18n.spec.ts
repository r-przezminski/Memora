import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideTestI18n } from '../../../testing/i18n.testing';
import { initialLang, LanguageService } from './i18n';

describe('language', () => {
  afterEach(() => localStorage.removeItem('memora.lang'));

  it('initial language: stored choice, then browser language, else Polish', () => {
    localStorage.setItem('memora.lang', 'en');
    expect(initialLang()).toBe('en');
    localStorage.setItem('memora.lang', 'xx');
    expect(['pl', 'en']).toContain(initialLang());
  });

  it('sets <html lang> at startup and on change, and remembers the choice', () => {
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    TestBed.inject(TranslocoService).setActiveLang('en');
    document.documentElement.lang = 'pl';
    const language = TestBed.inject(LanguageService);
    expect(document.documentElement.lang).toBe('en');
    language.set('pl');
    expect(document.documentElement.lang).toBe('pl');
    expect(localStorage.getItem('memora.lang')).toBe('pl');
  });
});

describe('Angular locale data', () => {
  it('is registered for every supported language (DatePipe, DecimalPipe)', async () => {
    const { formatDate, formatNumber } = await import('@angular/common');
    await import('./i18n');
    expect(formatNumber(1234.5, 'pl', '1.0-1').replace(/\s/g, ' ')).toBe('1 234,5'); // twarda spacja tysięcy
    expect(formatDate('2026-12-12T10:00:00Z', 'd MMMM', 'pl', 'UTC')).toBe('12 grudnia');
    expect(formatNumber(1234.5, 'en', '1.0-1')).toBe('1,234.5');
  });
});
