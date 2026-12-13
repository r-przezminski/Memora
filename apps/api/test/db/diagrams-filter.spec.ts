import { parseFilter } from '@memora/filters';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDatabase, type Database } from '../../src/db/database.js';
import type { FilterContext } from '../../src/filters/compile.js';
import { countByFilter, listResources } from '../../src/filters/query.js';
import {
  createCard,
  createNote,
  createUser,
  newId,
  openTestDb,
  type TestDb,
} from '../support/test-db.js';

// Akceptacja fazy 6 (D-90): filtr „diagramy bez fiszek” (type = diagram AND cardCount = 0) na
// prawdziwym PostgreSQL 17 – ten sam AST, którego używa lista modułu diagramów i biblioteka.
// Fiszka liczy się tylko żywa (notatka i karta bez deleted_at; usunięcie notatki usuwa jej karty
// wyzwalaczem z migracji 005); zawieszona karta nadal jest fiszką.

const onPostgres = inject('pgTemplate') !== null;

let db: TestDb;
let kdb: Database;
let ctx: FilterContext;
let other: FilterContext;
const labels = new Map<string, string>();

const DIAGRAMS_WITHOUT_CARDS = {
  v: 1,
  target: 'resource',
  where: {
    op: 'and',
    items: [
      { field: 'type', cond: 'in', value: ['diagram'] },
      { field: 'cardCount', cond: 'eq', value: 0 },
    ],
  },
  sort: [{ field: 'updatedAt', dir: 'desc' }],
};

async function run(raw: unknown, c: FilterContext = ctx): Promise<string[]> {
  const page = await listResources(kdb, c, parseFilter(raw), { limit: 100 });
  return page.items.map((r) => labels.get(r.id) ?? r.id).sort();
}

async function seed(): Promise<void> {
  const a = await createUser(db);
  const b = await createUser(db);
  const now = new Date('2026-12-13T10:00:00Z');
  ctx = { userId: a, timezone: 'Europe/Warsaw', dayStartHour: 4, now };
  other = { userId: b, timezone: 'Europe/Warsaw', dayStartHour: 4, now };

  const resource = async (user: string, label: string, type: string, deleted = false) => {
    const id = newId();
    labels.set(id, label);
    await db.query(
      `INSERT INTO resources (user_id, id, type, title, body_md, url, deleted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        user,
        id,
        type,
        label,
        type === 'link' ? '' : 'flowchart LR\n  A --> B',
        type === 'link' ? 'https://example.com/' : null,
        deleted ? now : null,
      ],
    );
    return id;
  };
  /** Notatka ze źródłem i jedną kartą; opcjonalnie usunięta notatka albo karta. */
  const linked = async (
    user: string,
    source: string,
    opts: { deletedNote?: boolean; deletedCard?: boolean; suspended?: boolean } = {},
  ) => {
    const note = await createNote(db, user);
    await db.query(`UPDATE notes SET source_resource_id = $3 WHERE user_id = $1 AND id = $2`, [
      user,
      note,
      source,
    ]);
    const card = await createCard(db, user, note);
    if (opts.suspended)
      await db.query(`UPDATE cards SET suspended_at = now() WHERE user_id = $1 AND id = $2`, [
        user,
        card,
      ]);
    if (opts.deletedCard)
      await db.query(`UPDATE cards SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
        user,
        card,
      ]);
    if (opts.deletedNote)
      await db.query(`UPDATE notes SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
        user,
        note,
      ]);
  };

  await linked(a, await resource(a, 'withCards', 'diagram'));
  await linked(a, await resource(a, 'suspendedCard', 'diagram'), { suspended: true });
  await resource(a, 'noCards', 'diagram');
  await linked(a, await resource(a, 'deletedNote', 'diagram'), { deletedNote: true });
  await linked(a, await resource(a, 'deletedCard', 'diagram'), { deletedCard: true });
  await resource(a, 'deletedDiagram', 'diagram', true);
  await resource(a, 'linkNoCards', 'link');
  // Użytkownik B: jego diagram bez fiszek i jego notatka do diagramu A (izolacja).
  await resource(b, 'B.noCards', 'diagram');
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

describe.skipIf(!onPostgres)('diagrams without cards (PostgreSQL)', () => {
  it('lists live diagrams with no live card, nothing else', async () => {
    expect(await run(DIAGRAMS_WITHOUT_CARDS)).toEqual(['deletedCard', 'deletedNote', 'noCards']);
  });

  it('a suspended card still counts, and the complement lists diagrams that have cards', async () => {
    const withCards = {
      ...DIAGRAMS_WITHOUT_CARDS,
      where: {
        op: 'and',
        items: [
          { field: 'type', cond: 'in', value: ['diagram'] },
          { field: 'cardCount', cond: 'gt', value: 0 },
        ],
      },
    };
    expect(await run(withCards)).toEqual(['suspendedCard', 'withCards']);
  });

  it('counts match the list and other users are invisible', async () => {
    const count = await countByFilter(kdb, ctx, parseFilter(DIAGRAMS_WITHOUT_CARDS), 1000);
    expect(count).toEqual({ count: 3, capped: false });
    expect(await run(DIAGRAMS_WITHOUT_CARDS, other)).toEqual(['B.noCards']);
  });
});
