import { expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

// Konto testowe zakładane przez interfejs (każdy przebieg osobne), link weryfikacyjny z Mailpita.

const MAILPIT = process.env['MAILPIT_URL'] ?? 'http://localhost:8025';

export interface Account {
  readonly email: string;
  readonly password: string;
  readonly name: string;
}

export function newAccount(prefix: string): Account {
  const id = `${Date.now()}-${randomBytes(3).toString('hex')}`;
  return {
    email: `${prefix}-${id}@memora.test`,
    password: `pw-${randomBytes(9).toString('hex')}`,
    name: `E2E ${id}`,
  };
}

/** Link z najnowszego maila do adresata (czeka do 20 s). */
export async function mailLink(to: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const search = (await (
      await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)
    ).json()) as {
      messages: { ID: string }[];
    };
    const id = search.messages[0]?.ID;
    if (id) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
        Text: string;
      };
      const link = /https?:\/\/\S+/.exec(message.Text)?.[0];
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no email for ${to}`);
}

/** Rejestracja przez UI → weryfikacja linkiem z maila → logowanie. */
export async function registerAndSignIn(page: Page, account: Account): Promise<void> {
  await page.goto('/auth/register');
  await page.getByLabel('Imię lub nazwa').fill(account.name);
  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Hasło').fill(account.password);
  await page.getByRole('button', { name: 'Załóż konto' }).click();
  await expect(page).toHaveURL(/\/auth\/check-email/);

  await page.goto(await mailLink(account.email));
  await expect(page.getByRole('heading', { name: 'Adres potwierdzony' })).toBeVisible();

  await page.goto('/auth/login');
  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Hasło').fill(account.password);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await expect(page.getByRole('heading', { name: /Witaj/ })).toBeVisible();
}

/**
 * Proces workera kolejek (pliki, import): Playwright uruchamia tylko API. Bez pobierania linków
 * (testy nie wychodzą do internetu). Uruchamiany z apps/web (testy ładowane jako CommonJS).
 */
export function startWorker(): ChildProcess {
  return spawn(process.execPath, ['--env-file-if-exists=../../.env', 'dist/worker.js'], {
    cwd: resolve(process.cwd(), '../api'),
    env: { ...process.env, LINK_FETCH_ENABLED: 'false', LOG_LEVEL: 'warn' },
    stdio: 'ignore',
  });
}
