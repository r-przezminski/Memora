import { Inject, Injectable } from '@nestjs/common';
import { parseFilter, type FilterIR } from '@memora/filters';
import { sql, type Selectable, type Transaction } from 'kysely';
import { invalidReference, newId, notFound } from '../common/api.js';
import { FolderContentRegistry } from '../common/folder-content.js';
import { QuotaService } from '../common/quota.js';
import type { Database } from '../db/database.js';
import type { DB, Folders, SavedFilters, Tags } from '../db/schema.js';
import { ApiError } from '../http/problem.js';
import { DATABASE } from '../infra/infra.module.js';

// Foldery, tagi i zapisane filtry. Każde zapytanie filtruje po user_id z sesji (niezmiennik 1);
// identyfikatory z żądania (parentId, tagIds) są sprawdzane pod kątem własności, a złożone FK
// w bazie są drugą linią obrony.

export type FolderRow = Selectable<Folders>;
export type TagRow = Selectable<Tags>;
export type SavedFilterRow = Selectable<SavedFilters>;

export type FolderContentPolicy = 'delete' | 'moveToRoot';

export interface NativeFolder {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly position: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}
export interface NativeTag {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}
export interface NativeSavedFilter {
  readonly id: string;
  readonly target: 'card' | 'resource';
  readonly name: string;
  readonly definition: Record<string, unknown>;
  readonly position: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

@Injectable()
export class OrganizationService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly folderContent: FolderContentRegistry,
    private readonly quota: QuotaService,
  ) {}

  // ---------------------------------------------------------------------------
  // API publiczne dla innych modułów
  // ---------------------------------------------------------------------------

  /** Rzuca 422 INVALID_REFERENCE, jeśli folder nie istnieje, jest usunięty albo należy do kogoś innego. */
  async assertFolderOwned(
    userId: string,
    folderId: string | null | undefined,
    path: string,
    db: Database | Transaction<DB> = this.db,
  ): Promise<void> {
    if (folderId === null || folderId === undefined) return;
    const row = await db
      .selectFrom('folders')
      .select('id')
      .where('user_id', '=', userId)
      .where('id', '=', folderId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw invalidReference([{ path, message: 'folder does not exist' }]);
  }

  /** Rzuca 422 INVALID_REFERENCE dla tagów nieistniejących, usuniętych albo cudzych. */
  async assertTagsOwned(
    userId: string,
    tagIds: readonly string[],
    path: string,
    db: Database | Transaction<DB> = this.db,
  ): Promise<void> {
    const unique = [...new Set(tagIds)];
    if (unique.length === 0) return;
    const rows = await db
      .selectFrom('tags')
      .select('id')
      .where('user_id', '=', userId)
      .where('id', 'in', unique)
      .where('deleted_at', 'is', null)
      .execute();
    const found = new Set(rows.map((r) => r.id));
    const issues = unique.flatMap((id) =>
      found.has(id) ? [] : [{ path, message: `tag ${id} does not exist` }],
    );
    if (issues.length > 0) throw invalidReference(issues);
  }

  // ---------------------------------------------------------------------------
  // API publiczne dla importu
  // ---------------------------------------------------------------------------

  /**
   * Zwraca id folderów dla ścieżek (np. ["Bio", "Komórka"]) pod folderem `rootId` (null = korzeń),
   * tworząc brakujące poziomy. Dopasowanie po nazwie bez względu na wielkość liter, jak unikalność.
   * Klucz mapy: ścieżka połączona znakiem \u0000.
   */
  async ensureFolderPaths(
    trx: Transaction<DB>,
    userId: string,
    rootId: string | null,
    paths: readonly (readonly string[])[],
  ): Promise<{ ids: Map<string, string | null>; created: number }> {
    const ids = new Map<string, string | null>([['', rootId]]);
    let created = 0;
    const sorted = [...new Set(paths.map((p) => p.join('\u0000')))]
      .map((k) => (k === '' ? [] : k.split('\u0000')))
      .sort((a, b) => a.length - b.length);
    for (const path of sorted) {
      let parent = rootId;
      for (let depth = 1; depth <= path.length; depth++) {
        const key = path.slice(0, depth).join('\u0000');
        const cached = ids.get(key);
        if (cached !== undefined) {
          parent = cached;
          continue;
        }
        const name = path[depth - 1] ?? '';
        let q = trx
          .selectFrom('folders')
          .select('id')
          .where('user_id', '=', userId)
          .where('deleted_at', 'is', null)
          .where(sql<boolean>`lower(name) = lower(${name})`);
        q = parent === null ? q.where('parent_id', 'is', null) : q.where('parent_id', '=', parent);
        const existing = await q.executeTakeFirst();
        let id = existing?.id;
        if (!id) {
          id = newId();
          await trx
            .insertInto('folders')
            .values({ user_id: userId, id, parent_id: parent, name })
            .execute();
          created++;
        }
        ids.set(key, id);
        parent = id;
      }
    }
    return { ids, created };
  }

  /** Zwraca id tagów dla nazw (klucz: nazwa małymi literami), tworząc brakujące. */
  async ensureTags(
    trx: Transaction<DB>,
    userId: string,
    names: readonly string[],
  ): Promise<{ ids: Map<string, string>; created: number }> {
    const ids = new Map<string, string>();
    const unique = [...new Map(names.map((n) => [n.toLowerCase(), n])).values()];
    if (unique.length === 0) return { ids, created: 0 };
    const existing = await trx
      .selectFrom('tags')
      .select(['id', 'name'])
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null)
      .where(sql<boolean>`lower(name) = ANY(${unique.map((n) => n.toLowerCase())}::text[])`)
      .execute();
    for (const t of existing) ids.set(t.name.toLowerCase(), t.id);
    const missing = unique.filter((n) => !ids.has(n.toLowerCase()));
    if (missing.length > 0) {
      const rows = missing.map((name) => ({ user_id: userId, id: newId(), name }));
      await trx.insertInto('tags').values(rows).execute();
      for (const r of rows) ids.set(r.name.toLowerCase(), r.id);
    }
    return { ids, created: missing.length };
  }

  /**
   * Odtwarza foldery, tagi i zapisane filtry z eksportu natywnego (te same id i czasy).
   * Rekordy o id już istniejącym u użytkownika są pomijane; foldery wstawiane rodzicami naprzód.
   */
  async insertNative(
    trx: Transaction<DB>,
    userId: string,
    data: {
      folders: readonly NativeFolder[];
      tags: readonly NativeTag[];
      savedFilters: readonly NativeSavedFilter[];
    },
  ): Promise<{ folders: number; tags: number; savedFilters: number; skipped: number }> {
    const existing = async (table: 'folders' | 'tags' | 'saved_filters', list: readonly string[]) =>
      new Set(
        list.length === 0
          ? []
          : (
              await trx
                .selectFrom(table)
                .select('id')
                .where('user_id', '=', userId)
                .where('id', 'in', [...list])
                .execute()
            ).map((r) => r.id),
      );
    const exFolders = await existing(
      'folders',
      data.folders.map((f) => f.id),
    );
    const exTags = await existing(
      'tags',
      data.tags.map((t) => t.id),
    );
    const exFilters = await existing(
      'saved_filters',
      data.savedFilters.map((f) => f.id),
    );
    let skipped = exFolders.size + exTags.size + exFilters.size;

    // Topologicznie: rodzic przed dzieckiem (trigger domknięcia wymaga istniejącego rodzica).
    const pending = data.folders.filter((f) => !exFolders.has(f.id));
    const placed = new Set<string>(exFolders);
    let inserted = 0;
    while (pending.length > 0) {
      const ready = pending.filter((f) => f.parentId === null || placed.has(f.parentId));
      if (ready.length === 0) {
        skipped += pending.length; // osierocone (rodzic pominięty) – nie zgadujemy
        break;
      }
      await trx
        .insertInto('folders')
        .values(
          ready.map((f) => ({
            user_id: userId,
            id: f.id,
            parent_id: f.parentId,
            name: f.name,
            position: f.position,
            created_at: f.createdAt,
            updated_at: f.updatedAt,
          })),
        )
        .execute();
      for (const f of ready) {
        placed.add(f.id);
        pending.splice(pending.indexOf(f), 1);
      }
      inserted += ready.length;
    }

    const tags = data.tags.filter((t) => !exTags.has(t.id));
    if (tags.length > 0) {
      await trx
        .insertInto('tags')
        .values(
          tags.map((t) => ({
            user_id: userId,
            id: t.id,
            name: t.name,
            color: t.color,
            created_at: t.createdAt,
            updated_at: t.updatedAt,
          })),
        )
        .execute();
    }
    const filters = data.savedFilters.filter((f) => !exFilters.has(f.id));
    if (filters.length > 0) {
      await trx
        .insertInto('saved_filters')
        .values(
          filters.map((f) => ({
            user_id: userId,
            id: f.id,
            target: f.target,
            name: f.name,
            version: Number(f.definition['v'] ?? 1),
            definition: JSON.stringify(f.definition),
            position: f.position,
            created_at: f.createdAt,
            updated_at: f.updatedAt,
          })),
        )
        .execute();
    }
    return { folders: inserted, tags: tags.length, savedFilters: filters.length, skipped };
  }

  // ---------------------------------------------------------------------------
  // Foldery
  // ---------------------------------------------------------------------------

  listFolders(userId: string): Promise<FolderRow[]> {
    return this.db
      .selectFrom('folders')
      .selectAll()
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null)
      .orderBy('parent_id')
      .orderBy('position')
      .orderBy('name')
      .execute();
  }

  async getFolder(userId: string, id: string): Promise<FolderRow> {
    const row = await this.db
      .selectFrom('folders')
      .selectAll()
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw notFound('Folder');
    return row;
  }

  async createFolder(
    userId: string,
    input: {
      id?: string | undefined;
      parentId?: string | null | undefined;
      name: string;
      position?: number | undefined;
    },
  ): Promise<FolderRow> {
    await this.assertFolderOwned(userId, input.parentId, 'body.parentId');
    await this.quota.assertCanCreate(userId, 'folders');
    return this.db
      .insertInto('folders')
      .values({
        user_id: userId,
        id: input.id ?? newId(),
        parent_id: input.parentId ?? null,
        name: input.name,
        position: input.position ?? 0,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async updateFolder(
    userId: string,
    id: string,
    input: {
      name?: string | undefined;
      parentId?: string | null | undefined;
      position?: number | undefined;
    },
  ): Promise<FolderRow> {
    await this.getFolder(userId, id);
    if (input.parentId !== undefined)
      await this.assertFolderOwned(userId, input.parentId, 'body.parentId');
    // Cykl (przeniesienie do własnego potomka) odrzuca trigger → 409 FOLDER_CYCLE.
    return this.db
      .updateTable('folders')
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.parentId !== undefined ? { parent_id: input.parentId } : {}),
        ...(input.position !== undefined ? { position: input.position } : {}),
      })
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  /** Usuwa miękko folder z poddrzewem; zawartość według jawnej polityki (D-42). Jedna transakcja. */
  async deleteFolder(userId: string, id: string, contents: FolderContentPolicy): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const folder = await trx
        .selectFrom('folders')
        .select('id')
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .forUpdate()
        .executeTakeFirst();
      if (!folder) throw notFound('Folder');

      const subtree = (
        await trx
          .selectFrom('folder_closure as c')
          .innerJoin('folders as f', (j) =>
            j.onRef('f.user_id', '=', 'c.user_id').onRef('f.id', '=', 'c.descendant_id'),
          )
          .select('c.descendant_id')
          .where('c.user_id', '=', userId)
          .where('c.ancestor_id', '=', id)
          .where('f.deleted_at', 'is', null)
          .execute()
      ).map((r) => r.descendant_id);

      // Ten sam znacznik czasu dla folderów i zawartości: przywrócenie obejmie dokładnie tę operację.
      const { at } = await sql<{ at: Date }>`SELECT now() AS at`
        .execute(trx)
        .then((r) => r.rows[0] ?? { at: new Date() });
      for (const handler of this.folderContent.all()) {
        if (contents === 'delete') await handler.softDelete(trx, userId, subtree, at);
        else await handler.moveToRoot(trx, userId, subtree);
      }
      await trx
        .updateTable('folders')
        .set({ deleted_at: at })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    });
  }

  // ---------------------------------------------------------------------------
  // Tagi
  // ---------------------------------------------------------------------------

  listTags(userId: string): Promise<TagRow[]> {
    return this.db
      .selectFrom('tags')
      .selectAll()
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null)
      .orderBy(sql`lower(name)`)
      .execute();
  }

  async createTag(
    userId: string,
    input: { id?: string | undefined; name: string; color?: string | null | undefined },
  ): Promise<TagRow> {
    await this.quota.assertCanCreate(userId, 'tags');
    return this.db
      .insertInto('tags')
      .values({
        user_id: userId,
        id: input.id ?? newId(),
        name: input.name,
        color: input.color ?? null,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async updateTag(
    userId: string,
    id: string,
    input: { name?: string | undefined; color?: string | null | undefined },
  ): Promise<TagRow> {
    const row = await this.db
      .updateTable('tags')
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
      })
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .returningAll()
      .executeTakeFirst();
    if (!row) throw notFound('Tag');
    return row;
  }

  /** Soft delete; powiązania z notatkami i zasobami usuwa trigger w tej samej transakcji. */
  async deleteTag(userId: string, id: string): Promise<void> {
    const res = await this.db
      .updateTable('tags')
      .set({ deleted_at: sql`now()` })
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (res.numUpdatedRows === 0n) throw notFound('Tag');
  }

  // ---------------------------------------------------------------------------
  // Zapisane filtry
  // ---------------------------------------------------------------------------

  listSavedFilters(userId: string, target?: 'card' | 'resource'): Promise<SavedFilterRow[]> {
    let q = this.db
      .selectFrom('saved_filters')
      .selectAll()
      .where('user_id', '=', userId)
      .where('deleted_at', 'is', null);
    if (target) q = q.where('target', '=', target);
    return q
      .orderBy('target')
      .orderBy('position')
      .orderBy(sql`lower(name)`)
      .execute();
  }

  async getSavedFilter(userId: string, id: string): Promise<SavedFilterRow> {
    const row = await this.db
      .selectFrom('saved_filters')
      .selectAll()
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw notFound('Saved filter');
    return row;
  }

  /** Definicja zapisanego filtra jako IR (do wykonania w /cards/query itp.). */
  async savedFilterIR(userId: string, id: string): Promise<FilterIR> {
    return parseFilter((await this.getSavedFilter(userId, id)).definition);
  }

  async createSavedFilter(
    userId: string,
    input: {
      id?: string | undefined;
      name: string;
      definition: unknown;
      position?: number | undefined;
    },
  ): Promise<SavedFilterRow> {
    const ir = parseFilter(input.definition); // FilterValidationError → 400 INVALID_FILTER
    await this.quota.assertCanCreate(userId, 'savedFilters');
    return this.db
      .insertInto('saved_filters')
      .values({
        user_id: userId,
        id: input.id ?? newId(),
        target: ir.target,
        name: input.name,
        version: ir.v,
        definition: JSON.stringify(input.definition),
        position: input.position ?? 0,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async updateSavedFilter(
    userId: string,
    id: string,
    input: { name?: string | undefined; definition?: unknown; position?: number | undefined },
  ): Promise<SavedFilterRow> {
    const current = await this.getSavedFilter(userId, id);
    let definition: string | undefined;
    let version: number | undefined;
    if (input.definition !== undefined) {
      const ir = parseFilter(input.definition);
      if (ir.target !== current.target) {
        throw new ApiError(422, 'TARGET_IMMUTABLE', 'A saved filter cannot change its target', [
          { path: 'body.definition.target', message: `must stay "${current.target}"` },
        ]);
      }
      definition = JSON.stringify(input.definition);
      version = ir.v;
    }
    return this.db
      .updateTable('saved_filters')
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(definition !== undefined ? { definition, version } : {}),
        ...(input.position !== undefined ? { position: input.position } : {}),
      })
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async deleteSavedFilter(userId: string, id: string): Promise<void> {
    const res = await this.db
      .updateTable('saved_filters')
      .set({ deleted_at: sql`now()` })
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (res.numUpdatedRows === 0n) throw notFound('Saved filter');
  }
}
