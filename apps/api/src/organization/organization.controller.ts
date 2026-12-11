import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { cleanText, clientId, idParams, iso, timestamps } from '../common/api.js';
import { Endpoint, ValidBody, ValidParams, ValidQuery } from '../http/endpoint.js';
import { CurrentUser, type UserContext } from '../identity/session.guard.js';
import {
  OrganizationService,
  type FolderRow,
  type SavedFilterRow,
  type TagRow,
} from './organization.service.js';

// Foldery, tagi, zapisane filtry (/api/v1/folders, /tags, /saved-filters).

const nonEmptyPatch = <T extends z.ZodRawShape>(shape: T) =>
  z
    .strictObject(shape)
    .refine((v) => Object.keys(v).length > 0, { message: 'at least one field is required' });

// ---------------------------------------------------------------------------
// Schematy
// ---------------------------------------------------------------------------

const folderSchema = z
  .object({
    id: z.uuid(),
    parentId: z.uuid().nullable(),
    name: z.string(),
    position: z.int(),
    ...timestamps,
  })
  .meta({ id: 'Folder' });
const folderName = cleanText(1, 200);
const position = z.int().min(-1_000_000).max(1_000_000);

const createFolder = z.strictObject({
  id: clientId,
  parentId: z.uuid().nullable().optional(),
  name: folderName,
  position: position.optional(),
});
const updateFolder = nonEmptyPatch({
  name: folderName.optional(),
  parentId: z.uuid().nullable().optional(),
  position: position.optional(),
});
const deleteFolderQuery = z.object({
  contents: z.enum(['delete', 'moveToRoot']).meta({
    description:
      'What happens to notes and resources in the deleted subtree (required, no default).',
  }),
});

const tagSchema = z
  .object({ id: z.uuid(), name: z.string(), color: z.string().nullable(), ...timestamps })
  .meta({ id: 'Tag' });
const tagName = cleanText(1, 100);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a hex color like #1a2b3c');
const createTag = z.strictObject({
  id: clientId,
  name: tagName,
  color: color.nullable().optional(),
});
const updateTag = nonEmptyPatch({ name: tagName.optional(), color: color.nullable().optional() });

const savedFilterSchema = z
  .object({
    id: z.uuid(),
    target: z.enum(['card', 'resource']),
    name: z.string(),
    definition: z.unknown(),
    position: z.int(),
    ...timestamps,
  })
  .meta({ id: 'SavedFilter' });
const filterName = cleanText(1, 200);
const definition = z
  .record(z.string(), z.unknown())
  .meta({ description: 'Filter AST (v, target, where?, sort?), validated by parseFilter' });
const createSavedFilter = z.strictObject({
  id: clientId,
  name: filterName,
  definition,
  position: position.optional(),
});
const updateSavedFilter = nonEmptyPatch({
  name: filterName.optional(),
  definition: definition.optional(),
  position: position.optional(),
});
const savedFilterQuery = z.object({ target: z.enum(['card', 'resource']).optional() });

// ---------------------------------------------------------------------------
// Mapowanie
// ---------------------------------------------------------------------------

const folderDto = (f: FolderRow) => ({
  id: f.id,
  parentId: f.parent_id,
  name: f.name,
  position: f.position,
  createdAt: iso(f.created_at),
  updatedAt: iso(f.updated_at),
});
const tagDto = (t: TagRow) => ({
  id: t.id,
  name: t.name,
  color: t.color,
  createdAt: iso(t.created_at),
  updatedAt: iso(t.updated_at),
});
const savedFilterDto = (f: SavedFilterRow) => ({
  id: f.id,
  target: f.target as 'card' | 'resource',
  name: f.name,
  definition: f.definition,
  position: f.position,
  createdAt: iso(f.created_at),
  updatedAt: iso(f.updated_at),
});

// ---------------------------------------------------------------------------
// Kontrolery
// ---------------------------------------------------------------------------

@Controller('folders')
export class FoldersController {
  constructor(private readonly org: OrganizationService) {}

  @Get()
  @Endpoint({
    summary: 'List folders (flat; build the tree from parentId)',
    tags: ['Folders'],
    response: z.array(folderSchema),
  })
  async list(@CurrentUser() user: UserContext) {
    return (await this.org.listFolders(user.userId)).map(folderDto);
  }

  @Post()
  @HttpCode(201)
  @Endpoint({
    summary: 'Create a folder',
    tags: ['Folders'],
    body: createFolder,
    response: folderSchema,
    status: 201,
    errors: [409, 422],
  })
  async create(@CurrentUser() user: UserContext, @ValidBody() body: z.infer<typeof createFolder>) {
    return folderDto(await this.org.createFolder(user.userId, body));
  }

  @Patch(':id')
  @Endpoint({
    summary: 'Rename, move (parentId; null = root) or reorder a folder',
    tags: ['Folders'],
    params: idParams,
    body: updateFolder,
    response: folderSchema,
    errors: [404, 409, 422],
  })
  async update(
    @CurrentUser() user: UserContext,
    @ValidParams() { id }: { id: string },
    @ValidBody() body: z.infer<typeof updateFolder>,
  ) {
    return folderDto(await this.org.updateFolder(user.userId, id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  @Endpoint({
    summary: 'Delete a folder with its subtree (soft); contents are deleted or moved to the root',
    tags: ['Folders'],
    params: idParams,
    query: deleteFolderQuery,
    response: null,
    status: 204,
    errors: [404],
  })
  async remove(
    @CurrentUser() user: UserContext,
    @ValidParams() { id }: { id: string },
    @ValidQuery() q: z.infer<typeof deleteFolderQuery>,
  ) {
    await this.org.deleteFolder(user.userId, id, q.contents);
  }
}

@Controller('tags')
export class TagsController {
  constructor(private readonly org: OrganizationService) {}

  @Get()
  @Endpoint({ summary: 'List tags', tags: ['Tags'], response: z.array(tagSchema) })
  async list(@CurrentUser() user: UserContext) {
    return (await this.org.listTags(user.userId)).map(tagDto);
  }

  @Post()
  @HttpCode(201)
  @Endpoint({
    summary: 'Create a tag',
    tags: ['Tags'],
    body: createTag,
    response: tagSchema,
    status: 201,
    errors: [409],
  })
  async create(@CurrentUser() user: UserContext, @ValidBody() body: z.infer<typeof createTag>) {
    return tagDto(await this.org.createTag(user.userId, body));
  }

  @Patch(':id')
  @Endpoint({
    summary: 'Rename or recolor a tag',
    tags: ['Tags'],
    params: idParams,
    body: updateTag,
    response: tagSchema,
    errors: [404, 409],
  })
  async update(
    @CurrentUser() user: UserContext,
    @ValidParams() { id }: { id: string },
    @ValidBody() body: z.infer<typeof updateTag>,
  ) {
    return tagDto(await this.org.updateTag(user.userId, id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  @Endpoint({
    summary: 'Delete a tag (soft; removes it from notes and resources)',
    tags: ['Tags'],
    params: idParams,
    response: null,
    status: 204,
    errors: [404],
  })
  async remove(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    await this.org.deleteTag(user.userId, id);
  }
}

@Controller('saved-filters')
export class SavedFiltersController {
  constructor(private readonly org: OrganizationService) {}

  @Get()
  @Endpoint({
    summary: 'List saved filters',
    tags: ['Saved filters'],
    query: savedFilterQuery,
    response: z.array(savedFilterSchema),
  })
  async list(@CurrentUser() user: UserContext, @ValidQuery() q: z.infer<typeof savedFilterQuery>) {
    return (await this.org.listSavedFilters(user.userId, q.target)).map(savedFilterDto);
  }

  @Get(':id')
  @Endpoint({
    summary: 'Get a saved filter',
    tags: ['Saved filters'],
    params: idParams,
    response: savedFilterSchema,
    errors: [404],
  })
  async get(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    return savedFilterDto(await this.org.getSavedFilter(user.userId, id));
  }

  @Post()
  @HttpCode(201)
  @Endpoint({
    summary: 'Save a filter (definition validated by parseFilter; target taken from it)',
    tags: ['Saved filters'],
    body: createSavedFilter,
    response: savedFilterSchema,
    status: 201,
    errors: [409],
  })
  async create(
    @CurrentUser() user: UserContext,
    @ValidBody() body: z.infer<typeof createSavedFilter>,
  ) {
    return savedFilterDto(await this.org.createSavedFilter(user.userId, body));
  }

  @Patch(':id')
  @Endpoint({
    summary: 'Rename, reorder or redefine a saved filter (target cannot change)',
    tags: ['Saved filters'],
    params: idParams,
    body: updateSavedFilter,
    response: savedFilterSchema,
    errors: [404, 409, 422],
  })
  async update(
    @CurrentUser() user: UserContext,
    @ValidParams() { id }: { id: string },
    @ValidBody() body: z.infer<typeof updateSavedFilter>,
  ) {
    return savedFilterDto(await this.org.updateSavedFilter(user.userId, id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  @Endpoint({
    summary: 'Delete a saved filter (soft)',
    tags: ['Saved filters'],
    params: idParams,
    response: null,
    status: 204,
    errors: [404],
  })
  async remove(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    await this.org.deleteSavedFilter(user.userId, id);
  }
}
