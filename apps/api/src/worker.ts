import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { loadEnv } from './config/env.js';

// Proces workera (D-64): ten sam kod co API, bez serwera HTTP; uruchamia procesory kolejek.
// Start: node dist/worker.js (RUN_WORKERS wymuszone na true).

async function bootstrap(): Promise<void> {
  const env = loadEnv({ ...process.env, RUN_WORKERS: 'true' });
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(env), {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  await app.init();
}

void bootstrap();
