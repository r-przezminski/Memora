import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, guardSharedPage, test } from './csp';
import { newAccount, registerAndSignIn } from './support';

// D-93: ścieżki, od których zależą dyrektywy CSP dla S3 i odtwarzaczy, przez prawdziwy interfejs
// pod fikstura `test` z ./csp (każde naruszenie oblewa test):
// - upload PDF i PNG z przeglądarki do MinIO (presigned POST → connect-src);
// - panel źródła w nauce: PDF w ramce z MinIO (frame-src), obraz z MinIO (img-src),
//   odtwarzacz YouTube (frame-src; żądanie przechwycone lokalnie, test nie wychodzi do internetu).
// Pliki przetwarza osobny proces workera (Playwright uruchamia tylko API), bez pobierania linków.

test.describe.configure({ mode: 'serial' });

// Playwright uruchamia się w apps/web (testy ładowane jako CommonJS: bez import.meta).
const API_DIR = resolve(process.cwd(), '../api');
let worker: ChildProcess | undefined;
let page: Page;

/** Minimalny poprawny PDF z jedną stroną tekstu ASCII. */
function pdf(text: string): Buffer {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const csp = guardSharedPage();

test.beforeAll(async ({ browser }) => {
  worker = spawn(process.execPath, ['--env-file-if-exists=../../.env', 'dist/worker.js'], {
    cwd: API_DIR,
    env: { ...process.env, LINK_FETCH_ENABLED: 'false', LOG_LEVEL: 'warn' },
    stdio: 'ignore',
  });
  page = await browser.newPage();
  await csp.attach(page);
  await registerAndSignIn(page, newAccount('sources'));
});

test.afterAll(async () => {
  await page?.close();
  worker?.kill('SIGTERM');
});

async function api<T>(p: Page, method: string, url: string, body?: unknown): Promise<T> {
  const res = await p.evaluate(
    async ([m, u, b]) => {
      const r = await fetch(u as string, {
        method: m as string,
        headers: { 'content-type': 'application/json' },
        ...(b === undefined ? {} : { body: JSON.stringify(b) }),
      });
      return { status: r.status, body: (await r.json().catch(() => null)) as unknown };
    },
    [method, url, body] as const,
  );
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
  return res.body as T;
}

/** Upload pliku przez formularz zasobu (przeglądarka → MinIO presigned POST). */
async function uploadThroughUi(p: Page, name: string, mimeType: string, buffer: Buffer) {
  await p.goto('/library/resources/new?type=file');
  await p.locator('#file-input').setInputFiles({ name, mimeType, buffer });
  await p.getByRole('button', { name: 'Utwórz' }).click();
  await expect(p).not.toHaveURL(/resources\/new/);
}

test('upload, then PDF, image and video sources in the study panel, all under CSP', async () => {
  // Panel z YouTube: odpowiedź lokalna zamiast prawdziwego odtwarzacza.
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<p>player</p>' }),
  );

  await uploadThroughUi(page, 'notatki.pdf', 'application/pdf', pdf('Cykl Krebsa'));
  await uploadThroughUi(page, 'kot.png', 'image/png', PNG);

  type Item = { id: string; title: string; type: string };
  const { items } = await api<{ items: Item[] }>(page, 'POST', '/api/v1/resources/query', {
    limit: 50,
  });
  const byTitle = (t: string) => items.find((r) => r.title === t)?.id as string;
  const pdfId = byTitle('notatki.pdf');
  const pngId = byTitle('kot.png');
  expect(pdfId && pngId).toBeTruthy();
  // Pliki gotowe (worker): podgląd wymaga statusu ready.
  for (const id of [pdfId, pngId])
    await expect
      .poll(
        async () =>
          (await api<{ file: { status: string } }>(page, 'GET', `/api/v1/resources/${id}`)).file
            .status,
        {
          timeout: 30_000,
        },
      )
      .toBe('ready');
  const video = await api<{ id: string }>(page, 'POST', '/api/v1/resources', {
    type: 'video',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
  });

  const sources: [string, unknown][] = [
    [pdfId, { type: 'page', page: 1 }],
    [pngId, null],
    [video.id, { type: 'time', seconds: 42 }],
  ];
  for (const [i, [id, anchor]] of sources.entries())
    await api(page, 'POST', '/api/v1/notes', {
      template: 'basic',
      fields: { front: `Źródło ${i}`, back: 'x' },
      sourceResourceId: id,
      ...(anchor ? { sourceAnchor: anchor } : {}),
      sourceReveal: 'always',
    });

  await page.getByLabel('Nawigacja główna').getByRole('link', { name: 'Nauka' }).click();
  await page.getByRole('button', { name: 'Ucz się (3)' }).click();
  const seen = new Set<string>();
  const front = page.getByText(/^Źródło \d$/);
  let previous = '';
  for (let i = 0; i < 3; i++) {
    // Następna karta, nie poprzednia w trakcie zmiany (ten sam wzorzec tekstu).
    await expect
      .poll(async () => ((await front.count()) === 1 ? await front.textContent() : ''))
      .not.toBe(previous);
    await expect(front).toBeVisible();
    previous = (await front.textContent()) ?? '';
    await page.keyboard.press('s');
    const panel = page.locator('app-source-panel');
    await expect(panel).toBeVisible();
    const frame = panel.locator('iframe');
    const img = panel.locator('img');
    await expect(frame.or(img).first()).toBeVisible({ timeout: 15_000 });
    if (await img.count()) {
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
      seen.add('image');
    } else {
      const src = (await frame.getAttribute('src')) ?? '';
      if (src.startsWith('https://www.youtube-nocookie.com/')) {
        await expect(frame.contentFrame().getByText('player')).toBeVisible();
        seen.add('video');
      } else {
        expect(src).toMatch(/^http:\/\/localhost:9000\/.*#page=1$/);
        seen.add('pdf');
      }
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    await page.keyboard.press('3');
  }
  expect([...seen].sort()).toEqual(['image', 'pdf', 'video']);
});
