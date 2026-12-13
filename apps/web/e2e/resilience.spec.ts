import type { Page } from '@playwright/test';
import { expect, test } from './csp';
import { newAccount, registerAndSignIn } from './support';

// Etap 7h (D-98): odporność frontu w prawdziwym Chrome (Web Locks, zdarzenia storage).

/** Suma powtórek (reps) wszystkich kart konta po stronie serwera. */
async function serverReps(p: Page): Promise<number> {
  return p.evaluate(async () => {
    const res = await fetch('/api/v1/cards/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ limit: 100 }),
    });
    const body = (await res.json()) as { items: { reps: number }[] };
    return body.items.reduce((sum, c) => sum + c.reps, 0);
  });
}

/** Klucze skrzynki odpowiedzi w localStorage. */
const outboxKeys = (p: Page) =>
  p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('memora.outbox.')));

/** Sesja nauki otwarta (skrzynka wczytana), jeszcze bez odpowiedzi. */
async function openSession(p: Page) {
  await p.goto('/study');
  await p.getByRole('button', { name: /^Ucz się \(\d+\)$/ }).click();
  await expect(p.locator('div.card').first()).toBeVisible();
}

async function answer(p: Page) {
  await p.keyboard.press('Space');
  await p.keyboard.press('3');
}

test('two tabs answer offline; after the connection returns the server has every answer once', async ({
  page,
}) => {
  await registerAndSignIn(page, newAccount('tabs'));
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i++)
      await fetch('/api/v1/notes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ template: 'basic', fields: { front: `Pytanie ${i}`, back: 'x' } }),
      });
  });
  const context = page.context();
  const blocked = (route: { abort: () => Promise<void> }) => route.abort();
  await context.route('**/api/v1/study/answer', blocked);

  // Obie karty wczytują skrzynkę, zanim którakolwiek odpowie: przy jednej liście pod jednym
  // kluczem zapis drugiej karty nadpisałby odpowiedź pierwszej.
  const second = await context.newPage();
  await openSession(page);
  await openSession(second);
  await answer(page);
  await expect.poll(() => outboxKeys(second)).toHaveLength(1);
  await answer(second);
  // Obie odpowiedzi czekają w skrzynce (osobne wpisy; żadna karta nie nadpisała drugiej).
  await expect.poll(() => outboxKeys(page)).toHaveLength(2);
  expect(await serverReps(page)).toBe(0);

  await context.unroute('**/api/v1/study/answer', blocked);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await second.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => serverReps(page), { timeout: 30_000 }).toBe(2);
  await expect.poll(() => outboxKeys(page)).toEqual([]);
  await expect.poll(() => outboxKeys(second)).toEqual([]);
  await second.close();
});

test('API down at start: unavailable screen instead of login, back to the page when it returns', async ({
  page,
}) => {
  await registerAndSignIn(page, newAccount('down'));
  const down = (route: { abort: () => Promise<void> }) => route.abort();
  await page.route('**/api/v1/me', down);
  await page.goto('/library');
  await expect(page).toHaveURL(/\/auth\/unavailable\?returnUrl=%2Flibrary$/);
  await expect(page.getByRole('heading', { name: 'Serwer jest niedostępny' })).toBeVisible();

  await page.getByRole('button', { name: 'Spróbuj ponownie' }).click();
  await expect(page).toHaveURL(/\/auth\/unavailable/); // nadal niedostępny

  await page.unroute('**/api/v1/me', down);
  await page.getByRole('button', { name: 'Spróbuj ponownie' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole('tree', { name: 'Foldery' })).toBeVisible();
});
