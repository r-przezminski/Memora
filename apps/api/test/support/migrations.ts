import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Czytnik migracji w formacie dbmate (sekcje "-- migrate:up" / "-- migrate:down").
// Używany tylko w testach (np. szybki smoke test na PGlite); właściwe środowiska
// migruje sam dbmate (pnpm db:migrate).

export interface Migration {
  readonly version: string;
  readonly file: string;
  readonly up: string;
  readonly down: string;
}

export const MIGRATIONS_DIR = resolve(import.meta.dirname, '../../../../db');

export function loadMigrations(dir: string = MIGRATIONS_DIR): Migration[] {
  return readdirSync(dir)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort()
    .map((file) => {
      const text = readFileSync(join(dir, file), 'utf8');
      const upAt = text.indexOf('-- migrate:up');
      const downAt = text.indexOf('-- migrate:down');
      if (upAt < 0 || downAt < upAt) {
        throw new Error(`${file}: missing "-- migrate:up" / "-- migrate:down" sections`);
      }
      return {
        version: file.split('_')[0] ?? file,
        file,
        up: text.slice(upAt + '-- migrate:up'.length, downAt),
        down: text.slice(downAt + '-- migrate:down'.length),
      };
    });
}
