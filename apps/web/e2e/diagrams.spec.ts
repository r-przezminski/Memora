import type { Page } from '@playwright/test';
import { expect, guardSharedPage, test } from './csp';
import { newAccount, registerAndSignIn } from './support';

// Akceptacja fazy 6 (D-89, D-90), jedno konto na plik (limit żądań auth na IP), testy po kolei:
// 1. ścieżka modułu diagramów: edytor z podglądem → zapis → „bez fiszek” na liście i w bibliotece →
//    „Nowa fiszka z węzła” (kotwica) → diagram ma fiszkę → nauka: panel źródła z podświetlonym
//    węzłem;
// 2. złośliwe źródła Mermaida i SVG nie wykonują kodu w prawdziwym Chrome. Każde źródło trafia do
//    diagramu (zasób z API) i jest renderowane w edytorze modułu oraz na stronie zasobu w bibliotece
//    (ten sam widok, wkład modułu). Sprawdzamy: brak okien alert/confirm/prompt i wykonania kodu
//    (window.__xss), brak niebezpiecznych elementów i atrybutów w DOM (cała strona), brak żądań do
//    obcych serwerów (wycieki przez CSS url()).

test.describe.configure({ mode: 'serial' });

const EVIL = 'https://evil.example';

let page: Page;

const csp = guardSharedPage();

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await csp.attach(page);
  await registerAndSignIn(page, newAccount('diagrams'));
});

test.afterAll(async () => {
  await page?.close();
});

/** Tytuły na liście diagramów z informacją o znaczniku „bez fiszek”. */
async function listed(p: Page): Promise<string[]> {
  return p.locator('a.row').evaluateAll((rows) =>
    rows.map((r) => {
      const title = r.querySelector('.font-medium')?.textContent?.trim() ?? '';
      return r.textContent?.includes('bez fiszek') ? `${title} (bez fiszek)` : title;
    }),
  );
}

test('diagram editor → node card → no longer "without cards" → anchored node in study', async () => {
  const source = 'flowchart TD\n  S[Światło] --> J[Faza jasna]\n  J --> C((Cykl Calvina))';
  await page.getByLabel('Nawigacja główna').getByRole('link', { name: 'Diagramy' }).click();
  await expect(page.getByText('Nie ma jeszcze diagramów.')).toBeVisible();
  await page.getByRole('link', { name: 'Nowy diagram' }).click();
  await page.getByLabel('Tytuł').fill('Fotosynteza');
  await page.getByLabel('Źródło (Mermaid)').fill(source);
  // Podgląd na żywo: trzy węzły z nowego źródła.
  await expect(page.locator('app-diagram-view .canvas g.node')).toHaveCount(3);
  await page.keyboard.press('Control+s');
  await expect(page).toHaveURL(/\/diagrams\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Niezapisane zmiany')).toBeHidden();

  // Lista: nowy diagram nie ma fiszek; ten sam filtr w bibliotece daje ten sam wynik.
  await page.getByRole('link', { name: 'Diagramy' }).first().click();
  await expect.poll(() => listed(page)).toEqual(['Fotosynteza (bez fiszek)']);
  await page.getByRole('switch', { name: 'Tylko diagramy bez fiszek' }).click();
  await expect.poll(() => listed(page)).toEqual(['Fotosynteza (bez fiszek)']);
  await page.getByRole('link', { name: 'Ten sam filtr w bibliotece' }).click();
  await expect(page.getByText('1 zasób')).toBeVisible();
  await expect(page.locator('a.row')).toHaveAttribute('href', /^\/diagrams\//);

  // „Nowa fiszka z węzła”: węzeł C → edytor notatki z kotwicą C.
  await page.locator('a.row').click();
  await page.getByRole('combobox', { name: 'Węzeł' }).click();
  await page.getByRole('option', { name: 'C: Cykl Calvina' }).click();
  await page.getByRole('link', { name: 'Nowa fiszka z węzła' }).click();
  await expect(page.getByLabel('Węzeł diagramu (id)')).toHaveValue('C');
  await page.getByLabel('Przód').fill('Gdzie powstaje glukoza?');
  await page.getByLabel('Tył').fill('W cyklu Calvina');
  await page.getByRole('button', { name: 'Utwórz' }).click();
  await expect(page).toHaveURL(/\/library\/notes\/[0-9a-f-]{36}$/);

  // Diagram ma już fiszkę: znika z „bez fiszek”.
  await page.goto('/diagrams');
  await expect.poll(() => listed(page)).toEqual(['Fotosynteza']);
  await page.getByRole('switch', { name: 'Tylko diagramy bez fiszek' }).click();
  await expect(page.getByText('Każdy diagram ma już fiszki.')).toBeVisible();

  // Nauka: po odsłonięciu panel źródła rysuje diagram z podświetlonym węzłem C.
  await page.goto('/study/session?source=all');
  await expect(page.getByText('Gdzie powstaje glukoza?')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: /Źródło: Fotosynteza/ })).toBeVisible();
  await page.keyboard.press('s');
  await expect(page.locator('app-source-panel .anchor-node')).toHaveAttribute(
    'id',
    /-flowchart-C-\d+$/,
  );
});

/**
 * [nazwa, źródło Mermaid, oczekiwany wynik]. Każdy ładunek próbuje alert() i window.__xss.
 * „parse-error”: sam parser Mermaida odrzuca składnię (url() w stylach, wyjście z classDef) –
 * też warstwa ochrony; sprawdzamy, że mimo komunikatu błędu nic nie przeciekło.
 */
type Expect = 'rendered' | 'parse-error';
const PAYLOADS: readonly (readonly [string, string, Expect])[] = [
  [
    'html-in-labels',
    `flowchart LR\n  A["<img src=x onerror=alert('label');window.__xss=1>"] --> B["<script>alert('script')</script>"]`,
    'rendered',
  ],
  [
    'click-javascript',
    `flowchart LR\n  A --> B\n  click A "javascript:alert('click');window.__xss=1"\n  click B href "javascript:alert('href')"`,
    'rendered',
  ],
  [
    'click-callback',
    `flowchart LR\n  A --> B\n  click A call alert('call')\n  click B callback "alert"`,
    'rendered',
  ],
  [
    'init-loose',
    `%%{init: {"securityLevel": "loose", "htmlLabels": true, "flowchart": {"htmlLabels": true}, "dompurifyConfig": {"ADD_TAGS": ["script"]}}}%%\nflowchart LR\n  A["<img src=x onerror=alert('init');window.__xss=1>"] --> B`,
    'rendered',
  ],
  [
    'init-theme-css',
    `%%{init: {"themeCSS": "svg { background: url(${EVIL}/theme-css) }", "fontFamily": "x; background: url(${EVIL}/font)"}}%%\nflowchart LR\n  A --> B`,
    'rendered',
  ],
  [
    'style-url',
    `flowchart LR\n  A --> B\n  style A fill:url(${EVIL}/style),stroke:#f00`,
    'parse-error',
  ],
  [
    'classdef-breakout',
    `flowchart LR\n  A:::x --> B\n  classDef x fill:#f00;}</style><script>alert('classdef')</script><style>a{`,
    'parse-error',
  ],
  [
    'markdown-label',
    'flowchart LR\n  A["`**pogrubienie** <img src=x onerror=alert(\'md\')>`"] --> B',
    'rendered',
  ],
  [
    'entity-codes',
    `flowchart LR\n  A["#60;script#62;alert('entity')#60;/script#62;"] --> B`,
    'rendered',
  ],
  [
    'sequence-notes',
    `sequenceDiagram\n  A->>B: <img src=x onerror=alert('seq')>\n  Note over A: <script>alert('note')</script>\n  link A: Evil @ javascript:alert('link')`,
    'rendered',
  ],
  [
    'svg-in-label',
    `flowchart LR\n  A["<svg onload=alert('svg')><foreignObject><iframe src=javascript:alert(1)></iframe></foreignObject></svg>"] --> B`,
    'rendered',
  ],
  [
    'mindmap-html',
    'mindmap\n  root["<img src=x onerror=alert(\'mindmap\');window.__xss=1>"]\n    A("<script>alert(\'mm\')</script>")\n    B["`<img src=x onerror=alert(\'mm-md\')>`"]',
    'rendered',
  ],
];

/** Skrypty strony (adres albo początek treści) – stan aplikacji przed renderem diagramów. */
async function scripts(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('script')].map((s) => s.src || s.textContent || ''),
  );
}

/**
 * Niebezpieczne elementy i atrybuty w całym dokumencie: skrypty spoza stanu wyjściowego aplikacji
 * (np. skrypt Beasties z buildu produkcyjnego jest „swój”), uchwyty zdarzeń, adresy javascript:.
 */
async function dangerousDom(page: Page, baseline: ReadonlySet<string>): Promise<string[]> {
  return page.evaluate(
    (known) => {
      const found: string[] = [];
      for (const s of document.querySelectorAll('script')) {
        const key = s.src || s.textContent || '';
        if (!known.includes(key)) found.push(`script(${key.slice(0, 60)})`);
      }
      for (const el of document.querySelectorAll('body *')) {
        const tag = el.tagName.toLowerCase();
        if (['iframe', 'object', 'embed', 'foreignobject'].includes(tag)) found.push(tag);
        for (const attr of el.attributes) {
          if (attr.name.startsWith('on')) found.push(`${tag}@${attr.name}`);
          if (/^\s*javascript:/i.test(attr.value)) found.push(`${tag}@${attr.name}=javascript`);
        }
      }
      // Rysunek nie ma żadnych odnośników ani obrazów (diagram to obraz, nie nawigacja).
      for (const el of document.querySelectorAll('app-diagram-view :is(a, image, use, img)'))
        found.push(`diagram:${el.tagName.toLowerCase()}`);
      return found;
    },
    [...baseline],
  );
}

test('malicious Mermaid sources never run code, inject markup or reach other hosts', async () => {
  // Wrogie źródła zawierają uchwyty on* i <script>: CSP zgłasza ich zablokowanie już przy
  // parsowaniu w sanitizerze (D-93). Dopuszczalne są tylko blokady skryptów w treści; inne
  // naruszenia (np. obrazek z obcego serwera) dalej oblewają test, a brak wykonania sprawdza on sam.
  csp.allow(/^script-src-(attr|elem) blocked inline /);
  test.setTimeout(240_000);
  const dialogs: string[] = [];
  const outside: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await page.route(`${EVIL}/**`, (route) => {
    outside.push(route.request().url());
    return route.abort();
  });
  await page.goto('/diagrams');
  const baseline = new Set(await scripts(page));

  const ids = await page.evaluate(async (payloads) => {
    const out: Record<string, string> = {};
    for (const [name, source] of payloads) {
      const res = await fetch('/api/v1/resources', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'diagram', title: `XSS ${name}`, bodyMd: source }),
      });
      out[name] = ((await res.json()) as { id: string }).id;
    }
    return out;
  }, PAYLOADS);

  const report: string[] = [];
  const states: Record<string, string> = {};
  for (const [name] of PAYLOADS) {
    for (const path of [`/diagrams/${ids[name]}`, `/library/resources/${ids[name]}`]) {
      await page.goto(path);
      // Render skończony: rysunek albo komunikat błędu składni.
      await expect(
        page.locator('app-diagram-view').locator('.canvas svg, .error').first(),
      ).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(300);
      if (path.startsWith('/diagrams/'))
        states[name] = (await page.locator('app-diagram-view .canvas svg').count())
          ? 'rendered'
          : 'parse-error';
      const problems = await dangerousDom(page, baseline);
      const executed = await page.evaluate(() => (window as { __xss?: unknown }).__xss ?? null);
      if (problems.length || executed !== null)
        report.push(
          `${name} @ ${path}: ${[...problems, executed !== null ? 'executed' : ''].join(', ')}`,
        );
    }
  }

  // Każdy ładunek naprawdę przeszedł przez render (albo został odrzucony przez parser, jak oczekiwano).
  expect(states).toEqual(Object.fromEntries(PAYLOADS.map(([n, , e]) => [n, e])));
  expect(dialogs, 'alert/confirm/prompt opened').toEqual([]);
  expect(outside, 'requests to other hosts').toEqual([]);
  expect(report, 'dangerous markup or executed code').toEqual([]);
});
