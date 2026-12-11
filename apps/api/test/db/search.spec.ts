import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNote, createUser, newId, openTestDb, type TestDb } from '../support/test-db.js';

let db: TestDb;
let user: string;

beforeAll(async () => {
  db = await openTestDb();
  user = await createUser(db);
});

afterAll(async () => {
  await db?.close();
});

// Escapowanie znaków LIKE (właściwa implementacja trafi do kompilatora filtrów w etapie 0b;
// tu sprawdzamy, że kontrakt "LIKE '%' || f_norm(escaped) || '%'" działa w SQL).
const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (m) => `\\${m}`);

async function findNotes(phrase: string): Promise<string[]> {
  const rows = await db.query<{ id: string }>(
    `SELECT id FROM notes
     WHERE user_id = $1 AND deleted_at IS NULL
       AND search_text LIKE '%' || f_norm($2) || '%'
     ORDER BY id`,
    [user, escapeLike(phrase)],
  );
  return rows.map((r) => r.id);
}

describe('f_norm', () => {
  it('removes diacritics, lowercases and collapses whitespace', async () => {
    const [row] = await db.query<{ v: string }>(`SELECT f_norm($1) AS v`, [
      '  Zażółć   GĘŚLĄ\tJAŹŃ ',
    ]);
    expect(row?.v).toBe('zazolc gesla jazn');
  });

  it('is IMMUTABLE (usable in indexes)', async () => {
    const rows = await db.query<{ proname: string; provolatile: string }>(
      `SELECT proname, provolatile FROM pg_proc WHERE proname IN ('f_norm', 'f_unaccent') ORDER BY proname`,
    );
    expect(rows).toEqual([
      { proname: 'f_norm', provolatile: 'i' },
      { proname: 'f_unaccent', provolatile: 'i' },
    ]);
  });
});

describe('search_text maintained by triggers', () => {
  it('"zolc" finds "żółć" in note fields; cloze markup is stripped', async () => {
    const note = await createNote(db, user, {
      template: 'cloze',
      fields: { text: 'Kolor {{c1::żółci}} jest zielony' },
    });
    expect(await findNotes('zolc')).toContain(note);
    expect(await findNotes('ŻÓŁCI JEST')).toContain(note);
  });

  it('updates search_text when fields change', async () => {
    const note = await createNote(db, user, {
      fields: { front: 'mitochondrium', back: 'centrum energetyczne' },
    });
    expect(await findNotes('mitochondr')).toContain(note);
    await db.query(`UPDATE notes SET fields = $3 WHERE user_id = $1 AND id = $2`, [
      user,
      note,
      JSON.stringify({ front: 'rybosom', back: 'synteza białek' }),
    ]);
    expect(await findNotes('mitochondr')).not.toContain(note);
    expect(await findNotes('bialek')).toContain(note);
  });

  it('cannot be overwritten directly (recomputed by trigger)', async () => {
    const note = await createNote(db, user, { fields: { front: 'oryginał' } });
    await db.query(`UPDATE notes SET search_text = 'hacked' WHERE user_id = $1 AND id = $2`, [
      user,
      note,
    ]);
    const [row] = await db.query<{ search_text: string }>(
      `SELECT search_text FROM notes WHERE user_id = $1 AND id = $2`,
      [user, note],
    );
    expect(row?.search_text).toBe('oryginal');
  });

  it('resources: title, description, url and body are searchable', async () => {
    const res = newId();
    await db.query(
      `INSERT INTO resources (user_id, id, type, title, description, body_md)
       VALUES ($1, $2, 'document', 'Łańcuch oddechowy', 'Notatki z wykładu', '# Fosforylacja oksydacyjna')`,
      [user, res],
    );
    const [row] = await db.query<{ search_text: string }>(
      `SELECT search_text FROM resources WHERE user_id = $1 AND id = $2`,
      [user, res],
    );
    expect(row?.search_text).toContain('lancuch oddechowy');
    expect(row?.search_text).toContain('fosforylacja');
  });

  it('resource body beyond 20 000 chars is not indexed (cost limit)', async () => {
    const res = newId();
    const body = `${'a'.repeat(20000)} ukrytyfragment`;
    await db.query(
      `INSERT INTO resources (user_id, id, type, title, body_md) VALUES ($1, $2, 'document', 'Long', $3)`,
      [user, res, body],
    );
    const [row] = await db.query<{ hit: boolean }>(
      `SELECT search_text LIKE '%ukrytyfragment%' AS hit FROM resources WHERE user_id = $1 AND id = $2`,
      [user, res],
    );
    expect(row?.hit).toBe(false);
  });

  it('extracts get their own normalized search_text', async () => {
    const res = newId();
    await db.query(
      `INSERT INTO resources (user_id, id, type, title) VALUES ($1, $2, 'document', 'PDF')`,
      [user, res],
    );
    await db.query(
      `INSERT INTO resource_extracts (user_id, resource_id, content) VALUES ($1, $2, 'Źródło PRAWDY')`,
      [user, res],
    );
    const [row] = await db.query<{ search_text: string }>(
      `SELECT search_text FROM resource_extracts WHERE user_id = $1 AND resource_id = $2`,
      [user, res],
    );
    expect(row?.search_text).toBe('zrodlo prawdy');
  });
});

describe('LIKE escaping', () => {
  it('"%" and "_" in the phrase match literally', async () => {
    const pct = await createNote(db, user, { fields: { front: 'wzrost o 50% rocznie' } });
    const under = await createNote(db, user, { fields: { front: 'snake_case_name' } });
    await createNote(db, user, { fields: { front: 'wzrost o 50 procent' } });
    expect(await findNotes('50%')).toEqual([pct]);
    expect(await findNotes('e_c')).toEqual([under]);
    expect(await findNotes('%')).toEqual([pct]);
  });
});
