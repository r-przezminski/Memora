import { Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { cleanText, idParams, iso } from '../common/api.js';
import { Endpoint, ValidBody, ValidParams } from '../http/endpoint.js';
import { CurrentUser, type UserContext } from '../identity/session.guard.js';
import { EXPORT_FORMATS, ExportService, type ExportJobRow } from './export.service.js';
import { IMPORT_FORMATS } from './import-plan.js';
import { IMPORT_CONTENT_TYPES, ImportService, type ImportJobRow } from './import.service.js';

// Import i eksport przez HTTP (pkt 8, D-66, D-68). Plik importu trafia do S3 bezpośrednio
// z przeglądarki (presigned POST); wynik eksportu pobierany przez krótkotrwały link.
// Zadania przetwarza worker; klient odpytuje GET /imports/{id} i /exports/{id}.

const timestamp = z.iso.datetime();

const importJobSchema = z
  .object({
    id: z.uuid(),
    format: z.enum(IMPORT_FORMATS),
    status: z.enum([
      'uploaded',
      'parsing',
      'preview_ready',
      'confirmed',
      'importing',
      'done',
      'failed',
      'cancelled',
    ]),
    fileId: z.uuid().nullable(),
    options: z.record(z.string(), z.unknown()),
    report: z.record(z.string(), z.unknown()).nullable().meta({
      description:
        'Preview (counts, planned creates/updates/skips, row errors, detected mapping) or import progress and result',
    }),
    error: z.string().nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
    finishedAt: timestamp.nullable(),
  })
  .meta({ id: 'ImportJob' });

const exportJobSchema = z
  .object({
    id: z.uuid(),
    format: z.enum(EXPORT_FORMATS),
    status: z.enum(['queued', 'running', 'done', 'failed']),
    filter: z.record(z.string(), z.unknown()).nullable(),
    report: z.record(z.string(), z.unknown()).nullable(),
    error: z.string().nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
    finishedAt: timestamp.nullable(),
  })
  .meta({ id: 'ExportJob' });

const uploadRequest = z.strictObject({
  fileName: cleanText(1, 255),
  contentType: z.enum(IMPORT_CONTENT_TYPES),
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
      expiresAt: timestamp,
    }),
  })
  .meta({ id: 'ImportUpload' });

const createImport = z.strictObject({
  fileId: z.uuid(),
  format: z.enum(IMPORT_FORMATS),
  options: z.record(z.string(), z.unknown()).optional().meta({
    description:
      'Format options (encoding, duplicatePolicy, folderId; CSV/TSV: delimiter, hasHeader, template, columns; native: restoreSettings)',
  }),
  idempotencyKey: z
    .string()
    .min(1)
    .max(200)
    .meta({ description: 'Retrying with the same key returns the same import' }),
});
const updateImportOptions = z.strictObject({ options: z.record(z.string(), z.unknown()) });
const createExport = z.strictObject({
  format: z.enum(EXPORT_FORMATS),
  filter: z.record(z.string(), z.unknown()).optional().meta({
    description: 'Card filter (not for native_json): notes with at least one matching card',
  }),
});
const downloadSchema = z
  .object({ url: z.string(), expiresAt: timestamp, fileName: z.string() })
  .meta({ id: 'Download' });

const importDto = (j: ImportJobRow) => ({
  id: j.id,
  format: j.format as (typeof IMPORT_FORMATS)[number],
  status: j.status as z.infer<typeof importJobSchema>['status'],
  fileId: j.file_id,
  options: j.options as Record<string, unknown>,
  report: (j.report as Record<string, unknown> | null) ?? null,
  error: j.error,
  createdAt: iso(j.created_at),
  updatedAt: iso(j.updated_at),
  finishedAt: j.finished_at ? iso(j.finished_at) : null,
});

const exportDto = (j: ExportJobRow) => ({
  id: j.id,
  format: j.format as (typeof EXPORT_FORMATS)[number],
  status: j.status as z.infer<typeof exportJobSchema>['status'],
  filter: (j.filter as Record<string, unknown> | null) ?? null,
  report: (j.report as Record<string, unknown> | null) ?? null,
  error: j.error,
  createdAt: iso(j.created_at),
  updatedAt: iso(j.updated_at),
  finishedAt: j.finished_at ? iso(j.finished_at) : null,
});

@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ImportService) {}

  @Post('uploads')
  @HttpCode(201)
  @Endpoint({
    summary: 'Start a file upload for an import (returns a presigned POST to object storage)',
    tags: ['Import'],
    body: uploadRequest,
    response: uploadResponse,
    status: 201,
  })
  async upload(@CurrentUser() user: UserContext, @ValidBody() body: z.infer<typeof uploadRequest>) {
    return this.imports.requestUpload(user.userId, body);
  }

  @Post()
  @HttpCode(201)
  @Endpoint({
    summary: 'Create an import from an uploaded file; the worker prepares a preview',
    tags: ['Import'],
    body: createImport,
    response: importJobSchema,
    status: 201,
    errors: [409, 422],
  })
  async create(@CurrentUser() user: UserContext, @ValidBody() body: z.infer<typeof createImport>) {
    return importDto(
      await this.imports.createJob(user.userId, { ...body, options: body.options ?? {} }),
    );
  }

  @Get()
  @Endpoint({ summary: 'Recent imports', tags: ['Import'], response: z.array(importJobSchema) })
  async list(@CurrentUser() user: UserContext) {
    return (await this.imports.list(user.userId)).map(importDto);
  }

  @Get(':id')
  @Endpoint({
    summary: 'Import status, preview or result',
    tags: ['Import'],
    params: idParams,
    response: importJobSchema,
    errors: [404],
  })
  async get(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    return importDto(await this.imports.get(user.userId, id));
  }

  @Patch(':id/options')
  @Endpoint({
    summary:
      'Change options (e.g. column mapping) after the preview; the file is parsed again without re-uploading',
    tags: ['Import'],
    params: idParams,
    body: updateImportOptions,
    response: importJobSchema,
    errors: [404, 409, 422],
  })
  async updateOptions(
    @CurrentUser() user: UserContext,
    @ValidParams() { id }: { id: string },
    @ValidBody() body: z.infer<typeof updateImportOptions>,
  ) {
    return importDto(await this.imports.updateOptions(user.userId, id, body.options));
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @Endpoint({
    summary: 'Confirm the preview and write the import',
    tags: ['Import'],
    params: idParams,
    response: importJobSchema,
    errors: [404, 409],
  })
  async confirm(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    return importDto(await this.imports.confirm(user.userId, id));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Endpoint({
    summary: 'Cancel an import before writing starts',
    tags: ['Import'],
    params: idParams,
    response: importJobSchema,
    errors: [404, 409],
  })
  async cancel(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    return importDto(await this.imports.cancel(user.userId, id));
  }
}

@Controller('exports')
export class ExportsController {
  constructor(private readonly exportsSvc: ExportService) {}

  @Post()
  @HttpCode(201)
  @Endpoint({
    summary:
      'Start an export (native JSON backup, or CSV/TSV/Markdown/Anki optionally filtered by cards)',
    tags: ['Export'],
    body: createExport,
    response: exportJobSchema,
    status: 201,
    errors: [422],
  })
  async create(@CurrentUser() user: UserContext, @ValidBody() body: z.infer<typeof createExport>) {
    return exportDto(await this.exportsSvc.create(user.userId, body));
  }

  @Get()
  @Endpoint({ summary: 'Recent exports', tags: ['Export'], response: z.array(exportJobSchema) })
  async list(@CurrentUser() user: UserContext) {
    return (await this.exportsSvc.list(user.userId)).map(exportDto);
  }

  @Get(':id')
  @Endpoint({
    summary: 'Export status and report',
    tags: ['Export'],
    params: idParams,
    response: exportJobSchema,
    errors: [404],
  })
  async get(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    return exportDto(await this.exportsSvc.get(user.userId, id));
  }

  @Get(':id/download')
  @Endpoint({
    summary: 'Short-lived download link for a finished export',
    tags: ['Export'],
    params: idParams,
    response: downloadSchema,
    errors: [404, 409],
  })
  async download(@CurrentUser() user: UserContext, @ValidParams() { id }: { id: string }) {
    return this.exportsSvc.download(user.userId, id);
  }
}
