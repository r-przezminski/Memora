import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { ENV, type Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import type { DB } from '../db/schema.js';
import { ApiError } from '../http/problem.js';
import { DATABASE } from '../infra/infra.module.js';

// Limity liczby rekordów na użytkownika (D-45, D-60). Liczenie jest ograniczone (LIMIT quota + 1),
// więc koszt nie rośnie ponad limit. Sprawdzenie odbywa się przed wstawieniem, bez blokady:
// równoległe żądania mogą przekroczyć limit o kilka rekordów (akceptowalne dla ochrony przed
// nadużyciem; to nie jest limit rozliczeniowy).

export type QuotaKind = 'resources' | 'notes' | 'folders' | 'tags' | 'savedFilters';

/** Tabele ze stałej mapy (niezmiennik 6: żadnych nazw z danych użytkownika). */
const TABLES: Record<QuotaKind, 'resources' | 'notes' | 'folders' | 'tags' | 'saved_filters'> = {
  resources: 'resources',
  notes: 'notes',
  folders: 'folders',
  tags: 'tags',
  savedFilters: 'saved_filters',
};

@Injectable()
export class QuotaService {
  private readonly limits: Record<QuotaKind, number>;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) env: Env,
  ) {
    this.limits = {
      resources: env.QUOTA_RESOURCES,
      notes: env.QUOTA_NOTES,
      folders: env.QUOTA_FOLDERS,
      tags: env.QUOTA_TAGS,
      savedFilters: env.QUOTA_SAVED_FILTERS,
    };
  }

  /** 422 QUOTA_EXCEEDED, jeśli użytkownik ma już `limit` żywych rekordów danego rodzaju. */
  async assertCanCreate(
    userId: string,
    kind: QuotaKind,
    db: Database | Transaction<DB> = this.db,
  ): Promise<void> {
    const limit = this.limits[kind];
    const table = TABLES[kind];
    const row = await db
      .selectFrom(
        db
          .selectFrom(table)
          .select(sql<number>`1`.as('one'))
          .where('user_id', '=', userId)
          .where('deleted_at', 'is', null)
          .limit(limit)
          .as('q'),
      )
      .select(sql<number>`count(*)::int`.as('n'))
      .executeTakeFirstOrThrow();
    if (row.n >= limit) {
      throw new ApiError(422, 'QUOTA_EXCEEDED', `You can have at most ${limit} ${kind}`, [
        { path: 'body', message: `limit of ${limit} ${kind} reached` },
      ]);
    }
  }
}

@Global()
@Module({ providers: [QuotaService], exports: [QuotaService] })
export class QuotaModule {}
