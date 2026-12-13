import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env.js';
import { Metrics } from '../../src/metrics/metrics.js';

// D-95: reguły alertów (ops/prometheus/alerts.yml) używają wyłącznie metryk, które kod naprawdę
// wystawia, a każda reguła ma czas trwania albo okno, ważność i opis.

const file = readFileSync(
  resolve(import.meta.dirname, '../../../../ops/prometheus/alerts.yml'),
  'utf8',
);

/** Metryki rejestrowane poza klasą Metrics (gauge zbierane przy odczycie) i spoza aplikacji. */
const REGISTERED_ELSEWHERE = [
  'memora_queue_jobs', // JobsService (workery)
  'memora_dependency_up', // HealthController
  'memora_retention_last_success_timestamp_seconds', // RetentionService (workery)
  'memora_backup_last_success_timestamp_seconds', // scripts/backup/backup.sh (node_exporter)
];

describe('alert rules', () => {
  it('reference only metrics the code exposes', async () => {
    const env = loadEnv({
      DATABASE_URL: 'postgres://u:p@localhost:5432/db',
      REDIS_URL: 'redis://localhost:6379',
      AUTH_SECRET: 'unit-test-secret-0123456789abcdef-0123',
      S3_ACCESS_KEY: 'k',
      S3_SECRET_KEY: 's',
    });
    const metrics = new Metrics(env);
    const known = new Set([
      ...(await metrics.registry.getMetricsAsJSON()).map((m) => m.name),
      ...REGISTERED_ELSEWHERE,
    ]);
    const used = new Set(
      [...file.matchAll(/\bmemora_[a-z0-9_]+/g)].map((m) =>
        m[0].replace(/_(bucket|count|sum)$/, ''),
      ),
    );
    expect(used.size).toBeGreaterThan(5);
    expect([...used].filter((name) => !known.has(name))).toEqual([]);
  });

  it('every rule has an expression, a window or duration, a severity and a summary', () => {
    const rules = file.split(/\n\s+- alert: /).slice(1);
    expect(rules.length).toBeGreaterThanOrEqual(10);
    for (const rule of rules) {
      const name = rule.split('\n')[0];
      expect(rule, name).toMatch(/\n\s+expr: /);
      expect(rule, name).toMatch(/\n\s+for: \d+m|\[\d+m\]/);
      expect(rule, name).toMatch(/\n\s+severity: (critical|warning)\n/);
      expect(rule, name).toMatch(/\n\s+summary: \S/);
    }
  });
});
