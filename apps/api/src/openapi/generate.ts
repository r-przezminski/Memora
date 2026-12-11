import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateOpenApi } from './document.js';

// pnpm --filter @memora/api openapi:generate → apps/api/openapi.json (plik w repo; test sprawdza świeżość).

const { document, undocumented } = await generateOpenApi();
if (undocumented.length > 0) {
  console.error(`Routes without @Endpoint:\n${undocumented.join('\n')}`);
  process.exit(1);
}
const target = resolve(import.meta.dirname, '../../openapi.json');
writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
console.log(`written ${target}`);
