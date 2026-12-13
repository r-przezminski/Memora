import { expect, test } from '@playwright/test';
import { newAccount, registerAndSignIn } from './support';

// Kryterium fazy 4: logowanie → folder → notatka → filtr → lista (prawdziwy stack).

test('rejestracja i logowanie → folder → notatki → filtr → lista (stan w adresie)', async ({
  page,
}) => {
  await registerAndSignIn(page, newAccount('flow'));

  // Biblioteka i nowy folder
  await page.getByLabel('Nawigacja główna').getByRole('link', { name: 'Biblioteka' }).click();
  await expect(page.getByRole('tree', { name: 'Foldery' })).toBeVisible();
  await page.getByRole('button', { name: 'Nowy folder' }).click();
  await page.getByRole('dialog').getByLabel('Nazwa folderu').fill('Biologia E2E');
  await page.getByRole('dialog').getByRole('button', { name: 'Zapisz' }).click();
  const folder = page.getByRole('treeitem').filter({ hasText: 'Biologia E2E' });
  await expect(folder).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/folder=/);

  // Dwie notatki w tym folderze (druga do sprawdzenia, że filtr naprawdę zawęża)
  for (const [front, back] of [
    ['Gdzie zachodzi fotosynteza?', 'W chloroplastach'],
    ['Co wytwarzają mitochondria?', 'ATP'],
  ] as const) {
    await page.getByRole('button', { name: 'Dodaj' }).click();
    await page.getByRole('menuitem', { name: 'Nowa notatka' }).click();
    await page.getByLabel('Przód').fill(front);
    await page.getByLabel('Tył').fill(back);
    await expect(page.getByRole('region', { name: 'Podgląd kart' })).toContainText(back);
    await page.getByRole('button', { name: 'Utwórz' }).click();
    await expect(page).toHaveURL(/\/library\/notes\/[0-9a-f-]{36}$/);
    await page.getByRole('link', { name: 'Biblioteka' }).first().click();
  }

  // Lista kart folderu
  await page.getByRole('link', { name: 'Karty' }).click();
  await expect(page.getByText('2 karty')).toBeVisible();
  await expect(page.getByRole('link', { name: /Gdzie zachodzi fotosynteza/ })).toBeVisible();

  // Filtr: facet tekstowy zawęża listę, a stan trafia do adresu
  await page.getByLabel('Tekst').fill('fotosynteza');
  await expect(page.getByText('1 karta')).toBeVisible();
  await expect(page.getByRole('link', { name: /Co wytwarzają mitochondria/ })).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]f=z/);

  // Po przeładowaniu filtr i wynik wracają z adresu
  await page.reload();
  await expect(page.getByLabel('Tekst')).toHaveValue('fotosynteza');
  await expect(page.getByText('1 karta')).toBeVisible();
  await expect(page.getByRole('link', { name: /Gdzie zachodzi fotosynteza/ })).toBeVisible();
});
