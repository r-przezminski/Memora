import { Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import { DATABASE } from '../infra/infra.module.js';
import { StudyController } from './study.controller.js';
import { StudyService } from './study.service.js';

// Moduł scheduling: kolejka nauki, odpowiedzi, cofanie, podgląd (StudyService z fazy 0).
@Module({
  providers: [
    {
      provide: StudyService,
      inject: [DATABASE, ENV],
      useFactory: (db: Database, env: Env) => new StudyService(db, { enableFuzz: env.FSRS_FUZZ }),
    },
  ],
  controllers: [StudyController],
  exports: [StudyService],
})
export class SchedulingModule {}
