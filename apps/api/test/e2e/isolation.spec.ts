import type supertest from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateOpenApi } from '../../src/openapi/document.js';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Macierz izolacji (pkt 1f): KAŻDA trasa z openapi.json musi mieć tu przypadek, w którym
// użytkownik B próbuje dotknąć danych użytkownika A: przez identyfikator w ścieżce, w ciele żądania
// albo w filtrze. Test pokrycia porównuje listę tras z mapą CASES, więc nowa trasa bez przypadku
// wywala testy. Na końcu migawka wszystkich danych A musi być identyczna jak przed atakami.

let t: TestApp;
let A: supertest.Agent;
let B: supertest.Agent;
let aUserId: string;
let bUserId: string;

/** Identyfikatory obiektów A (cele ataków) i jeden własny folder B (do prób przepięcia). */
const ids = {} as {
  folder: string;
  tag: string;
  resource: string;
  note: string;
  card: string;
  savedFilter: string;
  log: string;
  bFolder: string;
  bResource: string;
  bNote: string;
  importJob: string;
  importFile: string;
  exportJob: string;
  pendingFile: string;
  fileResource: string;
};

type Res = { status: number; body: unknown };
const status = (res: Res, expected: number, label: string) =>
  expect(res.status, `${label}: ${JSON.stringify(res.body)}`).toBe(expected);
const code = (res: Res) => (res.body as { code?: string }).code;
const now = () => new Date().toISOString();
const listIds = (body: unknown): string[] => {
  const items = Array.isArray(body) ? body : ((body as { items?: unknown[] }).items ?? []);
  return items.map((i) => (i as { id: string }).id);
};
const aIds = (): string[] => [
  ids.folder,
  ids.tag,
  ids.resource,
  ids.note,
  ids.card,
  ids.savedFilter,
  ids.importJob,
  ids.exportJob,
  ids.fileResource,
];
const expectNoAData = (body: unknown, label: string) => {
  const found = listIds(body).filter((id) => aIds().includes(id));
  expect(found, `${label} leaked A's ids`).toEqual([]);
};
const filterOnA = (target: 'card' | 'resource') => ({
  v: 1,
  target,
  where: {
    op: 'or',
    items: [
      { field: 'folder', cond: 'in', value: [ids.folder] },
      { field: 'tags', cond: 'hasAny', value: [ids.tag] },
    ],
  },
});

/** Migawka wszystkich danych A w bazie (porównywana przed i po atakach). */
async function snapshotA(): Promise<unknown> {
  const tables = [
    ['users', 'id', 'id'],
    ['user_settings', 'user_id', 'user_id'],
    ['folders', 'user_id', 'id'],
    ['tags', 'user_id', 'id'],
    ['saved_filters', 'user_id', 'id'],
    ['resources', 'user_id', 'id'],
    ['resource_tags', 'user_id', 'resource_id, tag_id'],
    ['notes', 'user_id', 'id'],
    ['note_tags', 'user_id', 'note_id, tag_id'],
    ['cards', 'user_id', 'id'],
    ['review_logs', 'user_id', 'id'],
    ['review_voids', 'user_id', 'log_id'],
    ['auth_sessions', 'user_id', 'id'],
    ['auth_accounts', 'user_id', 'id'],
    ['files', 'user_id', 'id'],
    ['import_jobs', 'user_id', 'id'],
    ['export_jobs', 'user_id', 'id'],
  ] as const;
  const out: Record<string, unknown> = {};
  for (const [table, userCol, order] of tables) {
    out[table] = await t.db.query(
      `SELECT * FROM ${table} WHERE ${userCol} = $1 ORDER BY ${order}`,
      [aUserId],
    );
  }
  return JSON.parse(JSON.stringify(out));
}

// ---------------------------------------------------------------------------
// Przypadki: klucz = "METODA /ścieżka" dokładnie jak w openapi.json
// ---------------------------------------------------------------------------

type Case = () => Promise<void>;

const NOT_USER_SCOPED =
  (reason: string): Case =>
  async () => {
    expect(reason.length).toBeGreaterThan(0); // trasa jawnie sklasyfikowana jako niedotycząca danych użytkownika
  };

const CASES: Record<string, Case> = {
  'GET /api/health': NOT_USER_SCOPED('public healthcheck, no user data'),

  // Better Auth: trasy działają na sesji z ciasteczka albo na tokenach z maila.
  'POST /api/auth/sign-up/email': NOT_USER_SCOPED(
    'creates a new account; existing email returns 200 without changes (D-50)',
  ),
  'POST /api/auth/sign-in/email': NOT_USER_SCOPED('authenticates with credentials only'),
  'POST /api/auth/sign-out': NOT_USER_SCOPED('ends the caller session only'),
  'GET /api/auth/get-session': async () => {
    const res = await B.get('/api/auth/get-session');
    status(res, 200, 'get-session');
    expect((res.body as { user: { id: string } }).user.id).toBe(bUserId);
  },
  'GET /api/auth/verify-email': NOT_USER_SCOPED(
    'requires a signed token from the verification email',
  ),
  'POST /api/auth/send-verification-email': NOT_USER_SCOPED(
    'sends mail to an address; reveals nothing',
  ),
  'POST /api/auth/request-password-reset': NOT_USER_SCOPED(
    'always 200; token goes only to the mailbox',
  ),
  'GET /api/auth/reset-password/{token}': NOT_USER_SCOPED('requires a token from the reset email'),
  'POST /api/auth/reset-password': async () => {
    const res = await B.post('/api/auth/reset-password')
      .set('origin', 'http://localhost:4200')
      .send({ token: 'forged', newPassword: 'another passphrase 1' });
    expect(res.status).toBeGreaterThanOrEqual(400);
  },
  'POST /api/auth/change-password': NOT_USER_SCOPED(
    'changes the caller password; requires the current password',
  ),
  'GET /api/auth/list-sessions': async () => {
    const res = await B.get('/api/auth/list-sessions');
    status(res, 200, 'list-sessions');
    const users = new Set((res.body as { userId: string }[]).map((s) => s.userId));
    expect([...users]).toEqual([bUserId]);
  },
  'POST /api/auth/revoke-session': async () => {
    const [session] = await t.db.query<{ token: string }>(
      `SELECT token FROM auth_sessions WHERE user_id = $1 LIMIT 1`,
      [aUserId],
    );
    await B.post('/api/auth/revoke-session')
      .set('origin', 'http://localhost:4200')
      .send({ token: session?.token });
    status(await A.get('/api/v1/me'), 200, 'A still signed in after B revoked A token');
  },
  'POST /api/auth/revoke-sessions': NOT_USER_SCOPED(
    'revokes the caller sessions only (checked by the A snapshot)',
  ),
  'POST /api/auth/revoke-other-sessions': NOT_USER_SCOPED(
    'revokes the caller sessions only (checked by the A snapshot)',
  ),

  'GET /api/v1/me': async () => {
    const res = await B.get('/api/v1/me');
    status(res, 200, 'me');
    expect((res.body as { id: string }).id).toBe(bUserId);
  },
  'PATCH /api/v1/me': async () => {
    status(await B.patch('/api/v1/me').send({ displayName: 'B changed' }), 200, 'patch me');
  },
  // Usunięcie konta dotyczy wyłącznie zalogowanego (bez parametru id): złe hasło → 403, konto A
  // nietknięte (migawka po atakach). Nie usuwamy B – macierz biegnie dalej.
  'DELETE /api/v1/me': async () => {
    const res = await B.delete('/api/v1/me').send({
      password: 'not-B-password',
      confirm: 'DELETE',
    });
    status(res, 403, 'delete account with a wrong password');
  },
  'GET /api/v1/me/settings': async () =>
    status(await B.get('/api/v1/me/settings'), 200, 'settings'),
  'PATCH /api/v1/me/settings': async () =>
    status(await B.patch('/api/v1/me/settings').send({ newPerDay: 3 }), 200, 'patch settings'),

  'GET /api/v1/folders': async () =>
    expectNoAData((await B.get('/api/v1/folders')).body, 'folders'),
  'POST /api/v1/folders': async () => {
    const res = await B.post('/api/v1/folders').send({ name: 'x', parentId: ids.folder });
    status(res, 422, 'folder under A folder');
    expect(code(res)).toBe('INVALID_REFERENCE');
  },
  'PATCH /api/v1/folders/{id}': async () => {
    status(
      await B.patch(`/api/v1/folders/${ids.folder}`).send({ name: 'hack' }),
      404,
      'rename A folder',
    );
    status(
      await B.patch(`/api/v1/folders/${ids.bFolder}`).send({ parentId: ids.folder }),
      422,
      'move B folder under A folder',
    );
  },
  'DELETE /api/v1/folders/{id}': async () =>
    status(await B.delete(`/api/v1/folders/${ids.folder}?contents=delete`), 404, 'delete A folder'),

  'GET /api/v1/tags': async () => expectNoAData((await B.get('/api/v1/tags')).body, 'tags'),
  'POST /api/v1/tags': NOT_USER_SCOPED('creates a tag for the caller; no references'),
  'PATCH /api/v1/tags/{id}': async () =>
    status(await B.patch(`/api/v1/tags/${ids.tag}`).send({ name: 'hack' }), 404, 'rename A tag'),
  'DELETE /api/v1/tags/{id}': async () =>
    status(await B.delete(`/api/v1/tags/${ids.tag}`), 404, 'delete A tag'),

  'GET /api/v1/saved-filters': async () =>
    expectNoAData((await B.get('/api/v1/saved-filters')).body, 'saved filters'),
  'GET /api/v1/saved-filters/{id}': async () =>
    status(await B.get(`/api/v1/saved-filters/${ids.savedFilter}`), 404, 'get A saved filter'),
  'POST /api/v1/saved-filters': async () => {
    // Identyfikatory A w definicji filtra są tylko wartościami: zapis się udaje, wykonanie nic nie zwraca.
    const res = await B.post('/api/v1/saved-filters').send({
      name: 'on A ids',
      definition: filterOnA('card'),
    });
    status(res, 201, 'saved filter with A ids');
    expectNoAData(
      (await B.post('/api/v1/cards/query').send({ savedFilterId: (res.body as { id: string }).id }))
        .body,
      'run saved filter on A ids',
    );
  },
  'PATCH /api/v1/saved-filters/{id}': async () =>
    status(
      await B.patch(`/api/v1/saved-filters/${ids.savedFilter}`).send({ name: 'hack' }),
      404,
      'patch A filter',
    ),
  'DELETE /api/v1/saved-filters/{id}': async () =>
    status(await B.delete(`/api/v1/saved-filters/${ids.savedFilter}`), 404, 'delete A filter'),

  'POST /api/v1/resources': async () => {
    status(
      await B.post('/api/v1/resources').send({
        type: 'document',
        title: 'x',
        folderId: ids.folder,
      }),
      422,
      'resource in A folder',
    );
    status(
      await B.post('/api/v1/resources').send({ type: 'document', title: 'x', tagIds: [ids.tag] }),
      422,
      'resource with A tag',
    );
    const res = await B.post('/api/v1/resources').send({ type: 'file', fileId: ids.pendingFile });
    status(res, 422, 'resource from A uploaded file');
    expect(code(res)).toBe('INVALID_REFERENCE');
  },
  'POST /api/v1/resources/uploads': NOT_USER_SCOPED(
    "reserves space under the caller's own quota and key prefix",
  ),
  'POST /api/v1/resources/{id}/reprocess': async () =>
    status(
      await B.post(`/api/v1/resources/${ids.fileResource}/reprocess`),
      404,
      'reprocess A file',
    ),
  'GET /api/v1/resources/{id}/download': async () => {
    status(await B.get(`/api/v1/resources/${ids.fileResource}/download`), 404, 'download A file');
    status(
      await B.get(`/api/v1/resources/${ids.fileResource}/download?disposition=inline`),
      404,
      'inline A file',
    );
  },
  'GET /api/v1/resources/{id}': async () =>
    status(await B.get(`/api/v1/resources/${ids.resource}`), 404, 'get A resource'),
  'PATCH /api/v1/resources/{id}': async () => {
    status(
      await B.patch(`/api/v1/resources/${ids.resource}`).send({ title: 'hack' }),
      404,
      'patch A resource',
    );
    status(
      await B.patch(`/api/v1/resources/${ids.bResource}`).send({ folderId: ids.folder }),
      422,
      'move B resource to A folder',
    );
    status(
      await B.patch(`/api/v1/resources/${ids.bResource}`).send({ tagIds: [ids.tag] }),
      422,
      'tag B resource with A tag',
    );
  },
  'DELETE /api/v1/resources/{id}': async () =>
    status(await B.delete(`/api/v1/resources/${ids.resource}`), 404, 'delete A resource'),
  'POST /api/v1/resources/query': async () => {
    expectNoAData((await B.post('/api/v1/resources/query').send({})).body, 'resources query');
    expectNoAData(
      (await B.post('/api/v1/resources/query').send({ filter: filterOnA('resource') })).body,
      'resources query on A ids',
    );
  },

  'POST /api/v1/notes': async () => {
    const base = { template: 'basic', fields: { front: 'Q', back: 'A' } };
    status(
      await B.post('/api/v1/notes').send({ ...base, folderId: ids.folder }),
      422,
      'note in A folder',
    );
    status(
      await B.post('/api/v1/notes').send({ ...base, tagIds: [ids.tag] }),
      422,
      'note with A tag',
    );
    status(
      await B.post('/api/v1/notes').send({ ...base, sourceResourceId: ids.resource }),
      422,
      'note sourced from A resource',
    );
    // ten sam UUID co notatka A: osobny rekord B (PK (user_id, id)), dane A nietknięte
    status(await B.post('/api/v1/notes').send({ ...base, id: ids.note }), 201, 'same id as A note');
  },
  'GET /api/v1/notes/{id}': async () => {
    const res = await B.get(`/api/v1/notes/${ids.note}`);
    status(res, 200, 'B reads its own note with the same id');
    expect((res.body as { cards: { id: string }[] }).cards.map((c) => c.id)).not.toContain(
      ids.card,
    );
  },
  'PATCH /api/v1/notes/{id}': async () => {
    status(
      await B.patch(`/api/v1/notes/${ids.bNote}`).send({ folderId: ids.folder }),
      422,
      'move B note to A folder',
    );
    status(
      await B.patch(`/api/v1/notes/${ids.bNote}`).send({ tagIds: [ids.tag] }),
      422,
      'tag B note with A tag',
    );
    status(
      await B.patch(`/api/v1/notes/${ids.bNote}`).send({ sourceResourceId: ids.resource }),
      422,
      'source B note from A resource',
    );
  },
  'DELETE /api/v1/notes/{id}': async () => {
    // B kasuje SWOJĄ notatkę o tym samym id co notatka A; notatka A musi przetrwać (migawka).
    status(await B.delete(`/api/v1/notes/${ids.note}`), 204, 'delete B note with A id');
  },

  'POST /api/v1/cards/query': async () => {
    expectNoAData((await B.post('/api/v1/cards/query').send({})).body, 'cards query');
    expectNoAData(
      (await B.post('/api/v1/cards/query').send({ filter: filterOnA('card') })).body,
      'cards query on A ids',
    );
    status(
      await B.post('/api/v1/cards/query').send({ savedFilterId: ids.savedFilter }),
      422,
      'A saved filter',
    );
  },
  'GET /api/v1/cards/{id}/preview': async () => {
    const res = await B.get(`/api/v1/cards/${ids.card}/preview`);
    status(res, 404, 'preview A card');
    expect(code(res)).toBe('CARD_NOT_FOUND');
  },
  'GET /api/v1/study/counts': async () => {
    status(
      await B.get(`/api/v1/study/counts?savedFilterId=${ids.savedFilter}`),
      422,
      'counts with A saved filter',
    );
    status(await B.get(`/api/v1/study/counts?folderId=${ids.folder}`), 422, 'counts in A folder');
    status(await B.get('/api/v1/study/counts'), 200, 'own counts');
  },
  'GET /api/v1/study/batch': async () => {
    expectNoAData((await B.get('/api/v1/study/batch?limit=200')).body, 'study batch');
    status(
      await B.get(`/api/v1/study/batch?savedFilterId=${ids.savedFilter}`),
      422,
      'batch with A saved filter',
    );
    status(await B.get(`/api/v1/study/batch?folderId=${ids.folder}`), 422, 'batch in A folder');
  },
  'POST /api/v1/study/cram': async () => {
    expectNoAData(
      (await B.post('/api/v1/study/cram').send({ filter: filterOnA('card'), limit: 200 })).body,
      'cram on A ids',
    );
  },
  'POST /api/v1/study/answer': async () => {
    const res = await B.post('/api/v1/study/answer').send({
      cardId: ids.card,
      logId: uuidv7(),
      rating: 1,
      reviewedAt: now(),
    });
    status(res, 404, 'answer A card');
    expect(code(res)).toBe('CARD_NOT_FOUND');
  },
  'POST /api/v1/imports/uploads': NOT_USER_SCOPED(
    "creates a pending file under the caller's own key prefix",
  ),
  'POST /api/v1/imports': async () => {
    const res = await B.post('/api/v1/imports').send({
      fileId: ids.importFile,
      format: 'csv',
      idempotencyKey: uuidv7(),
    });
    status(res, 422, 'import from A file');
    expect(code(res)).toBe('INVALID_REFERENCE');
  },
  'GET /api/v1/imports': async () =>
    expectNoAData((await B.get('/api/v1/imports')).body, 'imports'),
  'GET /api/v1/imports/{id}': async () =>
    status(await B.get(`/api/v1/imports/${ids.importJob}`), 404, 'get A import'),
  'PATCH /api/v1/imports/{id}/options': async () =>
    status(
      await B.patch(`/api/v1/imports/${ids.importJob}/options`).send({ options: {} }),
      404,
      'change A import options',
    ),
  'POST /api/v1/imports/{id}/confirm': async () =>
    status(await B.post(`/api/v1/imports/${ids.importJob}/confirm`), 404, 'confirm A import'),
  'POST /api/v1/imports/{id}/cancel': async () =>
    status(await B.post(`/api/v1/imports/${ids.importJob}/cancel`), 404, 'cancel A import'),
  'POST /api/v1/exports': async () => {
    // B eksportuje z filtrem na id A: wynik nie może zawierać danych A.
    const job = (await B.post('/api/v1/exports').send({ format: 'csv', filter: filterOnA('card') }))
      .body as { id: string };
    let current = { status: 'queued' } as { status: string };
    for (let i = 0; i < 100 && current.status !== 'done'; i++) {
      await new Promise((r) => setTimeout(r, 100));
      current = (await B.get(`/api/v1/exports/${job.id}`)).body as { status: string };
    }
    expect(current.status).toBe('done');
    const link = (await B.get(`/api/v1/exports/${job.id}/download`)).body as { url: string };
    const csv = await (await fetch(link.url)).text();
    expect(csv.trim().split('\n')).toHaveLength(1); // tylko nagłówek
    expect(csv).not.toContain('sekret');
  },
  'GET /api/v1/exports': async () =>
    expectNoAData((await B.get('/api/v1/exports')).body, 'exports'),
  'GET /api/v1/exports/{id}': async () =>
    status(await B.get(`/api/v1/exports/${ids.exportJob}`), 404, 'get A export'),
  'GET /api/v1/exports/{id}/download': async () =>
    status(await B.get(`/api/v1/exports/${ids.exportJob}/download`), 404, 'download A export'),

  'POST /api/v1/study/undo': async () => {
    const res = await B.post('/api/v1/study/undo').send({ logId: ids.log });
    status(res, 404, 'undo A answer');
    expect(code(res)).toBe('LOG_NOT_FOUND');
  },
};

let snapshotBefore: unknown;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp();
  ({ agent: A, userId: aUserId } = await registeredUser(t));
  ({ agent: B, userId: bUserId } = await registeredUser(t));

  const body = (res: Res) => res.body as { id: string; cards: { id: string }[] };
  ids.folder = body(await A.post('/api/v1/folders').send({ name: 'A folder' })).id;
  ids.tag = body(await A.post('/api/v1/tags').send({ name: 'A tag' })).id;
  ids.resource = body(
    await A.post('/api/v1/resources').send({
      type: 'diagram',
      title: 'A diagram',
      bodyMd: 'graph TD; A-->B',
      folderId: ids.folder,
      tagIds: [ids.tag],
    }),
  ).id;
  const note = body(
    await A.post('/api/v1/notes').send({
      template: 'cloze',
      fields: { text: 'A {{c1::sekret}}' },
      folderId: ids.folder,
      tagIds: [ids.tag],
      sourceResourceId: ids.resource,
    }),
  );
  ids.note = note.id;
  ids.card = note.cards[0]?.id ?? '';
  ids.savedFilter = body(
    await A.post('/api/v1/saved-filters').send({
      name: 'A filter',
      definition: { v: 1, target: 'card' },
    }),
  ).id;
  ids.log = uuidv7();
  await A.post('/api/v1/study/answer').send({
    cardId: ids.card,
    logId: ids.log,
    rating: 3,
    reviewedAt: now(),
  });
  ids.bFolder = body(await B.post('/api/v1/folders').send({ name: 'B folder' })).id;
  ids.bResource = body(
    await B.post('/api/v1/resources').send({ type: 'document', title: 'B doc' }),
  ).id;
  ids.bNote = body(
    await B.post('/api/v1/notes').send({ template: 'basic', fields: { front: 'B', back: 'B' } }),
  ).id;

  // Import A (podgląd gotowy = stan stabilny) i gotowy eksport A.
  const up = (
    await A.post('/api/v1/imports/uploads').send({ fileName: 'a.csv', contentType: 'text/csv' })
  ).body as {
    fileId: string;
    upload: { url: string; fields: Record<string, string> };
  };
  const form = new FormData();
  for (const [k, v] of Object.entries(up.upload.fields)) form.append(k, v);
  form.append('file', new Blob(['front,back\nA import,sekret\n'], { type: 'text/csv' }));
  await fetch(up.upload.url, { method: 'POST', body: form });
  ids.importFile = up.fileId;

  // Pliki A: jeden wgrany i czekający na zasób, drugi już jako zasób (gotowy).
  const uploadFile = async (text: string): Promise<string> => {
    const r = (
      await A.post('/api/v1/resources/uploads').send({
        fileName: 'a.txt',
        contentType: 'text/plain',
        sizeBytes: Buffer.byteLength(text),
      })
    ).body as { fileId: string; upload: { url: string; fields: Record<string, string> } };
    const f = new FormData();
    for (const [k, v] of Object.entries(r.upload.fields)) f.append(k, v);
    f.append('file', new Blob([text], { type: 'text/plain' }));
    await fetch(r.upload.url, { method: 'POST', body: f });
    return r.fileId;
  };
  ids.pendingFile = await uploadFile('A sekret oczekujący');
  ids.fileResource = body(
    await A.post('/api/v1/resources').send({
      type: 'file',
      fileId: await uploadFile('A sekret w pliku'),
    }),
  ).id;
  ids.importJob = body(
    await A.post('/api/v1/imports').send({
      fileId: up.fileId,
      format: 'csv',
      idempotencyKey: uuidv7(),
    }),
  ).id;
  ids.exportJob = body(await A.post('/api/v1/exports').send({ format: 'native_json' })).id;
  for (let i = 0; i < 150; i++) {
    const imp = (await A.get(`/api/v1/imports/${ids.importJob}`)).body as { status: string };
    const exp = (await A.get(`/api/v1/exports/${ids.exportJob}`)).body as { status: string };
    const file = (await A.get(`/api/v1/resources/${ids.fileResource}`)).body as {
      processingStatus: string;
    };
    if (imp.status === 'preview_ready' && exp.status === 'done' && file.processingStatus === 'done')
      break;
    await new Promise((r) => setTimeout(r, 100));
  }

  snapshotBefore = await snapshotA();
});

afterAll(async () => {
  await t?.close();
});

describe.skipIf(!e2eAvailable)('isolation matrix', () => {
  it('covers every route in openapi.json (no route without a case, no stale cases)', async () => {
    const { document } = await generateOpenApi();
    const routes = Object.entries(
      document['paths'] as Record<string, Record<string, unknown>>,
    ).flatMap(([path, ops]) => Object.keys(ops).map((method) => `${method.toUpperCase()} ${path}`));
    expect(
      routes.filter((r) => !(r in CASES)),
      'routes without an isolation case',
    ).toEqual([]);
    expect(
      Object.keys(CASES).filter((c) => !routes.includes(c)),
      'stale cases',
    ).toEqual([]);
  });

  for (const [route, run] of Object.entries(CASES)) {
    it(`B cannot reach A's data: ${route}`, run);
  }

  it("A's data is byte-for-byte unchanged after all attacks", async () => {
    expect(await snapshotA()).toEqual(snapshotBefore);
  });
});
