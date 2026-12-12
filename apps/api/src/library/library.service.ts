import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { sql, type Selectable, type Transaction } from 'kysely';
import { invalidReference, newId, notFound } from '../common/api.js';
import { FolderContentRegistry } from '../common/folder-content.js';
import { QuotaService } from '../common/quota.js';
import type { Database } from '../db/database.js';
import type { DB, Json, Resources } from '../db/schema.js';
import { ApiError } from '../http/problem.js';
import { DATABASE } from '../infra/infra.module.js';
import { OrganizationService } from '../organization/organization.service.js';
import {
  ResourceFilesService,
  type FileRow,
  type InspectedFile,
} from './resource-files.service.js';
import { ResourceLinksService } from './resource-links.service.js';
import type { AnchorTarget } from '@memora/notes';
import { normalizeUrl } from './url.js';
import { videoEmbed } from './video.js';

// Zasoby biblioteki: dokument (Markdown), link, diagram (źródło Mermaid), plik (faza 3a,
// ResourceFilesService). Filmy: etap 3d.
// Tagi zasobu: resource_tags (tabela tego modułu); własność tagów i folderów sprawdza organization.

export type ResourceRow = Selectable<Resources>;
export type EditableType = 'document' | 'link' | 'video' | 'diagram' | 'file';

/** Zasoby z adresem, dla których worker pobiera metadane strony. */
const isWebType = (type: string): boolean => type === 'link' || type === 'video';

export interface ResourceWithTags extends ResourceRow {
  tagIds: string[];
  file: FileRow | null;
}

export interface ResourceInput {
  id?: string | undefined;
  type: EditableType;
  /** Dla plików opcjonalny (domyślnie nazwa pliku). */
  title?: string | undefined;
  description?: string | null | undefined;
  folderId?: string | null | undefined;
  url?: string | null | undefined;
  bodyMd?: string | undefined;
  fileId?: string | undefined;
  tagIds?: string[] | undefined;
}

export type ResourcePatch = Partial<Omit<ResourceInput, 'id' | 'type'>>;

export interface NativeResource {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly description: string | null;
  readonly folderId: string | null;
  readonly url: string | null;
  readonly bodyMd: string;
  readonly metadata: Record<string, unknown>;
  readonly tagIds: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

@Injectable()
export class LibraryService implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly org: OrganizationService,
    private readonly folderContent: FolderContentRegistry,
    private readonly quota: QuotaService,
    private readonly files: ResourceFilesService,
    private readonly links: ResourceLinksService,
  ) {}

  onModuleInit(): void {
    this.folderContent.register({
      name: 'resources',
      moveToRoot: async (trx, userId, folderIds) => {
        if (folderIds.length === 0) return;
        await trx
          .updateTable('resources')
          .set({ folder_id: null })
          .where('user_id', '=', userId)
          .where('folder_id', 'in', folderIds)
          .where('deleted_at', 'is', null)
          .execute();
      },
      softDelete: async (trx, userId, folderIds, at) => {
        if (folderIds.length === 0) return;
        await trx
          .updateTable('resources')
          .set({ deleted_at: at })
          .where('user_id', '=', userId)
          .where('folder_id', 'in', folderIds)
          .where('deleted_at', 'is', null)
          .execute();
      },
    });
  }

  /** API publiczne: 422, jeśli zasób nie istnieje, jest usunięty albo cudzy. */
  async assertResourceOwned(
    userId: string,
    resourceId: string | null | undefined,
    path: string,
    db: Database | Transaction<DB> = this.db,
  ): Promise<void> {
    if (resourceId === null || resourceId === undefined) return;
    const row = await db
      .selectFrom('resources')
      .select('id')
      .where('user_id', '=', userId)
      .where('id', '=', resourceId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw invalidReference([{ path, message: 'resource does not exist' }]);
  }

  /**
   * Dane zasobu potrzebne do sprawdzenia kotwicy notatki (D-74): typ, typ pliku i liczba stron
   * (gdy już znana z ekstrakcji). 422, jeśli zasób nie istnieje, jest usunięty albo cudzy.
   */
  async anchorTarget(
    userId: string,
    resourceId: string,
    db: Database | Transaction<DB> = this.db,
  ): Promise<AnchorTarget> {
    const row = await db
      .selectFrom('resources as r')
      .leftJoin('files as f', (j) =>
        j.onRef('f.user_id', '=', 'r.user_id').onRef('f.id', '=', 'r.file_id'),
      )
      .select([
        'r.type',
        'f.mime',
        sql<number | null>`(r.metadata #>> '{extract,pages}')::int`.as('pages'),
      ])
      .where('r.user_id', '=', userId)
      .where('r.id', '=', resourceId)
      .where('r.deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row)
      throw invalidReference([
        { path: 'body.sourceResourceId', message: 'resource does not exist' },
      ]);
    return { resourceType: row.type, mime: row.mime, pages: row.pages };
  }

  async get(userId: string, id: string): Promise<ResourceWithTags> {
    const row = await this.db
      .selectFrom('resources')
      .selectAll()
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw notFound('Resource');
    return {
      ...row,
      tagIds: await this.tagIds(this.db, userId, id),
      file: await this.files.fileOf(userId, row.file_id),
    };
  }

  async create(userId: string, input: ResourceInput): Promise<ResourceWithTags> {
    await this.org.assertFolderOwned(userId, input.folderId, 'body.folderId');
    await this.org.assertTagsOwned(userId, input.tagIds ?? [], 'body.tagIds');
    await this.quota.assertCanCreate(userId, 'resources');
    const id = input.id ?? newId();
    let file: InspectedFile | null = null;
    if (input.type === 'file') {
      if (!input.fileId)
        throw invalidReference([{ path: 'body.fileId', message: 'required for files' }]);
      file = await this.files.inspect(userId, input.fileId);
    }
    // Link bez tytułu: tymczasowo host; worker zastąpi go tytułem strony (metadata.titleFromUrl).
    const linkHost = isWebType(input.type) && input.url ? new URL(input.url).hostname : null;
    const embed = input.type === 'video' && input.url ? videoEmbed(input.url) : null;
    const title = input.title ?? file?.originalName ?? linkHost ?? '';
    const fetchLink = isWebType(input.type) && this.links.enabled;
    await this.db.transaction().execute(async (trx) => {
      if (file) await this.files.markInspected(trx, userId, file);
      await trx
        .insertInto('resources')
        .values({
          user_id: userId,
          id,
          type: input.type,
          title,
          description: input.description ?? null,
          folder_id: input.folderId ?? null,
          url: input.url ?? null,
          url_normalized: input.url ? normalizeUrl(input.url) : null,
          body_md: input.bodyMd ?? '',
          file_id: file?.id ?? null,
          processing_status: file || fetchLink ? 'pending' : 'none',
          metadata: JSON.stringify({
            ...(isWebType(input.type) && input.title === undefined ? { titleFromUrl: true } : {}),
            ...(embed ? { embed } : {}),
          }),
        })
        .execute();
      await this.setTags(trx, userId, id, input.tagIds ?? []);
    });
    if (file) await this.files.enqueue(userId, file.id);
    if (fetchLink) await this.links.enqueue(userId, id);
    return this.get(userId, id);
  }

  async update(userId: string, id: string, patch: ResourcePatch): Promise<ResourceWithTags> {
    const current = await this.get(userId, id);
    // Typ zasobu jest niezmienny; pola muszą pasować do typu.
    if (patch.url !== undefined && current.type !== 'link' && current.type !== 'video') {
      throw new ApiError(422, 'FIELD_NOT_APPLICABLE', `A ${current.type} resource has no url`, [
        { path: 'body.url', message: 'only for links' },
      ]);
    }
    if (patch.url === null && (current.type === 'link' || current.type === 'video')) {
      throw new ApiError(422, 'FIELD_REQUIRED', 'A link needs a url', [
        { path: 'body.url', message: 'required for links' },
      ]);
    }
    if (patch.bodyMd !== undefined && current.type !== 'document' && current.type !== 'diagram') {
      throw new ApiError(422, 'FIELD_NOT_APPLICABLE', `A ${current.type} resource has no body`, [
        { path: 'body.bodyMd', message: 'only for documents and diagrams' },
      ]);
    }
    if (patch.folderId !== undefined)
      await this.org.assertFolderOwned(userId, patch.folderId, 'body.folderId');
    if (patch.tagIds !== undefined)
      await this.org.assertTagsOwned(userId, patch.tagIds, 'body.tagIds');
    const urlChanged = patch.url !== undefined && patch.url !== current.url;
    // Ręcznie ustawiony tytuł nie zostanie nadpisany tytułem strony; nowy adres unieważnia
    // stare metadane i (dla linków) zleca ponowne pobranie.
    const dropKeys: string[] = [
      ...(urlChanged ? ['link'] : []),
      ...(patch.title !== undefined ? ['titleFromUrl'] : []),
    ];
    const refetch = urlChanged && isWebType(current.type) && this.links.enabled;
    // Film: osadzenie liczone od nowa z nowego adresu (albo usuwane, gdy adres nie jest YouTube/Vimeo).
    if (urlChanged && current.type === 'video') dropKeys.push('embed');
    const embed =
      urlChanged && current.type === 'video' && patch.url ? videoEmbed(patch.url) : null;
    await this.db.transaction().execute(async (trx) => {
      const set = {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(dropKeys.length > 0
          ? {
              metadata: sql<Json>`(metadata - ${sql.val(dropKeys)}::text[]) || ${JSON.stringify(
                embed ? { embed } : {},
              )}::jsonb`,
            }
          : {}),
        ...(refetch ? { processing_status: 'pending', processing_error: null } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.folderId !== undefined ? { folder_id: patch.folderId } : {}),
        ...(patch.url !== undefined
          ? { url: patch.url, url_normalized: patch.url ? normalizeUrl(patch.url) : null }
          : {}),
        ...(patch.bodyMd !== undefined ? { body_md: patch.bodyMd } : {}),
      };
      if (Object.keys(set).length > 0) {
        await trx
          .updateTable('resources')
          .set(set)
          .where('user_id', '=', userId)
          .where('id', '=', current.id)
          .execute();
      }
      if (patch.tagIds !== undefined) await this.setTags(trx, userId, id, patch.tagIds);
    });
    if (refetch) await this.links.enqueue(userId, id);
    return this.get(userId, id);
  }

  /** Krótkotrwały link do pobrania pliku zasobu. */
  async download(
    userId: string,
    id: string,
    disposition: 'attachment' | 'inline' = 'attachment',
  ): Promise<{ url: string; expiresAt: string; fileName: string }> {
    const resource = await this.get(userId, id);
    if (resource.type !== 'file' || !resource.file) {
      throw new ApiError(422, 'FIELD_NOT_APPLICABLE', `A ${resource.type} resource has no file`);
    }
    return this.files.download(resource.file, disposition);
  }

  /** Ponowne przetworzenie pliku zasobu (sha256, duplikaty, ekstrakcja). */
  async reprocess(userId: string, id: string): Promise<ResourceWithTags> {
    const resource = await this.get(userId, id);
    if (isWebType(resource.type)) {
      await this.links.reprocess(userId, id, resource.processing_status);
      return this.get(userId, id);
    }
    if (resource.type !== 'file' || !resource.file) {
      throw new ApiError(
        422,
        'FIELD_NOT_APPLICABLE',
        `A ${resource.type} resource cannot be processed`,
      );
    }
    await this.files.reprocess(userId, id, resource.file.id, resource.processing_status);
    return this.get(userId, id);
  }

  /** Soft delete. Notatki zachowują source_resource_id (zasób można przywrócić); filtry pomijają usunięte. */
  async remove(userId: string, id: string): Promise<void> {
    const res = await this.db
      .updateTable('resources')
      .set({ deleted_at: sql`now()` })
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (res.numUpdatedRows === 0n) throw notFound('Resource');
  }

  /**
   * Odtwarza zasoby z eksportu natywnego (te same id i czasy) z tagami. Zasoby typu plik/film z
   * plikiem nie są odtwarzane (eksport zawiera tylko referencję, bez bajtów) – zwracane jako pominięte.
   */
  async insertNative(
    trx: Transaction<DB>,
    userId: string,
    resources: readonly NativeResource[],
  ): Promise<{ inserted: Set<string>; skipped: number }> {
    const ids = resources.map((r) => r.id);
    const existing = new Set(
      ids.length === 0
        ? []
        : (
            await trx
              .selectFrom('resources')
              .select('id')
              .where('user_id', '=', userId)
              .where('id', 'in', ids)
              .execute()
          ).map((r) => r.id),
    );
    const rows = resources.filter((r) => !existing.has(r.id) && r.type !== 'file');
    if (rows.length > 0) {
      await trx
        .insertInto('resources')
        .values(
          rows.map((r) => ({
            user_id: userId,
            id: r.id,
            type: r.type,
            title: r.title,
            description: r.description,
            folder_id: r.folderId,
            url: r.url,
            url_normalized: r.url ? normalizeUrl(r.url) : null,
            body_md: r.bodyMd,
            metadata: JSON.stringify(r.metadata),
            created_at: r.createdAt,
            updated_at: r.updatedAt,
          })),
        )
        .execute();
      const links = rows.flatMap((r) =>
        [...new Set(r.tagIds)].map((tagId) => ({
          user_id: userId,
          resource_id: r.id,
          tag_id: tagId,
        })),
      );
      if (links.length > 0) await trx.insertInto('resource_tags').values(links).execute();
    }
    return { inserted: new Set(rows.map((r) => r.id)), skipped: resources.length - rows.length };
  }

  private async tagIds(
    db: Database | Transaction<DB>,
    userId: string,
    id: string,
  ): Promise<string[]> {
    const rows = await db
      .selectFrom('resource_tags')
      .select('tag_id')
      .where('user_id', '=', userId)
      .where('resource_id', '=', id)
      .orderBy('tag_id')
      .execute();
    return rows.map((r) => r.tag_id);
  }

  /** Zastępuje zbiór tagów zasobu. */
  private async setTags(
    trx: Transaction<DB>,
    userId: string,
    id: string,
    tagIds: readonly string[],
  ): Promise<void> {
    const unique = [...new Set(tagIds)];
    let del = trx
      .deleteFrom('resource_tags')
      .where('user_id', '=', userId)
      .where('resource_id', '=', id);
    if (unique.length > 0) del = del.where('tag_id', 'not in', unique);
    await del.execute();
    if (unique.length > 0) {
      await trx
        .insertInto('resource_tags')
        .values(unique.map((tagId) => ({ user_id: userId, resource_id: id, tag_id: tagId })))
        .onConflict((oc) => oc.doNothing())
        .execute();
    }
  }
}
