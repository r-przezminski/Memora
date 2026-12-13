import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import { ENV, type Env } from '../config/env.js';

// Metryki Prometheus (D-95). Własny rejestr na instancję aplikacji (testy uruchamiają kilka
// aplikacji w jednym procesie). Endpoint na osobnym, wewnętrznym porcie (METRICS_PORT, domyślnie
// wyłączony, adres METRICS_HOST = 127.0.0.1): nigdy pod publicznym /api, bez sesji i bez CORS.
// Etykiety o ograniczonej liczności: szablon trasy (nie identyfikatory), nazwa kolejki, koszyk.

/** Przedziały czasu (s) dla żądań i zapytań: od 5 ms do 10 s. */
const LATENCY_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

@Injectable()
export class Metrics implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Metrics');
  readonly registry = new Registry();
  private server: Server | null = null;

  readonly httpRequests = new Counter({
    name: 'memora_http_requests_total',
    help: 'HTTP requests by method, route template and status',
    labelNames: ['method', 'route', 'status'] as const,
    registers: [this.registry],
  });
  readonly httpDuration = new Histogram({
    name: 'memora_http_request_duration_seconds',
    help: 'HTTP request duration by method and route template',
    labelNames: ['method', 'route'] as const,
    buckets: LATENCY_BUCKETS,
    registers: [this.registry],
  });
  readonly filterDuration = new Histogram({
    name: 'memora_filter_query_duration_seconds',
    help: 'Filter queries (list page or capped count) by target',
    labelNames: ['target', 'kind'] as const,
    buckets: LATENCY_BUCKETS,
    registers: [this.registry],
  });
  readonly rateLimited = new Counter({
    name: 'memora_rate_limited_total',
    help: 'Requests rejected by the rate limiter, by bucket',
    labelNames: ['bucket'] as const,
    registers: [this.registry],
  });
  readonly jobs = new Counter({
    name: 'memora_jobs_total',
    help: 'Queue jobs handled by this worker, by queue and result (completed, failed, delayed)',
    labelNames: ['queue', 'result'] as const,
    registers: [this.registry],
  });
  readonly jobDuration = new Histogram({
    name: 'memora_job_duration_seconds',
    help: 'Queue job duration (completed or failed attempts), by queue',
    labelNames: ['queue'] as const,
    buckets: [0.05, 0.25, 1, 5, 15, 60, 300, 900],
    registers: [this.registry],
  });
  readonly retentionDeleted = new Counter({
    name: 'memora_retention_deleted_total',
    help: 'Rows and objects removed by retention, by kind',
    labelNames: ['kind'] as const,
    registers: [this.registry],
  });

  constructor(@Inject(ENV) private readonly env: Env) {
    collectDefaultMetrics({ register: this.registry, prefix: 'memora_' });
  }

  /** Mierzy czas operacji w histogramie (także gdy rzuci). */
  async time<T>(
    histogram: Histogram<string>,
    labels: Record<string, string>,
    fn: () => Promise<T>,
  ): Promise<T> {
    const end = histogram.startTimer(labels);
    try {
      return await fn();
    } finally {
      end();
    }
  }

  /** Adres endpointu metryk (testy; null, gdy wyłączony). */
  address(): AddressInfo | null {
    const a = this.server?.address();
    return a && typeof a === 'object' ? a : null;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.env.METRICS_PORT === undefined) return;
    this.server = createServer((req, res) => {
      if (req.method !== 'GET' || req.url !== '/metrics') {
        res.writeHead(404).end();
        return;
      }
      this.registry
        .metrics()
        .then((body) => res.writeHead(200, { 'content-type': this.registry.contentType }).end(body))
        .catch((err: unknown) => {
          this.logger.error({ err }, 'Metrics collection failed');
          res.writeHead(500).end();
        });
    });
    await new Promise<void>((resolve) =>
      this.server?.listen(this.env.METRICS_PORT, this.env.METRICS_HOST, resolve),
    );
    const a = this.address();
    this.logger.log(`Metrics on http://${a?.address}:${a?.port}/metrics`);
  }

  async onApplicationShutdown(): Promise<void> {
    await new Promise<void>((resolve) =>
      this.server ? this.server.close(() => resolve()) : resolve(),
    );
  }
}

/**
 * Szablon trasy do etykiety: Express zna go po dopasowaniu (`baseUrl` + `route.path`), trasy
 * auth obsługuje middleware przed routerem (ustawia `res.locals.metricsRoute`), reszta to
 * `unmatched` (np. 404) – żadnych surowych ścieżek z identyfikatorami w etykietach.
 */
export function routeTemplate(req: Request, res: Response): string {
  const local = (res.locals as { metricsRoute?: unknown }).metricsRoute;
  if (typeof local === 'string') return local;
  const route = (req as Request & { route?: { path?: unknown } }).route;
  if (typeof route?.path !== 'string') return 'unmatched';
  const template = `${req.baseUrl}${route.path}`;
  // Trasa zbiorcza „nie znaleziono” (Nest: `/api*path`) to brak dopasowania, nie szablon.
  return template.includes('*') ? 'unmatched' : template;
}

export function httpMetricsMiddleware(metrics: Metrics) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const end = process.hrtime.bigint();
    res.on('finish', () => {
      const route = routeTemplate(req, res);
      const seconds = Number(process.hrtime.bigint() - end) / 1e9;
      metrics.httpRequests.inc({ method: req.method, route, status: String(res.statusCode) });
      metrics.httpDuration.observe({ method: req.method, route }, seconds);
    });
    next();
  };
}

@Global()
@Module({ providers: [Metrics], exports: [Metrics] })
export class MetricsModule {}
