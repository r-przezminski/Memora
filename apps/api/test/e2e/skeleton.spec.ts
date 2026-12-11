import { Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { FilterValidationError } from '@memora/filters';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Database } from '../../src/db/database.js';
import { InvalidCursorError } from '../../src/filters/cursor.js';
import { Endpoint, ValidBody, ValidParams, ValidQuery } from '../../src/http/endpoint.js';
import { buildOpenApi } from '../../src/http/openapi.js';
import { DATABASE } from '../../src/infra/infra.module.js';
import { StudyError } from '../../src/scheduling/study-errors.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 1a: szkielet HTTP na prawdziwej aplikacji (Postgres 17 + Redis z Testcontainers).
// Sonda (kontroler tylko w testach) wywołuje każdy rodzaj błędu, żeby sprawdzić mapowanie na Problem Details.

const echoBody = z.strictObject({
  name: z.string().min(1).max(20),
  count: z.int().min(0).optional(),
});

@Controller('probe')
class ProbeController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Post('echo/:id')
  @HttpCode(200)
  @Endpoint({
    summary: 'Echo (test)',
    auth: false,
    params: z.object({ id: z.uuid() }),
    query: z.object({ flag: z.enum(['a', 'b']).optional() }),
    body: echoBody,
    response: z.object({ id: z.string(), flag: z.string().optional(), body: echoBody }),
  })
  echo(
    @ValidParams() params: { id: string },
    @ValidQuery() query: { flag?: string },
    @ValidBody() body: z.infer<typeof echoBody>,
  ) {
    return { id: params.id, ...(query.flag ? { flag: query.flag } : {}), body };
  }

  @Get('error/:kind')
  @Endpoint({ summary: 'Throw (test)', auth: false, params: z.object({ kind: z.string() }) })
  async fail(@ValidParams() { kind }: { kind: string }): Promise<never> {
    switch (kind) {
      case 'study':
        throw new StudyError('UNDO_NOT_LATEST');
      case 'filter':
        throw new FilterValidationError([
          { path: 'where.field', message: 'unknown field for card' },
        ]);
      case 'cursor':
        throw new InvalidCursorError('malformed');
      case 'unique':
        await sql`CREATE TEMP TABLE t (x int PRIMARY KEY); INSERT INTO t VALUES (1), (1)`.execute(
          this.db,
        );
        break;
      case 'cycle':
        await sql`DO $$ BEGIN RAISE EXCEPTION 'x' USING ERRCODE = 'check_violation', CONSTRAINT = 'folders_no_cycle'; END $$`.execute(
          this.db,
        );
        break;
    }
    throw new Error('secret internal detail');
  }

  @Get('undocumented')
  undocumented(): string {
    return 'no @Endpoint here';
  }
}

let t: TestApp;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({ extraControllers: [ProbeController], env: { BODY_LIMIT: '1kb' } });
});

afterAll(async () => {
  await t?.close();
});

const expectProblem = (
  res: { status: number; headers: Record<string, string>; body: unknown },
  status: number,
  code: string,
) => {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.body).toMatchObject({ type: 'about:blank', status, code });
  expect((res.body as { requestId?: string }).requestId).toBeTruthy();
};

describe.skipIf(!e2eAvailable)('HTTP skeleton (e2e)', () => {
  it('GET /api/health checks the database and Redis', async () => {
    const res = await t.http.get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', checks: { database: 'ok', redis: 'ok' } });
  });

  it('echoes a valid x-request-id and generates one otherwise', async () => {
    const given = await t.http.get('/api/health').set('x-request-id', 'trace-12345678');
    expect(given.headers['x-request-id']).toBe('trace-12345678');
    const bad = await t.http.get('/api/health').set('x-request-id', 'bad id with spaces');
    expect(bad.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('unknown route → 404 problem', async () => {
    const res = await t.http.get('/api/v1/nope');
    expectProblem(res, 404, 'NOT_FOUND');
    expect(res.body.instance).toBe('/api/v1/nope');
  });

  it('valid body/query/params pass through zod (with versioned prefix)', async () => {
    const id = '0190f5f6-0000-7000-8000-000000000001';
    const res = await t.http.post(`/api/v1/probe/echo/${id}?flag=a`).send({ name: 'x', count: 2 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id, flag: 'a', body: { name: 'x', count: 2 } });
  });

  it('invalid input → 400 INVALID_INPUT with issue paths', async () => {
    const res = await t.http.post('/api/v1/probe/echo/not-a-uuid').send({ name: 'x' });
    expectProblem(res, 400, 'INVALID_INPUT');
    expect(res.body.issues).toEqual([{ path: 'params.id', message: expect.any(String) }]);

    const body = await t.http
      .post('/api/v1/probe/echo/0190f5f6-0000-7000-8000-000000000001')
      .send({ name: '', extra: 1 });
    expectProblem(body, 400, 'INVALID_INPUT');
    expect(body.body.issues.map((i: { path: string }) => i.path).sort()).toEqual([
      'body',
      'body.name',
    ]);
  });

  it('malformed JSON → 400 INVALID_JSON; too large body → 413', async () => {
    const id = '0190f5f6-0000-7000-8000-000000000001';
    const malformed = await t.http
      .post(`/api/v1/probe/echo/${id}`)
      .set('content-type', 'application/json')
      .send('{"name":');
    expectProblem(malformed, 400, 'INVALID_JSON');
    const big = await t.http.post(`/api/v1/probe/echo/${id}`).send({ name: 'x'.repeat(2000) });
    expectProblem(big, 413, 'PAYLOAD_TOO_LARGE');
  });

  it('domain errors map to their HTTP status and code', async () => {
    expectProblem(await t.http.get('/api/v1/probe/error/study'), 409, 'UNDO_NOT_LATEST');
    const filter = await t.http.get('/api/v1/probe/error/filter');
    expectProblem(filter, 400, 'INVALID_FILTER');
    expect(filter.body.issues).toEqual([
      { path: 'where.field', message: 'unknown field for card' },
    ]);
    expectProblem(await t.http.get('/api/v1/probe/error/cursor'), 400, 'INVALID_CURSOR');
    expectProblem(await t.http.get('/api/v1/probe/error/unique'), 409, 'CONFLICT');
    expectProblem(await t.http.get('/api/v1/probe/error/cycle'), 409, 'FOLDER_CYCLE');
  });

  it('unexpected errors → 500 without leaking internals', async () => {
    const res = await t.http.get('/api/v1/probe/error/other');
    expectProblem(res, 500, 'INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });

  it('does not expose x-powered-by', async () => {
    const res = await t.http.get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe.skipIf(!e2eAvailable)('health when a dependency is down', () => {
  it('returns 503 with the failing check', async () => {
    const down = await createTestApp({ env: { REDIS_URL: 'redis://127.0.0.1:1' } });
    try {
      const res = await down.http.get('/api/health');
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ status: 'error', checks: { database: 'ok', redis: 'error' } });
    } finally {
      await down.close();
    }
  });
});

describe.skipIf(!e2eAvailable)('OpenAPI', () => {
  it('documents routes from @Endpoint and reports undocumented ones', () => {
    const { document, undocumented } = buildOpenApi(t.app, { title: 'test', version: '0' });
    const paths = document['paths'] as Record<string, Record<string, unknown>>;
    expect(Object.keys(paths)).toEqual(
      expect.arrayContaining([
        '/api/health',
        '/api/v1/probe/echo/{id}',
        '/api/v1/probe/error/{kind}',
      ]),
    );
    expect(undocumented).toEqual(['GET /api/v1/probe/undocumented']);
    const echo = paths['/api/v1/probe/echo/{id}']?.['post'] as Record<string, unknown>;
    expect(echo['parameters']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'id', in: 'path', required: true }),
        expect.objectContaining({ name: 'flag', in: 'query', required: false }),
      ]),
    );
    expect(echo['requestBody']).toBeDefined();
  });
});
