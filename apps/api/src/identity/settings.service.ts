import { Inject, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { Database } from '../db/database.js';
import type { DB } from '../db/schema.js';
import { DATABASE } from '../infra/infra.module.js';

// Ustawienia użytkownika jako publiczne API modułu identity (dla importu natywnego).

export interface NativeSettings {
  readonly timezone: string;
  readonly dayStartHour: number;
  readonly newPerDay: number;
  readonly reviewsPerDay: number;
  readonly desiredRetention: number;
  readonly fsrsParams: readonly number[] | null;
  readonly preferences: Record<string, unknown>;
}

@Injectable()
export class SettingsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Odtwarza strefę, początek dnia i ustawienia nauki (walidacja: CHECK-i i trigger strefy w bazie). */
  async restore(trx: Transaction<DB>, userId: string, s: NativeSettings): Promise<void> {
    await trx
      .updateTable('users')
      .set({ timezone: s.timezone, day_start_hour: s.dayStartHour })
      .where('id', '=', userId)
      .execute();
    await trx
      .updateTable('user_settings')
      .set({
        new_per_day: s.newPerDay,
        reviews_per_day: s.reviewsPerDay,
        desired_retention: s.desiredRetention,
        fsrs_params: s.fsrsParams ? JSON.stringify(s.fsrsParams) : null,
        preferences: JSON.stringify(s.preferences),
      })
      .where('user_id', '=', userId)
      .execute();
  }

  async read(userId: string): Promise<NativeSettings> {
    const row = await this.db
      .selectFrom('users as u')
      .innerJoin('user_settings as s', 's.user_id', 'u.id')
      .select([
        'u.timezone',
        'u.day_start_hour',
        's.new_per_day',
        's.reviews_per_day',
        's.desired_retention',
        's.fsrs_params',
        's.preferences',
      ])
      .where('u.id', '=', userId)
      .executeTakeFirstOrThrow();
    return {
      timezone: row.timezone,
      dayStartHour: row.day_start_hour,
      newPerDay: row.new_per_day,
      reviewsPerDay: row.reviews_per_day,
      desiredRetention: row.desired_retention,
      fsrsParams: Array.isArray(row.fsrs_params) ? (row.fsrs_params as number[]) : null,
      preferences: (row.preferences ?? {}) as Record<string, unknown>,
    };
  }
}
