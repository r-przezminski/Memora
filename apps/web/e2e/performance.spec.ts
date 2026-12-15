import { chromium, expect, test, type BrowserContext } from '@playwright/test';
import lighthouse from 'lighthouse';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newAccount, registerAndSignIn } from './support';

// Etap 7g (D-97): Lighthouse w kategorii wydajności na buildzie produkcyjnym (ng serve
// --configuration production, jak pozostałe testy), desktop i mobile (symulowane dławienie sieci
// i CPU). Progi chronią przed regresją: wyniki zapisuje e2e-results/lighthouse-performance.md.
// Serwer deweloperski nie kompresuje odpowiedzi (gzip/brotli dostanie serwer w obrazie, 7i),
// więc wynik na produkcji będzie lepszy, nie gorszy.

const PORT = 9334;
const BASE = 'http://localhost:4200';
const REPORT_DIR = join(process.cwd(), 'e2e-results');
/** Minimalne wyniki (0–1) i twarde limity metryk Core Web Vitals. */
const MIN_SCORE = { desktop: 0.9, mobile: 0.7 } as const;
const MAX_CLS = 0.1;
const MAX_TBT_MS = { desktop: 200, mobile: 600 } as const;

let context: BrowserContext;

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'memora-lhp-')), {
    channel: 'chrome',
    locale: 'pl-PL',
    args: [`--remote-debugging-port=${PORT}`],
    viewport: { width: 1280, height: 900 },
  });
});

test.afterAll(async () => {
  await context?.close();
});

type FormFactor = 'desktop' | 'mobile';
interface Result {
  screen: string;
  path: string;
  form: FormFactor;
  score: number;
  fcp: number;
  lcp: number;
  tbt: number;
  cls: number;
  kb: number;
  opportunities: string[];
  shifts: string[];
}

async function auditOnce(screen: string, path: string, form: FormFactor): Promise<Result> {
  const result = await lighthouse(`${BASE}${path}`, {
    port: PORT,
    output: 'json',
    logLevel: 'error',
    onlyCategories: ['performance'],
    formFactor: form,
    screenEmulation:
      form === 'desktop'
        ? { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false }
        : { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
    throttlingMethod: 'simulate',
    ...(form === 'desktop'
      ? { throttling: { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1 } }
      : {}),
    disableStorageReset: true,
    locale: 'pl',
  });
  if (!result) throw new Error(`no Lighthouse result for ${path}`);
  // Błąd przebiegu (np. NO_FCP, przerwana nawigacja): wynik 0 i metryki NaN, to nie jest pomiar.
  if (result.lhr.runtimeError)
    throw new Error(`Lighthouse runtime error on ${path}: ${result.lhr.runtimeError.code}`);
  const a = result.lhr.audits;
  const num = (id: string) => a[id]?.numericValue ?? Number.NaN;
  return {
    screen,
    path,
    form,
    score: result.lhr.categories['performance']?.score ?? 0,
    fcp: num('first-contentful-paint'),
    lcp: num('largest-contentful-paint'),
    tbt: num('total-blocking-time'),
    cls: num('cumulative-layout-shift'),
    kb: num('total-byte-weight') / 1024,
    opportunities: Object.values(a)
      .filter((x) => x.details?.type === 'opportunity' && (x.numericValue ?? 0) > 100)
      .map((x) => `${x.id} (${Math.round(x.numericValue ?? 0)} ms)`),
    // Elementy odpowiedzialne za przesunięcia układu (CLS).
    shifts: (
      (
        a['layout-shifts']?.details as
          | { items?: { node?: { snippet?: string; selector?: string }; score?: number }[] }
          | undefined
      )?.items ?? []
    )
      .slice(0, 3)
      .map((i) => `${i.node?.selector ?? i.node?.snippet ?? '?'} (${(i.score ?? 0).toFixed(3)})`),
  };
}

/** Pomiar z jednym ponowieniem przy błędzie przebiegu Lighthouse (D-100); drugi błąd oblewa test. */
async function audit(screen: string, path: string, form: FormFactor): Promise<Result> {
  try {
    return await auditOnce(screen, path, form);
  } catch (err) {
    console.warn(`retrying ${screen} (${form}): ${(err as Error).message}`);
    return auditOnce(screen, path, form);
  }
}

test('Lighthouse performance on the main screens (desktop and mobile)', async () => {
  test.setTimeout(600_000);
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(15_000);
  const screens: [string, string][] = [['Logowanie', '/auth/login']];
  const results: Result[] = [];
  for (const form of ['desktop', 'mobile'] as const)
    results.push(await audit('Logowanie', '/auth/login', form));

  await page.goto(BASE);
  await registerAndSignIn(page, newAccount('perf'));
  // Dane, żeby ekrany nie były puste: folder, kilka notatek, dokument.
  await page.evaluate(async () => {
    const post = (url: string, body: unknown) =>
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const folder = (await (await post('/api/v1/folders', { name: 'Biologia' })).json()) as {
      id: string;
    };
    for (let i = 0; i < 20; i++)
      await post('/api/v1/notes', {
        template: 'basic',
        fields: { front: `Pytanie ${i}`, back: `Odpowiedź ${i}` },
        folderId: folder.id,
      });
    await post('/api/v1/resources', {
      type: 'document',
      title: 'Cykl Krebsa',
      bodyMd: '# Cykl Krebsa\n\nOpis.',
    });
  });
  screens.push(
    ['Start', '/'],
    ['Biblioteka', '/library'],
    ['Nauka', '/study'],
    ['Diagramy', '/diagrams'],
  );
  for (const [screen, path] of screens.slice(1))
    for (const form of ['desktop', 'mobile'] as const)
      results.push(await audit(screen, path, form));

  mkdirSync(REPORT_DIR, { recursive: true });
  const ms = (x: number) => `${Math.round(x)} ms`;
  writeFileSync(
    join(REPORT_DIR, 'lighthouse-performance.md'),
    [
      '| Ekran | Urządzenie | Wynik | FCP | LCP | TBT | CLS | Transfer | Największe szanse | Przesunięcia |',
      '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |',
      ...results.map(
        (r) =>
          `| ${r.screen} | ${r.form} | ${Math.round(r.score * 100)} | ${ms(r.fcp)} | ${ms(r.lcp)} | ${ms(r.tbt)} | ${r.cls.toFixed(3)} | ${Math.round(r.kb)} kB | ${r.opportunities.join('; ') || '–'} | ${r.shifts.join('; ').replace(/\|/g, '\\|') || '–'} |`,
      ),
    ].join('\n'),
  );
  console.log(
    results
      .map(
        (r) =>
          `${r.screen} ${r.form}: ${Math.round(r.score * 100)} LCP ${ms(r.lcp)} TBT ${ms(r.tbt)} CLS ${r.cls.toFixed(3)}`,
      )
      .join('\n'),
  );

  for (const r of results) {
    const what = `${r.screen} (${r.form})`;
    expect(r.score, what).toBeGreaterThanOrEqual(MIN_SCORE[r.form]);
    expect(r.cls, what).toBeLessThanOrEqual(MAX_CLS);
    expect(r.tbt, what).toBeLessThanOrEqual(MAX_TBT_MS[r.form]);
  }
});
