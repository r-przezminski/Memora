import AxeBuilder from '@axe-core/playwright';
import { chromium, expect, test, type BrowserContext } from '@playwright/test';
import { trackCsp } from './csp';
import lighthouse from 'lighthouse';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newAccount, registerAndSignIn } from './support';

// Kryterium fazy 4: Lighthouse a11y ≥ 90 dla głównych ekranów (D-79). Lighthouse łączy się z tym
// samym Chrome (port debugowania), więc widzi sesję zalogowanego użytkownika; disableStorageReset
// zachowuje ciasteczka. Widoki otwierane interakcją (filtr zaawansowany, dialog) sprawdza axe-core.

const PORT = 9333;
const BASE = 'http://localhost:4200';
const MIN_SCORE = 0.9;
const REPORT_DIR = join(process.cwd(), 'e2e-results'); // playwright uruchamiany z apps/web

let context: BrowserContext;

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'memora-lh-')), {
    channel: 'chrome',
    locale: 'pl-PL',
    args: [`--remote-debugging-port=${PORT}`],
    viewport: { width: 1280, height: 900 },
  });
});

test.afterAll(async () => {
  await context?.close();
});

async function audit(path: string): Promise<{ score: number; failures: string[] }> {
  const result = await lighthouse(`${BASE}${path}`, {
    port: PORT,
    output: 'json',
    logLevel: 'error',
    onlyCategories: ['accessibility'],
    formFactor: 'desktop',
    screenEmulation: { disabled: true },
    disableStorageReset: true,
    locale: 'pl',
  });
  if (!result) throw new Error(`no Lighthouse result for ${path}`);
  const lhr = result.lhr;
  const failures = Object.values(lhr.audits)
    .filter((a) => a.score !== null && a.score < 1 && a.scoreDisplayMode === 'binary')
    .map((a) => `${a.id}: ${a.title}`);
  return { score: lhr.categories['accessibility']?.score ?? 0, failures };
}

test('Lighthouse accessibility ≥ 90 on the main screens; axe finds no serious issues in dialogs, the filter editor and the study session', async () => {
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(15_000);
  const cspViolations = await trackCsp(page);
  const results: { screen: string; path: string; score: number; failures: string[] }[] = [];

  const loginAudit = await audit('/auth/login');
  results.push({ screen: 'Logowanie', path: '/auth/login', ...loginAudit });
  results.push({
    screen: 'Rejestracja',
    path: '/auth/register',
    ...(await audit('/auth/register')),
  });

  await page.goto(BASE);
  await registerAndSignIn(page, newAccount('a11y'));
  // Dane, żeby ekrany nie były puste: folder, dokument, notatka, diagram.
  const diagramId = await page.evaluate(async () => {
    const post = (url: string, body: unknown) =>
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then((r) => r.json());
    const folder = (await post('/api/v1/folders', { name: 'Biologia' })) as { id: string };
    const doc = (await post('/api/v1/resources', {
      type: 'document',
      title: 'Cykl Krebsa',
      bodyMd: '# Cykl Krebsa\n\nW **mitochondriach**.',
      folderId: folder.id,
    })) as { id: string };
    // Notatka ze źródłem: karta do ekranów nauki i panelu źródła (5d).
    await post('/api/v1/notes', {
      template: 'cloze',
      fields: { text: 'Mitochondria wytwarzają {{c1::ATP}}' },
      folderId: folder.id,
      sourceResourceId: doc.id,
      sourceAnchor: { type: 'heading', slug: 'cykl-krebsa' },
    });
    const diagram = (await post('/api/v1/resources', {
      type: 'diagram',
      title: 'Oddychanie komórkowe',
      bodyMd: 'flowchart LR\n  G[Glikoliza] --> K((Cykl Krebsa))\n  K --> ATP',
      folderId: folder.id,
    })) as { id: string };
    return diagram.id;
  });

  for (const [screen, path] of [
    ['Start', '/'],
    ['Biblioteka – zasoby', '/library'],
    ['Biblioteka – karty', '/library?tab=cards'],
    ['Edycja notatki', '/library/notes/new'],
    ['Edycja dokumentu', '/library/resources/new?type=document'],
    ['Tagi', '/library/tags'],
    ['Import', '/library/import'],
    ['Ustawienia', '/settings'],
    ['Nauka', '/study'],
    ['Diagramy', '/diagrams'],
    ['Edytor diagramu', `/diagrams/${diagramId}`],
    ['Sesja nauki', '/study/session?source=all'],
  ] as const) {
    results.push({ screen, path, ...(await audit(path)) });
  }

  // axe-core: filtr zaawansowany z warunkiem i dialog nowego folderu.
  await page.goto(`${BASE}/library?tab=cards`);
  await page.getByRole('button', { name: /Filtr zaawansowany/ }).click();
  await page.getByRole('button', { name: 'Dodaj warunek' }).click();
  await page.getByRole('menuitem', { name: 'Stan' }).click();
  const filterScan = await new AxeBuilder({ page }).include('#filter-advanced').analyze();
  await page.getByRole('button', { name: 'Nowy folder' }).click();
  // Skan po zakończeniu animacji otwarcia (w trakcie kolory są półprzezroczyste).
  await expect
    .poll(() => page.locator('hlm-dialog-content').evaluate((el) => getComputedStyle(el).opacity))
    .toBe('1');
  await page.waitForTimeout(300);
  const dialogScan = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  await page.keyboard.press('Escape');

  // axe-core: sesja nauki po odsłonięciu odpowiedzi, z otwartym panelem źródła.
  await page.goto(`${BASE}/study/session?source=all`);
  await expect(page.locator('.card')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: /Źródło: Cykl Krebsa/ })).toBeVisible();
  await page.keyboard.press('s');
  await expect(page.locator('app-source-panel .anchor-target')).toBeVisible();
  const sessionScan = await new AxeBuilder({ page }).analyze();

  // Ciemny motyw (Lighthouse sprawdza jasny): pełny skan axe głównych ekranów.
  await page.emulateMedia({ colorScheme: 'dark' });
  const darkScans = [];
  for (const path of [
    '/library',
    '/library?tab=cards',
    '/settings',
    '/library/notes/new',
    '/study',
    '/study/session?source=all',
    '/diagrams',
    `/diagrams/${diagramId}`,
  ]) {
    await page.goto(`${BASE}${path}`);
    await page.waitForLoadState('networkidle');
    darkScans.push(await new AxeBuilder({ page }).analyze());
  }

  const serious = [
    ...filterScan.violations,
    ...dialogScan.violations,
    ...sessionScan.violations,
    ...darkScans.flatMap((d) => d.violations),
  ]
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${v.id} (${v.impact}): ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary?.split('\n').slice(1, 2).join('') ?? ''}`).join(' | ')}`,
    );

  mkdirSync(REPORT_DIR, { recursive: true });
  writeFileSync(
    join(REPORT_DIR, 'lighthouse-a11y.md'),
    [
      '| Ekran | Ścieżka | Wynik | Niezaliczone audyty |',
      '| --- | --- | --- | --- |',
      ...results.map(
        (r) =>
          `| ${r.screen} | \`${r.path}\` | ${Math.round(r.score * 100)} | ${r.failures.join('; ') || '–'} |`,
      ),
      '',
      `axe-core (filtr zaawansowany, dialog, sesja nauki z panelem źródła, ciemny motyw: biblioteka, karty, ustawienia, notatka, nauka, sesja, diagramy, edytor diagramu): ${serious.length === 0 ? 'brak poważnych naruszeń' : serious.join('; ')}`,
    ].join('\n'),
  );
  console.log(
    results
      .map((r) => `${r.screen}: ${Math.round(r.score * 100)} ${r.failures.join('; ')}`)
      .join('\n'),
  );

  for (const r of results)
    expect(r.score, `${r.screen}: ${r.failures.join('; ')}`).toBeGreaterThanOrEqual(MIN_SCORE);
  expect(serious).toEqual([]);
  expect(cspViolations(), 'Content-Security-Policy violations').toEqual([]);
});
