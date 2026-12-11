import 'reflect-metadata';
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule, type AppModuleOptions } from './app.module.js';
import type { Env } from './config/env.js';
import { ProblemFilter } from './http/problem.filter.js';
import { API_PREFIX, DEFAULT_VERSION } from './http/openapi.js';
import { requestIdMiddleware } from './http/request-id.js';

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
  app.use(requestIdMiddleware);
  app.useBodyParser('json', { limit: env.BODY_LIMIT });
  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: DEFAULT_VERSION });
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });
  app.useGlobalFilters(new ProblemFilter());
  return app;
}
