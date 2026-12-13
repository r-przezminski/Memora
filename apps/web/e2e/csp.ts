import { test as base, expect, type Page } from '@playwright/test';

// Naruszenia CSP (D-93) w testach przeglądarkowych: zdarzenie `securitypolicyviolation` głównej
// ramki aplikacji (ramki odtwarzaczy mają własne polityki) trafia do testu przez binding, który
// działa także po nawigacjach. Fikstura `page` oblewa test, jeśli polityka coś zablokowała.

const BINDING = '__memoraCspViolation';

export async function trackCsp(page: Page): Promise<() => string[]> {
  const violations: string[] = [];
  await page.exposeBinding(BINDING, (_source, text: string) => void violations.push(text));
  await page.addInitScript((name) => {
    if (window !== window.top) return;
    document.addEventListener('securitypolicyviolation', (e) => {
      const report = (window as unknown as Record<string, (t: string) => void>)[name];
      report?.(
        `${e.effectiveDirective} blocked ${e.blockedURI || '(inline)'} at ${e.sourceFile}:${e.lineNumber}`,
      );
    });
  }, BINDING);
  return () => [...violations];
}

/**
 * Strona współdzielona przez testy pliku (`browser.newPage()` w beforeAll nie przechodzi przez
 * fiksturę). Wywołać na poziomie pliku (rejestruje afterEach), stronę podpiąć w beforeAll.
 */
export function guardSharedPage(): {
  attach(page: Page): Promise<void>;
  /** Dopuszcza w bieżącym teście naruszenia pasujące do wzorca (np. zablokowane ładunki XSS). */
  allow(pattern: RegExp): void;
} {
  let violations: () => string[] = () => [];
  let checked = 0;
  let allowed: RegExp | null = null;
  base.afterEach(() => {
    const fresh = violations().slice(checked);
    checked += fresh.length;
    const pattern = allowed;
    allowed = null;
    expect(
      fresh.filter((v) => !pattern?.test(v)),
      'Content-Security-Policy violations',
    ).toEqual([]);
  });
  return {
    async attach(page) {
      violations = await trackCsp(page);
      checked = 0;
    },
    allow(pattern) {
      allowed = pattern;
    },
  };
}

/** `test` z fiksturą `page`, która po teście sprawdza brak naruszeń CSP. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const violations = await trackCsp(page);
    await use(page);
    expect(violations(), 'Content-Security-Policy violations').toEqual([]);
  },
});

export { expect };
