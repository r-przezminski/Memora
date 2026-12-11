import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  cardOrdinals,
  validateNoteFields,
  type NoteFields,
  type NoteTemplate,
} from '@memora/notes';
import { sql, type Selectable, type Transaction } from 'kysely';
import { invalidReference, newId, notFound, stripControlChars } from '../common/api.js';
import { FolderContentRegistry } from '../common/folder-content.js';
import { QuotaService } from '../common/quota.js';
import type { Database } from '../db/database.js';
import type { Cards, DB, Notes } from '../db/schema.js';
import { ApiError } from '../http/problem.js';
import { DATABASE } from '../infra/infra.module.js';
import { LibraryService } from '../library/library.service.js';
import { OrganizationService } from '../organization/organization.service.js';

// Notatki i generowanie kart (pkt 4 specyfikacji, D-44). Karty wyznacza @memora/notes
// (cardOrdinals); edycja pól dodaje brakujące karty, miękko usuwa zbędne i przywraca wcześniej
// usunięte (z zachowanym stanem FSRS), nigdy nie kasuje historii. Szablon jest niezmienny.

export type NoteRow = Selectable<Notes>;
export type CardRow = Selectable<Cards>;

export interface NoteWithCards extends NoteRow {
  tagIds: string[];
  cards: CardRow[];
}

export interface NoteInput {
  id?: string | undefined;
  template: NoteTemplate;
  fields: Record<string, unknown>;
  folderId?: string | null | undefined;
  tagIds?: string[] | undefined;
  sourceResourceId?: string | null | undefined;
  sourceAnchor?: Record<string, unknown> | null | undefined;
  sourceReveal?: 'after_answer' | 'always' | undefined;
}

export type NotePatch = Partial<Omit<NoteInput, 'id' | 'template'>>;

/** Pola po walidacji szablonu i usunięciu znaków sterujących (D-43). */
function cleanFields(template: NoteTemplate, fields: Record<string, unknown>): NoteFields {
  const issues = validateNoteFields(template, fields);
  if (issues.length > 0) {
    throw new ApiError(
      400,
      'INVALID_INPUT',
      'Invalid note fields',
      issues.map((i) => ({ path: `body.${i.path}`, message: i.message })),
    );
  }
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, stripControlChars(String(v))]),
  ) as unknown as NoteFields;
}

@Injectable()
export class NotesService implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly org: OrganizationService,
    private readonly library: LibraryService,
    private readonly folderContent: FolderContentRegistry,
    private readonly quota: QuotaService,
  ) {}

  onModuleInit(): void {
    // Soft delete notatek przechodzi na karty triggerem (ten sam deleted_at).
    this.folderContent.register({
      name: 'notes',
      moveToRoot: async (trx, userId, folderIds) => {
        if (folderIds.length === 0) return;
        await trx
          .updateTable('notes')
          .set({ folder_id: null })
          .where('user_id', '=', userId)
          .where('folder_id', 'in', folderIds)
          .where('deleted_at', 'is', null)
          .execute();
      },
      softDelete: async (trx, userId, folderIds, at) => {
        if (folderIds.length === 0) return;
        await trx
          .updateTable('notes')
          .set({ deleted_at: at })
          .where('user_id', '=', userId)
          .where('folder_id', 'in', folderIds)
          .where('deleted_at', 'is', null)
          .execute();
      },
    });
  }

  async get(userId: string, id: string): Promise<NoteWithCards> {
    const note = await this.db
      .selectFrom('notes')
      .selectAll()
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!note) throw notFound('Note');
    const [tags, cards] = await Promise.all([
      this.db
        .selectFrom('note_tags')
        .select('tag_id')
        .where('user_id', '=', userId)
        .where('note_id', '=', id)
        .orderBy('tag_id')
        .execute(),
      this.db
        .selectFrom('cards')
        .selectAll()
        .where('user_id', '=', userId)
        .where('note_id', '=', id)
        .where('deleted_at', 'is', null)
        .orderBy('ord')
        .execute(),
    ]);
    return { ...note, tagIds: tags.map((t) => t.tag_id), cards };
  }

  async create(userId: string, input: NoteInput): Promise<NoteWithCards> {
    const fields = cleanFields(input.template, input.fields);
    await this.checkReferences(userId, input, null);
    await this.quota.assertCanCreate(userId, 'notes');
    const id = input.id ?? newId();
    await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('notes')
        .values({
          user_id: userId,
          id,
          template: input.template,
          fields: JSON.stringify(fields),
          folder_id: input.folderId ?? null,
          source_resource_id: input.sourceResourceId ?? null,
          source_anchor: input.sourceAnchor ? JSON.stringify(input.sourceAnchor) : null,
          source_reveal: input.sourceReveal ?? 'after_answer',
        })
        .execute();
      await this.syncCards(trx, userId, id, cardOrdinals(input.template, fields));
      await this.setTags(trx, userId, id, input.tagIds ?? []);
    });
    return this.get(userId, id);
  }

  async update(userId: string, id: string, patch: NotePatch): Promise<NoteWithCards> {
    await this.db.transaction().execute(async (trx) => {
      // Blokada notatki: równoległe edycje nie rozjadą zestawu kart.
      const current = await trx
        .selectFrom('notes')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .forUpdate()
        .executeTakeFirst();
      if (!current) throw notFound('Note');
      await this.checkReferences(userId, patch, current.source_resource_id, trx);

      const template = current.template as NoteTemplate;
      const fields = patch.fields !== undefined ? cleanFields(template, patch.fields) : undefined;
      const set = {
        ...(fields !== undefined ? { fields: JSON.stringify(fields) } : {}),
        ...(patch.folderId !== undefined ? { folder_id: patch.folderId } : {}),
        ...(patch.sourceResourceId !== undefined
          ? { source_resource_id: patch.sourceResourceId }
          : {}),
        ...(patch.sourceAnchor !== undefined
          ? { source_anchor: patch.sourceAnchor ? JSON.stringify(patch.sourceAnchor) : null }
          : {}),
        ...(patch.sourceReveal !== undefined ? { source_reveal: patch.sourceReveal } : {}),
        // Odpięcie źródła czyści też kotwicę (trigger robi to samo; tu jawnie, by CHECK nie zgłosił błędu).
        ...(patch.sourceResourceId === null ? { source_anchor: null } : {}),
      };
      if (Object.keys(set).length > 0) {
        await trx
          .updateTable('notes')
          .set(set)
          .where('user_id', '=', userId)
          .where('id', '=', id)
          .execute();
      }
      if (fields !== undefined)
        await this.syncCards(trx, userId, id, cardOrdinals(template, fields));
      if (patch.tagIds !== undefined) await this.setTags(trx, userId, id, patch.tagIds);
    });
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const res = await this.db
      .updateTable('notes')
      .set({ deleted_at: sql`now()` })
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (res.numUpdatedRows === 0n) throw notFound('Note');
  }

  // ---------------------------------------------------------------------------

  private async checkReferences(
    userId: string,
    input: Pick<NoteInput, 'folderId' | 'tagIds' | 'sourceResourceId' | 'sourceAnchor'>,
    currentSource: string | null,
    db: Database | Transaction<DB> = this.db,
  ): Promise<void> {
    if (input.folderId !== undefined)
      await this.org.assertFolderOwned(userId, input.folderId, 'body.folderId', db);
    if (input.tagIds !== undefined)
      await this.org.assertTagsOwned(userId, input.tagIds, 'body.tagIds', db);
    if (input.sourceResourceId !== undefined) {
      await this.library.assertResourceOwned(
        userId,
        input.sourceResourceId,
        'body.sourceResourceId',
        db,
      );
    }
    const effectiveSource =
      input.sourceResourceId !== undefined ? input.sourceResourceId : currentSource;
    if (input.sourceAnchor && !effectiveSource) {
      throw invalidReference([
        { path: 'body.sourceAnchor', message: 'an anchor requires sourceResourceId' },
      ]);
    }
  }

  /** Doprowadza karty notatki do zbioru `ords`: dodaje brakujące, przywraca usunięte (ze stanem), usuwa zbędne. */
  private async syncCards(
    trx: Transaction<DB>,
    userId: string,
    noteId: string,
    ords: readonly number[],
  ): Promise<void> {
    const existing = await trx
      .selectFrom('cards')
      .select(['id', 'ord', 'deleted_at'])
      .where('user_id', '=', userId)
      .where('note_id', '=', noteId)
      .execute();
    const byOrd = new Map(existing.map((c) => [c.ord, c]));
    const wanted = new Set(ords);

    const toInsert = ords.filter((o) => !byOrd.has(o));
    const toRestore = existing
      .filter((c) => wanted.has(c.ord) && c.deleted_at !== null)
      .map((c) => c.id);
    const toDelete = existing
      .filter((c) => !wanted.has(c.ord) && c.deleted_at === null)
      .map((c) => c.id);

    if (toInsert.length > 0) {
      await trx
        .insertInto('cards')
        .values(toInsert.map((ord) => ({ user_id: userId, id: newId(), note_id: noteId, ord })))
        .execute();
    }
    if (toRestore.length > 0) {
      await trx
        .updateTable('cards')
        .set({ deleted_at: null })
        .where('user_id', '=', userId)
        .where('id', 'in', toRestore)
        .execute();
    }
    if (toDelete.length > 0) {
      await trx
        .updateTable('cards')
        .set({ deleted_at: sql`now()` })
        .where('user_id', '=', userId)
        .where('id', 'in', toDelete)
        .execute();
    }
  }

  private async setTags(
    trx: Transaction<DB>,
    userId: string,
    noteId: string,
    tagIds: readonly string[],
  ): Promise<void> {
    const unique = [...new Set(tagIds)];
    let del = trx
      .deleteFrom('note_tags')
      .where('user_id', '=', userId)
      .where('note_id', '=', noteId);
    if (unique.length > 0) del = del.where('tag_id', 'not in', unique);
    await del.execute();
    if (unique.length > 0) {
      await trx
        .insertInto('note_tags')
        .values(unique.map((tagId) => ({ user_id: userId, note_id: noteId, tag_id: tagId })))
        .onConflict((oc) => oc.doNothing())
        .execute();
    }
  }
}
