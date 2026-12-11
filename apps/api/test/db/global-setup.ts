import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { TestProject } from 'vitest/node';
import { MIGRATIONS_DIR } from '../support/migrations.js';

// Global setup projektu "db": jeden kontener PostgreSQL 17 na cały przebieg testów.
// Migracje stosuje prawdziwy dbmate (to samo narzędzie co `pnpm db:migrate`) na bazie
// szablonowej; każdy plik testów dostaje własną bazę sklonowaną z szablonu (CREATE DATABASE … TEMPLATE).
//
// TEST_DB_BACKEND=pglite przełącza testy na PGlite (WASM, bez Dockera). To tryb podglądu:
// inna wersja Postgresa, jedno połączenie, brak testów współbieżności. Nie liczy się
// jako weryfikacja na prawdziwej bazie.

export interface PgTemplateInfo {
  host: string;
  port: number;
  user: string;
  password: string;
  templateDb: string;
}

declare module 'vitest' {
  export interface ProvidedContext {
    pgTemplate: PgTemplateInfo | null;
    /** Redis dla testów e2e (rate limiting, healthcheck); null na PGlite. */
    redisUrl: string | null;
  }
}

const DBMATE_BIN = resolve(import.meta.dirname, '../../../../node_modules/.bin/dbmate');
const TEMPLATE_DB = 'memora_template';

export default async function setup(
  project: TestProject,
): Promise<(() => Promise<void>) | undefined> {
  if (process.env['TEST_DB_BACKEND'] === 'pglite') {
    project.provide('pgTemplate', null);
    project.provide('redisUrl', null);
    return undefined;
  }

  const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
  const { RedisContainer } = await import('@testcontainers/redis');
  const redis = await new RedisContainer(
    process.env['TEST_REDIS_IMAGE'] ?? 'redis:7.4-alpine',
  ).start();
  project.provide('redisUrl', redis.getConnectionUrl());
  const container = await new PostgreSqlContainer(process.env['TEST_PG_IMAGE'] ?? 'postgres:17')
    .withDatabase(TEMPLATE_DB)
    .withUsername('memora')
    .withPassword('memora')
    .start();

  const url = `postgres://memora:memora@${container.getHost()}:${container.getPort()}/${TEMPLATE_DB}?sslmode=disable`;
  execFileSync(
    DBMATE_BIN,
    ['--url', url, '--migrations-dir', MIGRATIONS_DIR, '--no-dump-schema', 'up'],
    {
      stdio: 'inherit',
    },
  );

  project.provide('pgTemplate', {
    host: container.getHost(),
    port: container.getPort(),
    user: 'memora',
    password: 'memora',
    templateDb: TEMPLATE_DB,
  });

  return async () => {
    await Promise.all([container.stop(), redis.stop()]);
  };
}
