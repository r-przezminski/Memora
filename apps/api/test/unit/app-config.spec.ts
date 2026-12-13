import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { InvalidEnvError, loadEnv } from '../../src/config/env.js';
import { generateOpenApi } from '../../src/openapi/document.js';

describe('environment', () => {
  const base = {
    DATABASE_URL: 'postgres://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    AUTH_SECRET: 'unit-test-secret-0123456789abcdef-0123',
    S3_ACCESS_KEY: 'k',
    S3_SECRET_KEY: 's',
  };

  it('applies defaults', () => {
    const env = loadEnv(base);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      BODY_LIMIT: '1mb',
      CORS_ORIGINS: ['http://localhost:4200'],
    });
  });

  it('rejects missing or malformed values with a readable error', () => {
    expect(() => loadEnv({})).toThrow(InvalidEnvError);
    expect(() => loadEnv({ ...base, DATABASE_URL: 'mysql://x' })).toThrow(/DATABASE_URL/);
    expect(() => loadEnv({ ...base, PORT: '70000' })).toThrow(/PORT/);
    expect(() => loadEnv({ ...base, BODY_LIMIT: '1gb' })).toThrow(/BODY_LIMIT/);
    expect(() => loadEnv({ ...base, AUTH_SECRET: 'too-short' })).toThrow(/AUTH_SECRET/);
  });

  it('parses CORS origins list', () => {
    expect(loadEnv({ ...base, CORS_ORIGINS: 'http://a.test, http://b.test' }).CORS_ORIGINS).toEqual(
      ['http://a.test', 'http://b.test'],
    );
  });
});

describe('environment: consistency and production rules (D-93)', () => {
  const base = {
    DATABASE_URL: 'postgres://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    AUTH_SECRET: 'unit-test-secret-0123456789abcdef-0123',
    S3_ACCESS_KEY: 'k',
    S3_SECRET_KEY: 's',
  };
  const prod = {
    ...base,
    NODE_ENV: 'production',
    APP_URL: 'https://api.memora.example',
    WEB_URL: 'https://memora.example',
    CORS_ORIGINS: 'https://memora.example',
    S3_ENDPOINT: 'http://minio:9000',
    S3_PUBLIC_ENDPOINT: 'https://files.memora.example',
  };

  it('rejects CORS entries that are not plain origins, in every environment', () => {
    expect(() => loadEnv({ ...base, CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
    expect(() => loadEnv({ ...base, CORS_ORIGINS: 'http://a.test/app' })).toThrow(/CORS_ORIGINS/);
    expect(() => loadEnv({ ...base, CORS_ORIGINS: 'a.test' })).toThrow(/CORS_ORIGINS/);
  });

  it('accepts a production configuration over https', () => {
    expect(loadEnv(prod).NODE_ENV).toBe('production');
  });

  it('rejects plain http, memory mail and example secrets in production', () => {
    for (const [key, value] of [
      ['APP_URL', 'http://api.memora.example'],
      ['WEB_URL', 'http://memora.example'],
      ['CORS_ORIGINS', 'https://memora.example,http://memora.example'],
      ['S3_PUBLIC_ENDPOINT', 'http://files.memora.example'],
      ['MAIL_TRANSPORT', 'memory'],
      ['AUTH_SECRET', 'dev-only-secret-change-me-0123456789abcdef'],
      ['S3_SECRET_KEY', 'memora_dev_secret'],
      ['DATABASE_URL', 'postgres://memora:memora_secret@db:5432/memora'],
    ] as const)
      expect(() => loadEnv({ ...prod, [key]: value }), key).toThrow(new RegExp(key));
    // Bez publicznego adresu S3 przeglądarka dostaje S3_ENDPOINT: ten też musi być https.
    const noPublic: Record<string, string> = { ...prod };
    delete noPublic['S3_PUBLIC_ENDPOINT'];
    expect(() => loadEnv(noPublic)).toThrow(/S3_ENDPOINT/);
  });
});

describe('openapi.json', () => {
  it('documents every route and is up to date (run: pnpm --filter @memora/api openapi:generate)', async () => {
    const { document, undocumented } = await generateOpenApi();
    expect(undocumented).toEqual([]);
    const committed: unknown = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../../openapi.json'), 'utf8'),
    );
    expect(committed).toEqual(document);
  });

  it('every $ref resolves within the document', async () => {
    const { document } = await generateOpenApi();
    const refs: string[] = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') {
        for (const [k, val] of Object.entries(v)) {
          if (k === '$ref' && typeof val === 'string') refs.push(val);
          else walk(val);
        }
      }
    };
    walk(document);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(ref, ref).toMatch(/^#\//);
      const target = ref
        .slice(2)
        .split('/')
        .reduce<unknown>(
          (node, key) => (node as Record<string, unknown> | undefined)?.[key],
          document,
        );
      expect(target, `unresolved ${ref}`).toBeDefined();
    }
  });
});
