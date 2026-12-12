import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { NOTE_TEMPLATES } from '@memora/notes';
import { z } from 'zod';
import { clientId, idParams, iso, timestamps } from '../common/api.js';
import { Endpoint, ValidBody, ValidParams } from '../http/endpoint.js';
import { CurrentUser, type UserContext } from '../identity/session.guard.js';
import { NotesService, type NoteWithCards } from './notes.service.js';

// Notatki (/api/v1/notes): tworzenie generuje karty; edycja pól synchronizuje karty z zachowaniem
// stanu FSRS. Listy kart z filtrem: POST /cards/query (etap 1d).

const fields = z.record(z.string(), z.string()).meta({
  description:
    'basic/basic_reverse: {front, back}; cloze: {text, extra?} with {{cN::answer::hint?}}',
});
const anchor = z
  .record(z.string(), z.unknown())
  .refine((v) => JSON.stringify(v).length <= 2000, { message: 'anchor is too large' })
  .meta({
    description:
      'Position in the source; the kind depends on the resource type: diagram {"type":"node","id":"A"}, PDF file {"type":"page","page":3}, video {"type":"time","seconds":42}, document {"type":"heading","slug":"intro"}; links and other files take no anchor',
  });
const tagIds = z.array(z.uuid()).max(100);

const createNote = z.strictObject({
  id: clientId,
  template: z.enum(NOTE_TEMPLATES),
  fields,
  folderId: z.uuid().nullable().optional(),
  tagIds: tagIds.optional(),
  sourceResourceId: z.uuid().nullable().optional(),
  sourceAnchor: anchor.nullable().optional(),
  sourceReveal: z.enum(['after_answer', 'always']).optional(),
});
const updateNote = z
  .strictObject({
    fields: fields.optional(),
    folderId: z.uuid().nullable().optional(),
    tagIds: tagIds.optional(),
    sourceResourceId: z.uuid().nullable().optional(),
    sourceAnchor: anchor.nullable().optional(),
    sourceReveal: z.enum(['after_answer', 'always']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'at least one field is required (template cannot change)',
  });

const cardSummary = z
  .object({
    id: z.uuid(),
    ord: z.int(),
    state: z.enum(['new', 'learning', 'review', 'relearning']),
    due: z.iso.datetime(),
    suspended: z.boolean(),
    buriedUntil: z.iso.datetime().nullable(),
  })
  .meta({ id: 'CardSummary' });
const noteSchema = z
  .object({
    id: z.uuid(),
    template: z.enum(NOTE_TEMPLATES),
    fields: z.record(z.string(), z.string()),
    folderId: z.uuid().nullable(),
    tagIds: z.array(z.uuid()),
    sourceResourceId: z.uuid().nullable(),
    sourceAnchor: z.record(z.string(), z.unknown()).nullable(),
    sourceReveal: z.enum(['after_answer', 'always']),
    cards: z.array(cardSummary),
    ...timestamps,
  })
  .meta({ id: 'Note' });

const noteDto = (n: NoteWithCards) => ({
  id: n.id,
  template: n.template as (typeof NOTE_TEMPLATES)[number],
  fields: n.fields as Record<string, string>,
  folderId: n.folder_id,
  tagIds: n.tagIds,
  sourceResourceId: n.source_resource_id,
  sourceAnchor: (n.source_anchor as Record<string, unknown> | null) ?? null,
  sourceReveal: n.source_reveal as 'after_answer' | 'always',
  cards: n.cards.map((c) => ({
    id: c.id,
    ord: c.ord,
    state: c.state as 'new' | 'learning' | 'review' | 'relearning',
    due: iso(c.due),
    suspended: c.suspended_at !== null,
    buriedUntil: c.buried_until ? iso(c.buried_until) : null,
  })),
  createdAt: iso(n.created_at),
  updatedAt: iso(n.updated_at),
});

@Controller('notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Post()
  @HttpCode(201)
  @Endpoint({
    summary: 'Create a note and its cards',
    tags: ['Notes'],
    body: createNote,
    response: noteSchema,
    status: 201,
    errors: [409, 422],
  })
  async create(@CurrentUser() user: UserContext, @ValidBody() body: z.infer<typeof createNote>) {
    return noteDto(await this.notes.create(user.userId, body));
  }

  @Get(':id')
  @Endpoint({
    summary: 'Get a note with tags and cards',
    tags: ['Notes'],
    params: idParams,
    response: noteSchema,
    errors: [404],
  })
  async get(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    return noteDto(await this.notes.get(user.userId, id));
  }

  @Patch(':id')
  @Endpoint({
    summary: 'Update a note; changing fields adds/removes cards without losing review state',
    tags: ['Notes'],
    params: idParams,
    body: updateNote,
    response: noteSchema,
    errors: [404, 422],
  })
  async update(
    @CurrentUser() user: UserContext,
    @ValidParams() { id }: { id: string },
    @ValidBody() body: z.infer<typeof updateNote>,
  ) {
    return noteDto(await this.notes.update(user.userId, id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  @Endpoint({
    summary: 'Delete a note and its cards (soft)',
    tags: ['Notes'],
    params: idParams,
    response: null,
    status: 204,
    errors: [404],
  })
  async remove(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    await this.notes.remove(user.userId, id);
  }
}
