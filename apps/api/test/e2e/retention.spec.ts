import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type supertest from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ExportService } from '../../src/import-export/export.service.js';
import { ImportService } from '../../src/import-export/import.service.js';
import { JobsService } from '../../src/jobs/jobs.module.js';
import { RetentionService, type RetentionReport } from '../../src/maintenance/retention.service.js';
import { StorageService } from '../../src/storage/storage.service.js';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';
import { PNG_1PX } from '../support/fixtures.js';
import { put, reserve, uploaded, type Upload } from '../support/files.js';

// Etap 7b (D-92): retencja na prawdziwym PostgreSQL 17 i MinIO. Zegar przesuwany parametrem
// `now`: po 0 h nic nie znika; po 2 dniach porzucone rezerwacje i obiekty S3 bez wiersza; po
// 8 dniach zakończone importy i eksporty z plikami; po 31 dniach miękko usunięte rekordy
// (z plikami i historią), przy czym żywe dane obu kont zostają bez zmian.

let t: TestApp;
let retention: RetentionService;
let storage: StorageService;
type User = { agent: supertest.Agent; userId: string };
let A: User;
let B: User;

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const at = (ms: number) => ({ now: new Date(Date.now() + ms) });

const ok = <T>(res: { status: number; body: unknown }, status = 200): T => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res.body as T;
};

/** Stan, który retencja ma zostawić: żywe rekordy konta i to, co od nich zależy. */
async function liveSnapshot(userId: string): Promise<Record<string, unknown>> {
  const one = async (q: string) =>
    (await t.db.query<{ n: string }>(q, [userId]))[0]?.n ?? 'missing';
  const live = (table: string) =>
    one(`SELECT count(*) AS n FROM ${table} WHERE user_id = $1 AND deleted_at IS NULL`);
  return {
    folders: await live('folders'),
    tags: await live('tags'),
    resources: await live('resources'),
    notes: await live('notes'),
    cards: await live('cards'),
    savedFilters: await live('saved_filters'),
    files: await one(
      `SELECT count(*) AS n FROM files f WHERE f.user_id = $1 AND EXISTS (
         SELECT 1 FROM resources r WHERE r.user_id = f.user_id AND r.file_id = f.id
            AND r.deleted_at IS NULL)`,
    ),
    reviewLogs: await one(
      `SELECT count(*) AS n FROM review_logs l JOIN cards c
          ON c.user_id = l.user_id AND c.id = l.card_id
        WHERE l.user_id = $1 AND c.deleted_at IS NULL`,
    ),
    noteTags: await one(
      `SELECT count(*) AS n FROM note_tags x JOIN notes n ON n.user_id = x.user_id AND n.id = x.note_id
        WHERE x.user_id = $1 AND n.deleted_at IS NULL`,
    ),
    settings: await one(`SELECT count(*) AS n FROM user_settings WHERE user_id = $1`),
  };
}

/** Miękko usunięte rekordy wszystkich kont (po pełnym przejściu: zero). */
async function softDeletedLeft(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const table of [
    'folders',
    'tags',
    'resources',
    'notes',
    'cards',
    'saved_filters',
    'files',
  ]) {
    const [r] = await t.db.query<{ n: string }>(
      `SELECT count(*) AS n FROM ${table} WHERE deleted_at IS NOT NULL`,
    );
    out[table] = Number(r?.n ?? 0);
  }
  return out;
}

const exists = async (key: string) => (await storage.head(key)) !== null;
const keyOf = async (userId: string, fileId: string) =>
  (
    await t.db.query<{ storage_key: string }>(
      `SELECT storage_key FROM files WHERE user_id = $1 AND id = $2`,
      [userId, fileId],
    )
  )[0]?.storage_key as string;

const seen: Record<string, string> = {};

async function seed(u: User): Promise<void> {
  const a = u.agent;
  const live = ok<{ id: string }>(await a.post('/api/v1/folders').send({ name: 'Żywy' }), 201).id;
  const old = ok<{ id: string }>(await a.post('/api/v1/folders').send({ name: 'Stary' }), 201).id;
  const sub = ok<{ id: string }>(
    await a.post('/api/v1/folders').send({ name: 'Pod', parentId: old }),
    201,
  ).id;
  const tag = ok<{ id: string }>(await a.post('/api/v1/tags').send({ name: 'żywy' }), 201).id;
  const goneTag = ok<{ id: string }>(await a.post('/api/v1/tags').send({ name: 'stary' }), 201).id;

  // Plik żywy i plik usunięty (zasób miękko usunięty).
  const liveFile = await uploaded(a, 'zywy.png', PNG_1PX, 'image/png');
  ok(
    await a.post('/api/v1/resources').send({ type: 'file', fileId: liveFile, folderId: live }),
    201,
  );
  const goneFile = await uploaded(a, 'stary.png', PNG_1PX, 'image/png');
  const goneFileRes = ok<{ id: string }>(
    await a.post('/api/v1/resources').send({ type: 'file', fileId: goneFile }),
    201,
  ).id;

  // Zasób usunięty, na który wskazuje żywa notatka z kotwicą.
  const doomed = ok<{ id: string }>(
    await a.post('/api/v1/resources').send({ type: 'document', title: 'Źródło', bodyMd: '# Cykl' }),
    201,
  ).id;
  const sourced = ok<{ id: string }>(
    await a.post('/api/v1/notes').send({
      template: 'basic',
      fields: { front: 'Ze źródłem', back: 'x' },
      folderId: live,
      tagIds: [tag],
      sourceResourceId: doomed,
      sourceAnchor: { type: 'heading', slug: 'cykl' },
    }),
    201,
  ).id;

  // Zawartość usuwanego drzewa folderów.
  await a
    .post('/api/v1/notes')
    .send({ template: 'basic', fields: { front: 'W Pod', back: 'x' }, folderId: sub });
  await a
    .post('/api/v1/resources')
    .send({ type: 'document', title: 'W Starym', bodyMd: 'x', folderId: old });

  // Karta usunięta zmianą treści notatki (luka c2) – z historią powtórek.
  const cloze = ok<{ id: string; cards: { id: string; ord: number }[] }>(
    await a
      .post('/api/v1/notes')
      .send({ template: 'cloze', fields: { text: '{{c1::a}} {{c2::b}}' }, tagIds: [goneTag] }),
    201,
  );
  const answer = async (cardId: string) =>
    ok(
      await a
        .post('/api/v1/study/answer')
        .send({ cardId, logId: uuidv7(), rating: 3, reviewedAt: new Date().toISOString() }),
    );
  for (const c of cloze.cards) await answer(c.id);
  ok(await a.patch(`/api/v1/notes/${cloze.id}`).send({ fields: { text: '{{c1::a}} b' } }));

  // Notatka usunięta (z historią).
  const gone = ok<{ id: string; cards: { id: string }[] }>(
    await a
      .post('/api/v1/notes')
      .send({ template: 'basic', fields: { front: 'Usunięta', back: 'x' } }),
    201,
  );
  await answer(gone.cards[0]?.id as string);

  const filter = ok<{ id: string }>(
    await a.post('/api/v1/saved-filters').send({
      name: 'Stary',
      definition: { v: 1, target: 'card', where: { field: 'tags', cond: 'hasAny', value: [tag] } },
    }),
    201,
  ).id;

  // Usunięcia.
  ok(await a.delete(`/api/v1/folders/${old}?contents=delete`), 204);
  ok(await a.delete(`/api/v1/resources/${goneFileRes}`), 204);
  ok(await a.delete(`/api/v1/resources/${doomed}`), 204);
  ok(await a.delete(`/api/v1/notes/${gone.id}`), 204);
  ok(await a.delete(`/api/v1/tags/${goneTag}`), 204);
  ok(await a.delete(`/api/v1/saved-filters/${filter}`), 204);

  seen[`${u.userId}:sourced`] = sourced;
  seen[`${u.userId}:liveFile`] = await keyOf(u.userId, liveFile);
  seen[`${u.userId}:goneFile`] = await keyOf(u.userId, goneFile);
}

/** Zakończony import i eksport (pliki w S3) oraz porzucona rezerwacja z wgranym plikiem. */
async function transfers(u: User): Promise<void> {
  const imports = t.app.get(ImportService);
  const exports = t.app.get(ExportService);
  const { fileId, upload } = await imports.requestUpload(u.userId, {
    fileName: 'import.csv',
    contentType: 'text/csv',
  });
  const form = new FormData();
  for (const [k, v] of Object.entries(upload.fields)) form.append(k, v);
  form.append('file', new Blob(['front,back\nKot,cat\n'], { type: 'text/csv' }));
  expect((await fetch(upload.url, { method: 'POST', body: form })).status).toBeLessThan(300);
  const job = await imports.createJob(u.userId, {
    fileId,
    format: 'csv',
    options: {},
    idempotencyKey: uuidv7(),
  });
  const wait = async <T extends { status: string }>(load: () => Promise<T>, done: string[]) => {
    for (let i = 0; i < 150; i++) {
      const j = await load();
      if (done.includes(j.status)) return j;
      await sleep(100);
    }
    throw new Error('job did not finish');
  };
  await wait(() => imports.get(u.userId, job.id), ['preview_ready']);
  await imports.confirm(u.userId, job.id);
  await wait(() => imports.get(u.userId, job.id), ['done']);
  seen[`${u.userId}:importFile`] = await keyOf(u.userId, fileId);

  const exp = await exports.create(u.userId, { format: 'native_json' });
  const done = await wait(() => exports.get(u.userId, exp.id), ['done']);
  seen[`${u.userId}:exportFile`] = await keyOf(u.userId, done.file_id as string);

  const res = await reserve(u.agent, 'porzucony.png', PNG_1PX.length, 'image/png');
  const up = ok<Upload>(res, 201);
  expect(await put(up, PNG_1PX, 'image/png')).toBeLessThan(300);
  seen[`${u.userId}:reservation`] = await keyOf(u.userId, up.fileId);
}

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({ env: { S3_BUCKET: 'memora-retention' } });
  retention = t.app.get(RetentionService);
  storage = t.app.get(StorageService);
  A = await registeredUser(t);
  B = await registeredUser(t);
  await seed(A);
  await transfers(A);
  // B: tylko żywe dane i jedna usunięta notatka.
  ok(
    await B.agent
      .post('/api/v1/notes')
      .send({ template: 'basic', fields: { front: 'B', back: 'b' } }),
    201,
  );
  const bGone = ok<{ id: string }>(
    await B.agent
      .post('/api/v1/notes')
      .send({ template: 'basic', fields: { front: 'B-', back: 'b' } }),
    201,
  ).id;
  ok(await B.agent.delete(`/api/v1/notes/${bGone}`), 204);
  // Obiekty bez wiersza: pod istniejącym kontem, pod kontem, którego nie ma, i poza schematem kluczy.
  seen['orphan'] = `${A.userId}/files/${uuidv7()}`;
  seen['ghost'] = `${randomUUID()}/files/${uuidv7()}`;
  seen['foreign'] = `inne/${uuidv7()}.txt`;
  for (const key of [seen['orphan'], seen['ghost'], seen['foreign']])
    await storage.write(key as string, 'x', 'text/plain');
}, 120_000);

afterAll(async () => {
  await t?.close();
});

/** Liczniki danych (bez sesji i tokenów, które wygasają same niezależnie od testu). */
const zeroData = (r: RetentionReport) =>
  Object.entries(r).filter(([k]) => k !== 'sessions' && k !== 'verifications');

describe.skipIf(!e2eAvailable)('retention (D-92)', () => {
  const snapshots: Record<string, Record<string, unknown>> = {};

  it('removes nothing that is fresh', async () => {
    snapshots['A'] = await liveSnapshot(A.userId);
    snapshots['B'] = await liveSnapshot(B.userId);
    const before = await softDeletedLeft();
    const report = await retention.run(at(HOUR));
    expect(
      zeroData(report).every(([, n]) => n === 0),
      JSON.stringify(report),
    ).toBe(true);
    expect(await softDeletedLeft()).toEqual(before);
    for (const k of ['orphan', 'ghost', 'foreign', `${A.userId}:reservation`])
      expect(await exists(seen[k] as string), k).toBe(true);
  });

  it('after the upload grace: abandoned reservations and objects without a row', async () => {
    const report = await retention.run(at(2 * DAY));
    expect(report.files).toBe(1); // rezerwacja bez zasobu
    expect(report.orphanObjects).toBe(2); // obiekt bez wiersza i obiekt konta, którego nie ma
    expect(report.importJobs + report.exportJobs + report.notes + report.cards).toBe(0);
    expect(await exists(seen[`${A.userId}:reservation`] as string)).toBe(false);
    expect(await exists(seen['orphan'] as string)).toBe(false);
    expect(await exists(seen['ghost'] as string)).toBe(false);
    expect(await exists(seen['foreign'] as string)).toBe(true); // poza schematem kluczy
    expect(await exists(seen[`${A.userId}:importFile`] as string)).toBe(true);
    expect(await exists(seen[`${A.userId}:liveFile`] as string)).toBe(true);
  });

  it('after the transfer retention: finished imports and exports with their files', async () => {
    const report = await retention.run(at(8 * DAY));
    expect(report.importJobs).toBe(1);
    expect(report.exportJobs).toBe(1);
    expect(report.files).toBe(2);
    expect(report.notes + report.cards + report.resources + report.folders).toBe(0);
    expect(report.sessions).toBeGreaterThanOrEqual(2); // sesje wygasają po 7 dniach
    expect(await exists(seen[`${A.userId}:importFile`] as string)).toBe(false);
    expect(await exists(seen[`${A.userId}:exportFile`] as string)).toBe(false);
    expect(await exists(seen[`${A.userId}:goneFile`] as string)).toBe(true); // usunięty < 30 dni
    const [jobs] = await t.db.query<{ i: string; e: string }>(
      `SELECT (SELECT count(*) FROM import_jobs WHERE user_id = $1) AS i,
              (SELECT count(*) FROM export_jobs WHERE user_id = $1) AS e`,
      [A.userId],
    );
    expect(jobs).toEqual({ i: '0', e: '0' });
    // Notatki z importu i reszta żywych danych zostają (znika tylko zadanie i jego plik).
    expect(await liveSnapshot(A.userId)).toEqual(snapshots['A']);
  });

  it('after the deleted-records retention: everything soft-deleted goes, live data stays', async () => {
    const liveA = await liveSnapshot(A.userId);
    const liveB = await liveSnapshot(B.userId);
    const report = await retention.run(at(31 * DAY));
    expect(report).toMatchObject({
      resources: 3, // plik, źródło notatki, dokument w usuniętym folderze
      tags: 1,
      savedFilters: 1,
      folders: 2,
      files: 1,
    });
    // Notatki: usunięta i z usuniętego folderu (A) oraz usunięta notatka B.
    expect(report.notes).toBe(3);
    // Karty: luka c2, karty trzech usuniętych notatek.
    expect(report.cards).toBe(4);
    expect(await softDeletedLeft()).toEqual({
      folders: 0,
      tags: 0,
      resources: 0,
      notes: 0,
      cards: 0,
      saved_filters: 0,
      files: 0,
    });
    expect(await liveSnapshot(A.userId)).toEqual(liveA);
    expect(await liveSnapshot(B.userId)).toEqual(liveB);
    // Żywa notatka straciła źródło razem z kotwicą; plik usuniętego zasobu zniknął z S3.
    const [note] = await t.db.query<{ source_resource_id: string | null; source_anchor: unknown }>(
      `SELECT source_resource_id, source_anchor FROM notes WHERE user_id = $1 AND id = $2`,
      [A.userId, seen[`${A.userId}:sourced`]],
    );
    expect(note).toEqual({ source_resource_id: null, source_anchor: null });
    expect(await exists(seen[`${A.userId}:goneFile`] as string)).toBe(false);
    expect(await exists(seen[`${A.userId}:liveFile`] as string)).toBe(true);
    // Historia usuniętych kart zniknęła, historia żywych została (liveSnapshot.reviewLogs).
    const [logs] = await t.db.query<{ n: string }>(
      `SELECT count(*) AS n FROM review_logs l WHERE l.user_id = $1 AND NOT EXISTS (
         SELECT 1 FROM cards c WHERE c.user_id = l.user_id AND c.id = l.card_id)`,
      [A.userId],
    );
    expect(logs?.n).toBe('0');
  });

  it('is idempotent', async () => {
    const report = await retention.run(at(31 * DAY));
    expect(
      zeroData(report).every(([, n]) => n === 0),
      JSON.stringify(report),
    ).toBe(true);
  });

  it('is scheduled daily in the worker', async () => {
    expect(await t.app.get(JobsService).schedulers('maintenance')).toEqual([
      { id: 'retention', pattern: '30 3 * * *' },
    ]);
  });
});
