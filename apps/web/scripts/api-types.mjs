// Typy klienta API generowane z apps/api/openapi.json (D-75). Wynik trafia do repo
// (src/app/core/api/schema.gen.ts) bez formatowania, więc porównanie z ponownym wygenerowaniem
// jest dokładne. Użycie:
//   node scripts/api-types.mjs          – zapis
//   node scripts/api-types.mjs --check  – błąd, jeśli plik jest nieaktualny (część `pnpm test`)
import openapiTS, { astToString } from 'openapi-typescript';
import { readFile, writeFile } from 'node:fs/promises';

const spec = new URL('../../api/openapi.json', import.meta.url);
const out = new URL('../src/app/core/api/schema.gen.ts', import.meta.url);

const header =
  '// Wygenerowane z apps/api/openapi.json przez scripts/api-types.mjs – nie edytować ręcznie.\n\n';
const ast = await openapiTS(JSON.parse(await readFile(spec, 'utf8')));
const generated = header + astToString(ast);

if (process.argv.includes('--check')) {
  const current = await readFile(out, 'utf8').catch(() => '');
  if (current !== generated) {
    console.error('schema.gen.ts is out of date: run `pnpm --filter @memora/web api:types`');
    process.exit(1);
  }
  console.log('api types ok');
} else {
  await writeFile(out, generated);
  console.log(`written ${out.pathname}`);
}
