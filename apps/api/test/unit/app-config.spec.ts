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
