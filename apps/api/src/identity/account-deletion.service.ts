import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Job } from 'bullmq';
import { DelayedError } from 'bullmq';
import { sql } from 'kysely';
import type { Database } from '../db/database.js';
import { ApiError } from '../http/problem.js';
import { DATABASE, SYSTEM_DATABASE } from '../infra/infra.module.js';
import { JobsService, type UserJobData } from '../jobs/jobs.module.js';
import { StorageService } from '../storage/storage.service.js';
import { AUTH, type Auth } from './auth.js';

// Usunięcie konta (RODO, D-91). Kolejność chroni przed pozostałościami i przed skasowaniem plików
// istniejącego konta:
// 1. hasło sprawdzone (świeże potwierdzenie tożsamości, nie tylko sesja);
// 2. zadanie sprzątania trafia do kolejki PRZED usunięciem danych (trwałe: przeżyje awarię API);
// 3. jedna transakcja: tokeny weryfikacji (powiązane mailem albo id) i wiersz users – reszta
//    znika kaskadą po user_id (sesje, konta auth, wszystkie dane domenowe, zadania import/eksport);
// 4. worker: czeka, aż wiersza users nie ma (nigdy nie sprząta istniejącego konta) i aż skończą
//    się aktywne zadania użytkownika, potem usuwa jego zadania z kolejek, pliki z S3 (prefiks
//    user_id) i klucze Redisa (limity, blokady). Każdy krok jest powtarzalny (retry bez szkody).

/** Tylko identyfikator i czas: zadanie nie przechowuje danych osobowych (np. maila). */
interface AccountJobData extends UserJobData {
  readonly requestedAt: string;
}

/** Jak długo sprzątanie czeka na zniknięcie konta, zanim uzna, że usunięcie się nie udało. */
const USER_GONE_TIMEOUT_MS = 10 * 60_000;
const RETRY_MS = 2_000;

@Injectable()
export class AccountDeletionService implements OnModuleInit {
  private readonly logger = new Logger('AccountDeletion');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    // Tokeny weryfikacji (bez user_id, poza RLS) i wiersz users: rola właściciela (D-96).
    @Inject(SYSTEM_DATABASE) private readonly system: Database,
    @Inject(AUTH) private readonly auth: Auth,
    private readonly jobs: JobsService,
    private readonly storage: StorageService,
  ) {}

  onModuleInit(): void {
    this.jobs.register<AccountJobData>('account', (data, job) => this.cleanup(data, job));
  }

  /** Usuwa konto po potwierdzeniu hasłem; dane znikają od razu, pliki i kolejki w workerze. */
  async deleteAccount(userId: string, password: string): Promise<void> {
    const user = await this.db
      .selectFrom('users')
      .select(['email'])
      .where('id', '=', userId)
      .executeTakeFirst();
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'account not found');
    const credential = await this.db
      .selectFrom('auth_accounts')
      .select(['password'])
      .where('user_id', '=', userId)
      .where('provider_id', '=', 'credential')
      .executeTakeFirst();
    const ctx = await this.auth.$context;
    const valid =
      !!credential?.password &&
      (await ctx.password.verify({ hash: credential.password, password }));
    if (!valid)
      throw new ApiError(403, 'INVALID_PASSWORD', 'password does not match', [
        { path: 'body.password', message: 'password does not match' },
      ]);

    await this.jobs.enqueue<AccountJobData>(
      'account',
      `delete-${userId}`,
      { userId, requestedAt: new Date().toISOString() },
      { removeOnComplete: true },
    );
    await this.system.transaction().execute(async (trx) => {
      await trx
        .deleteFrom('auth_verifications')
        .where((eb) => eb.or([eb('value', '=', userId), eb('identifier', '=', user.email)]))
        .execute();
      await trx.deleteFrom('users').where('id', '=', userId).execute();
    });
    this.logger.log({ userId }, 'Account deleted; cleanup queued');
  }

  private async cleanup(data: AccountJobData, job: Job<AccountJobData>): Promise<void> {
    const exists = await this.db
      .selectFrom('users')
      .select(sql<number>`1`.as('one'))
      .where('id', '=', data.userId)
      .executeTakeFirst();
    if (exists) {
      // Transakcja usuwająca jeszcze trwa albo się nie udała: czekamy; po limicie czasu kończymy
      // bez sprzątania (konto istnieje, więc jego pliki są potrzebne).
      if (Date.now() - Date.parse(data.requestedAt) > USER_GONE_TIMEOUT_MS) {
        this.logger.warn({ userId: data.userId }, 'Account still exists; cleanup skipped');
        return;
      }
      await job.moveToDelayed(Date.now() + RETRY_MS, job.token);
      throw new DelayedError();
    }
    const { active } = await this.jobs.purgeUserJobs(data.userId, job.id);
    if (active > 0) {
      // Zadanie użytkownika jeszcze działa (np. eksport zapisuje plik): sprzątamy po nim.
      await job.moveToDelayed(Date.now() + RETRY_MS, job.token);
      throw new DelayedError();
    }
    const files = await this.storage.removePrefix(this.storage.userPrefix(data.userId));
    const keys = await this.jobs.deleteUserKeys(data.userId);
    this.logger.log({ userId: data.userId, files, keys }, 'Account cleanup finished');
  }
}
