import type supertest from 'supertest';
import { setTimeout as sleep } from 'node:timers/promises';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_CSV_LIMITS } from '../../src/import-export/csv.js';
import {
  ExportService,
  type ExportFormat,
  type ExportJobRow,
} from '../../src/import-export/export.service.js';
import { ImportService, type ImportJobRow } from '../../src/import-export/import.service.js';
import type { ImportFormat } from '../../src/import-export/import-plan.js';
import { parseNative } from '../../src/import-export/native-format.js';
import { parseAnki } from '../../src/import-export/parse-anki.js';
import { parseMarkdown } from '../../src/import-export/parse-markdown.js';
import { parseTabular, tabularOptionsSchema } from '../../src/import-export/parse-tabular.js';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 2d: eksport natywny i tekstowy (strumieniowo do MinIO, pobranie presigned URL) oraz
// round-trip eksport → import na czystym koncie daje identyczny stan.

let t: TestApp;
let exportsSvc: ExportService;
let importsSvc: ImportService;
let A: { agent: supertest.Agent; userId: string };

const TAGGED = 'egzamin';

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({ env: { IMPORT_BATCH_SIZE: '10' } });
  exportsSvc = t.app.get(ExportService);
  importsSvc = t.app.get(ImportService);
  A = await registeredUser(t);
  await seedAccount(A.agent);
});

afterAll(async () => {
  await t?.close();
});

const ok = <T>(res: { status: number; body: unknown }, status = 200): T => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res.body as T;
};

/** Konto z różnorodnymi danymi (przez prawdziwe API): foldery, tagi, zasoby, notatki, powtórki, filtr, ustawienia. */
async function seedAccount(a: supertest.Agent): Promise<void> {
  await a.patch('/api/v1/me').send({ timezone: 'Europe/Warsaw', dayStartHour: 5 });
  await a
    .patch('/api/v1/me/settings')
    .send({ newPerDay: 15, desiredRetention: 0.92, study: { newCardOrder: 'after' } });
  const bio = ok<{ id: string }>(
    await a.post('/api/v1/folders').send({ name: 'Biologia' }),
    201,
  ).id;
  const cell = ok<{ id: string }>(
    await a.post('/api/v1/folders').send({ name: 'Komórka', parentId: bio }),
    201,
  ).id;
  const tag = ok<{ id: string }>(
    await a.post('/api/v1/tags').send({ name: TAGGED, color: '#336699' }),
    201,
  ).id;
  const diagram = ok<{ id: string }>(
    await a.post('/api/v1/resources').send({
      type: 'diagram',
      title: 'Cykl',
      bodyMd: 'graph TD; A-->B',
      folderId: bio,
      tagIds: [tag],
    }),
    201,
  ).id;
  await a
    .post('/api/v1/resources')
    .send({ type: 'link', title: 'Film', url: 'https://www.youtube.com/watch?v=1' });
  for (let i = 0; i < 23; i++) {
    await a.post('/api/v1/notes').send({
      template: 'basic',
      fields: { front: `Pytanie ${i}`, back: `Odpowiedź ${i}` },
      folderId: i % 3 === 0 ? null : i % 3 === 1 ? bio : cell,
      tagIds: i % 2 === 0 ? [tag] : [],
    });
  }
  await a
    .post('/api/v1/notes')
    .send({ template: 'basic', fields: { front: '=SUM(1;2)', back: 'formuła' }, tagIds: [tag] });
  await a.post('/api/v1/notes').send({
    template: 'basic_reverse',
    fields: { front: 'Mitochondrium', back: 'centrum\nenergetyczne' },
  });
  await a.post('/api/v1/notes').send({
    template: 'cloze',
    fields: { text: 'Kolor {{c1::żółci}} i {{c2::krwi}}', extra: 'Dodatkowe' },
    folderId: cell,
  });
  const sourced = ok<{ id: string; cards: { id: string }[] }>(
    await a.post('/api/v1/notes').send({
      template: 'basic',
      fields: { front: 'Węzeł A', back: 'start' },
      sourceResourceId: diagram,
      sourceAnchor: { type: 'node', id: 'A' },
    }),
    201,
  );
  // historia: jedna odpowiedź zostaje, druga cofnięta (unieważniona → nie trafia do eksportu)
  const card = sourced.cards[0]?.id as string;
  await a
    .post('/api/v1/study/answer')
    .send({ cardId: card, logId: uuidv7(), rating: 3, reviewedAt: new Date().toISOString() });
  const undone = uuidv7();
  await a
    .post('/api/v1/study/answer')
    .send({ cardId: card, logId: undone, rating: 1, reviewedAt: new Date().toISOString() });
  await a.post('/api/v1/study/undo').send({ logId: undone });
  // usunięta notatka nie trafia do eksportu
  const gone = ok<{ id: string }>(
    await a
      .post('/api/v1/notes')
      .send({ template: 'basic', fields: { front: 'Usunięta', back: 'x' } }),
    201,
  ).id;
  await a.delete(`/api/v1/notes/${gone}`);
  await a.post('/api/v1/saved-filters').send({
    name: 'Egzamin',
    definition: { v: 1, target: 'card', where: { field: 'tags', cond: 'hasAny', value: [tag] } },
  });
}

async function runExport(
  userId: string,
  format: ExportFormat,
  filter?: Record<string, unknown>,
): Promise<{ job: ExportJobRow; body: string }> {
  const created = await exportsSvc.create(userId, { format, filter });
  let job = created;
  for (let i = 0; i < 150 && job.status !== 'done' && job.status !== 'failed'; i++) {
    await sleep(100);
    job = await exportsSvc.get(userId, created.id);
  }
  expect(job.status).toBe('done');
  const link = await exportsSvc.download(userId, job.id);
  const res = await fetch(link.url);
  expect(res.status).toBe(200);
  expect(res.headers.get('content-disposition')).toContain('attachment');
  return { job, body: await res.text() };
}

async function runImport(
  userId: string,
  content: string,
  format: ImportFormat,
  contentType: string,
): Promise<ImportJobRow> {
  const { fileId, upload } = await importsSvc.requestUpload(userId, {
    fileName: 'x',
    contentType: contentType as 'text/csv',
  });
  const form = new FormData();
  for (const [k, v] of Object.entries(upload.fields)) form.append(k, v);
  form.append('file', new Blob([content], { type: contentType }));
  expect((await fetch(upload.url, { method: 'POST', body: form })).status).toBeLessThan(300);
  const created = await importsSvc.createJob(userId, {
    fileId,
    format,
    options: {},
    idempotencyKey: uuidv7(),
  });
  const wait = async (statuses: string[]) => {
    for (let i = 0; i < 200; i++) {
      const j = await importsSvc.get(userId, created.id);
      if (statuses.includes(j.status)) return j;
      await sleep(100);
    }
    throw new Error('timeout');
  };
  const preview = await wait(['preview_ready', 'failed']);
  expect(preview.status, preview.error ?? '').toBe('preview_ready');
  await importsSvc.confirm(userId, created.id);
  return wait(['done', 'failed']);
}

/** Stan danych konta (bez user_id i kolumn czysto technicznych), czasy z mikrosekundami. */
async function snapshot(userId: string): Promise<Record<string, unknown[]>> {
  const ts = (c: string) => `to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')`;
  const q = (sqlText: string) => t.db.query(sqlText, [userId]);
  return {
    settings: await q(
      `SELECT u.timezone, u.day_start_hour, s.new_per_day, s.reviews_per_day, s.desired_retention, s.fsrs_params, s.preferences
       FROM users u JOIN user_settings s ON s.user_id = u.id WHERE u.id = $1`,
    ),
    folders: await q(
      `SELECT id, parent_id, name, position, ${ts('created_at')} c, ${ts('updated_at')} u FROM folders WHERE user_id = $1 AND deleted_at IS NULL ORDER BY id`,
    ),
    tags: await q(
      `SELECT id, name, color, ${ts('created_at')} c, ${ts('updated_at')} u FROM tags WHERE user_id = $1 AND deleted_at IS NULL ORDER BY id`,
    ),
    resources: await q(
      `SELECT id, type, title, description, folder_id, url, url_normalized, url_host, body_md, metadata, search_text, ${ts('created_at')} c, ${ts('updated_at')} u
       FROM resources WHERE user_id = $1 AND deleted_at IS NULL ORDER BY id`,
    ),
    resourceTags: await q(
      `SELECT resource_id, tag_id FROM resource_tags WHERE user_id = $1 ORDER BY 1, 2`,
    ),
    notes: await q(
      `SELECT id, folder_id, template, fields, source_resource_id, source_anchor, source_reveal, external_id, dedupe_key, search_text, ${ts('created_at')} c, ${ts('updated_at')} u
       FROM notes WHERE user_id = $1 AND deleted_at IS NULL ORDER BY id`,
    ),
    noteTags: await q(
      `SELECT nt.note_id, nt.tag_id FROM note_tags nt JOIN notes n ON n.user_id = nt.user_id AND n.id = nt.note_id WHERE nt.user_id = $1 AND n.deleted_at IS NULL ORDER BY 1, 2`,
    ),
    cards: await q(
      `SELECT c.id, c.note_id, c.ord, c.state, ${ts('c.due')} due, c.stability, c.difficulty, c.scheduled_days, c.learning_steps, c.reps, c.lapses,
              ${ts('c.last_review_at')} last, ${ts('c.suspended_at')} susp, ${ts('c.buried_until')} buried, ${ts('c.created_at')} c, ${ts('c.updated_at')} u
       FROM cards c JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL ORDER BY c.id`,
    ),
    reviewLogs: await q(
      `SELECT l.id, l.card_id, l.rating, ${ts('l.reviewed_at')} r, ${ts('l.received_at')} rec, l.duration_ms, l.mode, l.affects_schedule, l.state_before,
              ${ts('l.due_before')} db, l.stability_before, l.difficulty_before, l.scheduled_days_before, l.learning_steps_before, l.reps_before, l.lapses_before,
              ${ts('l.last_review_before')} lrb, l.buried_siblings, ${ts('l.buried_until_set')} bus
       FROM review_logs l WHERE l.user_id = $1 AND NOT EXISTS (SELECT 1 FROM review_voids v WHERE v.user_id = l.user_id AND v.log_id = l.id) ORDER BY l.id`,
    ),
    savedFilters: await q(
      `SELECT id, target, name, version, definition, position, ${ts('created_at')} c, ${ts('updated_at')} u FROM saved_filters WHERE user_id = $1 AND deleted_at IS NULL ORDER BY id`,
    ),
  };
}

describe.skipIf(!e2eAvailable)('native export', () => {
  it('is a valid native file with only live data and without undone answers', async () => {
    const { job, body } = await runExport(A.userId, 'native_json');
    const parsed = parseNative(body, 1000);
    expect(parsed.ok, JSON.stringify(parsed)).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.notes).toHaveLength(27);
    expect(parsed.data.notes.map((n) => n.fields['front'])).not.toContain('Usunięta');
    expect(parsed.data.reviewLogs).toHaveLength(1);
    expect(parsed.data.reviewLogs[0]?.reviewedAt).toMatch(/\.\d{6}Z$/);
    expect(job.report).toMatchObject({
      notes: 27,
      reviewLogs: 1,
      folders: 2,
      tags: 1,
      resources: 2,
      savedFilters: 1,
    });
    const [file] = await t.db.query<{ storage_key: string; sha256: string }>(
      `SELECT storage_key, sha256 FROM files WHERE user_id = $1 AND id = $2`,
      [A.userId, job.file_id],
    );
    expect(file?.storage_key.startsWith(`${A.userId}/exports/`)).toBe(true);
    expect(file?.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('round-trip: export → import into a clean account gives an identical state', async () => {
    const { body } = await runExport(A.userId, 'native_json');
    const B = await registeredUser(t);
    const job = await runImport(B.userId, body, 'native_json', 'application/json');
    expect(job.status, job.error ?? '').toBe('done');
    const a = await snapshot(A.userId);
    // migawka nie może być pusta (inaczej porównanie byłoby pozorne)
    expect(a['notes']).toHaveLength(27);
    expect(a['cards']).toHaveLength(29); // 23 + 1 + 2 (reverse) + 2 (cloze) + 1
    expect(a['reviewLogs']).toHaveLength(1);
    expect(a['folders']).toHaveLength(2);
    expect(a['resources']).toHaveLength(2);
    expect(a['noteTags']?.length).toBeGreaterThan(10);
    expect(await snapshot(B.userId)).toEqual(a);
  });
});

describe.skipIf(!e2eAvailable)('text exports', () => {
  it('CSV with a card filter: only matching notes, formulas neutralized, re-import idempotent', async () => {
    const filter = {
      v: 1,
      target: 'card',
      where: { field: 'tags', cond: 'hasAny', value: [await tagId(A.userId)] },
    };
    const { job, body } = await runExport(A.userId, 'csv', filter);
    expect(body).toContain(`'=SUM(1;2)`);
    const parsed = parseTabular(body, tabularOptionsSchema.parse({}), DEFAULT_CSV_LIMITS);
    expect(parsed.errors).toEqual([]);
    expect(parsed.notes).toHaveLength(13); // 12 z pętli (parzyste i) + formuła
    expect(
      parsed.notes.find(
        (n) =>
          n.externalId?.startsWith('memora:') &&
          (n.fields as { front?: string }).front === '=SUM(1;2)',
      ),
    ).toBeDefined();
    expect(job.report).toMatchObject({ notes: 13 });

    const C = await registeredUser(t);
    const first = await runImport(C.userId, body, 'csv', 'text/csv');
    expect((first.report as { result: { create: number } }).result.create).toBe(13);
    const again = await runImport(C.userId, body, 'csv', 'text/csv');
    expect((again.report as { result: { create: number; skip: number } }).result).toMatchObject({
      create: 0,
      skip: 13,
    });
    const [folders] = await t.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM folders WHERE user_id = $1`,
      [C.userId],
    );
    expect(folders?.n).toBe(2); // Biologia/Komórka odtworzone ze ścieżek
  });

  it('TSV, Markdown and Anki exports parse back with all notes (pages of 10)', async () => {
    const tsv = parseTabular(
      (await runExport(A.userId, 'tsv')).body,
      tabularOptionsSchema.parse({ delimiter: '\t' }),
      DEFAULT_CSV_LIMITS,
    );
    expect(tsv.notes).toHaveLength(27);
    expect(new Set(tsv.notes.map((n) => n.externalId)).size).toBe(27);

    const md = await runExport(A.userId, 'markdown');
    const parsedMd = parseMarkdown(md.body, 1000);
    expect(parsedMd.errors).toEqual([]);
    expect(parsedMd.notes).toHaveLength(27);
    expect(parsedMd.notes.find((n) => n.template === 'basic_reverse')?.fields).toEqual({
      front: 'Mitochondrium',
      back: 'centrum\nenergetyczne',
    });
    expect(md.job.report).toMatchObject({ notes: 27, extrasDropped: 1 });

    const anki = parseAnki((await runExport(A.userId, 'anki_text')).body, DEFAULT_CSV_LIMITS);
    expect(anki.errors).toEqual([]);
    expect(anki.notes).toHaveLength(27);
    expect(anki.notes.find((n) => n.template === 'cloze')).toMatchObject({
      fields: { text: 'Kolor {{c1::żółci}} i {{c2::krwi}}', extra: 'Dodatkowe' },
      folderPath: ['Biologia', 'Komórka'],
    });
  });
});

describe.skipIf(!e2eAvailable)('export API rules', () => {
  it('native exports cannot be filtered; download only when done; isolation', async () => {
    await expect(
      exportsSvc.create(A.userId, { format: 'native_json', filter: { v: 1, target: 'card' } }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(
      exportsSvc.create(A.userId, { format: 'csv', filter: { v: 1, target: 'resource' } }),
    ).rejects.toMatchObject({ code: 'TARGET_MISMATCH' });
    const job = await exportsSvc.create(A.userId, { format: 'csv' });
    const other = await registeredUser(t);
    await expect(exportsSvc.get(other.userId, job.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(exportsSvc.download(other.userId, job.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

async function tagId(userId: string): Promise<string> {
  const [row] = await t.db.query<{ id: string }>(
    `SELECT id FROM tags WHERE user_id = $1 AND name = $2`,
    [userId, TAGGED],
  );
  return row?.id ?? '';
}
