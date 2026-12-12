import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  cardOrdinals,
  checkAnchor,
  dedupeKey,
  type SourceAnchor,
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

/** Notatka z importu tekstowego (pola zwalidowane, folder i tagi już rozwiązane na id). */
export interface ImportNoteRow {
  readonly template: NoteTemplate;
  readonly fields: NoteFields;
  readonly folderId: string | null;
  readonly tagIds: readonly string[];
  readonly externalId: string | null;
}

export interface ImportMatches {
  readonly byExternal: Map<string, { id: string; live: boolean; template: string }>;
  readonly byDedupe: Map<string, { id: string; template: string }>;
}

/** Notatka z eksportu natywnego (zob. import-export/native-format.ts). */
export interface NativeNoteRow {
  readonly id: string;
  readonly template: NoteTemplate;
  readonly fields: Record<string, string>;
  readonly folderId: string | null;
  readonly tagIds: readonly string[];
  readonly sourceResourceId: string | null;
  readonly sourceAnchor: Record<string, unknown> | null;
  readonly sourceReveal: 'after_answer' | 'always';
  readonly externalId: string | null;
  readonly dedupeKey: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly cards: readonly {
    readonly id: string;
    readonly ord: number;
    readonly state: string;
    readonly due: string;
    readonly stability: number;
    readonly difficulty: number;
    readonly scheduledDays: number;
    readonly learningSteps: number;
    readonly reps: number;
    readonly lapses: number;
    readonly lastReviewAt: string | null;
    readonly suspendedAt: string | null;
    readonly buriedUntil: string | null;
    readonly createdAt: string;
    readonly updatedAt: string;
  }[];
}

export function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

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
    const anchor = await this.checkReferences(userId, input, null);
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
          source_anchor: anchor ? JSON.stringify(anchor) : null,
          source_reveal: input.sourceReveal ?? 'after_answer',
          dedupe_key: dedupeKey(input.template, fields),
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
      const anchor = await this.checkReferences(userId, patch, current, trx);

      const template = current.template as NoteTemplate;
      const fields = patch.fields !== undefined ? cleanFields(template, patch.fields) : undefined;
      const set = {
        ...(fields !== undefined
          ? { fields: JSON.stringify(fields), dedupe_key: dedupeKey(template, fields) }
          : {}),
        ...(patch.folderId !== undefined ? { folder_id: patch.folderId } : {}),
        ...(patch.sourceResourceId !== undefined
          ? { source_resource_id: patch.sourceResourceId }
          : {}),
        ...(anchor !== undefined ? { source_anchor: anchor ? JSON.stringify(anchor) : null } : {}),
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

  // ---------------------------------------------------------------------------
  // API publiczne dla importu (moduł import-export nie pisze do tabel tego modułu)
  // ---------------------------------------------------------------------------

  /** Istniejące notatki pasujące do importu: po external_id (także usunięte, bo klucz jest unikalny) i po dedupe_key (żywe). */
  async findImportMatches(
    db: Database | Transaction<DB>,
    userId: string,
    dedupeKeys: readonly string[],
    externalIds: readonly string[],
  ): Promise<ImportMatches> {
    const byExternal = new Map<string, { id: string; live: boolean; template: string }>();
    const byDedupe = new Map<string, { id: string; template: string }>();
    for (const chunk of chunks([...new Set(externalIds)], 1000)) {
      const rows = await db
        .selectFrom('notes')
        .select(['id', 'external_id', 'deleted_at', 'template'])
        .where('user_id', '=', userId)
        .where('external_id', 'in', chunk)
        .execute();
      for (const r of rows)
        if (r.external_id)
          byExternal.set(r.external_id, {
            id: r.id,
            live: r.deleted_at === null,
            template: r.template,
          });
    }
    for (const chunk of chunks([...new Set(dedupeKeys)], 1000)) {
      const rows = await db
        .selectFrom('notes')
        .select(['id', 'dedupe_key', 'template'])
        .where('user_id', '=', userId)
        .where('dedupe_key', 'in', chunk)
        .where('deleted_at', 'is', null)
        .orderBy('id')
        .execute();
      for (const r of rows)
        if (r.dedupe_key && !byDedupe.has(r.dedupe_key))
          byDedupe.set(r.dedupe_key, { id: r.id, template: r.template });
    }
    return { byExternal, byDedupe };
  }

  /** Wstawia partię nowych notatek z kartami (stan "new") i tagami. Pola muszą być już zwalidowane. */
  async insertImported(
    trx: Transaction<DB>,
    userId: string,
    rows: readonly ImportNoteRow[],
  ): Promise<void> {
    if (rows.length === 0) return;
    const withIds = rows.map((r) => ({ ...r, id: newId() }));
    await trx
      .insertInto('notes')
      .values(
        withIds.map((r) => ({
          user_id: userId,
          id: r.id,
          template: r.template,
          fields: JSON.stringify(r.fields),
          folder_id: r.folderId,
          external_id: r.externalId,
          dedupe_key: dedupeKey(r.template, r.fields),
        })),
      )
      .execute();
    const cards = withIds.flatMap((r) =>
      cardOrdinals(r.template, r.fields).map((ord) => ({
        user_id: userId,
        id: newId(),
        note_id: r.id,
        ord,
      })),
    );
    for (const chunk of chunks(cards, 2000)) await trx.insertInto('cards').values(chunk).execute();
    const links = withIds.flatMap((r) =>
      [...new Set(r.tagIds)].map((tagId) => ({ user_id: userId, note_id: r.id, tag_id: tagId })),
    );
    for (const chunk of chunks(links, 2000))
      await trx.insertInto('note_tags').values(chunk).execute();
  }

  /** Aktualizuje istniejącą notatkę danymi z importu (pola, folder, tagi); karty synchronizowane jak przy edycji. */
  async updateImported(
    trx: Transaction<DB>,
    userId: string,
    noteId: string,
    row: ImportNoteRow,
  ): Promise<void> {
    await trx
      .updateTable('notes')
      .set({
        fields: JSON.stringify(row.fields),
        folder_id: row.folderId,
        dedupe_key: dedupeKey(row.template, row.fields),
      })
      .where('user_id', '=', userId)
      .where('id', '=', noteId)
      .execute();
    await this.syncCards(trx, userId, noteId, cardOrdinals(row.template, row.fields));
    await this.setTags(trx, userId, noteId, row.tagIds);
  }

  /** Odtwarza notatki z eksportu natywnego: te same id, czasy i pełny stan kart. */
  async insertNative(
    trx: Transaction<DB>,
    userId: string,
    notes: readonly NativeNoteRow[],
  ): Promise<void> {
    if (notes.length === 0) return;
    await trx
      .insertInto('notes')
      .values(
        notes.map((n) => ({
          user_id: userId,
          id: n.id,
          template: n.template,
          fields: JSON.stringify(n.fields),
          folder_id: n.folderId,
          source_resource_id: n.sourceResourceId,
          source_anchor:
            n.sourceResourceId && n.sourceAnchor ? JSON.stringify(n.sourceAnchor) : null,
          source_reveal: n.sourceReveal,
          external_id: n.externalId,
          dedupe_key: n.dedupeKey,
          created_at: n.createdAt,
          updated_at: n.updatedAt,
        })),
      )
      .execute();
    const cards = notes.flatMap((n) =>
      n.cards.map((c) => ({
        user_id: userId,
        id: c.id,
        note_id: n.id,
        ord: c.ord,
        state: c.state,
        due: c.due,
        stability: c.stability,
        difficulty: c.difficulty,
        scheduled_days: c.scheduledDays,
        learning_steps: c.learningSteps,
        reps: c.reps,
        lapses: c.lapses,
        last_review_at: c.lastReviewAt,
        suspended_at: c.suspendedAt,
        buried_until: c.buriedUntil,
        created_at: c.createdAt,
        updated_at: c.updatedAt,
      })),
    );
    for (const chunk of chunks(cards, 2000)) await trx.insertInto('cards').values(chunk).execute();
    const links = notes.flatMap((n) =>
      [...new Set(n.tagIds)].map((tagId) => ({ user_id: userId, note_id: n.id, tag_id: tagId })),
    );
    for (const chunk of chunks(links, 2000))
      await trx.insertInto('note_tags').values(chunk).execute();
  }

  /** Id notatek i kart, które już istnieją u użytkownika (także usunięte) – do pominięcia w imporcie natywnym. */
  async existingIds(
    db: Database | Transaction<DB>,
    userId: string,
    noteIds: readonly string[],
    cardIds: readonly string[],
  ): Promise<Set<string>> {
    const found = new Set<string>();
    for (const chunk of chunks([...noteIds], 1000)) {
      for (const r of await db
        .selectFrom('notes')
        .select('id')
        .where('user_id', '=', userId)
        .where('id', 'in', chunk)
        .execute())
        found.add(r.id);
    }
    for (const chunk of chunks([...cardIds], 1000)) {
      for (const r of await db
        .selectFrom('cards')
        .select('id')
        .where('user_id', '=', userId)
        .where('id', 'in', chunk)
        .execute())
        found.add(r.id);
    }
    return found;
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

  /**
   * Sprawdza odwołania notatki. Zwraca kotwicę do zapisania (znormalizowaną przez checkAnchor):
   * undefined = bez zmian, null = brak kotwicy. Kotwica jest sprawdzana względem typu zasobu
   * (D-74) zawsze, gdy zmienia się kotwica albo źródło (wtedy także dotychczasowa kotwica).
   */
  private async checkReferences(
    userId: string,
    input: Pick<NoteInput, 'folderId' | 'tagIds' | 'sourceResourceId' | 'sourceAnchor'>,
    current: { source_resource_id: string | null; source_anchor: unknown } | null,
    db: Database | Transaction<DB> = this.db,
  ): Promise<SourceAnchor | null | undefined> {
    const currentSource = current?.source_resource_id ?? null;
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
    const sourceChanged =
      input.sourceResourceId !== undefined && input.sourceResourceId !== currentSource;
    if (input.sourceAnchor === undefined && !sourceChanged) return undefined;
    const effectiveAnchor =
      input.sourceAnchor !== undefined ? input.sourceAnchor : (current?.source_anchor ?? null);
    if (!effectiveSource || effectiveAnchor === null) {
      return input.sourceAnchor !== undefined || sourceChanged ? null : undefined;
    }
    const target = await this.library.anchorTarget(userId, effectiveSource, db);
    const check = checkAnchor(effectiveAnchor, target);
    if (!check.ok) {
      throw new ApiError(422, 'INVALID_ANCHOR', 'The anchor does not fit the source', [
        {
          path: 'body.sourceAnchor',
          message:
            input.sourceAnchor === undefined
              ? `the current anchor does not fit the new source (${check.message}); send sourceAnchor`
              : check.message,
        },
      ]);
    }
    return check.anchor;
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
