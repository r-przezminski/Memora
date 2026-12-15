import AxeBuilder from '@axe-core/playwright';
import type { ChildProcess } from 'node:child_process';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, guardSharedPage, test } from './csp';
import { newAccount, registerAndSignIn, startWorker } from './support';

// Etap 8c (D-103): import przez interfejs. CSV z podglądem (błąd wiersza, próbka), zmiana
// ustawienia z odświeżeniem podglądu, zatwierdzenie i wynik; eksport tekstowy Anki; ponowny
// import tego samego pliku (pominięcia) i anulowanie. Parsowanie i zapis robi proces workera.

test.describe.configure({ mode: 'serial' });

const csp = guardSharedPage();
let context: BrowserContext;
let page: Page;
let worker: ChildProcess | undefined;

const CSV = [
  'Pytanie;Odpowiedź;Tagi',
  'Stolica Polski?;Warszawa;geografia',
  'Stolica Francji?;Paryż;geografia',
  ';bez pytania;',
  'Ile to 2+2?;4;matematyka',
].join('\n');

const ANKI = [
  '#separator:tab',
  '#html:false',
  '#guid column:1',
  'g1\tMitochondrium\tcentrum energetyczne',
  'g2\tRybosom\tsynteza białek',
].join('\n');

test.beforeAll(async ({ browser }) => {
  worker = startWorker();
  context = await browser.newContext();
  page = await context.newPage();
  await csp.attach(page);
  await registerAndSignIn(page, newAccount('import'));
});

test.afterAll(async () => {
  await context?.close();
  worker?.kill('SIGTERM');
});

/** Liczba kart konta po stronie serwera. */
async function serverCards(p: Page): Promise<number> {
  return p.evaluate(async () => {
    const res = await fetch('/api/v1/cards/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ limit: 1, withCount: true }),
    });
    return ((await res.json()) as { count: { count: number } }).count.count;
  });
}

async function chooseFile(p: Page, name: string, content: string, mimeType: string) {
  await p.locator('#import-file').setInputFiles({ name, mimeType, buffer: Buffer.from(content) });
}

const summary = (p: Page, label: string) =>
  p
    .locator('dl.summary div')
    .filter({ has: p.getByText(label, { exact: true }) })
    .locator('dd');

test('CSV: preview with a row error, option change, confirm, result', async () => {
  // Wejście z menu „Dodaj” w bibliotece.
  await page.goto('/library');
  await page.getByRole('button', { name: 'Dodaj' }).click();
  await page.getByRole('menuitem', { name: 'Importuj z pliku…' }).click();
  await expect(page).toHaveURL(/\/library\/import$/);

  await chooseFile(page, 'fiszki.csv', CSV, 'text/csv');
  await expect(page.getByLabel('Format')).toHaveValue('csv');
  await page.getByRole('button', { name: 'Wczytaj plik' }).click();
  await expect(page).toHaveURL(/\/library\/import\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Podgląd gotowy – sprawdź i zatwierdź')).toBeVisible({
    timeout: 20_000,
  });

  await expect(summary(page, 'Do utworzenia')).toHaveText('3');
  await expect(
    page.getByRole('listitem').filter({ hasText: /Wiersz 4: fields\.front/ }),
  ).toHaveCount(1);
  await expect(page.getByRole('cell', { name: /Stolica Polski\?/ })).toBeVisible();
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
    [],
  );

  // Bez nagłówka pierwszy wiersz też jest notatką: podgląd po odświeżeniu pokazuje 4.
  await page.getByLabel('Pierwszy wiersz to nagłówek').click();
  await expect(page.getByRole('button', { name: /^Importuj/ })).toBeDisabled(); // podgląd nieaktualny
  await page.getByRole('button', { name: 'Odśwież podgląd' }).click();
  await expect(summary(page, 'Do utworzenia')).toHaveText('4', { timeout: 20_000 });
  await page.getByLabel('Pierwszy wiersz to nagłówek').click();
  await page.getByRole('button', { name: 'Odśwież podgląd' }).click();
  await expect(summary(page, 'Do utworzenia')).toHaveText('3', { timeout: 20_000 });

  await page.getByRole('button', { name: 'Importuj (3 notatki)' }).click();
  await expect(page.getByRole('heading', { name: 'Import zakończony' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(summary(page, 'Utworzone')).toHaveText('3');
  expect(await serverCards(page)).toBe(3);
});

test('Anki text export, then the same file again: duplicates skipped, cancel', async () => {
  await page.goto('/library/import');
  await chooseFile(page, 'anki.txt', ANKI, 'text/plain');
  await expect(page.getByLabel('Format')).toHaveValue('anki_text');
  await page.getByRole('button', { name: 'Wczytaj plik' }).click();
  await expect(summary(page, 'Do utworzenia')).toHaveText('2', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Importuj (2 notatki)' }).click();
  await expect(page.getByRole('heading', { name: 'Import zakończony' })).toBeVisible({
    timeout: 30_000,
  });
  expect(await serverCards(page)).toBe(5);

  await page.goto('/library/import');
  await chooseFile(page, 'anki.txt', ANKI, 'text/plain');
  await page.getByRole('button', { name: 'Wczytaj plik' }).click();
  await expect(summary(page, 'Do pominięcia')).toHaveText('2', { timeout: 20_000 });
  await expect(page.getByText('Już zaimportowane wcześniej: 2')).toBeVisible();
  await page.getByRole('button', { name: 'Anuluj import' }).click();
  await expect(page.getByText('Import anulowany; nic nie zapisano.')).toBeVisible();
  expect(await serverCards(page)).toBe(5);

  // Historia: trzy importy, najnowszy anulowany.
  await page.goto('/library/import');
  const history = page.getByRole('region', { name: 'Ostatnie importy' }).getByRole('listitem');
  await expect(history).toHaveCount(3);
  await expect(history.first()).toContainText('Anulowany');
});
