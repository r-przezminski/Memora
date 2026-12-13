import { Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import { iso } from '../common/api.js';
import type { Database } from '../db/database.js';
import { Endpoint, ValidBody } from '../http/endpoint.js';
import { CurrentUser, type UserContext } from '../identity/session.guard.js';
import { DATABASE } from '../infra/infra.module.js';
import { Metrics } from '../metrics/metrics.js';
import { OrganizationService } from '../organization/organization.service.js';
import type { FilterContext } from './compile.js';
import { filterSource, resolveFilter } from './filter-input.js';
import {
  countByFilter,
  DEFAULT_COUNT_CAP,
  DEFAULT_PAGE_SIZE,
  listCards,
  listResources,
  MAX_PAGE_SIZE,
  type CardListItem,
  type ResourceListItem,
} from './query.js';

// Listy z filtrem (pkt 5): POST /cards/query i /resources/query. POST, bo filtr to drzewo JSON.
// Paginacja keyset (kursor z odpowiedzi), opcjonalny licznik z limitem (capped = „1000+”).

const queryBody = z.strictObject({
  ...filterSource,
  cursor: z.string().max(2000).optional(),
  limit: z.int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  withCount: z.boolean().default(false),
});
type QueryBody = z.infer<typeof queryBody>;

const countSchema = z
  .object({
    count: z.int(),
    capped: z.boolean().meta({
      description: `true = more than ${DEFAULT_COUNT_CAP} (show "${DEFAULT_COUNT_CAP}+")`,
    }),
  })
  .meta({ id: 'CappedCount' });

const cardItem = z
  .object({
    id: z.uuid(),
    noteId: z.uuid(),
    ord: z.int(),
    state: z.enum(['new', 'learning', 'review', 'relearning']),
    due: z.iso.datetime(),
    stability: z.number(),
    difficulty: z.number(),
    reps: z.int(),
    lapses: z.int(),
    lastReviewAt: z.iso.datetime().nullable(),
    suspended: z.boolean(),
    buriedUntil: z.iso.datetime().nullable(),
    template: z.enum(['basic', 'basic_reverse', 'cloze']),
    fields: z.record(z.string(), z.string()),
    folderId: z.uuid().nullable(),
    sourceResourceId: z.uuid().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'CardListItem' });
const cardPage = z
  .object({
    items: z.array(cardItem),
    nextCursor: z.string().nullable(),
    count: countSchema.optional(),
  })
  .meta({ id: 'CardPage' });

const resourceItem = z
  .object({
    id: z.uuid(),
    type: z.enum(['document', 'file', 'link', 'video', 'diagram']),
    title: z.string(),
    description: z.string().nullable(),
    folderId: z.uuid().nullable(),
    url: z.string().nullable(),
    urlHost: z.string().nullable(),
    fileId: z.uuid().nullable(),
    processingStatus: z.enum(['none', 'pending', 'processing', 'done', 'failed']),
    mime: z.string().nullable(),
    sizeBytes: z.int().nullable(),
    embedProvider: z.enum(['youtube', 'vimeo']).nullable(),
    tagIds: z.array(z.uuid()),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'ResourceListItem' });
const resourcePage = z
  .object({
    items: z.array(resourceItem),
    nextCursor: z.string().nullable(),
    count: countSchema.optional(),
  })
  .meta({ id: 'ResourcePage' });

const cardDto = (c: CardListItem) => ({
  id: c.id,
  noteId: c.note_id,
  ord: c.ord,
  state: c.state as z.infer<typeof cardItem>['state'],
  due: iso(c.due),
  stability: c.stability,
  difficulty: c.difficulty,
  reps: c.reps,
  lapses: c.lapses,
  lastReviewAt: c.last_review_at ? iso(c.last_review_at) : null,
  suspended: c.suspended_at !== null,
  buriedUntil: c.buried_until ? iso(c.buried_until) : null,
  template: c.template as z.infer<typeof cardItem>['template'],
  fields: c.fields as Record<string, string>,
  folderId: c.folder_id,
  sourceResourceId: c.source_resource_id,
  createdAt: iso(c.created_at),
  updatedAt: iso(c.updated_at),
});

const resourceDto = (r: ResourceListItem) => ({
  id: r.id,
  type: r.type as z.infer<typeof resourceItem>['type'],
  title: r.title,
  description: r.description,
  folderId: r.folder_id,
  url: r.url,
  urlHost: r.url_host,
  fileId: r.file_id,
  processingStatus: r.processing_status as z.infer<typeof resourceItem>['processingStatus'],
  mime: r.mime,
  sizeBytes: r.size_bytes === null ? null : Number(r.size_bytes),
  embedProvider:
    r.embed_provider === 'youtube' || r.embed_provider === 'vimeo' ? r.embed_provider : null,
  tagIds: r.tag_ids,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

const contextOf = (user: UserContext): FilterContext => ({
  userId: user.userId,
  timezone: user.timezone,
  dayStartHour: user.dayStartHour,
  now: new Date(),
});

@Controller()
export class QueryController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly org: OrganizationService,
    private readonly metrics: Metrics,
  ) {}

  /** Strona listy i licznik równolegle, każde z pomiarem czasu (D-95). */
  private measured<T>(target: 'card' | 'resource', kind: 'list' | 'count', fn: () => Promise<T>) {
    return this.metrics.time(this.metrics.filterDuration, { target, kind }, fn);
  }

  @Post('cards/query')
  @HttpCode(200)
  @Endpoint({
    summary: 'List cards matching a filter (keyset pagination, optional capped count)',
    tags: ['Cards'],
    body: queryBody,
    response: cardPage,
    errors: [422],
  })
  async cards(@CurrentUser() user: UserContext, @ValidBody() body: QueryBody) {
    const filter = await resolveFilter(this.org, user.userId, body, 'card');
    const ctx = contextOf(user);
    const [page, count] = await Promise.all([
      this.measured('card', 'list', () =>
        listCards(this.db, ctx, filter, { limit: body.limit, cursor: body.cursor ?? null }),
      ),
      body.withCount
        ? this.measured('card', 'count', () => countByFilter(this.db, ctx, filter))
        : undefined,
    ]);
    return {
      items: page.items.map(cardDto),
      nextCursor: page.nextCursor,
      ...(count ? { count } : {}),
    };
  }

  @Post('resources/query')
  @HttpCode(200)
  @Endpoint({
    summary: 'List resources matching a filter (keyset pagination, optional capped count)',
    tags: ['Resources'],
    body: queryBody,
    response: resourcePage,
    errors: [422],
  })
  async resources(@CurrentUser() user: UserContext, @ValidBody() body: QueryBody) {
    const filter = await resolveFilter(this.org, user.userId, body, 'resource');
    const ctx = contextOf(user);
    const [page, count] = await Promise.all([
      this.measured('resource', 'list', () =>
        listResources(this.db, ctx, filter, { limit: body.limit, cursor: body.cursor ?? null }),
      ),
      body.withCount
        ? this.measured('resource', 'count', () => countByFilter(this.db, ctx, filter))
        : undefined,
    ]);
    return {
      items: page.items.map(resourceDto),
      nextCursor: page.nextCursor,
      ...(count ? { count } : {}),
    };
  }
}
