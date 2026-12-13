import type { Page, Request } from '@playwright/test';
import { expect, guardSharedPage, test } from './csp';
import { newAccount, registerAndSignIn } from './support';

// Akceptacja fazy 5 (prawdziwy stack): notatka → karta w kolejce → odpowiedź → licznik spada →
// cofnięcie → licznik wraca; zerwanie sieci i zgubiona odpowiedź HTTP bez duplikatów w review_logs.
// Jedno konto na plik (limit żądań auth na IP), testy po kolei na wspólnej stronie.

test.describe.configure({ mode: 'serial' });

let page: Page;

const csp = guardSharedPage();

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await csp.attach(page);
  await registerAndSignIn(page, newAccount('study'));
});

test.afterAll(async () => {
  await page?.close();
});

/** Liczniki z paska sesji (etykieta dostępna: „W nauce X, powtórki Y, nowe Z”). */
function counts(p: Page) {
  return p.locator('p.counts');
}

/** Karty konta przez API (stan po stronie serwera, nie z interfejsu). */
async function serverCards(p: Page): Promise<{ id: string; reps: number; state: string }[]> {
  return p.evaluate(async () => {
    const res = await fetch('/api/v1/cards/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ limit: 100 }),
    });
    const body = (await res.json()) as { items: { id: string; reps: number; state: string }[] };
    return body.items.map(({ id, reps, state }) => ({ id, reps, state }));
  });
}

/** Notatka basic przez API; zwraca identyfikator jej jedynej karty. */
async function createNote(
  p: Page,
  front: string,
  back: string,
  folderId: string | null = null,
): Promise<string> {
  const res = await p.evaluate(
    async ([f, b, folder]) => {
      const r = await fetch('/api/v1/notes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          template: 'basic',
          fields: { front: f, back: b },
          folderId: folder,
        }),
      });
      return { status: r.status, body: (await r.json()) as { cards: { id: string }[] } };
    },
    [front, back, folderId] as const,
  );
  expect(res.status).toBe(201);
  const id = res.body.cards[0]?.id;
  expect(id).toBeDefined();
  return id ?? '';
}

test('note → card in the queue → answer → count drops → undo → count returns', async () => {
  // Notatka przez interfejs biblioteki
  await page.getByLabel('Nawigacja główna').getByRole('link', { name: 'Biblioteka' }).click();
  await page.getByRole('button', { name: 'Dodaj' }).click();
  await page.getByRole('menuitem', { name: 'Nowa notatka' }).click();
  await page.getByLabel('Przód').fill('Stolica Polski?');
  await page.getByLabel('Tył').fill('Warszawa');
  await page.getByRole('button', { name: 'Utwórz' }).click();
  await expect(page).toHaveURL(/\/library\/notes\/[0-9a-f-]{36}$/);

  // Ekran startowy: karta jest w kolejce jako nowa
  await page.getByLabel('Nawigacja główna').getByRole('link', { name: 'Nauka' }).click();
  await page.getByRole('button', { name: 'Ucz się (1)' }).click();
  await expect(page.getByText('Stolica Polski?')).toBeVisible();
  await expect(counts(page)).toHaveAttribute('aria-label', 'W nauce 0, powtórki 0, nowe 1');

  // Odpowiedź z klawiatury: spacja odsłania, 3 = Dobre
  await page.keyboard.press('Space');
  await expect(page.getByText('Warszawa')).toBeVisible();
  await page.keyboard.press('3');
  await expect(counts(page)).toHaveAttribute('aria-label', 'W nauce 1, powtórki 0, nowe 0');
  await expect.poll(async () => (await serverCards(page))[0]?.reps).toBe(1);

  // Cofnięcie (z): karta wraca, liczniki i stan po stronie serwera też
  await page.keyboard.press('z');
  await expect(page.getByText('Odpowiedź cofnięta')).toBeVisible();
  await expect(page.getByText('Stolica Polski?')).toBeVisible();
  await expect(counts(page)).toHaveAttribute('aria-label', 'W nauce 0, powtórki 0, nowe 1');
  const [card] = await serverCards(page);
  expect(card).toMatchObject({ reps: 0, state: 'new' });
});

test('lost connection and a lost HTTP response do not duplicate review logs', async () => {
  // Osobny folder: sesja zawiera tylko karty tego testu.
  const folderId = await page.evaluate(async () => {
    const r = await fetch('/api/v1/folders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Sieć E2E' }),
    });
    return ((await r.json()) as { id: string }).id;
  });
  const created = [
    await createNote(page, 'Offline: ile to 2+2?', '4', folderId),
    await createNote(page, 'Zgubiona odpowiedź: kolor nieba?', 'Niebieski', folderId),
  ];
  await page.goto(`/study/session?source=folder:${folderId}`);
  await expect(page.locator('.card')).toBeVisible();

  // 1. Brak sieci: ocena trafia do skrzynki, nauka trwa, po powrocie sieci wysyłka sama.
  const answers: { logId: string; cardId: string }[] = [];
  page.on('request', (req: Request) => {
    if (req.url().endsWith('/api/v1/study/answer') && req.method() === 'POST')
      answers.push(req.postDataJSON() as { logId: string; cardId: string });
  });
  const firstFront = await page.locator('.card .markdown').first().innerText();
  await page.context().setOffline(true);
  await page.keyboard.press('Space');
  await page.keyboard.press('3');
  await expect(page.getByText('1 odpowiedź czeka na wysłanie')).toBeVisible();
  await expect(page.locator('.card .markdown').first()).not.toHaveText(firstFront);
  await page.context().setOffline(false);
  await expect(page.getByText(/odpowiedź czeka na wysłanie/)).toBeHidden({ timeout: 20_000 });

  // 2. Zgubiona odpowiedź: serwer zapisuje ocenę, ale klient jej nie dostaje i ponawia
  //    z tym samym logId; serwer rozpoznaje duplikat.
  let dropped = false;
  await page.route('**/api/v1/study/answer', async (route) => {
    if (dropped) return route.continue();
    dropped = true;
    await route.fetch(); // żądanie dociera do API i zostaje zapisane
    await route.abort('connectionreset'); // …a odpowiedź ginie po drodze
  });
  const before = answers.length;
  await page.keyboard.press('Space');
  await page.keyboard.press('3');
  // Najpierw zgubione żądanie i jego ponowienie (komunikat skrzynki może się nie pojawić, gdy
  // ponowienie jest szybkie – samo „ukryty” nie znaczy wtedy „wysłane”).
  await expect.poll(() => answers.length - before, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  await expect(page.getByText(/odpowiedź czeka na wysłanie/)).toBeHidden({ timeout: 20_000 });
  await page.unroute('**/api/v1/study/answer');
  const retried = answers.slice(before);
  expect(retried.length).toBeGreaterThanOrEqual(2);
  expect(new Set(retried.map((a) => a.logId)).size).toBe(1);

  // Obie karty mają dokładnie po jednej powtórce (jeden log) mimo ponowień.
  const byId = new Map((await serverCards(page)).map((c) => [c.id, c.reps]));
  expect(created.map((id) => byId.get(id))).toEqual([1, 1]);
  expect(new Set(answers.map((a) => a.cardId))).toEqual(new Set(created));
});
