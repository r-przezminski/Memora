import { type DynamicModule, Global, Module, type Type } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { CardsModule } from './cards/cards.module.js';
import { QuotaModule } from './common/quota.js';
import { ENV, type Env } from './config/env.js';
import { FiltersModule } from './filters/filters.module.js';
import { HealthController } from './health/health.controller.js';
import { ensureRequestId } from './http/request-id.js';
import { IdentityModule } from './identity/identity.module.js';
import { ImportExportModule } from './import-export/import-export.module.js';
import { InfraModule } from './infra/infra.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { LibraryModule } from './library/library.module.js';
import { MailModule } from './mail/mailer.js';
import { OrganizationModule } from './organization/organization.module.js';
import { RateLimitModule } from './ratelimit/ratelimit.module.js';
import { SchedulingModule } from './scheduling/scheduling.module.js';
import { StorageModule } from './storage/storage.service.js';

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
  /** Dodatkowe providery (tylko testy, np. sondy kolejek). */
  readonly extraProviders?: readonly Type[];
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
        MailModule,
        RateLimitModule,
        QuotaModule,
        StorageModule,
        JobsModule,
        IdentityModule,
        OrganizationModule,
        LibraryModule,
        CardsModule,
        FiltersModule,
        SchedulingModule,
        ImportExportModule,
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            // Ten sam identyfikator, który nadał requestIdMiddleware (przed parserem body).
            genReqId: ensureRequestId,
            // userId ustawia SessionGuard; wpis „request completed” powstaje po nim.
            customProps: (req) => {
              const user = (req as { user?: { userId?: string } }).user;
              return user?.userId ? { userId: user.userId } : {};
            },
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
      providers: [...(options.extraProviders ?? [])],
    };
  }
}
