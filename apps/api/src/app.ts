import 'reflect-metadata';
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule, type AppModuleOptions } from './app.module.js';
import type { Env } from './config/env.js';
import { ProblemFilter } from './http/problem.filter.js';
import { API_PREFIX, DEFAULT_VERSION } from './http/openapi.js';
import { originCheckMiddleware } from './http/origin-check.js';
import { dbContextMiddleware } from './db/context.js';
import { requestIdMiddleware } from './http/request-id.js';
import { securityHeadersMiddleware } from './http/security-headers.js';
import { httpMetricsMiddleware, Metrics } from './metrics/metrics.js';
import { AUTH, type Auth } from './identity/auth.js';
import { authMiddleware } from './identity/auth-handler.js';
import { RateLimiter } from './ratelimit/rate-limiter.js';

// Fabryka aplikacji: wspólna dla main.ts, testów e2e i generatora openapi.json, żeby wszystkie
// widziały dokładnie tę samą konfigurację (prefiks, wersjonowanie, parsery, filtr błędów).

export async function createApp(
  env: Env,
  options: AppModuleOptions = {},
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env, options), {
    bufferLogs: true,
    // Parsery rejestrujemy sami: z limitem rozmiaru, a w etapie 1b handler auth musi dostać surowe body.
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(requestIdMiddleware);
  // Metryki HTTP (D-95): czas i status każdej odpowiedzi, etykieta = szablon trasy.
  app.use(httpMetricsMiddleware(app.get(Metrics)));
  // Nagłówki bezpieczeństwa na każdej odpowiedzi (także błędach, 404 i trasach auth).
  app.use(securityHeadersMiddleware(env));
  // CORS przed trasami auth: preflight do /api/auth/* też musi dostać nagłówki CORS.
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });
  // CSRF: obce Origin przy metodach zmieniających stan → 403 (także dla tras auth).
  app.use(originCheckMiddleware(env));
  // Trasy Better Auth przed parserem JSON: handler biblioteki czyta surowe ciało (D-38).
  app.use(authMiddleware(app.get<Auth>(AUTH), env, app.get(RateLimiter)));
  app.useBodyParser('json', { limit: env.BODY_LIMIT });
  // Kontekst RLS (D-96) dla tras Nesta: po parserze, żeby cały łańcuch handlera był w kontekście.
  app.use(dbContextMiddleware);
  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: DEFAULT_VERSION });
  app.useGlobalFilters(new ProblemFilter());
  return app;
}
