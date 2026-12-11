import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import supertest from 'supertest';
import { inject } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnv, type Env } from '../../src/config/env.js';
import { openTestDb, type TestDb } from './test-db.js';

// Prawdziwa aplikacja Nest (ta sama fabryka co main.ts) na sklonowanej bazie PostgreSQL 17
// i Redisie z Testcontainers. Wymaga backendu postgres (na PGlite testy e2e są pomijane).

export const e2eAvailable = inject('pgTemplate') !== null && inject('redisUrl') !== null;

export interface TestApp {
  readonly app: NestExpressApplication;
  readonly http: supertest.Agent;
  readonly db: TestDb;
  readonly env: Env;
  close(): Promise<void>;
}

export async function createTestApp(
  options: { extraControllers?: readonly Type[]; env?: Record<string, string> } = {},
): Promise<TestApp> {
  const db = await openTestDb();
  const redisUrl = inject('redisUrl');
  if (!db.url || !redisUrl) throw new Error('e2e tests require the postgres backend');
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl,
    ...options.env,
  });
  const app = await createApp(
    env,
    options.extraControllers ? { extraControllers: options.extraControllers } : {},
  );
  await app.init();
  return {
    app,
    http: supertest.agent(app.getHttpServer()),
    db,
    env,
    async close() {
      await app.close();
      await db.close();
    },
  };
}
