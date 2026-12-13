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

/** `test` z fiksturą `page`, która po teście sprawdza brak naruszeń CSP. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const violations = await trackCsp(page);
    await use(page);
    expect(violations(), 'Content-Security-Policy violations').toEqual([]);
  },
});

export { expect };
