import { resolveDay, type FilterIR } from '@memora/filters';
import {
  applyAnswer,
  orderQueue,
  type CardState,
  type Rating,
  type ReviewMode,
  type Scheduler,
  type SchedulingCard,
  type SchedulingState,
} from '@memora/scheduling';
import { createFsrsScheduler } from '@memora/scheduling/fsrs';
import { sql, type RawBuilder, type SqlBool, type Transaction } from 'kysely';
import { z } from 'zod';
import type { Database } from '../db/database.js';
import type { DB } from '../db/schema.js';
import { compileNode, createCompileState, type FilterContext } from '../filters/compile.js';
import { loadStudyContext, type StudyContext } from './study-context.js';
import { StudyError } from './study-errors.js';

// Moduł nauki: kolejka (liczniki, paczka kart, cram), odpowiedź, cofnięcie, podgląd.
// Zasady (specyfikacja pkt 7):
// - serwer jest źródłem prawdy harmonogramu (FSRS za interfejsem Scheduler);
// - limity dzienne są globalne (filtr zawęża kolejkę, ale ich nie omija), liczone z review_logs
//   (affects_schedule, w oknie dnia logicznego, z pominięciem unieważnionych);
// - answerCard: jedna transakcja, blokada karty (FOR UPDATE), idempotencja po logId z klienta;
// - undoReview: tylko najnowsza aktywna odpowiedź karty; przywraca migawkę "przed" i odłożenie rodzeństwa.

export type QueueKind = 'learning' | 'review' | 'new';

export interface StudyCard {
  readonly id: string;
  readonly noteId: string;
  readonly ord: number;
  readonly state: CardState;
  readonly due: Date;
  readonly queue: QueueKind;
  readonly template: string;
  readonly fields: unknown;
  readonly sourceResourceId: string | null;
  readonly sourceAnchor: unknown;
  readonly sourceReveal: string;
}

export interface StudyCounts {
  readonly learning: number;
  readonly review: number;
  readonly new: number;
  readonly doneToday: { readonly new: number; readonly review: number };
  readonly limits: { readonly newPerDay: number; readonly reviewsPerDay: number };
}

export interface CardView extends SchedulingState {
  readonly id: string;
  readonly suspended: boolean;
  readonly buriedUntil: Date | null;
}

export interface AnswerResult {
  readonly logId: string;
  /** true: odpowiedź o tym logId była już zapisana (ponowienie); nic nie zmieniono. */
  readonly duplicate: boolean;
  readonly stale: boolean;
  readonly affectsSchedule: boolean;
  readonly card: CardView;
}

export type CramOrder = 'random' | 'due' | 'lapses';

export interface NativeReviewLog {
  readonly id: string;
  readonly cardId: string;
  readonly rating: number;
  readonly reviewedAt: string;
  readonly receivedAt: string;
  readonly durationMs: number | null;
  readonly mode: 'scheduled' | 'cram';
  readonly affectsSchedule: boolean;
  readonly stateBefore: string;
  readonly dueBefore: string;
  readonly stabilityBefore: number;
  readonly difficultyBefore: number;
  readonly scheduledDaysBefore: number;
  readonly learningStepsBefore: number;
  readonly repsBefore: number;
  readonly lapsesBefore: number;
  readonly lastReviewBefore: string | null;
  readonly buriedSiblings: readonly string[];
  readonly buriedUntilSet: string | null;
}

export interface StudyServiceOptions {
  /** Fuzz FSRS na serwerze (domyślnie włączony). Testy wyłączają go dla determinizmu. */
  readonly enableFuzz?: boolean;
}

export const DEFAULT_BATCH_SIZE = 30;
export const MAX_BATCH_SIZE = 200;

export const answerInputSchema = z.strictObject({
  userId: z.uuid(),
  cardId: z.uuid(),
  /** UUIDv7 nadawany przez klienta przed wysłaniem (idempotencja ponowień). */
  logId: z.uuidv7(),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  reviewedAt: z.date(),
  durationMs: z.int().min(0).max(86_400_000).optional(),
  mode: z.enum(['scheduled', 'cram']).default('scheduled'),
});
export type AnswerInput = z.input<typeof answerInputSchema>;

const CARD_COLUMNS = [
  'c.id',
  'c.note_id',
  'c.ord',
  'c.state',
  'c.due',
  'c.stability',
  'c.difficulty',
  'c.scheduled_days',
  'c.learning_steps',
  'c.reps',
  'c.lapses',
  'c.last_review_at',
  'c.suspended_at',
  'c.buried_until',
] as const;

interface CardRow {
  id: string;
  note_id: string;
  ord: number;
  state: string;
  due: Date;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  last_review_at: Date | null;
  suspended_at: Date | null;
  buried_until: Date | null;
}

const toScheduling = (row: CardRow): SchedulingCard => ({
  id: row.id,
  state: row.state as CardState,
  due: row.due,
  stability: row.stability,
  difficulty: row.difficulty,
  scheduledDays: row.scheduled_days,
  learningSteps: row.learning_steps,
  reps: row.reps,
  lapses: row.lapses,
  lastReviewAt: row.last_review_at,
});

const toView = (row: CardRow): CardView => ({
  ...toScheduling(row),
  suspended: row.suspended_at !== null,
  buriedUntil: row.buried_until,
});

const CARD_SCOPE = { kind: 'card', c: 'c', n: 'n' } as const;

function isUniqueViolation(err: unknown, constraint: string): boolean {
  const e = err as { code?: string; constraint?: string };
  return e.code === '23505' && e.constraint === constraint;
}

export class StudyService {
  private readonly schedulers = new Map<string, Promise<Scheduler>>();
  private readonly enableFuzz: boolean;

  constructor(
    private readonly db: Database,
    options: StudyServiceOptions = {},
  ) {
    this.enableFuzz = options.enableFuzz ?? true;
  }

  // -------------------------------------------------------------------------
  // Kolejka
  // -------------------------------------------------------------------------

  async getStudyCounts(
    userId: string,
    now: Date,
    filter: FilterIR | null = null,
  ): Promise<StudyCounts> {
    const ctx = await loadStudyContext(this.db, userId);
    const day = resolveDay(ctx, now);
    const done = await this.doneToday(ctx, day);
    const remainingNew = Math.max(0, ctx.newPerDay - done.new);
    const remainingReview = Math.max(0, ctx.reviewsPerDay - done.review);
    const learnAheadUntil = new Date(now.getTime() + ctx.preferences.learnAheadMinutes * 60_000);

    const count = async (where: RawBuilder<SqlBool>, cap: number | null): Promise<number> => {
      let inner = this.queueBase(ctx, now, filter)
        .where(where)
        .select(sql<number>`1`.as('one'));
      if (cap !== null) inner = inner.limit(cap);
      const row = await this.db
        .selectFrom(inner.as('q'))
        .select(sql<number>`count(*)::int`.as('n'))
        .executeTakeFirstOrThrow();
      return row.n;
    };

    const [learning, review, fresh] = await Promise.all([
      count(
        sql<SqlBool>`c.state IN ('learning', 'relearning') AND c.due <= ${learnAheadUntil}::timestamptz`,
        null,
      ),
      remainingReview > 0
        ? count(
            sql<SqlBool>`c.state = 'review' AND c.due < ${day.end}::timestamptz`,
            remainingReview,
          )
        : 0,
      remainingNew > 0 ? count(sql<SqlBool>`c.state = 'new'`, remainingNew) : 0,
    ]);

    return {
      learning,
      review,
      new: fresh,
      doneToday: done,
      limits: { newPerDay: ctx.newPerDay, reviewsPerDay: ctx.reviewsPerDay },
    };
  }

  async getStudyBatch(
    userId: string,
    now: Date,
    options: { limit?: number; filter?: FilterIR | null } = {},
  ): Promise<StudyCard[]> {
    const limit = batchLimit(options.limit);
    const filter = options.filter ?? null;
    const ctx = await loadStudyContext(this.db, userId);
    const day = resolveDay(ctx, now);
    const done = await this.doneToday(ctx, day);
    const remainingNew = Math.max(0, ctx.newPerDay - done.new);
    const remainingReview = Math.max(0, ctx.reviewsPerDay - done.review);
    const learnAheadUntil = new Date(now.getTime() + ctx.preferences.learnAheadMinutes * 60_000);

    const learning = await this.selectStudyCards(ctx, now, filter, 'learning', limit, (q) =>
      q
        .where(
          sql<SqlBool>`c.state IN ('learning', 'relearning') AND c.due <= ${learnAheadUntil}::timestamptz`,
        )
        .orderBy('c.due', 'asc')
        .orderBy('c.id', 'asc'),
    );
    const review =
      remainingReview > 0
        ? await this.selectStudyCards(
            ctx,
            now,
            filter,
            'review',
            Math.min(limit, remainingReview),
            (q) =>
              q
                .where(sql<SqlBool>`c.state = 'review' AND c.due < ${day.end}::timestamptz`)
                .orderBy('c.due', 'asc')
                .orderBy('c.id', 'asc'),
          )
        : [];
    const fresh =
      remainingNew > 0
        ? await this.selectStudyCards(ctx, now, filter, 'new', Math.min(limit, remainingNew), (q) =>
            // UUIDv7 notatki ≈ kolejność dodania; potem numer karty w notatce.
            q.where('c.state', '=', 'new').orderBy('c.note_id', 'asc').orderBy('c.ord', 'asc'),
          )
        : [];

    return orderQueue({ learning, review, fresh }, ctx.preferences.newCardOrder, limit);
  }

  /** Sesja dodatkowa: ignoruje terminy i limity; odpowiedzi w trybie cram nie zmieniają harmonogramu. */
  async getCramBatch(
    userId: string,
    filter: FilterIR,
    options: { order?: CramOrder; limit?: number } = {},
  ): Promise<StudyCard[]> {
    if (filter.target !== 'card')
      throw new StudyError('INVALID_INPUT', 'cram filter must target cards');
    const limit = batchLimit(options.limit);
    const ctx = await loadStudyContext(this.db, userId);
    const now = new Date();
    const fctx: FilterContext = { ...ctx, now };
    const where = filter.where
      ? compileNode(filter.where, 'card', CARD_SCOPE, createCompileState(fctx), fctx)
      : sql<SqlBool>`TRUE`;
    let q = this.liveCards(ctx.userId)
      .where('c.suspended_at', 'is', null)
      .where(where)
      .select(STUDY_COLUMNS);
    switch (options.order ?? 'random') {
      case 'random':
        q = q.orderBy(sql`random()`);
        break;
      case 'due':
        q = q.orderBy('c.due', 'asc').orderBy('c.id', 'asc');
        break;
      case 'lapses':
        q = q.orderBy('c.lapses', 'desc').orderBy('c.due', 'asc').orderBy('c.id', 'asc');
        break;
    }
    const rows = await q.limit(limit).execute();
    return rows.map((r) =>
      toStudyCard(r, r.state === 'new' ? 'new' : r.state === 'review' ? 'review' : 'learning'),
    );
  }

  // -------------------------------------------------------------------------
  // Odpowiedź, cofnięcie, podgląd
  // -------------------------------------------------------------------------

  async answerCard(input: AnswerInput, now: Date = new Date()): Promise<AnswerResult> {
    const parsed = answerInputSchema.safeParse(input);
    if (!parsed.success)
      throw new StudyError('INVALID_INPUT', parsed.error.issues[0]?.message ?? 'invalid input');
    const a = parsed.data;
    const ctx = await loadStudyContext(this.db, a.userId);
    const scheduler = await this.schedulerFor(ctx);

    try {
      return await this.db.transaction().execute(async (trx) => {
        // 1. Blokada karty: serializuje równoległe odpowiedzi na tę samą kartę.
        const card = (await trx
          .selectFrom('cards as c')
          .innerJoin('notes as n', (j) =>
            j.onRef('n.user_id', '=', 'c.user_id').onRef('n.id', '=', 'c.note_id'),
          )
          .select(CARD_COLUMNS)
          .where('c.user_id', '=', a.userId)
          .where('c.id', '=', a.cardId)
          .where('c.deleted_at', 'is', null)
          .where('n.deleted_at', 'is', null)
          .forUpdate(['c'])
          .executeTakeFirst()) as CardRow | undefined;
        if (!card) throw new StudyError('CARD_NOT_FOUND');

        // 2. Idempotencja: sprawdzane PO blokadzie, więc ponowienie czekające na blokadę widzi zapisany log.
        const existing = await trx
          .selectFrom('review_logs')
          .select(['card_id', 'affects_schedule'])
          .where('user_id', '=', a.userId)
          .where('id', '=', a.logId)
          .executeTakeFirst();
        if (existing) {
          if (existing.card_id !== a.cardId)
            throw new StudyError('INVALID_INPUT', 'logId already used for another card');
          return {
            logId: a.logId,
            duplicate: true,
            stale: false,
            affectsSchedule: existing.affects_schedule,
            card: toView(card),
          };
        }

        // 3. Decyzja (czysta funkcja).
        const clamped = a.reviewedAt.getTime() > now.getTime() ? now : a.reviewedAt;
        const outcome = applyAnswer({
          card: toScheduling(card),
          rating: a.rating as Rating,
          reviewedAt: a.reviewedAt,
          now,
          mode: a.mode as ReviewMode,
          scheduler,
          dayEnd: resolveDay(ctx, clamped).end,
          burySiblings: ctx.preferences.burySiblings,
        });

        // 4. Odłożenie rodzeństwa (nowe i powtórki, niezawieszone, jeszcze nie odłożone dłużej).
        let buried: string[] = [];
        if (outcome.buryUntil) {
          const until = outcome.buryUntil;
          buried = (
            await trx
              .updateTable('cards')
              .set({ buried_until: until })
              .where('user_id', '=', a.userId)
              .where('note_id', '=', card.note_id)
              .where('id', '!=', card.id)
              .where('deleted_at', 'is', null)
              .where('suspended_at', 'is', null)
              .where('state', 'in', ['new', 'review'])
              .where((eb) =>
                eb.or([eb('buried_until', 'is', null), eb('buried_until', '<', until)]),
              )
              .returning('id')
              .execute()
          ).map((r) => r.id);
        }

        // 5. Log z pełną migawką stanu "przed". received_at = clock_timestamp(): kolejność zapisu po blokadzie.
        await trx
          .insertInto('review_logs')
          .values({
            user_id: a.userId,
            id: a.logId,
            card_id: card.id,
            rating: a.rating,
            reviewed_at: outcome.reviewedAt,
            received_at: sql<Date>`clock_timestamp()`,
            duration_ms: a.durationMs ?? null,
            mode: a.mode,
            affects_schedule: outcome.affectsSchedule,
            state_before: card.state,
            due_before: card.due,
            stability_before: card.stability,
            difficulty_before: card.difficulty,
            scheduled_days_before: card.scheduled_days,
            learning_steps_before: card.learning_steps,
            reps_before: card.reps,
            lapses_before: card.lapses,
            last_review_before: card.last_review_at,
            buried_siblings: buried,
            buried_until_set: buried.length > 0 ? outcome.buryUntil : null,
          })
          .execute();

        // 6. Nowy harmonogram.
        let after = card;
        if (outcome.next) {
          const n = outcome.next;
          after = (await trx
            .updateTable('cards')
            .set({
              state: n.state,
              due: n.due,
              stability: n.stability,
              difficulty: n.difficulty,
              scheduled_days: n.scheduledDays,
              learning_steps: n.learningSteps,
              reps: n.reps,
              lapses: n.lapses,
              last_review_at: n.lastReviewAt,
            })
            .where('user_id', '=', a.userId)
            .where('id', '=', card.id)
            .returning(CARD_COLUMNS.map((col) => col.replace('c.', '') as RawCardColumn))
            .executeTakeFirstOrThrow()) as CardRow;
        }

        return {
          logId: a.logId,
          duplicate: false,
          stale: outcome.stale,
          affectsSchedule: outcome.affectsSchedule,
          card: toView(after),
        };
      });
    } catch (err) {
      // Wyścig na tym samym logId, którego blokada karty nie rozstrzygnęła (inna karta albo
      // log zapisany między odczytem a wstawieniem): ta sama karta = ponowienie, inna = błąd.
      if (isUniqueViolation(err, 'review_logs_pkey')) {
        const log = await this.db
          .selectFrom('review_logs')
          .select(['card_id', 'affects_schedule'])
          .where('user_id', '=', a.userId)
          .where('id', '=', a.logId)
          .executeTakeFirst();
        if (log?.card_id === a.cardId) {
          const current = (await this.liveCards(a.userId)
            .select(CARD_COLUMNS)
            .where('c.id', '=', a.cardId)
            .executeTakeFirst()) as CardRow | undefined;
          if (current) {
            return {
              logId: a.logId,
              duplicate: true,
              stale: false,
              affectsSchedule: log.affects_schedule,
              card: toView(current),
            };
          }
        }
        throw new StudyError('INVALID_INPUT', 'logId already used for another card');
      }
      throw err;
    }
  }

  async undoReview(userId: string, logId: string): Promise<CardView> {
    if (!z.uuid().safeParse(logId).success || !z.uuid().safeParse(userId).success) {
      throw new StudyError('INVALID_INPUT');
    }
    await loadStudyContext(this.db, userId); // USER_NOT_FOUND

    return this.db.transaction().execute(async (trx) => {
      const log = await trx
        .selectFrom('review_logs')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', logId)
        .executeTakeFirst();
      if (!log) throw new StudyError('LOG_NOT_FOUND');

      const card = (await trx
        .selectFrom('cards as c')
        .select(CARD_COLUMNS)
        .where('c.user_id', '=', userId)
        .where('c.id', '=', log.card_id)
        .forUpdate()
        .executeTakeFirst()) as CardRow | undefined;
      if (!card) throw new StudyError('CARD_NOT_FOUND');

      const voided = await trx
        .selectFrom('review_voids')
        .select('log_id')
        .where('user_id', '=', userId)
        .where('log_id', '=', logId)
        .executeTakeFirst();
      if (voided) throw new StudyError('ALREADY_UNDONE');

      // "Najnowsza" = ostatnio zapisana (received_at z clock_timestamp() po blokadzie karty).
      const latest = await trx
        .selectFrom('review_logs as l')
        .select('l.id')
        .where('l.user_id', '=', userId)
        .where('l.card_id', '=', log.card_id)
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom('review_voids as v')
                .select('v.log_id')
                .whereRef('v.user_id', '=', 'l.user_id')
                .whereRef('v.log_id', '=', 'l.id'),
            ),
          ),
        )
        .orderBy('l.received_at', 'desc')
        .orderBy('l.id', 'desc')
        .limit(1)
        .executeTakeFirst();
      if (latest?.id !== logId) throw new StudyError('UNDO_NOT_LATEST');

      let after = card;
      if (log.affects_schedule) {
        after = (await trx
          .updateTable('cards')
          .set({
            state: log.state_before,
            due: log.due_before,
            stability: log.stability_before,
            difficulty: log.difficulty_before,
            scheduled_days: log.scheduled_days_before,
            learning_steps: log.learning_steps_before,
            reps: log.reps_before,
            lapses: log.lapses_before,
            last_review_at: log.last_review_before,
          })
          .where('user_id', '=', userId)
          .where('id', '=', log.card_id)
          .returning(CARD_COLUMNS.map((col) => col.replace('c.', '') as RawCardColumn))
          .executeTakeFirstOrThrow()) as CardRow;
      }

      // Cofnij odłożenie rodzeństwa, ale tylko tam, gdzie nadal obowiązuje to ustawione przez ten log.
      if (log.buried_siblings.length > 0 && log.buried_until_set) {
        await trx
          .updateTable('cards')
          .set({ buried_until: null })
          .where('user_id', '=', userId)
          .where('id', 'in', log.buried_siblings)
          .where('buried_until', '=', log.buried_until_set)
          .execute();
      }

      await trx.insertInto('review_voids').values({ user_id: userId, log_id: logId }).execute();
      return toView(after);
    });
  }

  /** Stan karty po każdej z 4 ocen (etykiety przycisków). Nic nie zapisuje. */
  async previewCard(
    userId: string,
    cardId: string,
    now: Date = new Date(),
  ): Promise<Record<Rating, Pick<SchedulingState, 'state' | 'due' | 'scheduledDays'>>> {
    if (!z.uuid().safeParse(cardId).success) throw new StudyError('INVALID_INPUT');
    const ctx = await loadStudyContext(this.db, userId);
    const card = (await this.liveCards(userId)
      .select(CARD_COLUMNS)
      .where('c.id', '=', cardId)
      .executeTakeFirst()) as CardRow | undefined;
    if (!card) throw new StudyError('CARD_NOT_FOUND');
    const preview = (await this.schedulerFor(ctx)).preview(toScheduling(card), now);
    const pick = (s: SchedulingState) => ({
      state: s.state,
      due: s.due,
      scheduledDays: s.scheduledDays,
    });
    return { 1: pick(preview[1]), 2: pick(preview[2]), 3: pick(preview[3]), 4: pick(preview[4]) };
  }

  // -------------------------------------------------------------------------
  // Import natywny (historia powtórek)
  // -------------------------------------------------------------------------

  /** Odtwarza logi powtórek (bez unieważnionych – eksport ich nie zawiera); pomija istniejące id. */
  async insertNativeLogs(
    trx: Transaction<DB>,
    userId: string,
    logs: readonly NativeReviewLog[],
  ): Promise<number> {
    if (logs.length === 0) return 0;
    const existing = new Set<string>();
    for (let i = 0; i < logs.length; i += 1000) {
      const ids = logs.slice(i, i + 1000).map((l) => l.id);
      for (const r of await trx
        .selectFrom('review_logs')
        .select('id')
        .where('user_id', '=', userId)
        .where('id', 'in', ids)
        .execute())
        existing.add(r.id);
    }
    const rows = logs.filter((l) => !existing.has(l.id));
    for (let i = 0; i < rows.length; i += 2000) {
      await trx
        .insertInto('review_logs')
        .values(
          rows.slice(i, i + 2000).map((l) => ({
            user_id: userId,
            id: l.id,
            card_id: l.cardId,
            rating: l.rating,
            reviewed_at: l.reviewedAt,
            received_at: l.receivedAt,
            duration_ms: l.durationMs,
            mode: l.mode,
            affects_schedule: l.affectsSchedule,
            state_before: l.stateBefore,
            due_before: l.dueBefore,
            stability_before: l.stabilityBefore,
            difficulty_before: l.difficultyBefore,
            scheduled_days_before: l.scheduledDaysBefore,
            learning_steps_before: l.learningStepsBefore,
            reps_before: l.repsBefore,
            lapses_before: l.lapsesBefore,
            last_review_before: l.lastReviewBefore,
            buried_siblings: [...l.buriedSiblings],
            buried_until_set: l.buriedSiblings.length > 0 ? l.buriedUntilSet : null,
          })),
        )
        .execute();
    }
    return rows.length;
  }

  // -------------------------------------------------------------------------
  // Pomocnicze
  // -------------------------------------------------------------------------

  private schedulerFor(ctx: StudyContext): Promise<Scheduler> {
    const key = `${ctx.retention}|${ctx.fsrsParams?.join(',') ?? ''}|${this.enableFuzz}`;
    let scheduler = this.schedulers.get(key);
    if (!scheduler) {
      scheduler = createFsrsScheduler({
        retention: ctx.retention,
        params: ctx.fsrsParams,
        enableFuzz: this.enableFuzz,
      });
      this.schedulers.set(key, scheduler);
    }
    return scheduler;
  }

  /** Odpowiedzi "zrobione dziś" (affects_schedule, okno dnia logicznego, bez unieważnionych). */
  private async doneToday(
    ctx: StudyContext,
    day: { start: Date; end: Date },
  ): Promise<{ new: number; review: number }> {
    const row = await this.db
      .selectFrom('review_logs as l')
      .select([
        sql<number>`count(*) FILTER (WHERE l.state_before = 'new')::int`.as('new'),
        sql<number>`count(*) FILTER (WHERE l.state_before = 'review')::int`.as('review'),
      ])
      .where('l.user_id', '=', ctx.userId)
      .where('l.affects_schedule', '=', true)
      .where('l.reviewed_at', '>=', day.start)
      .where('l.reviewed_at', '<', day.end)
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom('review_voids as v')
              .select('v.log_id')
              .whereRef('v.user_id', '=', 'l.user_id')
              .whereRef('v.log_id', '=', 'l.id'),
          ),
        ),
      )
      .executeTakeFirstOrThrow();
    return { new: row.new, review: row.review };
  }

  private liveCards(userId: string) {
    return this.db
      .selectFrom('cards as c')
      .innerJoin('notes as n', (j) =>
        j.onRef('n.user_id', '=', 'c.user_id').onRef('n.id', '=', 'c.note_id'),
      )
      .where('c.user_id', '=', userId)
      .where('c.deleted_at', 'is', null)
      .where('n.deleted_at', 'is', null);
  }

  /** Karty do nauki: żywe, niezawieszone, nieodłożone, opcjonalnie zawężone filtrem kart. */
  private queueBase(ctx: StudyContext, now: Date, filter: FilterIR | null) {
    if (filter && filter.target !== 'card')
      throw new StudyError('INVALID_INPUT', 'study filter must target cards');
    const fctx: FilterContext = { ...ctx, now };
    const where =
      filter?.where != null
        ? compileNode(filter.where, 'card', CARD_SCOPE, createCompileState(fctx), fctx)
        : sql<SqlBool>`TRUE`;
    return this.liveCards(ctx.userId)
      .where('c.suspended_at', 'is', null)
      .where((eb) => eb.or([eb('c.buried_until', 'is', null), eb('c.buried_until', '<=', now)]))
      .where(where);
  }

  private async selectStudyCards(
    ctx: StudyContext,
    now: Date,
    filter: FilterIR | null,
    queue: QueueKind,
    limit: number,
    refine: (q: ReturnType<StudyService['queueBase']>) => ReturnType<StudyService['queueBase']>,
  ): Promise<StudyCard[]> {
    const rows = await refine(this.queueBase(ctx, now, filter))
      .select(STUDY_COLUMNS)
      .limit(limit)
      .execute();
    return rows.map((r) => toStudyCard(r, queue));
  }
}

type RawCardColumn =
  | 'id'
  | 'note_id'
  | 'ord'
  | 'state'
  | 'due'
  | 'stability'
  | 'difficulty'
  | 'scheduled_days'
  | 'learning_steps'
  | 'reps'
  | 'lapses'
  | 'last_review_at'
  | 'suspended_at'
  | 'buried_until';

const STUDY_COLUMNS = [
  'c.id',
  'c.note_id',
  'c.ord',
  'c.state',
  'c.due',
  'n.template',
  'n.fields',
  'n.source_resource_id',
  'n.source_anchor',
  'n.source_reveal',
] as const;

interface StudyRow {
  id: string;
  note_id: string;
  ord: number;
  state: string;
  due: Date;
  template: string;
  fields: unknown;
  source_resource_id: string | null;
  source_anchor: unknown;
  source_reveal: string;
}

function toStudyCard(r: StudyRow, queue: QueueKind): StudyCard {
  return {
    id: r.id,
    noteId: r.note_id,
    ord: r.ord,
    state: r.state as CardState,
    due: r.due,
    queue,
    template: r.template,
    fields: r.fields,
    sourceResourceId: r.source_resource_id,
    sourceAnchor: r.source_anchor,
    sourceReveal: r.source_reveal,
  };
}

function batchLimit(limit: number | undefined): number {
  const value = limit ?? DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(value) || value < 1 || value > MAX_BATCH_SIZE) {
    throw new StudyError(
      'INVALID_INPUT',
      `limit must be an integer between 1 and ${MAX_BATCH_SIZE}`,
    );
  }
  return value;
}
