// Kontrola zbudowanej aplikacji (kryterium fazy 4, D-79): brak zone.js (aplikacja zoneless) i
// rozmiar plików startowych z index.html. Uruchamiane po `ng build` (skrypt build).
// D-93: index.html bez skryptów w treści i uchwytów on* (CSP: script-src 'self').
import { readdirSync, readFileSync, statSync } from 'node:fs';

const dir = new URL('../dist/web/browser/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
const ZONE_MARKERS = ['Zone.__symbol__', '__zone_symbol__', 'zone.js'];
const problems = [];

for (const file of files) {
  const text = readFileSync(new URL(file, dir), 'utf8');
  for (const marker of ZONE_MARKERS)
    if (text.includes(marker)) problems.push(`${file} contains "${marker}"`);
}

const index = readFileSync(new URL('index.html', dir), 'utf8');
const initial = [...index.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1] ?? '');
if (initial.some((src) => /polyfills/.test(src)))
  problems.push('index.html loads a polyfills bundle');
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(index))
  problems.push('index.html has an inline <script> (blocked by CSP script-src self)');
if (/<[^>]+\son[a-z]+\s*=/i.test(index))
  problems.push('index.html has an inline on* event handler (blocked by CSP)');
const initialBytes = initial.reduce((sum, src) => sum + statSync(new URL(src, dir)).size, 0);

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(
  `bundle ok: ${files.length} chunks, no zone.js, initial scripts ${(initialBytes / 1024).toFixed(0)} kB`,
);
