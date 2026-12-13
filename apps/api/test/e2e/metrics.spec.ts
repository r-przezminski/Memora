import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RetentionService } from '../../src/maintenance/retention.service.js';
import { Metrics } from '../../src/metrics/metrics.js';
import { ORIGIN, PASSWORD, registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 7e (D-95): metryki Prometheus na osobnym porcie. Etykiety to szablony tras (bez
// identyfikatorów i tokenów), liczniki filtrów, limitów, zadań kolejek i retencji.

let t: TestApp;
let scrape: () => Promise<string>;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({ env: { METRICS_PORT: '0', RATE_LIMIT_ACCOUNT: '2' } });
  const port = t.app.get(Metrics).address()?.port;
  scrape = async () => (await fetch(`http://127.0.0.1:${port}/metrics`)).text();
});

afterAll(async () => {
  await t?.close();
});

/** Wartość serii o podanych etykietach (dokładne dopasowanie wszystkich etykiet). */
const value = (text: string, name: string, labels: Record<string, string>): number | null => {
  for (const line of text.split('\n')) {
    const m = /^([a-z_]+)\{(.*)\} (\S+)$/.exec(line);
    if (!m || m[1] !== name) continue;
    const got = Object.fromEntries(
      [...(m[2] ?? '').matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]]),
    );
    if (
      JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(labels).sort())
    )
      return Number(m[3]);
  }
  return null;
};

describe.skipIf(!e2eAvailable)('metrics (D-95)', () => {
  it('HTTP metrics use route templates, never ids or tokens', async () => {
    const { agent, email } = await registeredUser(t);
    const note = await agent
      .post('/api/v1/notes')
      .send({ template: 'basic', fields: { front: 'a', back: 'b' } });
    expect((await agent.get(`/api/v1/notes/${note.body.id}`)).status).toBe(200);
    expect((await agent.get('/api/v1/nope/123')).status).toBe(404);
    await t
      .agent()
      .get('/api/auth/reset-password/SECRETTOKEN0123456789?callbackURL=%2Fauth%2Freset');
    // Limit na konto (2) zużyły rejestracja i logowanie: kolejne trzy próby odrzucone.
    for (let i = 0; i < 3; i++)
      await t
        .agent()
        .post('/api/auth/sign-in/email')
        .set('origin', ORIGIN)
        .send({ email, password: `${PASSWORD}-x` });

    const text = await scrape();
    expect(
      value(text, 'memora_http_requests_total', {
        method: 'GET',
        route: '/api/v1/notes/:id',
        status: '200',
      }),
    ).toBe(1);
    expect(
      value(text, 'memora_http_requests_total', {
        method: 'GET',
        route: 'unmatched',
        status: '404',
      }),
    ).toBeGreaterThanOrEqual(1);
    expect(
      value(text, 'memora_http_requests_total', {
        method: 'GET',
        route: '/api/auth/reset-password/{token}',
        status: '302',
      }),
    ).toBe(1);
    expect(value(text, 'memora_rate_limited_total', { bucket: 'account' })).toBe(3);
    expect(
      value(text, 'memora_http_requests_total', {
        method: 'POST',
        route: '/api/auth/sign-in/email',
        status: '429',
      }),
    ).toBe(3);
    expect(text).toMatch(
      /^memora_http_request_duration_seconds_bucket\{.*route="\/api\/v1\/notes"/m,
    );
    expect(text).toMatch(/^memora_process_cpu_seconds_total /m);
    // Żadnych identyfikatorów, tokenów ani adresów w etykietach.
    const labels = [...text.matchAll(/^[a-z_]+\{(.*)\} \S+$/gm)].map((m) => m[1]).join(' ');
    expect(labels).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(labels).not.toContain('SECRETTOKEN');
    expect(labels).not.toContain('@');
  });

  it('filter query timings, queue jobs, job results and retention', async () => {
    const { agent } = await registeredUser(t);
    await agent.post('/api/v1/cards/query').send({ limit: 5, withCount: true });
    await agent.post('/api/v1/resources/query').send({ limit: 5 });
    const exp = await agent.post('/api/v1/exports').send({ format: 'native_json' });
    for (let i = 0; i < 100; i++) {
      if ((await agent.get(`/api/v1/exports/${exp.body.id}`)).body.status === 'done') break;
      await sleep(100);
    }
    await t.app.get(RetentionService).run();

    const text = await scrape();
    const count = (name: string, labels: Record<string, string>) =>
      value(text, `${name}_count`, labels);
    expect(count('memora_filter_query_duration_seconds', { target: 'card', kind: 'list' })).toBe(1);
    expect(count('memora_filter_query_duration_seconds', { target: 'card', kind: 'count' })).toBe(
      1,
    );
    expect(
      count('memora_filter_query_duration_seconds', { target: 'resource', kind: 'list' }),
    ).toBe(1);
    expect(value(text, 'memora_jobs_total', { queue: 'export', result: 'completed' })).toBe(1);
    expect(count('memora_job_duration_seconds', { queue: 'export' })).toBe(1);
    expect(value(text, 'memora_queue_jobs', { queue: 'export', state: 'waiting' })).toBe(0);
    expect(
      value(text, 'memora_queue_jobs', { queue: 'maintenance', state: 'delayed' }),
    ).not.toBeNull();
    expect(value(text, 'memora_dependency_up', { dependency: 'database' })).toBe(1);
    expect(value(text, 'memora_dependency_up', { dependency: 'redis' })).toBe(1);
    const last = Number(/^memora_retention_last_success_timestamp_seconds (\S+)$/m.exec(text)?.[1]);
    expect(Math.abs(last - Date.now() / 1000)).toBeLessThan(60);
  });

  it('metrics are not reachable through the public API, only GET /metrics on the internal port', async () => {
    expect((await t.http.get('/api/metrics')).status).toBe(404);
    expect((await t.http.get('/metrics')).status).toBe(404);
    const port = t.app.get(Metrics).address()?.port;
    expect(t.app.get(Metrics).address()?.address).toBe('127.0.0.1');
    expect((await fetch(`http://127.0.0.1:${port}/metrics`, { method: 'POST' })).status).toBe(404);
    expect((await fetch(`http://127.0.0.1:${port}/other`)).status).toBe(404);
  });
});
