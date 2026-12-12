import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import {
  cleanText,
  clientId,
  downloadSchema,
  idParams,
  iso,
  longText,
  timestamps,
} from '../common/api.js';
import { Endpoint, ValidBody, ValidParams, ValidQuery } from '../http/endpoint.js';
import { CurrentUser, type UserContext } from '../identity/session.guard.js';
import { LibraryService, type ResourceWithTags } from './library.service.js';
import { ResourceFilesService } from './resource-files.service.js';

// Zasoby: dokument, link, diagram, plik (/api/v1/resources). Listy z filtrem: POST /resources/query (etap 1d).
// Plik: POST /resources/uploads → upload do S3 (presigned POST) → POST /resources {type:'file', fileId}.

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
  z.strictObject({
    type: z.literal('link'),
    ...common,
    title: title
      .optional()
      .meta({ description: 'Defaults to the page title (fetched in the background)' }),
    url,
  }),
  z.strictObject({
    type: z.literal('video'),
    ...common,
    title: title
      .optional()
      .meta({ description: 'Defaults to the page title (fetched in the background)' }),
    url: url.meta({
      description: 'YouTube and Vimeo URLs get an embeddable player; others stay plain links',
    }),
  }),
  z.strictObject({
    type: z.literal('file'),
    ...common,
    title: title.optional().meta({ description: 'Defaults to the file name' }),
    fileId: z
      .uuid()
      .meta({ description: 'From POST /resources/uploads, after the upload finished' }),
  }),
]);
const mime = z
  .string()
  .max(127)
  .regex(/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/)
  .meta({
    description: 'Declared type sent with the upload; the real type is detected from the content',
  });
const uploadRequest = z.strictObject({
  fileName: cleanText(1, 255),
  contentType: mime,
  sizeBytes: z.int().min(1),
});
const uploadResponse = z
  .object({
    fileId: z.uuid(),
    maxBytes: z.int(),
    upload: z.object({
      url: z.string().meta({
        description: 'POST a multipart form: all fields, then the file as the last field "file"',
      }),
      fields: z.record(z.string(), z.string()),
      expiresAt: z.iso.datetime(),
    }),
  })
  .meta({ id: 'FileUpload' });
const fileSchema = z
  .object({
    id: z.uuid(),
    originalName: z.string(),
    mime: z.string().meta({ description: 'Detected from the content' }),
    sizeBytes: z.int(),
    sha256: z.string().nullable(),
    status: z.enum(['pending', 'ready', 'failed']),
  })
  .meta({ id: 'ResourceFile' });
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

const downloadQuery = z.object({
  disposition: z
    .enum(['attachment', 'inline'])
    .default('attachment')
    .meta({ description: 'inline: open in the browser (PDF and images only)' }),
});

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
    processingStatus: z.enum(['none', 'pending', 'processing', 'done', 'failed']),
    processingError: z.string().nullable(),
    file: fileSchema.nullable(),
    embed: z
      .object({
        provider: z.enum(['youtube', 'vimeo']),
        videoId: z.string(),
        embedUrl: z.string().meta({ description: 'The only URL a client may put in an iframe' }),
        startSeconds: z.int().nullable(),
      })
      .nullable()
      .meta({ description: 'Videos: player for YouTube (youtube-nocookie) or Vimeo (dnt=1)' }),
    link: z
      .object({
        title: z.string().nullable(),
        description: z.string().nullable(),
        siteName: z.string().nullable(),
        image: z
          .string()
          .nullable()
          .meta({ description: 'Address only; the image is not fetched or proxied' }),
        finalUrl: z.string(),
        fetchedAt: z.iso.datetime(),
      })
      .nullable()
      .meta({
        description: 'Page metadata fetched for links (null before fetching or after a failure)',
      }),
    extract: z
      .object({ chars: z.int(), truncated: z.boolean(), pages: z.int().nullable() })
      .nullable()
      .meta({
        description: 'Text extracted from the file (searchable with the "text" filter field)',
      }),
    duplicateOf: z
      .uuid()
      .nullable()
      .meta({ description: 'Older resource with a file of identical content' }),
    tagIds: z.array(z.uuid()),
    ...timestamps,
  })
  .meta({ id: 'Resource' });

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const linkOf = (metadata: unknown) => {
  const l = (metadata as Record<string, unknown>)['link'] as Record<string, unknown> | undefined;
  const finalUrl = str(l?.['finalUrl']);
  const fetchedAt = str(l?.['fetchedAt']);
  if (!l || !finalUrl || !fetchedAt) return null;
  return {
    title: str(l['title']),
    description: str(l['description']),
    siteName: str(l['siteName']),
    image: str(l['image']),
    finalUrl,
    fetchedAt,
  };
};

const embedOf = (metadata: unknown) => {
  const e = (metadata as Record<string, unknown>)['embed'] as Record<string, unknown> | undefined;
  const provider = e?.['provider'];
  const videoId = str(e?.['videoId']);
  const embedUrl = str(e?.['embedUrl']);
  if ((provider !== 'youtube' && provider !== 'vimeo') || !videoId || !embedUrl) return null;
  const start = e?.['startSeconds'];
  return {
    provider,
    videoId,
    embedUrl,
    startSeconds: typeof start === 'number' ? start : null,
  } as const;
};

const extractOf = (
  metadata: unknown,
): { chars: number; truncated: boolean; pages: number | null } | null => {
  const e = (metadata as Record<string, unknown>)['extract'] as
    { chars?: unknown; truncated?: unknown; pages?: unknown } | undefined;
  if (!e || typeof e.chars !== 'number') return null;
  return {
    chars: e.chars,
    truncated: e.truncated === true,
    pages: typeof e.pages === 'number' ? e.pages : null,
  };
};

const resourceDto = (r: ResourceWithTags) => ({
  id: r.id,
  type: r.type as z.infer<typeof resourceSchema>['type'],
  title: r.title,
  description: r.description,
  folderId: r.folder_id,
  url: r.url,
  urlHost: r.url_host,
  bodyMd: r.body_md,
  processingStatus: r.processing_status as z.infer<typeof resourceSchema>['processingStatus'],
  processingError: r.processing_error,
  file: r.file
    ? {
        id: r.file.id,
        originalName: r.file.original_name,
        mime: r.file.mime,
        sizeBytes: Number(r.file.size_bytes),
        sha256: r.file.sha256,
        status: r.file.status as 'pending' | 'ready' | 'failed',
      }
    : null,
  embed: embedOf(r.metadata),
  link: linkOf(r.metadata),
  extract: extractOf(r.metadata),
  duplicateOf:
    typeof (r.metadata as Record<string, unknown>)['duplicateOf'] === 'string'
      ? ((r.metadata as Record<string, unknown>)['duplicateOf'] as string)
      : null,
  tagIds: r.tagIds,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

@Controller('resources')
export class ResourcesController {
  constructor(
    private readonly library: LibraryService,
    private readonly files: ResourceFilesService,
  ) {}

  @Post('uploads')
  @HttpCode(201)
  @Endpoint({
    summary:
      'Start a file upload (reserves storage space; returns a presigned POST to object storage)',
    tags: ['Resources'],
    body: uploadRequest,
    response: uploadResponse,
    status: 201,
    errors: [422],
  })
  async upload(@CurrentUser() user: UserContext, @ValidBody() body: z.infer<typeof uploadRequest>) {
    return this.files.requestUpload(user.userId, body);
  }

  @Post(':id/reprocess')
  @HttpCode(200)
  @Endpoint({
    summary: 'Process a file (hash, duplicates, text extraction) or fetch link metadata again',
    tags: ['Resources'],
    params: idParams,
    response: resourceSchema,
    errors: [404, 409, 422],
  })
  async reprocess(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    return resourceDto(await this.library.reprocess(user.userId, id));
  }

  @Get(':id/download')
  @Endpoint({
    summary: 'Short-lived download link for the file of a file resource',
    tags: ['Resources'],
    params: idParams,
    query: downloadQuery,
    response: downloadSchema,
    errors: [404, 409, 422],
  })
  async download(
    @CurrentUser() user: UserContext,
    @ValidParams() { id }: { id: string },
    @ValidQuery() q: z.infer<typeof downloadQuery>,
  ) {
    return this.library.download(user.userId, id, q.disposition);
  }

  @Post()
  @HttpCode(201)
  @Endpoint({
    summary: 'Create a document, link, video, diagram or file',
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
