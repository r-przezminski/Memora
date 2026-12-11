import { type DynamicModule, Global, Module, type Type } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { ENV, type Env } from './config/env.js';
import { HealthController } from './health/health.controller.js';
import { ensureRequestId } from './http/request-id.js';
import { InfraModule } from './infra/infra.module.js';

// Moduł główny. Moduły domenowe (identity, library, organization, cards, scheduling, filters…)
// dochodzą w kolejnych etapach fazy 1 i komunikują się przez publiczne serwisy.

@Global()
@Module({})
class ConfigModule {
  static forRoot(env: Env): DynamicModule {
    return { module: ConfigModule, providers: [{ provide: ENV, useValue: env }], exports: [ENV] };
  }
}

export interface AppModuleOptions {
  /** Dodatkowe kontrolery (tylko testy, np. sondy błędów). */
  readonly extraControllers?: readonly Type[];
}

@Module({})
export class AppModule {
  static forRoot(env: Env, options: AppModuleOptions = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(env),
        DiscoveryModule,
        InfraModule,
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            // Ten sam identyfikator, który nadał requestIdMiddleware (przed parserem body).
            genReqId: ensureRequestId,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'res.headers["set-cookie"]',
              ],
              censor: '[redacted]',
            },
            ...(env.LOG_PRETTY
              ? { transport: { target: 'pino-pretty', options: { singleLine: true } } }
              : {}),
          },
        }),
      ],
      controllers: [HealthController, ...(options.extraControllers ?? [])],
    };
  }
}
