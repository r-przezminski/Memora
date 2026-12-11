import { readStudyPreferences, type StudyPreferences } from '@memora/scheduling';
import type { Database } from '../db/database.js';
import { StudyError } from './study-errors.js';

// Kontekst nauki użytkownika: strefa i dzień logiczny, limity dzienne, parametry FSRS, preferencje.

export interface StudyContext {
  readonly userId: string;
  readonly timezone: string;
  readonly dayStartHour: number;
  readonly newPerDay: number;
  readonly reviewsPerDay: number;
  readonly retention: number;
  readonly fsrsParams: readonly number[] | null;
  readonly preferences: StudyPreferences;
}

function readFsrsParams(value: unknown): readonly number[] | null {
  return Array.isArray(value) &&
    value.length > 0 &&
    value.every((x) => typeof x === 'number' && Number.isFinite(x))
    ? (value as number[])
    : null;
}

export async function loadStudyContext(db: Database, userId: string): Promise<StudyContext> {
  const row = await db
    .selectFrom('users as u')
    .innerJoin('user_settings as s', 's.user_id', 'u.id')
    .select([
      'u.id',
      'u.timezone',
      'u.day_start_hour',
      's.new_per_day',
      's.reviews_per_day',
      's.desired_retention',
      's.fsrs_params',
      's.preferences',
    ])
    .where('u.id', '=', userId)
    .executeTakeFirst();
  if (!row) throw new StudyError('USER_NOT_FOUND');
  return {
    userId: row.id,
    timezone: row.timezone,
    dayStartHour: row.day_start_hour,
    newPerDay: row.new_per_day,
    reviewsPerDay: row.reviews_per_day,
    retention: row.desired_retention,
    fsrsParams: readFsrsParams(row.fsrs_params),
    preferences: readStudyPreferences(row.preferences),
  };
}
