#!/usr/bin/env node
// Pilnuje niezmiennika 11: migracja zastosowana na jakimkolwiek środowisku jest niezmienna.
// db/migrations.lock.json przechowuje sumy SHA-256 "zamrożonych" plików.
//   node scripts/check-migrations.mjs           – błąd, jeśli zamrożony plik zmieniono lub usunięto
//   node scripts/check-migrations.mjs --freeze  – dopisuje do blokady wszystkie obecne pliki
// Zamrażamy plik w momencie pierwszego zastosowania na prawdziwym środowisku.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dbDir = join(root, 'db');
const lockPath = join(dbDir, 'migrations.lock.json');

const sha256 = (file) =>
  createHash('sha256')
    .update(readFileSync(join(dbDir, file)))
    .digest('hex');
const files = readdirSync(dbDir)
  .filter((f) => /^\d+_.+\.sql$/.test(f))
  .sort();
const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : {};

if (process.argv.includes('--freeze')) {
  for (const f of files) lock[f] ??= sha256(f);
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`frozen: ${Object.keys(lock).length} migration(s)`);
  process.exit(0);
}

const problems = [];
for (const [file, hash] of Object.entries(lock)) {
  if (!files.includes(file)) problems.push(`${file}: frozen migration was removed`);
  else if (sha256(file) !== hash)
    problems.push(`${file}: frozen migration was modified – add a new migration instead`);
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(
  `migrations ok (${Object.keys(lock).length} frozen, ${files.length - Object.keys(lock).length} not yet frozen)`,
);
