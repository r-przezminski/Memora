import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { cleanText, clientId, idParams, iso, longText, timestamps } from '../common/api.js';
import { Endpoint, ValidBody, ValidParams } from '../http/endpoint.js';
import { CurrentUser, type UserContext } from '../identity/session.guard.js';
import { LibraryService, type ResourceWithTags } from './library.service.js';

// Zasoby: dokument, link, diagram (/api/v1/resources). Listy z filtrem: POST /resources/query (etap 1d).

const title = cleanText(1, 500);
const description = cleanText(0, 10_000).nullable();
const url = z.url({ protocol: /^https?$/ }).max(2048);
const bodyMd = longText(1_000_000).meta({
  description: 'Markdown (document) or Mermaid source (diagram); stored raw, sanitized on render',
});
const tagIds = z.array(z.uuid()).max(100);
const folderId = z.uuid().nullable();

const common = {
  id: clientId,
  title,
  description: description.optional(),
  folderId: folderId.optional(),
  tagIds: tagIds.optional(),
};
const createResource = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('document'), ...common, bodyMd: bodyMd.optional() }),
  z.strictObject({ type: z.literal('diagram'), ...common, bodyMd: bodyMd.optional() }),
  z.strictObject({ type: z.literal('link'), ...common, url }),
]);
const updateResource = z
  .strictObject({
    title: title.optional(),
    description: description.optional(),
    folderId: folderId.optional(),
    url: url.optional(),
    bodyMd: bodyMd.optional(),
    tagIds: tagIds.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field is required' });

const resourceSchema = z
  .object({
    id: z.uuid(),
    type: z.enum(['document', 'file', 'link', 'video', 'diagram']),
    title: z.string(),
    description: z.string().nullable(),
    folderId: z.uuid().nullable(),
    url: z.string().nullable(),
    urlHost: z.string().nullable(),
    bodyMd: z.string(),
    processingStatus: z.string(),
    tagIds: z.array(z.uuid()),
    ...timestamps,
  })
  .meta({ id: 'Resource' });

const resourceDto = (r: ResourceWithTags) => ({
  id: r.id,
  type: r.type as z.infer<typeof resourceSchema>['type'],
  title: r.title,
  description: r.description,
  folderId: r.folder_id,
  url: r.url,
  urlHost: r.url_host,
  bodyMd: r.body_md,
  processingStatus: r.processing_status,
  tagIds: r.tagIds,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

@Controller('resources')
export class ResourcesController {
  constructor(private readonly library: LibraryService) {}

  @Post()
  @HttpCode(201)
  @Endpoint({
    summary: 'Create a document, link or diagram (files and videos: later phases)',
    tags: ['Resources'],
    body: createResource,
    response: resourceSchema,
    status: 201,
    errors: [409, 422],
  })
  async create(
    @CurrentUser() user: UserContext,
    @ValidBody() body: z.infer<typeof createResource>,
  ) {
    return resourceDto(await this.library.create(user.userId, body));
  }

  @Get(':id')
  @Endpoint({
    summary: 'Get a resource with its body and tags',
    tags: ['Resources'],
    params: idParams,
    response: resourceSchema,
    errors: [404],
  })
  async get(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    return resourceDto(await this.library.get(user.userId, id));
  }

  @Patch(':id')
  @Endpoint({
    summary: 'Update a resource (type cannot change; tagIds replaces the set)',
    tags: ['Resources'],
    params: idParams,
    body: updateResource,
    response: resourceSchema,
    errors: [404, 422],
  })
  async update(
    @CurrentUser() user: UserContext,
    @ValidParams() { id }: { id: string },
    @ValidBody() body: z.infer<typeof updateResource>,
  ) {
    return resourceDto(await this.library.update(user.userId, id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  @Endpoint({
    summary: 'Delete a resource (soft)',
    tags: ['Resources'],
    params: idParams,
    response: null,
    status: 204,
    errors: [404],
  })
  async remove(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    await this.library.remove(user.userId, id);
  }
}
