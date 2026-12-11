import { parseFilter } from '@memora/filters';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDatabase, type Database } from '../../src/db/database.js';
import type { FilterContext } from '../../src/filters/compile.js';
import { InvalidCursorError } from '../../src/filters/cursor.js';
import { countByFilter, listCards, listResources } from '../../src/filters/query.js';
import { createUser, newId, openTestDb, type TestDb } from '../support/test-db.js';

// Kompilator filtrów na prawdziwym PostgreSQL 17 (Kysely + pg). Na PGlite pomijane.

const onPostgres = inject('pgTemplate') !== null;

let db: TestDb;
let kdb: Database;

/** Etykieta → id (i odwrotnie) dla czytelnych asercji. */
const ids = new Map<string, string>();
const labels = new Map<string, string>();
const id = (label: string): string => {
  const v = ids.get(label);
  if (!v) throw new Error(`unknown label ${label}`);
  return v;
};
const remember = (label: string): string => {
  const v = newId();
  ids.set(label, v);
  labels.set(v, label);
  return v;
};

const NOW = new Date('2026-12-11T09:00:00Z'); // piątek, 10:00 w Warszawie
let ctxA: FilterContext;
let ctxB: FilterContext;

async function cards(raw: unknown, ctx: FilterContext = ctxA): Promise<string[]> {
  const page = await listCards(
    kdb,
    ctx,
    parseFilter({ v: 1, target: 'card', ...(raw as object) }),
    { limit: 200 },
  );
  return page.items.map((c) => labels.get(c.id) ?? c.id).sort();
}

async function resources(raw: unknown, ctx: FilterContext = ctxA): Promise<string[]> {
  const page = await listResources(
    kdb,
    ctx,
    parseFilter({ v: 1, target: 'resource', ...(raw as object) }),
    {
      limit: 200,
    },
  );
  return page.items.map((r) => labels.get(r.id) ?? r.id).sort();
}

const where = (w: unknown) => ({ where: w });

// ---------------------------------------------------------------------------
// Dane testowe
// ---------------------------------------------------------------------------

async function seed(): Promise<void> {
  const a = await createUser(db);
  const b = await createUser(db);
  ctxA = { userId: a, timezone: 'Europe/Warsaw', dayStartHour: 4, now: NOW };
  ctxB = { userId: b, timezone: 'Europe/Warsaw', dayStartHour: 4, now: NOW };

  const q = (sql: string, params: unknown[]) => db.query(sql, params);
  const folder = (user: string, label: string, parent: string | null, name: string) =>
    q(`INSERT INTO folders (user_id, id, parent_id, name) VALUES ($1, $2, $3, $4)`, [
      user,
      remember(label),
      parent,
      name,
    ]);

  // Foldery A: Bio > Cell > Mito, Chem
  await folder(a, 'Bio', null, 'Bio');
  await folder(a, 'Cell', id('Bio'), 'Cell');
  await folder(a, 'Mito', id('Cell'), 'Mito');
  await folder(a, 'Chem', null, 'Chem');
  for (const [label, name] of [
    ['anat', 'anatomia'],
    ['exam', 'egzamin'],
    ['hard', 'trudne'],
  ] as const) {
    await q(`INSERT INTO tags (user_id, id, name) VALUES ($1, $2, $3)`, [a, remember(label), name]);
  }

  // Zasoby A
  await q(
    `INSERT INTO files (user_id, id, storage_key, original_name, mime, size_bytes, sha256, status)
     VALUES ($1, $2, $3, 'cykl.pdf', 'application/pdf', 2048, $4, 'ready')`,
    [a, remember('filePdf'), `${a}/cykl.pdf`, 'a'.repeat(64)],
  );
  await q(
    `INSERT INTO resources (user_id, id, type, title, folder_id, body_md) VALUES ($1, $2, 'diagram', 'Cykl Krebsa', $3, 'graph TD; A-->B')`,
    [a, remember('rDiag'), id('Bio')],
  );
  await q(
    `INSERT INTO resources (user_id, id, type, title, folder_id, file_id, processing_status) VALUES ($1, $2, 'file', 'Wykład PDF', $3, $4, 'done')`,
    [a, remember('rPdf'), id('Cell'), id('filePdf')],
  );
  await q(
    `INSERT INTO resource_extracts (user_id, resource_id, content) VALUES ($1, $2, 'Fosforylacja oksydacyjna w mitochondriach')`,
    [a, id('rPdf')],
  );
  await q(
    `INSERT INTO resources (user_id, id, type, title, url) VALUES ($1, $2, 'link', 'Film o ATP', 'https://www.YouTube.com/watch?v=x')`,
    [a, remember('rLink')],
  );
  await q(
    `INSERT INTO resources (user_id, id, type, title, deleted_at) VALUES ($1, $2, 'document', 'Usunięty', now())`,
    [a, remember('rDeleted')],
  );
  await q(`INSERT INTO resource_tags (user_id, resource_id, tag_id) VALUES ($1, $2, $3)`, [
    a,
    id('rDiag'),
    id('anat'),
  ]);

  // Notatki i karty A
  const note = (
    label: string,
    folderId: string | null,
    template: string,
    fields: object,
    source: string | null,
  ) =>
    q(
      `INSERT INTO notes (user_id, id, folder_id, template, fields, source_resource_id) VALUES ($1, $2, $3, $4, $5, $6)`,
      [a, remember(label), folderId, template, JSON.stringify(fields), source],
    );
  const card = (label: string, noteLabel: string, ord: number, cols: Record<string, unknown>) => {
    const names = Object.keys(cols);
    return q(
      `INSERT INTO cards (user_id, id, note_id, ord${names.map((n) => `, ${n}`).join('')})
       VALUES ($1, $2, $3, $4${names.map((_, i) => `, $${i + 5}`).join('')})`,
      [a, remember(label), id(noteLabel), ord, ...Object.values(cols)],
    );
  };
  const tag = (noteLabel: string, tagLabel: string) =>
    q(`INSERT INTO note_tags (user_id, note_id, tag_id) VALUES ($1, $2, $3)`, [
      a,
      id(noteLabel),
      id(tagLabel),
    ]);

  await note(
    'n1',
    id('Mito'),
    'basic',
    { front: 'Mitochondrium', back: 'centrum energetyczne' },
    id('rDiag'),
  );
  await tag('n1', 'anat');
  await tag('n1', 'exam');
  await card('c1', 'n1', 0, {
    state: 'review',
    due: '2026-12-10T08:00:00Z',
    stability: 12.5,
    difficulty: 6.1,
    scheduled_days: 10,
    reps: 10,
    lapses: 3,
    last_review_at: '2026-11-30T08:00:00Z',
  });

  await note(
    'n2',
    id('Cell'),
    'basic_reverse',
    { front: 'ATP', back: 'adenozynotrifosforan' },
    id('rPdf'),
  );
  await tag('n2', 'exam');
  await card('c2a', 'n2', 0, { state: 'new', due: '2026-12-11T08:00:00Z' });
  await card('c2b', 'n2', 1, {
    state: 'learning',
    due: '2026-12-11T09:05:00Z',
    stability: 0.4,
    difficulty: 5,
    reps: 1,
    last_review_at: '2026-12-11T08:55:00Z',
  });

  await note('n3', null, 'cloze', { text: 'Kolor {{c1::żółci}} jest zielony' }, null);
  await card('c3', 'n3', 0, {
    state: 'review',
    due: '2026-12-21T08:00:00Z',
    stability: 30,
    difficulty: 3,
    reps: 4,
    lapses: 0,
    last_review_at: '2026-11-21T08:00:00Z',
    suspended_at: '2026-12-01T08:00:00Z',
  });

  await note(
    'n4',
    id('Chem'),
    'basic',
    { front: 'Wiązanie 50% jonowe', back: 'snake_case' },
    id('rLink'),
  );
  await tag('n4', 'hard');
  await card('c4', 'n4', 0, {
    state: 'relearning',
    due: '2026-12-11T09:30:00Z',
    stability: 2,
    difficulty: 8.5,
    reps: 6,
    lapses: 2,
    last_review_at: '2026-12-11T08:00:00Z',
    buried_until: '2026-12-12T03:00:00Z',
  });

  // Usunięta notatka (karta usunięta kaskadowo) – nigdy nie może się pojawić.
  await note('n5', id('Bio'), 'basic', { front: 'usunięta' }, null);
  await card('c5', 'n5', 0, {
    state: 'review',
    due: '2026-12-01T08:00:00Z',
    last_review_at: '2026-11-01T08:00:00Z',
  });
  await q(`UPDATE notes SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [a, id('n5')]);

  // Użytkownik B: podobne dane, które nigdy nie mogą wyciec do A.
  await q(`INSERT INTO folders (user_id, id, name) VALUES ($1, $2, 'Bio')`, [
    b,
    remember('B.folder'),
  ]);
  await q(`INSERT INTO tags (user_id, id, name) VALUES ($1, $2, 'anatomia')`, [
    b,
    remember('B.tag'),
  ]);
  await q(
    `INSERT INTO resources (user_id, id, type, title) VALUES ($1, $2, 'diagram', 'Cykl Krebsa B')`,
    [b, remember('B.res')],
  );
  await q(
    `INSERT INTO notes (user_id, id, folder_id, template, fields, source_resource_id) VALUES ($1, $2, $3, 'basic', '{"front":"Mitochondrium"}', $4)`,
    [b, remember('B.note'), id('B.folder'), id('B.res')],
  );
  await q(`INSERT INTO note_tags (user_id, note_id, tag_id) VALUES ($1, $2, $3)`, [
    b,
    id('B.note'),
    id('B.tag'),
  ]);
  await q(
    `INSERT INTO cards (user_id, id, note_id, ord, state, due, last_review_at, lapses) VALUES ($1, $2, $3, 0, 'review', '2026-12-10T08:00:00Z', '2026-11-30T08:00:00Z', 5)`,
    [b, remember('B.card'), id('B.note')],
  );
}

beforeAll(async () => {
  if (!onPostgres) return;
  db = await openTestDb();
  if (!db.pool) throw new Error('postgres backend without pool');
  kdb = createDatabase(db.pool);
  await seed();
});

afterAll(async () => {
  await db?.close();
});

const ALL_A_CARDS = ['c1', 'c2a', 'c2b', 'c3', 'c4'];

describe.skipIf(!onPostgres)('card filters (PostgreSQL)', () => {
  it('no filter: all live cards of the user only (no deleted note, no other user)', async () => {
    expect(await cards({})).toEqual(ALL_A_CARDS);
    expect(await cards({}, ctxB)).toEqual(['B.card']);
  });

  it('folder: with descendants (default), without, isRoot', async () => {
    expect(await cards(where({ field: 'folder', cond: 'in', value: [id('Bio')] }))).toEqual([
      'c1',
      'c2a',
      'c2b',
    ]);
    expect(
      await cards(
        where({ field: 'folder', cond: 'in', value: [id('Bio')], includeDescendants: false }),
      ),
    ).toEqual([]);
    expect(
      await cards(
        where({
          field: 'folder',
          cond: 'in',
          value: [id('Cell'), id('Chem')],
          includeDescendants: false,
        }),
      ),
    ).toEqual(['c2a', 'c2b', 'c4']);
    expect(await cards(where({ field: 'folder', cond: 'isRoot' }))).toEqual(['c3']);
    expect(
      await cards(where({ op: 'not', item: { field: 'folder', cond: 'in', value: [id('Bio')] } })),
    ).toEqual(['c3', 'c4']);
  });

  it('tags: hasAny, hasAll, hasNone, isEmpty, isNotEmpty', async () => {
    expect(
      await cards(where({ field: 'tags', cond: 'hasAny', value: [id('anat'), id('hard')] })),
    ).toEqual(['c1', 'c4']);
    expect(
      await cards(where({ field: 'tags', cond: 'hasAll', value: [id('anat'), id('exam')] })),
    ).toEqual(['c1']);
    expect(await cards(where({ field: 'tags', cond: 'hasAll', value: [id('exam')] }))).toEqual([
      'c1',
      'c2a',
      'c2b',
    ]);
    expect(await cards(where({ field: 'tags', cond: 'hasNone', value: [id('exam')] }))).toEqual([
      'c3',
      'c4',
    ]);
    expect(await cards(where({ field: 'tags', cond: 'isEmpty' }))).toEqual(['c3']);
    expect(await cards(where({ field: 'tags', cond: 'isNotEmpty' }))).toEqual([
      'c1',
      'c2a',
      'c2b',
      'c4',
    ]);
  });

  it('text: contains / notContains (normalized, LIKE-escaped)', async () => {
    expect(await cards(where({ field: 'text', cond: 'contains', value: 'ZOLC' }))).toEqual(['c3']);
    expect(await cards(where({ field: 'text', cond: 'contains', value: 'mitochondr' }))).toEqual([
      'c1',
    ]);
    expect(await cards(where({ field: 'text', cond: 'contains', value: '50%' }))).toEqual(['c4']);
    expect(await cards(where({ field: 'text', cond: 'contains', value: 'e_c' }))).toEqual(['c4']);
    expect(await cards(where({ field: 'text', cond: 'contains', value: '%' }))).toEqual(['c4']);
    expect(await cards(where({ field: 'text', cond: 'notContains', value: 'atp' }))).toEqual([
      'c1',
      'c3',
      'c4',
    ]);
  });

  it('enum: template, state (in / notIn)', async () => {
    expect(await cards(where({ field: 'template', cond: 'in', value: ['cloze'] }))).toEqual(['c3']);
    expect(
      await cards(where({ field: 'state', cond: 'in', value: ['learning', 'relearning'] })),
    ).toEqual(['c2b', 'c4']);
    expect(await cards(where({ field: 'state', cond: 'notIn', value: ['new', 'review'] }))).toEqual(
      ['c2b', 'c4'],
    );
  });

  it('number operators', async () => {
    expect(await cards(where({ field: 'lapses', cond: 'gte', value: 2 }))).toEqual(['c1', 'c4']);
    expect(await cards(where({ field: 'lapses', cond: 'eq', value: 0 }))).toEqual([
      'c2a',
      'c2b',
      'c3',
    ]);
    expect(await cards(where({ field: 'lapses', cond: 'neq', value: 0 }))).toEqual(['c1', 'c4']);
    expect(await cards(where({ field: 'reps', cond: 'between', value: [1, 6] }))).toEqual([
      'c2b',
      'c3',
      'c4',
    ]);
    expect(await cards(where({ field: 'reps', cond: 'lt', value: 1 }))).toEqual(['c2a']);
    expect(await cards(where({ field: 'reps', cond: 'lte', value: 1 }))).toEqual(['c2a', 'c2b']);
    expect(await cards(where({ field: 'reps', cond: 'gt', value: 6 }))).toEqual(['c1']);
    expect(await cards(where({ field: 'ord', cond: 'eq', value: 1 }))).toEqual(['c2b']);
    expect(await cards(where({ field: 'stability', cond: 'gt', value: 12.4 }))).toEqual([
      'c1',
      'c3',
    ]);
    expect(await cards(where({ field: 'difficulty', cond: 'between', value: [5, 6.1] }))).toEqual([
      'c1',
      'c2b',
    ]);
  });

  it('dates: absolute and relative (resolved in the user time zone)', async () => {
    // Koniec dnia logicznego 11.12 = 12.12 04:00 Warszawa = 03:00Z
    expect(
      await cards(
        where({ field: 'due', cond: 'before', value: { kind: 'rel', anchor: 'endOfToday' } }),
      ),
    ).toEqual(['c1', 'c2a', 'c2b', 'c4']);
    expect(
      await cards(
        where({ field: 'due', cond: 'before', value: { kind: 'rel', anchor: 'startOfToday' } }),
      ),
    ).toEqual(['c1']);
    expect(
      await cards(
        where({
          field: 'due',
          cond: 'onOrAfter',
          value: { kind: 'rel', anchor: 'endOfToday', offsetDays: 5 },
        }),
      ),
    ).toEqual(['c3']);
    expect(
      await cards(
        where({
          field: 'due',
          cond: 'between',
          value: [
            { kind: 'abs', at: '2026-12-11T10:00:00+01:00' },
            { kind: 'abs', at: '2026-12-11T10:30:00+01:00' },
          ],
        }),
      ),
    ).toEqual(['c2b']); // [from, to): c4 ma termin dokładnie na górnej granicy (09:30Z) i jest wyłączona
    expect(
      await cards(
        where({
          field: 'due',
          cond: 'between',
          value: [
            { kind: 'abs', at: '2026-12-11T10:00:00+01:00' },
            { kind: 'abs', at: '2026-12-11T10:30:00.001+01:00' },
          ],
        }),
      ),
    ).toEqual(['c2b', 'c4']);
    expect(
      await cards(
        where({
          field: 'createdAt',
          cond: 'onOrAfter',
          value: { kind: 'abs', at: '2000-01-01T00:00:00Z' },
        }),
      ),
    ).toEqual(ALL_A_CARDS);
  });

  it('nullable date: NULL never matches positive conditions; NOT and isNull behave in two-valued logic', async () => {
    // c2a (new) ma last_review_at = NULL
    const before = {
      field: 'lastReviewedAt',
      cond: 'before',
      value: { kind: 'rel', anchor: 'startOfToday' },
    };
    expect(await cards(where(before))).toEqual(['c1', 'c3']);
    expect(await cards(where({ op: 'not', item: before }))).toEqual(['c2a', 'c2b', 'c4']);
    expect(await cards(where({ field: 'lastReviewedAt', cond: 'isNull' }))).toEqual(['c2a']);
    expect(await cards(where({ field: 'lastReviewedAt', cond: 'isNotNull' }))).toEqual([
      'c1',
      'c2b',
      'c3',
      'c4',
    ]);
  });

  it('bool: suspended, buried (relative to now), hasSource', async () => {
    expect(await cards(where({ field: 'suspended', cond: 'is', value: true }))).toEqual(['c3']);
    expect(await cards(where({ field: 'buried', cond: 'is', value: true }))).toEqual(['c4']);
    expect(
      await cards(where({ field: 'buried', cond: 'is', value: true }), {
        ...ctxA,
        now: new Date('2026-12-12T04:00:00Z'),
      }),
    ).toEqual([]);
    expect(await cards(where({ field: 'hasSource', cond: 'is', value: false }))).toEqual(['c3']);
  });

  it('relation card → source resource', async () => {
    expect(
      await cards(
        where({
          field: 'source',
          cond: 'matches',
          value: { field: 'type', cond: 'in', value: ['diagram'] },
        }),
      ),
    ).toEqual(['c1']);
    expect(
      await cards(
        where({
          field: 'source',
          cond: 'matches',
          value: { field: 'text', cond: 'contains', value: 'fosforylacja' },
        }),
      ),
    ).toEqual(['c2a', 'c2b']);
    expect(
      await cards(
        where({
          op: 'not',
          item: {
            field: 'source',
            cond: 'matches',
            value: { field: 'domain', cond: 'equals', value: 'youtube.com' },
          },
        }),
      ),
    ).toEqual(['c1', 'c2a', 'c2b', 'c3']);
  });

  it('OR / NOT / nested groups', async () => {
    expect(
      await cards(
        where({
          op: 'or',
          items: [
            { field: 'state', cond: 'in', value: ['new'] },
            {
              op: 'and',
              items: [
                { field: 'lapses', cond: 'gte', value: 1 },
                { op: 'not', item: { field: 'buried', cond: 'is', value: true } },
              ],
            },
          ],
        }),
      ),
    ).toEqual(['c1', 'c2a']);
  });
});

describe.skipIf(!onPostgres)('resource filters (PostgreSQL)', () => {
  it('no filter: live resources of the user only', async () => {
    expect(await resources({})).toEqual(['rDiag', 'rLink', 'rPdf']);
  });

  it('type, domain, mime, sizeBytes (nullable string/number semantics)', async () => {
    expect(
      await resources(where({ field: 'type', cond: 'in', value: ['diagram', 'link'] })),
    ).toEqual(['rDiag', 'rLink']);
    expect(
      await resources(where({ field: 'domain', cond: 'equals', value: 'YOUTUBE.com' })),
    ).toEqual(['rLink']);
    expect(await resources(where({ field: 'domain', cond: 'startsWith', value: 'you' }))).toEqual([
      'rLink',
    ]);
    expect(await resources(where({ field: 'domain', cond: 'isNull' }))).toEqual(['rDiag', 'rPdf']);
    expect(
      await resources(
        where({ op: 'not', item: { field: 'domain', cond: 'in', value: ['youtube.com'] } }),
      ),
    ).toEqual(['rDiag', 'rPdf']);
    expect(
      await resources(where({ field: 'mime', cond: 'equals', value: 'application/pdf' })),
    ).toEqual(['rPdf']);
    expect(await resources(where({ field: 'sizeBytes', cond: 'gt', value: 1000 }))).toEqual([
      'rPdf',
    ]);
    expect(await resources(where({ field: 'sizeBytes', cond: 'neq', value: 2048 }))).toEqual([
      'rDiag',
      'rLink',
    ]);
    expect(
      await resources(where({ field: 'processingStatus', cond: 'in', value: ['done'] })),
    ).toEqual(['rPdf']);
  });

  it('text searches title/body/url and extracted file text', async () => {
    expect(await resources(where({ field: 'text', cond: 'contains', value: 'krebsa' }))).toEqual([
      'rDiag',
    ]);
    expect(
      await resources(where({ field: 'text', cond: 'contains', value: 'oksydacyjna' })),
    ).toEqual(['rPdf']);
    expect(
      await resources(where({ field: 'text', cond: 'notContains', value: 'oksydacyjna' })),
    ).toEqual(['rDiag', 'rLink']);
  });

  it('folder and tags on resources', async () => {
    expect(await resources(where({ field: 'folder', cond: 'in', value: [id('Bio')] }))).toEqual([
      'rDiag',
      'rPdf',
    ]);
    expect(await resources(where({ field: 'tags', cond: 'hasAny', value: [id('anat')] }))).toEqual([
      'rDiag',
    ]);
  });

  it('cardCount, hasDueCards and relation resource → cards (anyMatch / noneMatch)', async () => {
    expect(await resources(where({ field: 'cardCount', cond: 'eq', value: 2 }))).toEqual(['rPdf']);
    expect(await resources(where({ field: 'cardCount', cond: 'eq', value: 0 }))).toEqual([]);
    expect(await resources(where({ field: 'hasDueCards', cond: 'is', value: true }))).toEqual([
      'rDiag',
      'rLink',
      'rPdf',
    ]);
    expect(
      await resources(
        where({
          field: 'cards',
          cond: 'anyMatch',
          value: { field: 'state', cond: 'in', value: ['new'] },
        }),
      ),
    ).toEqual(['rPdf']);
    // "diagramy bez żadnej fiszki"
    expect(
      await resources(
        where({
          op: 'and',
          items: [
            { field: 'type', cond: 'in', value: ['diagram', 'link'] },
            {
              field: 'cards',
              cond: 'noneMatch',
              value: { field: 'lapses', cond: 'gte', value: 3 },
            },
          ],
        }),
      ),
    ).toEqual(['rLink']);
    // relacja zagnieżdżona dwa poziomy: zasoby, których karty mają źródło typu "file"
    expect(
      await resources(
        where({
          field: 'cards',
          cond: 'anyMatch',
          value: {
            field: 'source',
            cond: 'matches',
            value: { field: 'type', cond: 'in', value: ['file'] },
          },
        }),
      ),
    ).toEqual(['rPdf']);
  });
});

describe.skipIf(!onPostgres)('user isolation in filters', () => {
  it('another user’s folder / tag ids never match', async () => {
    expect(await cards(where({ field: 'folder', cond: 'in', value: [id('B.folder')] }))).toEqual(
      [],
    );
    expect(await cards(where({ field: 'tags', cond: 'hasAny', value: [id('B.tag')] }))).toEqual([]);
    // hasAll (GROUP BY … HAVING): cudzy tag ani mieszanka własnego i cudzego niczego nie dopasuje,
    // a użytkownik B nadal widzi swoje.
    expect(await cards(where({ field: 'tags', cond: 'hasAll', value: [id('B.tag')] }))).toEqual([]);
    expect(
      await cards(where({ field: 'tags', cond: 'hasAll', value: [id('anat'), id('B.tag')] })),
    ).toEqual([]);
    expect(
      await cards(where({ field: 'tags', cond: 'hasAll', value: [id('B.tag')] }), ctxB),
    ).toEqual(['B.card']);
    expect(await resources(where({ field: 'tags', cond: 'hasAll', value: [id('anat')] }))).toEqual([
      'rDiag',
    ]);
    expect(
      await cards(
        where({
          op: 'not',
          item: { field: 'tags', cond: 'hasAll', value: [id('anat'), id('exam')] },
        }),
      ),
    ).toEqual(['c2a', 'c2b', 'c3', 'c4']);
    expect(
      await resources(where({ field: 'folder', cond: 'in', value: [id('B.folder')] })),
    ).toEqual([]);
  });

  it('text and relations never reach another user’s rows', async () => {
    expect(await cards(where({ field: 'text', cond: 'contains', value: 'mitochondrium' }))).toEqual(
      ['c1'],
    );
    expect(
      await resources(where({ field: 'text', cond: 'contains', value: 'cykl krebsa' })),
    ).toEqual(['rDiag']);
    expect(
      await resources(
        where({
          field: 'cards',
          cond: 'anyMatch',
          value: { field: 'lapses', cond: 'gte', value: 5 },
        }),
      ),
    ).toEqual([]);
    expect(await cards(where({ field: 'lapses', cond: 'gte', value: 5 }))).toEqual([]);
  });
});

describe.skipIf(!onPostgres)('keyset pagination and count', () => {
  let ctxP: FilterContext;
  const all = new Set<string>();

  beforeAll(async () => {
    const user = await createUser(db);
    ctxP = { userId: user, timezone: 'UTC', dayStartHour: 4, now: NOW };
    const note = newId();
    await db.query(
      `INSERT INTO notes (user_id, id, template, fields) VALUES ($1, $2, 'cloze', '{}')`,
      [user, note],
    );
    // 250 kart: tylko 10 różnych terminów (dużo remisów), w tym terminy różniące się o 1 µs, i 7 wartości reps.
    for (let i = 0; i < 250; i++) {
      const cardId = newId();
      all.add(cardId);
      const due =
        i % 10 < 2
          ? `2026-12-11T10:00:00.00000${(i % 10) + 1}Z`
          : `2026-12-${String(11 + (i % 10)).padStart(2, '0')}T10:00:00Z`;
      await db.query(
        `INSERT INTO cards (user_id, id, note_id, ord, state, due, reps, last_review_at) VALUES ($1, $2, $3, $4, 'review', $5, $6, '2026-11-01T00:00:00Z')`,
        [user, cardId, note, i, due, i % 7],
      );
    }
  });

  async function pageThrough(sort: unknown[], limit: number): Promise<string[]> {
    const filter = parseFilter({ v: 1, target: 'card', sort });
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 1000; guard++) {
      const page = await listCards(kdb, ctxP, filter, { limit, cursor });
      seen.push(...page.items.map((c) => c.id));
      if (!page.nextCursor) return seen;
      cursor = page.nextCursor;
    }
    throw new Error('pagination did not terminate');
  }

  async function expectedOrder(orderBy: string): Promise<string[]> {
    const rows = await db.query<{ id: string }>(
      `SELECT c.id FROM cards c WHERE c.user_id = $1 AND c.deleted_at IS NULL ORDER BY ${orderBy}, c.id ASC`,
      [ctxP.userId],
    );
    return rows.map((r) => r.id);
  }

  it('single key with many ties and microsecond differences: no duplicates, no gaps, correct order', async () => {
    for (const limit of [1, 7, 50]) {
      const seen = await pageThrough([{ field: 'due', dir: 'asc' }], limit);
      expect(seen, `limit ${limit}`).toEqual(await expectedOrder('c.due ASC'));
      expect(new Set(seen).size).toBe(250);
    }
  });

  it('multi-key sort with mixed directions', async () => {
    const seen = await pageThrough(
      [
        { field: 'reps', dir: 'desc' },
        { field: 'due', dir: 'asc' },
      ],
      13,
    );
    expect(seen).toEqual(await expectedOrder('c.reps DESC, c.due ASC'));
  });

  it('rejects tampered cursors and cursors from a different sort', async () => {
    const filter = parseFilter({ v: 1, target: 'card', sort: [{ field: 'due', dir: 'asc' }] });
    const page = await listCards(kdb, ctxP, filter, { limit: 5 });
    expect(page.nextCursor).not.toBeNull();
    const other = parseFilter({ v: 1, target: 'card', sort: [{ field: 'reps', dir: 'asc' }] });
    await expect(listCards(kdb, ctxP, other, { cursor: page.nextCursor })).rejects.toBeInstanceOf(
      InvalidCursorError,
    );
    const evil = Buffer.from(
      JSON.stringify({ s: 'card|due:asc', k: ["2026-12-11'; DROP TABLE cards;--"], id: newId() }),
    ).toString('base64url');
    await expect(listCards(kdb, ctxP, filter, { cursor: evil })).rejects.toBeInstanceOf(
      InvalidCursorError,
    );
    await expect(listCards(kdb, ctxP, filter, { cursor: 'not json!' })).rejects.toBeInstanceOf(
      InvalidCursorError,
    );
  });

  it('countByFilter caps the count', async () => {
    const filter = parseFilter({ v: 1, target: 'card' });
    expect(await countByFilter(kdb, ctxP, filter, 100)).toEqual({ count: 100, capped: true });
    expect(await countByFilter(kdb, ctxP, filter)).toEqual({ count: 250, capped: false });
    expect(
      await countByFilter(
        kdb,
        ctxP,
        parseFilter({ v: 1, target: 'card', where: { field: 'reps', cond: 'eq', value: 0 } }),
      ),
    ).toEqual({
      count: 36,
      capped: false,
    });
    expect(await countByFilter(kdb, ctxA, parseFilter({ v: 1, target: 'resource' }))).toEqual({
      count: 3,
      capped: false,
    });
  });
});
