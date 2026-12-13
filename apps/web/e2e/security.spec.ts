import { expect, test } from '@playwright/test';
import { LOCAL_HEADER_OPTIONS, webSecurityHeaders } from '../security-headers.mts';

// D-93: front w konfiguracji produkcyjnej wysyła nagłówki z security-headers.mts, a przeglądarka
// naprawdę egzekwuje CSP (skrypt wstawiony w treść strony się nie wykonuje). Zwykły `test`
// z Playwrighta, nie fikstura z ./csp: ten przypadek celowo wywołuje naruszenia.

test('the app is served with the security headers and CSP is enforced', async ({ page }) => {
  const res = await page.goto('/auth/login');
  const headers = res?.headers() ?? {};
  for (const [name, value] of Object.entries(webSecurityHeaders(LOCAL_HEADER_OPTIONS)))
    expect(headers[name.toLowerCase()], name).toBe(value);
  await expect(page.getByRole('heading', { name: 'Logowanie' })).toBeVisible();

  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
  });
  const executed = await page.evaluate(async () => {
    const w = window as unknown as Record<string, unknown>;
    const inline = document.createElement('script');
    inline.textContent = 'window.__inlineRan = true';
    document.body.append(inline);
    const img = document.createElement('img');
    img.src = 'https://example.invalid/pixel.png';
    document.body.append(img);
    await new Promise((r) => setTimeout(r, 300));
    inline.remove();
    img.remove();
    return w['__inlineRan'] === true;
  });
  expect(executed).toBe(false);
  await expect.poll(() => violations.length).toBeGreaterThanOrEqual(2);
});
