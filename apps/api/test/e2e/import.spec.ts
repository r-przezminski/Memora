import { setTimeout as sleep } from 'node:timers/promises';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiError } from '../../src/http/problem.js';
import { ImportService, type ImportJobRow } from '../../src/import-export/import.service.js';
import type { ImportFormat } from '../../src/import-export/import-plan.js';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 2c: import na prawdziwym przepływie (presigned upload do MinIO → zadanie → worker → podgląd
// → zatwierdzenie → zapis partiami). Endpointy HTTP dochodzą w 2e; tu testujemy serwis.

let t: TestApp;
let imports: ImportService;
let userA: string;
let userB: string;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({ env: { IMPORT_BATCH_SIZE: '10', IMPORT_MAX_PENDING: '3' } });
  imports = t.app.get(ImportService);
  userA = (await registeredUser(t)).userId;
  userB = (await registeredUser(t)).userId;
});

afterAll(async () => {
  await t?.close();
});

async function upload(
  userId: string,
  content: string | Uint8Array,
  contentType = 'text/csv',
): Promise<string> {
  const { fileId, upload: up } = await imports.requestUpload(userId, {
    fileName: 'import.txt',
    contentType: contentType as 'text/csv',
  });
  const form = new FormData();
  for (const [k, v] of Object.entries(up.fields)) form.append(k, v);
  form.append('file', new Blob([content], { type: contentType }));
  const res = await fetch(up.url, { method: 'POST', body: form });
  expect(res.status).toBeLessThan(300);
  return fileId;
}

async function waitFor(userId: string, jobId: string, statuses: string[]): Promise<ImportJobRow> {
  for (let i = 0; i < 150; i++) {
    const job = await imports.get(userId, jobId);
    if (statuses.includes(job.status)) return job;
    await sleep(100);
  }
  throw new Error(`job ${jobId} did not reach ${statuses.join('/')}`);
}

async function startImport(
  userId: string,
  content: string,
  format: ImportFormat,
  options: object = {},
  contentType = 'text/csv',
) {
  const fileId = await upload(userId, content, contentType);
  const job = await imports.createJob(userId, {
    fileId,
    format,
    options,
    idempotencyKey: uuidv7(),
  });
  return { fileId, job: await waitFor(userId, job.id, ['preview_ready', 'failed']) };
}

async function confirmAndWait(userId: string, jobId: string) {
  await imports.confirm(userId, jobId);
  return waitFor(userId, jobId, ['done', 'failed']);
}

type Report = {
  totals: { notes: number; errors: number };
  plan: {
    create: number;
    update: number;
    skip: number;
    cards: number;
    skipReasons: Record<string, number>;
  };
  errors: { row: number; message: string }[];
  detected: { delimiter?: string; mapping?: Record<string, number> };
  result: {
    create: number;
    update: number;
    skip: number;
    cards: number;
    foldersCreated: number;
    tagsCreated: number;
  };
};
const report = (job: ImportJobRow) => job.report as unknown as Report;

async function countNotes(userId: string): Promise<number> {
  const [r] = await t.db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM notes WHERE user_id = $1 AND deleted_at IS NULL`,
    [userId],
  );
  return r?.n ?? -1;
}

describe.skipIf(!e2eAvailable)('import: CSV with preview, mapping change and confirmation', () => {
  it('preview reports counts, duplicates and row errors; the result matches the preview', async () => {
    const csv =
      'Pytanie;Odpowiedź;Tagi;Talia\nStolica Polski?;Warszawa;geo;Geografia::Europa\n;bez przodu;;\nStolica Francji?;Paryż;geo;Geografia::Europa\nstolica polski?;dubel w pliku;;\n';
    const { job } = await startImport(userA, csv, 'csv');
    expect(job.status).toBe('preview_ready');
    const r = report(job);
    expect(r.detected.delimiter).toBe(';');
    expect(r.totals).toMatchObject({ notes: 3, errors: 1 });
    expect(r.errors).toEqual([{ row: 3, message: 'fields.front: must not be empty' }]);
    expect(r.plan).toMatchObject({
      create: 2,
      skip: 1,
      cards: 2,
      skipReasons: { duplicate_in_file: 1 },
    });

    const done = await confirmAndWait(userA, job.id);
    expect(done.status).toBe('done');
    expect(report(done).result).toMatchObject({
      create: r.plan.create,
      skip: r.plan.skip,
      cards: r.plan.cards,
      foldersCreated: 2,
      tagsCreated: 1,
    });
    const notes = await t.db.query<{ fields: { front: string }; path: string; tags: string[] }>(
      `SELECT n.fields,
              (SELECT string_agg(f.name, '/' ORDER BY c.depth DESC) FROM folder_closure c JOIN folders f ON f.user_id = c.user_id AND f.id = c.ancestor_id
               WHERE c.user_id = n.user_id AND c.descendant_id = n.folder_id) AS path,
              (SELECT array_agg(t.name) FROM note_tags nt JOIN tags t ON t.user_id = nt.user_id AND t.id = nt.tag_id WHERE nt.user_id = n.user_id AND nt.note_id = n.id) AS tags
       FROM notes n WHERE n.user_id = $1 ORDER BY n.fields->>'front'`,
      [userA],
    );
    expect(notes).toEqual([
      {
        fields: { front: 'Stolica Francji?', back: 'Paryż' },
        path: 'Geografia/Europa',
        tags: ['geo'],
      },
      {
        fields: { front: 'Stolica Polski?', back: 'Warszawa' },
        path: 'Geografia/Europa',
        tags: ['geo'],
      },
    ]);
  });

  it('changing the mapping re-parses without a new upload', async () => {
    const { job } = await startImport(userA, 'a\tb\tc\nQ1\tignored\tA1\n', 'tsv');
    expect(report(job).detected.mapping).toMatchObject({ front: 0, back: 1 });
    await imports.updateOptions(userA, job.id, { columns: { front: 'a', back: 'c' } });
    const again = await waitFor(userA, job.id, ['preview_ready', 'failed']);
    expect(report(again).detected.mapping).toMatchObject({ front: 0, back: 2 });
    expect(
      (report(again) as unknown as { sample: { fields: unknown }[] }).sample[0]?.fields,
    ).toEqual({ front: 'Q1', back: 'A1' });
  });

  it('re-import: skip (no duplicates), update (fields change), create (forced copies)', async () => {
    const csv = 'front,back\nRe-import Q1,A1\nRe-import Q2,A2\n';
    await confirmAndWait(userA, (await startImport(userA, csv, 'csv')).job.id);
    const before = await countNotes(userA);

    const skip = await confirmAndWait(userA, (await startImport(userA, csv, 'csv')).job.id);
    expect(report(skip).result).toMatchObject({ create: 0, skip: 2 });
    expect(await countNotes(userA)).toBe(before);

    const update = await startImport(userA, 'front,back\nRE-IMPORT q1,Nowa odpowiedź\n', 'csv', {
      duplicatePolicy: 'update',
    });
    expect(report(update.job).plan).toMatchObject({ update: 1, create: 0 });
    await confirmAndWait(userA, update.job.id);
    // "update" zastępuje pola notatki danymi z pliku (ta sama notatka, nowa treść)
    const [row] = await t.db.query<{ back: string }>(
      `SELECT fields->>'back' AS back FROM notes WHERE user_id = $1 AND fields->>'front' = 'RE-IMPORT q1'`,
      [userA],
    );
    expect(row?.back).toBe('Nowa odpowiedź');
    expect(await countNotes(userA)).toBe(before);

    const create = await confirmAndWait(
      userA,
      (await startImport(userA, csv, 'csv', { duplicatePolicy: 'create' })).job.id,
    );
    expect(report(create).result.create).toBe(2);
    expect(await countNotes(userA)).toBe(before + 2);
  });
});

describe.skipIf(!e2eAvailable)('import: Anki and Markdown', () => {
  it('Anki guid makes re-import idempotent even with duplicatePolicy=create', async () => {
    const anki =
      '#separator:tab\n#html:true\n#guid column:1\n#deck column:2\n#tags column:5\nanki-g1\tTalia::Pod\tCo to <b>ATP</b>?\tenergia\tbio\nanki-g2\tTalia\tKolor {{c1::żółci}}\t\t\n';
    const first = await confirmAndWait(
      userA,
      (await startImport(userA, anki, 'anki_text', {}, 'text/plain')).job.id,
    );
    expect(report(first).result).toMatchObject({ create: 2, cards: 2 });
    const again = await confirmAndWait(
      userA,
      (await startImport(userA, anki, 'anki_text', { duplicatePolicy: 'create' }, 'text/plain')).job
        .id,
    );
    expect(report(again).result).toMatchObject({
      create: 0,
      skip: 2,
      skipReasons: { external_id_exists: 2 },
    });
  });

  it('Markdown cards into a chosen root folder', async () => {
    const root = uuidv7();
    await t.db.query(`INSERT INTO folders (user_id, id, name) VALUES ($1, $2, 'Import MD')`, [
      userA,
      root,
    ]);
    const md =
      '# Tytuł\n\nMD pytanie :: MD odpowiedź #md\n\nMD dwustronna ::: tak\n\nMD {{c1::luka}}\n';
    const { job } = await startImport(userA, md, 'markdown', { folderId: root }, 'text/markdown');
    expect(report(job).plan).toMatchObject({ create: 3, cards: 4 });
    await confirmAndWait(userA, job.id);
    const [r] = await t.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM notes WHERE user_id = $1 AND folder_id = $2`,
      [userA, root],
    );
    expect(r?.n).toBe(3);
  });
});

describe.skipIf(!e2eAvailable)('import: batches, resume and failures', () => {
  it('writes in batches and resumes from the last committed batch without duplicates', async () => {
    const rows = Array.from({ length: 35 }, (_, i) => `Batch Q${i},A${i}`).join('\n');
    const { job } = await startImport(userA, `front,back\n${rows}\n`, 'csv');
    const before = await countNotes(userA);
    // Symulacja przerwanego importu: 20 pierwszych notatek „już zapisanych” w poprzedniej próbie.
    const first20 = Array.from({ length: 20 }, (_, i) => `Batch Q${i}`);
    for (const front of first20) {
      await t.db.query(
        `INSERT INTO notes (user_id, id, template, fields) VALUES ($1, $2, 'basic', $3)`,
        [userA, uuidv7(), JSON.stringify({ front, back: 'x' })],
      );
    }
    await t.db.query(
      `UPDATE import_jobs SET status = 'importing', report = report || '{"progress":{"processed":20},"result":{"create":20,"update":0,"skip":0,"cards":20,"skipReasons":{"duplicate":0,"duplicate_in_file":0,"external_id_exists":0,"template_mismatch":0},"foldersCreated":0,"tagsCreated":0}}'::jsonb
       WHERE user_id = $1 AND id = $2`,
      [userA, job.id],
    );
    await imports.process({ userId: userA, jobId: job.id, action: 'import' });
    const done = await imports.get(userA, job.id);
    expect(done.status).toBe('done');
    expect(report(done).result).toMatchObject({ create: 35, skip: 0 });
    expect(await countNotes(userA)).toBe(before + 35);
  });

  it('a broken file fails with a readable reason; a missing upload is rejected', async () => {
    const { job } = await startImport(userA, 'front,back\n"unterminated,x\n', 'csv');
    expect(job.status).toBe('failed');
    expect(job.error).toContain('unterminated');
    const { fileId } = await imports.requestUpload(userA, {
      fileName: 'x.csv',
      contentType: 'text/csv',
    });
    await expect(
      imports.createJob(userA, { fileId, format: 'csv', options: {}, idempotencyKey: uuidv7() }),
    ).rejects.toMatchObject({
      code: 'FILE_NOT_UPLOADED',
    });
  });

  it('idempotency key returns the same job; reuse for another file conflicts; state machine enforced', async () => {
    const fileId = await upload(userA, 'front,back\nIdem Q,A\n');
    const key = uuidv7();
    const a = await imports.createJob(userA, {
      fileId,
      format: 'csv',
      options: {},
      idempotencyKey: key,
    });
    const b = await imports.createJob(userA, {
      fileId,
      format: 'csv',
      options: {},
      idempotencyKey: key,
    });
    expect(b.id).toBe(a.id);
    const other = await upload(userA, 'front,back\nX,Y\n');
    await expect(
      imports.createJob(userA, { fileId: other, format: 'csv', options: {}, idempotencyKey: key }),
    ).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
    await waitFor(userA, a.id, ['preview_ready']);
    expect((await imports.cancel(userA, a.id)).status).toBe('cancelled');
    await expect(imports.confirm(userA, a.id)).rejects.toMatchObject({
      code: 'INVALID_IMPORT_STATE',
    });
  });

  it('invalid options are rejected with paths', async () => {
    const fileId = await upload(userA, 'front,back\nQ,A\n');
    const err = await imports
      .createJob(userA, {
        fileId,
        format: 'csv',
        options: { duplicatePolicy: 'merge' },
        idempotencyKey: uuidv7(),
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).issues?.[0]?.path).toBe('body.options.duplicatePolicy');
  });
});

describe.skipIf(!e2eAvailable)(
  'import: native JSON restores ids, card state and review history',
  () => {
    it('restores a hand-written export', async () => {
      const ids = {
        folder: uuidv7(),
        tag: uuidv7(),
        note: uuidv7(),
        card: uuidv7(),
        log: uuidv7(),
      };
      const at = '2026-11-01T08:00:00.123456Z';
      const native = {
        formatVersion: 1,
        app: 'memora',
        exportedAt: at,
        settings: {
          timezone: 'Europe/Warsaw',
          dayStartHour: 5,
          newPerDay: 15,
          reviewsPerDay: 150,
          desiredRetention: 0.92,
          fsrsParams: null,
          preferences: { study: { newCardOrder: 'after' } },
        },
        folders: [
          {
            id: ids.folder,
            parentId: null,
            name: 'Natywny',
            position: 0,
            createdAt: at,
            updatedAt: at,
          },
        ],
        tags: [{ id: ids.tag, name: 'natywny', color: null, createdAt: at, updatedAt: at }],
        resources: [],
        notes: [
          {
            id: ids.note,
            template: 'basic',
            fields: { front: 'Native Q', back: 'Native A' },
            folderId: ids.folder,
            tagIds: [ids.tag],
            sourceResourceId: null,
            sourceAnchor: null,
            sourceReveal: 'after_answer',
            externalId: null,
            dedupeKey: 'basic:native q',
            createdAt: at,
            updatedAt: at,
            cards: [
              {
                id: ids.card,
                ord: 0,
                state: 'review',
                due: '2026-12-20T08:00:00.654321Z',
                stability: 12.345678,
                difficulty: 5.5,
                scheduledDays: 10,
                learningSteps: 0,
                reps: 4,
                lapses: 1,
                lastReviewAt: '2026-12-10T08:00:00.000001Z',
                suspendedAt: null,
                buriedUntil: null,
                createdAt: at,
                updatedAt: at,
              },
            ],
          },
        ],
        reviewLogs: [
          {
            id: ids.log,
            cardId: ids.card,
            rating: 3,
            reviewedAt: '2026-12-10T08:00:00.000001Z',
            receivedAt: '2026-12-10T08:00:00.5Z',
            durationMs: 4200,
            mode: 'scheduled',
            affectsSchedule: true,
            stateBefore: 'review',
            dueBefore: '2026-12-09T08:00:00Z',
            stabilityBefore: 8,
            difficultyBefore: 5.4,
            scheduledDaysBefore: 7,
            learningStepsBefore: 0,
            repsBefore: 3,
            lapsesBefore: 1,
            lastReviewBefore: '2026-12-02T08:00:00Z',
            buriedSiblings: [],
            buriedUntilSet: null,
          },
        ],
        savedFilters: [
          {
            id: uuidv7(),
            target: 'card',
            name: 'Natywny filtr',
            definition: { v: 1, target: 'card' },
            position: 0,
            createdAt: at,
            updatedAt: at,
          },
        ],
      };
      const { job } = await startImport(
        userB,
        JSON.stringify(native),
        'native_json',
        {},
        'application/json',
      );
      expect(job.status).toBe('preview_ready');
      expect((job.report as { native: { counts: { notes: number } } }).native.counts.notes).toBe(1);
      const done = await confirmAndWait(userB, job.id);
      expect(done.status).toBe('done');

      const [card] = await t.db.query<Record<string, unknown>>(
        `SELECT to_char(due AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS due, stability, reps, lapses, state,
              to_char(last_review_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS last
       FROM cards WHERE user_id = $1 AND id = $2`,
        [userB, ids.card],
      );
      expect(card).toEqual({
        due: '2026-12-20T08:00:00.654321',
        stability: 12.345678,
        reps: 4,
        lapses: 1,
        state: 'review',
        last: '2026-12-10T08:00:00.000001',
      });
      const [log] = await t.db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM review_logs WHERE user_id = $1 AND id = $2`,
        [userB, ids.log],
      );
      expect(log?.n).toBe(1);
      const [settings] = await t.db.query<Record<string, unknown>>(
        `SELECT u.timezone, u.day_start_hour, s.new_per_day, s.desired_retention FROM users u JOIN user_settings s ON s.user_id = u.id WHERE u.id = $1`,
        [userB],
      );
      expect(settings).toEqual({
        timezone: 'Europe/Warsaw',
        day_start_hour: 5,
        new_per_day: 15,
        desired_retention: 0.92,
      });

      // Ponowny import tej samej kopii: wszystko pominięte (te same id), nic nie zdublowane.
      const again = await confirmAndWait(
        userB,
        (await startImport(userB, JSON.stringify(native), 'native_json', {}, 'application/json'))
          .job.id,
      );
      expect((again.report as { result: { notes: number; skipped: number } }).result).toMatchObject(
        { notes: 0 },
      );
      const [n] = await t.db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM notes WHERE user_id = $1`,
        [userB],
      );
      expect(n?.n).toBe(1);
    });
  },
);

describe.skipIf(!e2eAvailable)('import: isolation', () => {
  it('another user cannot see the job nor use the file', async () => {
    const fileId = await upload(userA, 'front,back\nIso Q,A\n');
    const job = await imports.createJob(userA, {
      fileId,
      format: 'csv',
      options: {},
      idempotencyKey: uuidv7(),
    });
    await expect(imports.get(userB, job.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(imports.confirm(userB, job.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      imports.createJob(userB, { fileId, format: 'csv', options: {}, idempotencyKey: uuidv7() }),
    ).rejects.toMatchObject({
      code: 'INVALID_REFERENCE',
    });
  });
});
