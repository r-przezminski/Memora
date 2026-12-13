import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ENV, type Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import { SYSTEM_DATABASE } from '../infra/infra.module.js';
import { MAILER, type Mailer } from '../mail/mailer.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { AUTH, createAuth } from './auth.js';
import { MeController } from './me.controller.js';
import { SessionGuard } from './session.guard.js';
import { SettingsService } from './settings.service.js';

// Moduł identity: Better Auth (trasy /api/auth/* montowane w createApp), globalny guard sesji,
// profil i ustawienia użytkownika, usunięcie konta (RODO, D-91).

@Module({
  providers: [
    {
      provide: AUTH,
      // Better Auth szuka kont i sesji przed poznaniem użytkownika: rola właściciela (D-96).
      inject: [ENV, SYSTEM_DATABASE, MAILER],
      useFactory: (env: Env, db: Database, mailer: Mailer) => createAuth(env, db, mailer),
    },
    { provide: APP_GUARD, useClass: SessionGuard },
    SettingsService,
    AccountDeletionService,
  ],
  controllers: [MeController],
  exports: [AUTH, SettingsService],
})
export class IdentityModule {}
