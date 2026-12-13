import { randomUUID } from 'node:crypto';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import supertest from 'supertest';
import { inject } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnv, type Env } from '../../src/config/env.js';
import type { MemoryMailer } from '../../src/mail/mailer.js';
import { MAILER } from '../../src/mail/mailer.js';
import type { LinkFetchPolicy } from '../../src/links/address-policy.js';
import { openTestDb, type TestDb } from './test-db.js';

// Prawdziwa aplikacja Nest (ta sama fabryka co main.ts) na sklonowanej bazie PostgreSQL 17
// i Redisie z Testcontainers. Wymaga backendu postgres (na PGlite testy e2e są pomijane).

export const e2eAvailable =
  inject('pgTemplate') !== null && inject('redisUrl') !== null && inject('s3') !== null;

export interface TestApp {
  readonly app: NestExpressApplication;
  readonly http: supertest.Agent;
  readonly db: TestDb;
  readonly env: Env;
  /** Skrzynka w pamięci (MAIL_TRANSPORT=memory). */
  readonly mailer: MemoryMailer;
  /** Nowy klient z własnym słoikiem ciasteczek (osobna „przeglądarka”). */
  agent(): supertest.Agent;
  close(): Promise<void>;
}

export async function createTestApp(
  options: {
    extraControllers?: readonly Type[];
    extraProviders?: readonly Type[];
    env?: Record<string, string>;
    linkFetchPolicy?: LinkFetchPolicy;
  } = {},
): Promise<TestApp> {
  const db = await openTestDb();
  const redisUrl = inject('redisUrl');
  const s3 = inject('s3');
  if (!db.url || !redisUrl || !s3) throw new Error('e2e tests require the postgres backend');
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl,
    AUTH_SECRET: 'test-secret-0123456789abcdef-0123456789',
    MAIL_TRANSPORT: 'memory',
    FSRS_FUZZ: 'false',
    S3_ENDPOINT: s3.endpoint,
    S3_ACCESS_KEY: s3.accessKey,
    S3_SECRET_KEY: s3.secretKey,
    S3_BUCKET: 'memora-test',
    RUN_WORKERS: 'true',
    // Testy z wielu plików biegną równolegle z jednego IP na wspólnym Redisie: wysokie limity
    // i unikalny prefiks kluczy (testy limitów nadpisują to przez options.env).
    RATE_LIMIT_AUTH: '100000',
    RATE_LIMIT_API: '100000',
    RATE_LIMIT_ANSWERS: '100000',
    RATE_LIMIT_ACCOUNT: '100000',
    RATE_LIMIT_PREFIX: `t${randomUUID().slice(0, 8)}`,
    // Testy nie łączą się z internetem; testy linków włączają pobieranie z polityką testową.
    LINK_FETCH_ENABLED: 'false',
    ...options.env,
  });
  const app = await createApp(env, {
    ...(options.extraControllers ? { extraControllers: options.extraControllers } : {}),
    ...(options.extraProviders ? { extraProviders: options.extraProviders } : {}),
    ...(options.linkFetchPolicy ? { linkFetchPolicy: options.linkFetchPolicy } : {}),
  });
  await app.init();
  const mailer = app.get<MemoryMailer>(MAILER);
  return {
    app,
    http: supertest.agent(app.getHttpServer()),
    db,
    env,
    mailer,
    agent: () => supertest.agent(app.getHttpServer()),
    async close() {
      await app.close();
      await db.close();
    },
  };
}
