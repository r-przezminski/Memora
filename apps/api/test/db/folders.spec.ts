import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SQLSTATE,
  createCard,
  createFolder,
  createNote,
  createUser,
  expectPgError,
  newId,
  openTestDb,
  type TestDb,
} from '../support/test-db.js';

let db: TestDb;

beforeAll(async () => {
  db = await openTestDb();
});

afterAll(async () => {
  await db?.close();
});

type ClosureRow = { ancestor_id: string; descendant_id: string; depth: number };

async function closureOf(userId: string): Promise<ClosureRow[]> {
  return db.query<ClosureRow>(
    `SELECT ancestor_id, descendant_id, depth FROM folder_closure WHERE user_id = $1
     ORDER BY ancestor_id, descendant_id`,
    [userId],
  );
}

/** Domknięcie wyliczone niezależnie z parent_id (rekurencyjnie) – wzorzec do porównania. */
async function expectedClosureOf(userId: string): Promise<ClosureRow[]> {
  return db.query<ClosureRow>(
    `WITH RECURSIVE walk(ancestor_id, descendant_id, depth) AS (
       SELECT id, id, 0 FROM folders WHERE user_id = $1
       UNION ALL
       SELECT f.parent_id, w.descendant_id, w.depth + 1
       FROM walk w JOIN folders f ON f.user_id = $1 AND f.id = w.ancestor_id
       WHERE f.parent_id IS NOT NULL
     )
     SELECT ancestor_id, descendant_id, depth FROM walk ORDER BY ancestor_id, descendant_id`,
    [userId],
  );
}

async function deletedAtOf(userId: string, ids: string[]): Promise<(Date | null)[]> {
  const rows = await db.query<{ id: string; deleted_at: Date | null }>(
    `SELECT id, deleted_at FROM folders WHERE user_id = $1 AND id = ANY($2::uuid[])`,
    [userId, ids],
  );
  return ids.map((id) => rows.find((r) => r.id === id)?.deleted_at ?? null);
}

describe('folder closure', () => {
  it('is maintained on insert (self row + all ancestors)', async () => {
    const user = await createUser(db);
    const a = await createFolder(db, user, 'A');
    const b = await createFolder(db, user, 'B', a);
    const c = await createFolder(db, user, 'C', b);
    const rows = await closureOf(user);
    expect(rows).toHaveLength(6);
    expect(rows).toEqual(await expectedClosureOf(user));
    expect(rows.find((r) => r.ancestor_id === a && r.descendant_id === c)?.depth).toBe(2);
  });

  it('is correct for a deep tree (depth 40)', async () => {
    const user = await createUser(db);
    let parent: string | null = null;
    for (let i = 0; i < 40; i++) parent = await createFolder(db, user, `L${i}`, parent);
    const rows = await closureOf(user);
    expect(rows).toHaveLength((40 * 41) / 2);
    expect(rows).toEqual(await expectedClosureOf(user));
  });

  it('moves a whole subtree (to another parent and to the root)', async () => {
    const user = await createUser(db);
    const a = await createFolder(db, user, 'A');
    const b = await createFolder(db, user, 'B', a);
    const c = await createFolder(db, user, 'C', b);
    await createFolder(db, user, 'D', c);
    const x = await createFolder(db, user, 'X');
    const y = await createFolder(db, user, 'Y', x);

    await db.query(`UPDATE folders SET parent_id = $3 WHERE user_id = $1 AND id = $2`, [
      user,
      b,
      y,
    ]);
    expect(await closureOf(user)).toEqual(await expectedClosureOf(user));
    const [depth] = await db.query<{ depth: number }>(
      `SELECT depth FROM folder_closure WHERE user_id = $1 AND ancestor_id = $2 AND descendant_id = $3`,
      [user, x, c],
    );
    expect(depth?.depth).toBe(3);
    const aLinks = await db.query(
      `SELECT 1 FROM folder_closure WHERE user_id = $1 AND ancestor_id = $2 AND depth > 0`,
      [user, a],
    );
    expect(aLinks).toHaveLength(0);

    await db.query(`UPDATE folders SET parent_id = NULL WHERE user_id = $1 AND id = $2`, [user, b]);
    expect(await closureOf(user)).toEqual(await expectedClosureOf(user));
  });

  it('rejects moving a folder into its own descendant or itself', async () => {
    const user = await createUser(db);
    const a = await createFolder(db, user, 'A');
    const b = await createFolder(db, user, 'B', a);
    const c = await createFolder(db, user, 'C', b);
    await expectPgError(
      db.query(`UPDATE folders SET parent_id = $3 WHERE user_id = $1 AND id = $2`, [user, a, c]),
      {
        code: SQLSTATE.checkViolation,
        constraint: 'folders_no_cycle',
      },
    );
    // Folder sam w sobie to trywialny cykl (wiersz domknięcia depth 0); trigger zgłasza go przed CHECK-iem.
    await expectPgError(
      db.query(`UPDATE folders SET parent_id = $2 WHERE user_id = $1 AND id = $2`, [user, a]),
      {
        code: SQLSTATE.checkViolation,
        constraint: 'folders_no_cycle',
      },
    );
    expect(await closureOf(user)).toEqual(await expectedClosureOf(user));
  });

  it('rejects creating or moving a folder under a deleted parent', async () => {
    const user = await createUser(db);
    const dead = await createFolder(db, user, 'Dead');
    const live = await createFolder(db, user, 'Live');
    await db.query(`UPDATE folders SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
      user,
      dead,
    ]);
    await expectPgError(createFolder(db, user, 'child', dead), {
      code: SQLSTATE.checkViolation,
      constraint: 'folders_parent_alive',
    });
    await expectPgError(
      db.query(`UPDATE folders SET parent_id = $3 WHERE user_id = $1 AND id = $2`, [
        user,
        live,
        dead,
      ]),
      {
        code: SQLSTATE.checkViolation,
        constraint: 'folders_parent_alive',
      },
    );
  });
});

describe('folder tree concurrency (PostgreSQL only)', () => {
  it('two concurrent cross moves (A→B, B→A) cannot create a cycle', async (ctx) => {
    if (!db.connect) return ctx.skip();
    const user = await createUser(db);
    const a = await createFolder(db, user, 'A');
    const b = await createFolder(db, user, 'B');
    const c1 = await db.connect();
    const c2 = await db.connect();
    try {
      await c1.query('BEGIN');
      await c2.query('BEGIN');
      await c1.query(`UPDATE folders SET parent_id = $3 WHERE user_id = $1 AND id = $2`, [
        user,
        a,
        b,
      ]);
      // c2 czeka na blokadę drzewa użytkownika aż c1 zatwierdzi, potem widzi już A pod B.
      const second = c2
        .query(`UPDATE folders SET parent_id = $3 WHERE user_id = $1 AND id = $2`, [user, b, a])
        .then(() => c2.query('COMMIT'));
      await c1.query('COMMIT');
      await expectPgError(second, {
        code: SQLSTATE.checkViolation,
        constraint: 'folders_no_cycle',
      });
      await c2.query('ROLLBACK');
    } finally {
      c1.release();
      c2.release();
    }
    expect(await closureOf(user)).toEqual(await expectedClosureOf(user));
  });
});

describe('folder soft delete', () => {
  it('cascades to the subtree with the same deleted_at and restores only that operation', async () => {
    const user = await createUser(db);
    const a = await createFolder(db, user, 'A');
    const b = await createFolder(db, user, 'B', a);
    const c = await createFolder(db, user, 'C', b);
    const d = await createFolder(db, user, 'D', b);
    const outside = await createFolder(db, user, 'Outside');

    // D usunięty wcześniej, osobną operacją.
    await db.query(
      `UPDATE folders SET deleted_at = now() - interval '1 day' WHERE user_id = $1 AND id = $2`,
      [user, d],
    );
    const [dDeletedAt] = await deletedAtOf(user, [d]);

    await db.query(`UPDATE folders SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
      user,
      a,
    ]);
    const [aAt, bAt, cAt, dAt, outAt] = await deletedAtOf(user, [a, b, c, d, outside]);
    expect(aAt).not.toBeNull();
    expect(bAt).toEqual(aAt);
    expect(cAt).toEqual(aAt);
    expect(dAt).toEqual(dDeletedAt); // nie nadpisany
    expect(outAt).toBeNull();

    await db.query(`UPDATE folders SET deleted_at = NULL WHERE user_id = $1 AND id = $2`, [
      user,
      a,
    ]);
    const after = await deletedAtOf(user, [a, b, c, d]);
    expect(after.slice(0, 3)).toEqual([null, null, null]);
    expect(after[3]).toEqual(dDeletedAt); // usunięty inną operacją: zostaje usunięty
  });

  it('rejects restoring a folder whose parent is still deleted', async () => {
    const user = await createUser(db);
    const a = await createFolder(db, user, 'A');
    const b = await createFolder(db, user, 'B', a);
    await db.query(`UPDATE folders SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
      user,
      a,
    ]);
    await expectPgError(
      db.query(`UPDATE folders SET deleted_at = NULL WHERE user_id = $1 AND id = $2`, [user, b]),
      {
        code: SQLSTATE.checkViolation,
        constraint: 'folders_parent_alive',
      },
    );
  });
});

describe('note → cards soft delete cascade', () => {
  it('cascades to cards and restores only cards deleted by the same operation', async () => {
    const user = await createUser(db);
    const note = await createNote(db, user, {
      template: 'cloze',
      fields: { text: '{{c1::a}} {{c2::b}} {{c3::c}}' },
    });
    const [c0, c1, c2] = [
      await createCard(db, user, note, 0),
      await createCard(db, user, note, 1),
      await createCard(db, user, note, 2),
    ];
    await db.query(
      `UPDATE cards SET deleted_at = now() - interval '1 hour' WHERE user_id = $1 AND id = $2`,
      [user, c2],
    );
    await db.query(`UPDATE notes SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
      user,
      note,
    ]);

    const live = async () =>
      (
        await db.query<{ id: string }>(
          `SELECT id FROM cards WHERE user_id = $1 AND note_id = $2 AND deleted_at IS NULL ORDER BY ord`,
          [user, note],
        )
      ).map((r) => r.id);
    expect(await live()).toEqual([]);

    await db.query(`UPDATE notes SET deleted_at = NULL WHERE user_id = $1 AND id = $2`, [
      user,
      note,
    ]);
    expect(await live()).toEqual([c0, c1]);
  });
});

describe('tag soft delete', () => {
  it('removes note and resource links in the same transaction', async () => {
    const user = await createUser(db);
    const tag = newId();
    const keep = newId();
    await db.query(
      `INSERT INTO tags (user_id, id, name) VALUES ($1, $2, 'gone'), ($1, $3, 'kept')`,
      [user, tag, keep],
    );
    const note = await createNote(db, user);
    const res = newId();
    await db.query(
      `INSERT INTO resources (user_id, id, type, title) VALUES ($1, $2, 'document', 'R')`,
      [user, res],
    );
    await db.query(
      `INSERT INTO note_tags (user_id, note_id, tag_id) VALUES ($1, $2, $3), ($1, $2, $4)`,
      [user, note, tag, keep],
    );
    await db.query(`INSERT INTO resource_tags (user_id, resource_id, tag_id) VALUES ($1, $2, $3)`, [
      user,
      res,
      tag,
    ]);

    await db.query(`UPDATE tags SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
      user,
      tag,
    ]);

    const [counts] = await db.query<{ notes: number; resources: number; kept: number }>(
      `SELECT (SELECT count(*) FROM note_tags WHERE user_id = $1 AND tag_id = $2)::int AS notes,
              (SELECT count(*) FROM resource_tags WHERE user_id = $1 AND tag_id = $2)::int AS resources,
              (SELECT count(*) FROM note_tags WHERE user_id = $1 AND tag_id = $3)::int AS kept`,
      [user, tag, keep],
    );
    expect(counts).toEqual({ notes: 0, resources: 0, kept: 1 });
  });
});
