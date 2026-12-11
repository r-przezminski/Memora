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
let alice: string;
let bob: string;

beforeAll(async () => {
  db = await openTestDb();
  alice = await createUser(db);
  bob = await createUser(db);
});

afterAll(async () => {
  await db?.close();
});

describe('user isolation via composite foreign keys', () => {
  it('rejects a note in another user’s folder', async () => {
    const bobFolder = await createFolder(db, bob, 'Bob folder');
    await expectPgError(createNote(db, alice, { folderId: bobFolder }), {
      code: SQLSTATE.foreignKeyViolation,
      constraint: 'notes_folder_fkey',
    });
  });

  it('rejects a child folder under another user’s folder', async () => {
    const bobFolder = await createFolder(db, bob, 'Bob parent');
    await expectPgError(createFolder(db, alice, 'child', bobFolder), {
      code: SQLSTATE.foreignKeyViolation,
      constraint: 'folders_parent_fkey',
    });
  });

  it('rejects a card for another user’s note', async () => {
    const bobNote = await createNote(db, bob);
    await expectPgError(createCard(db, alice, bobNote), {
      code: SQLSTATE.foreignKeyViolation,
      constraint: 'cards_note_fkey',
    });
  });

  it('rejects tagging with another user’s tag', async () => {
    const bobTag = newId();
    await db.query(`INSERT INTO tags (user_id, id, name) VALUES ($1, $2, 'bob-tag')`, [
      bob,
      bobTag,
    ]);
    const aliceNote = await createNote(db, alice);
    await expectPgError(
      db.query(`INSERT INTO note_tags (user_id, note_id, tag_id) VALUES ($1, $2, $3)`, [
        alice,
        aliceNote,
        bobTag,
      ]),
      { code: SQLSTATE.foreignKeyViolation, constraint: 'note_tags_tag_fkey' },
    );
  });

  it('rejects a note sourced from another user’s resource', async () => {
    const bobRes = newId();
    await db.query(
      `INSERT INTO resources (user_id, id, type, title) VALUES ($1, $2, 'document', 'B')`,
      [bob, bobRes],
    );
    await expectPgError(
      db.query(
        `INSERT INTO notes (user_id, id, template, fields, source_resource_id) VALUES ($1, $2, 'basic', '{}', $3)`,
        [alice, newId(), bobRes],
      ),
      { code: SQLSTATE.foreignKeyViolation, constraint: 'notes_source_resource_fkey' },
    );
  });

  it('rejects a review log for another user’s card', async () => {
    const bobCard = await createCard(db, bob, await createNote(db, bob));
    await expectPgError(insertReviewLog(db, alice, bobCard), {
      code: SQLSTATE.foreignKeyViolation,
      constraint: 'review_logs_card_fkey',
    });
  });

  it('forbids moving a row to another user', async () => {
    const folder = await createFolder(db, alice, 'mine');
    await expectPgError(db.query(`UPDATE folders SET user_id = $1 WHERE id = $2`, [bob, folder]), {
      code: SQLSTATE.checkViolation,
      constraint: 'folders_immutable_keys',
    });
  });
});

describe('per-user uniqueness', () => {
  it('user email is unique case-insensitively', async () => {
    const email = `${newId()}@Example.test`;
    await createUser(db, email);
    await expectPgError(createUser(db, email.toUpperCase()), {
      code: SQLSTATE.uniqueViolation,
      constraint: 'users_email_lower_uq',
    });
  });

  it('folder names are unique among siblings (root included), per user, ignoring deleted', async () => {
    const user = await createUser(db);
    const other = await createUser(db);
    const first = await createFolder(db, user, 'Biology');
    await expectPgError(createFolder(db, user, 'BIOLOGY'), {
      code: SQLSTATE.uniqueViolation,
      constraint: 'folders_sibling_name_uq',
    });
    await createFolder(db, other, 'Biology'); // inny użytkownik: OK
    const sub = await createFolder(db, user, 'Sub', first);
    await createFolder(db, user, 'Biology', sub); // inny rodzic: OK
    await db.query(`UPDATE folders SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
      user,
      first,
    ]);
    await createFolder(db, user, 'Biology'); // po soft delete nazwa wolna
  });

  it('tag names are unique case-insensitively per user, ignoring deleted', async () => {
    const user = await createUser(db);
    const tag = newId();
    await db.query(`INSERT INTO tags (user_id, id, name) VALUES ($1, $2, 'Anatomy')`, [user, tag]);
    await expectPgError(
      db.query(`INSERT INTO tags (user_id, id, name) VALUES ($1, $2, 'anatomy')`, [user, newId()]),
      {
        code: SQLSTATE.uniqueViolation,
        constraint: 'tags_name_lower_uq',
      },
    );
    await db.query(`UPDATE tags SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
      user,
      tag,
    ]);
    await db.query(`INSERT INTO tags (user_id, id, name) VALUES ($1, $2, 'anatomy')`, [
      user,
      newId(),
    ]);
  });

  it('external_id is unique per user (also among deleted notes)', async () => {
    const user = await createUser(db);
    const insert = (id: string) =>
      db.query(
        `INSERT INTO notes (user_id, id, template, fields, external_id) VALUES ($1, $2, 'basic', '{}', 'ext-1')`,
        [user, id],
      );
    const first = newId();
    await insert(first);
    await db.query(`UPDATE notes SET deleted_at = now() WHERE user_id = $1 AND id = $2`, [
      user,
      first,
    ]);
    await expectPgError(insert(newId()), {
      code: SQLSTATE.uniqueViolation,
      constraint: 'notes_external_id_uq',
    });
  });
});

describe('resource checks', () => {
  const insertResource = (fields: Record<string, unknown>) => {
    const cols = Object.keys(fields);
    const params = Object.values(fields);
    return db.query(
      `INSERT INTO resources (user_id, id, ${cols.join(', ')}) VALUES ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(', ')})`,
      [alice, newId(), ...params],
    );
  };

  it('link and video require url', async () => {
    for (const type of ['link', 'video']) {
      await expectPgError(insertResource({ type, title: 'x' }), {
        code: SQLSTATE.checkViolation,
        constraint: 'resources_url_required',
      });
    }
  });

  it('file requires file_id', async () => {
    await expectPgError(insertResource({ type: 'file', title: 'x' }), {
      code: SQLSTATE.checkViolation,
      constraint: 'resources_file_required',
    });
  });

  it('only http(s) urls are accepted', async () => {
    await expectPgError(insertResource({ type: 'link', title: 'x', url: 'javascript:alert(1)' }), {
      code: SQLSTATE.checkViolation,
      constraint: 'resources_url_format',
    });
  });

  it('empty document and diagram drafts are allowed (D-05)', async () => {
    await insertResource({ type: 'document', title: 'draft' });
    await insertResource({ type: 'diagram', title: 'draft diagram' });
  });

  it('rejects unknown type and blank title', async () => {
    await expectPgError(insertResource({ type: 'podcast', title: 'x' }), {
      code: SQLSTATE.checkViolation,
      constraint: 'resources_type_valid',
    });
    await expectPgError(insertResource({ type: 'document', title: '   ' }), {
      code: SQLSTATE.checkViolation,
      constraint: 'resources_title_length',
    });
  });

  it('url_host is generated from url (lowercase, without www., IPv6 kept)', async () => {
    const cases: [string, string][] = [
      ['https://WWW.Example.COM/path?q=1', 'example.com'],
      ['http://user:pass@sub.example.org:8080/x', 'sub.example.org'],
      ['https://[2001:db8::1]:443/', '[2001:db8::1]'],
      ['https://youtu.be/abc', 'youtu.be'],
    ];
    for (const [url, host] of cases) {
      const [row] = await db.query<{ url_host: string }>(
        `INSERT INTO resources (user_id, id, type, title, url) VALUES ($1, $2, 'link', 't', $3) RETURNING url_host`,
        [alice, newId(), url],
      );
      expect(row?.url_host, url).toBe(host);
    }
  });

  it('file storage key must be prefixed with the owner id', async () => {
    await expectPgError(
      db.query(
        `INSERT INTO files (user_id, id, storage_key, original_name, mime, size_bytes) VALUES ($1, $2, $3, 'a.pdf', 'application/pdf', 1)`,
        [alice, newId(), `${bob}/a.pdf`],
      ),
      { code: SQLSTATE.checkViolation, constraint: 'files_storage_key_prefix' },
    );
  });
});

describe('notes source link', () => {
  it('hard delete of the source resource nulls the link and its anchor, keeping the note', async () => {
    const user = await createUser(db);
    const res = newId();
    await db.query(
      `INSERT INTO resources (user_id, id, type, title) VALUES ($1, $2, 'diagram', 'D')`,
      [user, res],
    );
    const note = newId();
    await db.query(
      `INSERT INTO notes (user_id, id, template, fields, source_resource_id, source_anchor)
       VALUES ($1, $2, 'basic', '{}', $3, '{"type":"node","id":"A"}')`,
      [user, note, res],
    );
    await db.query(`DELETE FROM resources WHERE user_id = $1 AND id = $2`, [user, res]);
    const [row] = await db.query<{
      user_id: string;
      source_resource_id: string | null;
      source_anchor: unknown;
    }>(
      `SELECT user_id, source_resource_id, source_anchor FROM notes WHERE user_id = $1 AND id = $2`,
      [user, note],
    );
    expect(row).toEqual({ user_id: user, source_resource_id: null, source_anchor: null });
  });

  it('anchor without a source is rejected', async () => {
    await expectPgError(
      db.query(
        `INSERT INTO notes (user_id, id, template, fields, source_anchor) VALUES ($1, $2, 'basic', '{}', '{"page":3}')`,
        [alice, newId()],
      ),
      { code: SQLSTATE.checkViolation, constraint: 'notes_source_anchor_requires_source' },
    );
  });
});

describe('review_logs', () => {
  it('rejects UPDATE (append-only) but allows voiding', async () => {
    const card = await createCard(db, alice, await createNote(db, alice));
    const logId = newId();
    await insertReviewLog(db, alice, card, logId);
    await expectPgError(
      db.query(`UPDATE review_logs SET rating = 1 WHERE user_id = $1 AND id = $2`, [alice, logId]),
      {
        code: SQLSTATE.checkViolation,
        constraint: 'review_logs_append_only',
      },
    );
    await db.query(`INSERT INTO review_voids (user_id, log_id) VALUES ($1, $2)`, [alice, logId]);
    await expectPgError(
      db.query(`INSERT INTO review_voids (user_id, log_id) VALUES ($1, $2)`, [alice, logId]),
      {
        code: SQLSTATE.uniqueViolation,
      },
    );
  });

  it('cram logs cannot affect the schedule', async () => {
    const card = await createCard(db, alice, await createNote(db, alice));
    await expectPgError(
      insertReviewLog(db, alice, card, newId(), { mode: 'cram', affectsSchedule: true }),
      {
        code: SQLSTATE.checkViolation,
        constraint: 'review_logs_cram_no_schedule',
      },
    );
  });

  it('deleting the user removes logs and voids (account deletion)', async () => {
    const user = await createUser(db);
    const card = await createCard(db, user, await createNote(db, user));
    const logId = newId();
    await insertReviewLog(db, user, card, logId);
    await db.query(`INSERT INTO review_voids (user_id, log_id) VALUES ($1, $2)`, [user, logId]);
    await db.query(`DELETE FROM users WHERE id = $1`, [user]);
    const [row] = await db.query<{ n: number }>(
      `SELECT (SELECT count(*) FROM review_logs WHERE user_id = $1)::int + (SELECT count(*) FROM review_voids WHERE user_id = $1)::int AS n`,
      [user],
    );
    expect(row?.n).toBe(0);
  });
});

describe('users and settings', () => {
  it('creates default settings with the user', async () => {
    const user = await createUser(db);
    const [s] = await db.query<{
      new_per_day: number;
      reviews_per_day: number;
      desired_retention: number;
    }>(
      `SELECT new_per_day, reviews_per_day, desired_retention FROM user_settings WHERE user_id = $1`,
      [user],
    );
    expect(s).toEqual({ new_per_day: 20, reviews_per_day: 200, desired_retention: 0.9 });
  });

  it('rejects invalid IANA time zone and day_start_hour out of range', async () => {
    await expectPgError(
      db.query(`INSERT INTO users (email, timezone) VALUES ($1, 'Mars/Olympus')`, [
        `${newId()}@x.test`,
      ]),
      {
        code: SQLSTATE.checkViolation,
        constraint: 'users_timezone_valid',
      },
    );
    await expectPgError(
      db.query(`INSERT INTO users (email, day_start_hour) VALUES ($1, 24)`, [`${newId()}@x.test`]),
      {
        code: SQLSTATE.checkViolation,
        constraint: 'users_day_start_hour_range',
      },
    );
  });

  it('rejects retention outside 0.70–0.99', async () => {
    await expectPgError(
      db.query(`UPDATE user_settings SET desired_retention = 0.5 WHERE user_id = $1`, [alice]),
      {
        code: SQLSTATE.checkViolation,
        constraint: 'user_settings_retention_range',
      },
    );
  });
});

describe('updated_at trigger', () => {
  it('bumps updated_at on change and keeps it on a no-op update', async () => {
    const user = await createUser(db);
    const folder = await createFolder(db, user, 'Before');
    const read = async () =>
      (
        await db.query<{ updated_at: Date }>(
          `SELECT updated_at FROM folders WHERE user_id = $1 AND id = $2`,
          [user, folder],
        )
      )[0]?.updated_at.getTime() ?? Number.NaN;
    const t0 = await read();
    await db.query(`UPDATE folders SET name = 'After' WHERE user_id = $1 AND id = $2`, [
      user,
      folder,
    ]);
    const t1 = await read();
    expect(t1).toBeGreaterThan(t0);
    await db.query(`UPDATE folders SET name = 'After' WHERE user_id = $1 AND id = $2`, [
      user,
      folder,
    ]);
    expect(await read()).toBe(t1);
  });
});

describe('saved_filters', () => {
  it('definition must agree with target and version columns', async () => {
    const insert = (target: string, def: unknown) =>
      db.query(
        `INSERT INTO saved_filters (user_id, id, target, name, definition) VALUES ($1, $2, $3, $4, $5)`,
        [alice, newId(), target, `f-${newId()}`, JSON.stringify(def)],
      );
    await insert('card', { v: 1, target: 'card' });
    await expectPgError(insert('card', { v: 1, target: 'resource' }), {
      code: SQLSTATE.checkViolation,
      constraint: 'saved_filters_definition_consistent',
    });
    await expectPgError(insert('card', { v: 2, target: 'card' }), {
      code: SQLSTATE.checkViolation,
      constraint: 'saved_filters_definition_consistent',
    });
  });
});

async function insertReviewLog(
  conn: Pick<TestDb, 'query'>,
  userId: string,
  cardId: string,
  logId: string = newId(),
  opts: { mode?: 'scheduled' | 'cram'; affectsSchedule?: boolean } = {},
): Promise<unknown> {
  return conn.query(
    `INSERT INTO review_logs (user_id, id, card_id, rating, reviewed_at, mode, affects_schedule,
       state_before, due_before, stability_before, difficulty_before, scheduled_days_before,
       learning_steps_before, reps_before, lapses_before)
     VALUES ($1, $2, $3, 3, now(), $4, $5, 'new', now(), 0, 0, 0, 0, 0, 0)`,
    [userId, logId, cardId, opts.mode ?? 'scheduled', opts.affectsSchedule ?? true],
  );
}
