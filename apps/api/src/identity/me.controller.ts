import { Controller, Delete, Get, HttpCode, Inject, Patch } from '@nestjs/common';
import {
  DEFAULT_STUDY_PREFERENCES,
  readStudyPreferences,
  studyPreferencesSchema,
} from '@memora/scheduling';
import { sql } from 'kysely';
import { z } from 'zod';
import type { Database } from '../db/database.js';
import { Endpoint, ValidBody } from '../http/endpoint.js';
import { ApiError } from '../http/problem.js';
import { DATABASE } from '../infra/infra.module.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { CurrentUser, type UserContext } from './session.guard.js';

// Profil i ustawienia nauki zalogowanego użytkownika.

/** Czy strefa ma zmianę czasu (inne przesunięcie w styczniu i lipcu). */
function zoneOffset(timezone: string, at: Date): string {
  return (
    new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value ?? ''
  );
}
const observesDst = (tz: string): boolean =>
  zoneOffset(tz, new Date(Date.UTC(2026, 0, 15))) !==
  zoneOffset(tz, new Date(Date.UTC(2026, 6, 15)));

const ianaZone = z.string().refine(
  (tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return tz.includes('/') || tz === 'UTC';
    } catch {
      return false;
    }
  },
  { message: 'must be an IANA time zone, e.g. Europe/Warsaw' },
);

export const profileSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    emailVerified: z.boolean(),
    displayName: z.string().nullable(),
    timezone: z.string(),
    dayStartHour: z.int(),
  })
  .meta({ id: 'Profile' });

const profilePatch = z
  .strictObject({
    displayName: z.string().trim().min(1).max(200).optional(),
    timezone: ianaZone.optional(),
    dayStartHour: z.int().min(0).max(23).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field is required' });

export const settingsSchema = z
  .object({
    newPerDay: z.int(),
    reviewsPerDay: z.int(),
    desiredRetention: z.number(),
    study: studyPreferencesSchema,
  })
  .meta({ id: 'StudySettings' });

/** Usunięcie konta: hasło (świeże potwierdzenie) i stała fraza (świadoma decyzja w interfejsie). */
const accountDeletion = z.strictObject({
  password: z.string().min(1).max(128),
  confirm: z.literal('DELETE'),
});

const settingsPatch = z
  .strictObject({
    newPerDay: z.int().min(0).max(9999).optional(),
    reviewsPerDay: z.int().min(0).max(99999).optional(),
    desiredRetention: z.number().min(0.7).max(0.99).optional(),
    study: z
      .strictObject({
        learnAheadMinutes: z.int().min(0).max(120).optional(),
        burySiblings: z.boolean().optional(),
        newCardOrder: z.enum(['mix', 'after', 'before']).optional(),
      })
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field is required' });

type Profile = z.infer<typeof profileSchema>;
type Settings = z.infer<typeof settingsSchema>;

@Controller('me')
export class MeController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly deletion: AccountDeletionService,
  ) {}

  @Delete()
  @HttpCode(202)
  @Endpoint({
    summary:
      'Delete the account and all its data (GDPR); files and queued jobs are removed in the background',
    tags: ['Me'],
    body: accountDeletion,
    response: null,
    status: 202,
    errors: [400, 403],
  })
  async deleteAccount(
    @CurrentUser() user: UserContext,
    @ValidBody() body: z.infer<typeof accountDeletion>,
  ): Promise<void> {
    await this.deletion.deleteAccount(user.userId, body.password);
  }

  @Get()
  @Endpoint({ summary: 'Current user profile', tags: ['Me'], response: profileSchema })
  async profile(@CurrentUser() user: UserContext): Promise<Profile> {
    return this.loadProfile(user.userId);
  }

  @Patch()
  @Endpoint({
    summary: 'Update profile (display name, time zone, start of logical day)',
    tags: ['Me'],
    body: profilePatch,
    response: profileSchema,
    errors: [422],
  })
  async updateProfile(
    @CurrentUser() user: UserContext,
    @ValidBody() body: z.infer<typeof profilePatch>,
  ): Promise<Profile> {
    const timezone = body.timezone ?? user.timezone;
    const hour = body.dayStartHour ?? user.dayStartHour;
    // Specyfikacja (pkt 5): w strefach z DST godzina 2–3 trafia w nieistniejącą/podwójną godzinę.
    if ((hour === 2 || hour === 3) && observesDst(timezone)) {
      throw new ApiError(
        422,
        'DAY_START_UNSAFE',
        'In time zones with daylight saving time the day cannot start at 2:00 or 3:00',
        [
          {
            path: 'body.dayStartHour',
            message: 'choose an hour other than 2 or 3 in this time zone',
          },
        ],
      );
    }
    await this.db
      .updateTable('users')
      .set({
        ...(body.displayName !== undefined ? { display_name: body.displayName } : {}),
        ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
        ...(body.dayStartHour !== undefined ? { day_start_hour: body.dayStartHour } : {}),
      })
      .where('id', '=', user.userId)
      .execute();
    return this.loadProfile(user.userId);
  }

  @Get('settings')
  @Endpoint({
    summary: 'Study settings (daily limits, retention, session preferences)',
    tags: ['Me'],
    response: settingsSchema,
  })
  async settings(@CurrentUser() user: UserContext): Promise<Settings> {
    return this.loadSettings(user.userId);
  }

  @Patch('settings')
  @HttpCode(200)
  @Endpoint({
    summary: 'Update study settings',
    tags: ['Me'],
    body: settingsPatch,
    response: settingsSchema,
  })
  async updateSettings(
    @CurrentUser() user: UserContext,
    @ValidBody() body: z.infer<typeof settingsPatch>,
  ): Promise<Settings> {
    // Scalanie preferences.study w SQL (jsonb ||), żeby nie nadpisać innych kluczy preferences.
    const studyPatch = body.study ? JSON.stringify(body.study) : null;
    await this.db
      .updateTable('user_settings')
      .set({
        ...(body.newPerDay !== undefined ? { new_per_day: body.newPerDay } : {}),
        ...(body.reviewsPerDay !== undefined ? { reviews_per_day: body.reviewsPerDay } : {}),
        ...(body.desiredRetention !== undefined
          ? { desired_retention: body.desiredRetention }
          : {}),
        ...(studyPatch !== null
          ? {
              preferences: sql`jsonb_set(preferences, '{study}', coalesce(preferences -> 'study', '{}'::jsonb) || ${studyPatch}::jsonb)`,
            }
          : {}),
      })
      .where('user_id', '=', user.userId)
      .execute();
    return this.loadSettings(user.userId);
  }

  private async loadProfile(userId: string): Promise<Profile> {
    const u = await this.db
      .selectFrom('users')
      .select(['id', 'email', 'email_verified', 'display_name', 'timezone', 'day_start_hour'])
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    return {
      id: u.id,
      email: u.email,
      emailVerified: u.email_verified,
      displayName: u.display_name,
      timezone: u.timezone,
      dayStartHour: u.day_start_hour,
    };
  }

  private async loadSettings(userId: string): Promise<Settings> {
    const s = await this.db
      .selectFrom('user_settings')
      .select(['new_per_day', 'reviews_per_day', 'desired_retention', 'preferences'])
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow();
    return {
      newPerDay: s.new_per_day,
      reviewsPerDay: s.reviews_per_day,
      desiredRetention: s.desired_retention,
      study: { ...DEFAULT_STUDY_PREFERENCES, ...readStudyPreferences(s.preferences) },
    };
  }
}
