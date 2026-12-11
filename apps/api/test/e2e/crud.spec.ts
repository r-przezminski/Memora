import type supertest from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 1c: CRUD folderów, tagów, zapisanych filtrów, zasobów i notatek na prawdziwej aplikacji.

let t: TestApp;
let a: supertest.Agent; // użytkownik A
let b: supertest.Agent; // użytkownik B (izolacja)
let aId: string;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp();
  ({ agent: a, userId: aId } = await registeredUser(t));
  ({ agent: b } = await registeredUser(t));
});

afterAll(async () => {
  await t?.close();
});

type Res = {
  status: number;
  body: Record<string, unknown> & { code?: string; issues?: { path: string }[] };
};
const expectProblem = (res: Res, status: number, code: string) => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(res.body.code).toBe(code);
};
const ok = <T = Record<string, unknown>>(res: Res, status = 200): T => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res.body as T;
};

const folder = async (agent: supertest.Agent, name: string, parentId: string | null = null) =>
  ok<{ id: string }>(await agent.post('/api/v1/folders').send({ name, parentId }), 201).id;
const tag = async (agent: supertest.Agent, name: string) =>
  ok<{ id: string }>(await agent.post('/api/v1/tags').send({ name }), 201).id;
const note = async (agent: supertest.Agent, body: Record<string, unknown>) =>
  ok<{
    id: string;
    cards: { id: string; ord: number }[];
    folderId: string | null;
    tagIds: string[];
  }>(
    await agent
      .post('/api/v1/notes')
      .send({ template: 'basic', fields: { front: 'Q', back: 'A' }, ...body }),
    201,
  );
const resource = async (agent: supertest.Agent, body: Record<string, unknown>) =>
  ok<{ id: string; folderId: string | null }>(
    await agent.post('/api/v1/resources').send({ type: 'document', title: 'Doc', ...body }),
    201,
  );

describe.skipIf(!e2eAvailable)('folders', () => {
  it('create, list, rename, move; sibling names unique; cycles rejected', async () => {
    const root = await folder(a, 'Biologia');
    const child = await folder(a, 'Komórka', root);
    const grandchild = await folder(a, 'Mitochondrium', child);
    const list = ok<{ id: string; parentId: string | null; name: string }[]>(
      await a.get('/api/v1/folders'),
    );
    expect(list.filter((f) => [root, child, grandchild].includes(f.id))).toHaveLength(3);
    expect(list.find((f) => f.id === child)?.parentId).toBe(root);

    expectProblem(await a.post('/api/v1/folders').send({ name: 'BIOLOGIA' }), 409, 'NAME_TAKEN');
    expectProblem(
      await a.patch(`/api/v1/folders/${root}`).send({ parentId: grandchild }),
      409,
      'FOLDER_CYCLE',
    );
    expectProblem(
      await a.patch(`/api/v1/folders/${root}`).send({ parentId: root }),
      409,
      'FOLDER_CYCLE',
    );

    const moved = ok<{ parentId: string | null; name: string }>(
      await a.patch(`/api/v1/folders/${grandchild}`).send({ parentId: null, name: 'Mito' }),
    );
    expect(moved).toMatchObject({ parentId: null, name: 'Mito' });
  });

  it('isolation: another user’s folder is 404 directly and 422 as a reference', async () => {
    const mine = await folder(a, 'Prywatny');
    expectProblem(
      await b.patch(`/api/v1/folders/${mine}`).send({ name: 'hack' }),
      404,
      'NOT_FOUND',
    );
    expectProblem(await b.delete(`/api/v1/folders/${mine}?contents=delete`), 404, 'NOT_FOUND');
    const res = await b.post('/api/v1/folders').send({ name: 'x', parentId: mine });
    expectProblem(res, 422, 'INVALID_REFERENCE');
    expect(res.body.issues?.[0]?.path).toBe('body.parentId');
    expectProblem(
      await b
        .post('/api/v1/notes')
        .send({ template: 'basic', fields: { front: 'Q', back: 'A' }, folderId: mine }),
      422,
      'INVALID_REFERENCE',
    );
  });

  it('delete requires an explicit contents policy', async () => {
    const f = await folder(a, 'Bez polityki');
    expectProblem(await a.delete(`/api/v1/folders/${f}`), 400, 'INVALID_INPUT');
  });

  it('delete with contents=moveToRoot keeps notes/resources and moves them to the root', async () => {
    const top = await folder(a, 'Do przeniesienia');
    const sub = await folder(a, 'Pod', top);
    const n = await note(a, { folderId: sub });
    const r = await resource(a, { folderId: top });
    expect(ok(await a.delete(`/api/v1/folders/${top}?contents=moveToRoot`), 204)).toBeDefined();
    const ids = ok<{ id: string }[]>(await a.get('/api/v1/folders')).map((f) => f.id);
    expect(ids).not.toContain(top);
    expect(ids).not.toContain(sub);
    expect(
      ok<{ folderId: string | null }>(await a.get(`/api/v1/notes/${n.id}`)).folderId,
    ).toBeNull();
    expect(
      ok<{ folderId: string | null }>(await a.get(`/api/v1/resources/${r.id}`)).folderId,
    ).toBeNull();
  });

  it('delete with contents=delete removes the subtree contents (notes with cards, resources), nothing else', async () => {
    const top = await folder(a, 'Do usunięcia');
    const sub = await folder(a, 'Pod', top);
    const inside = await note(a, { folderId: sub });
    const r = await resource(a, { folderId: top });
    const outside = await note(a, {});
    ok(await a.delete(`/api/v1/folders/${top}?contents=delete`), 204);
    expectProblem(await a.get(`/api/v1/notes/${inside.id}`), 404, 'NOT_FOUND');
    expectProblem(await a.get(`/api/v1/resources/${r.id}`), 404, 'NOT_FOUND');
    ok(await a.get(`/api/v1/notes/${outside.id}`));
    // ten sam znacznik czasu na folderach, notatce i jej kartach (przywracanie jednej operacji)
    const stamps = await t.db.query<{ d: Date }>(
      `SELECT deleted_at AS d FROM folders WHERE user_id = $1 AND id = ANY($2::uuid[])
       UNION ALL SELECT deleted_at FROM notes WHERE user_id = $1 AND id = $3
       UNION ALL SELECT deleted_at FROM cards WHERE user_id = $1 AND note_id = $3`,
      [aId, [top, sub], inside.id],
    );
    expect(new Set(stamps.map((s) => s.d.toISOString())).size).toBe(1);
  });
});

describe.skipIf(!e2eAvailable)('tags', () => {
  it('create, rename, color, case-insensitive uniqueness, delete removes links', async () => {
    const t1 = await tag(a, 'Anatomia');
    expectProblem(await a.post('/api/v1/tags').send({ name: 'anatomia' }), 409, 'NAME_TAKEN');
    expectProblem(
      await a.post('/api/v1/tags').send({ name: 'x', color: 'red' }),
      400,
      'INVALID_INPUT',
    );
    expect(ok(await a.patch(`/api/v1/tags/${t1}`).send({ color: '#aabbcc' }))).toMatchObject({
      color: '#aabbcc',
    });
    const n = await note(a, { tagIds: [t1] });
    expect(n.tagIds).toEqual([t1]);
    ok(await a.delete(`/api/v1/tags/${t1}`), 204);
    expect(ok<{ tagIds: string[] }>(await a.get(`/api/v1/notes/${n.id}`)).tagIds).toEqual([]);
    expectProblem(await a.delete(`/api/v1/tags/${t1}`), 404, 'NOT_FOUND');
  });

  it('isolation: another user’s tag cannot be attached or edited', async () => {
    const mine = await tag(a, 'Mój tag');
    expectProblem(await b.patch(`/api/v1/tags/${mine}`).send({ name: 'x' }), 404, 'NOT_FOUND');
    const res = await b
      .post('/api/v1/notes')
      .send({ template: 'basic', fields: { front: 'Q', back: 'A' }, tagIds: [mine] });
    expectProblem(res, 422, 'INVALID_REFERENCE');
    expect(res.body.issues?.[0]?.path).toBe('body.tagIds');
    expectProblem(
      await b.post('/api/v1/resources').send({ type: 'document', title: 'x', tagIds: [mine] }),
      422,
      'INVALID_REFERENCE',
    );
  });
});

describe.skipIf(!e2eAvailable)('saved filters', () => {
  const definition = {
    v: 1,
    target: 'card',
    where: { field: 'state', cond: 'in', value: ['new'] },
  };

  it('validates the definition with parseFilter and keeps the target immutable', async () => {
    const f = ok<{ id: string; target: string }>(
      await a.post('/api/v1/saved-filters').send({ name: 'Nowe', definition }),
      201,
    );
    expect(f.target).toBe('card');
    expectProblem(
      await a.post('/api/v1/saved-filters').send({ name: 'nowe', definition }),
      409,
      'NAME_TAKEN',
    );
    const bad = await a
      .post('/api/v1/saved-filters')
      .send({
        name: 'Zły',
        definition: { v: 1, target: 'card', where: { field: '__proto__', cond: 'in', value: [] } },
      });
    expectProblem(bad, 400, 'INVALID_FILTER');
    expect(bad.body.issues?.[0]?.path).toBe('where.field');
    expectProblem(
      await a
        .patch(`/api/v1/saved-filters/${f.id}`)
        .send({ definition: { v: 1, target: 'resource' } }),
      422,
      'TARGET_IMMUTABLE',
    );
    const list = ok<{ id: string }[]>(await a.get('/api/v1/saved-filters?target=card'));
    expect(list.map((x) => x.id)).toContain(f.id);
    expect(
      ok<unknown[]>(await a.get('/api/v1/saved-filters?target=resource')).map(
        (x) => (x as { id: string }).id,
      ),
    ).not.toContain(f.id);
    expectProblem(await b.get(`/api/v1/saved-filters/${f.id}`), 404, 'NOT_FOUND');
  });
});

describe.skipIf(!e2eAvailable)('resources', () => {
  it('document, link and diagram; url normalized; type-specific fields enforced', async () => {
    const doc = ok<{ id: string; bodyMd: string; title: string }>(
      await a
        .post('/api/v1/resources')
        .send({ type: 'document', title: 'Notatki\u0007 ', bodyMd: '# Tytuł\n\ntekst\u0000' }),
      201,
    );
    expect(doc.title).toBe('Notatki');
    expect(doc.bodyMd).toBe('# Tytuł\n\ntekst');

    const link = ok<{ id: string; url: string; urlHost: string }>(
      await a
        .post('/api/v1/resources')
        .send({
          type: 'link',
          title: 'Film',
          url: 'https://WWW.YouTube.com/watch?v=1&utm_source=x#t',
        }),
      201,
    );
    expect(link.urlHost).toBe('youtube.com');
    const [row] = await t.db.query<{ url_normalized: string }>(
      `SELECT url_normalized FROM resources WHERE user_id = $1 AND id = $2`,
      [aId, link.id],
    );
    expect(row?.url_normalized).toBe('https://www.youtube.com/watch?v=1');

    expectProblem(
      await a.post('/api/v1/resources').send({ type: 'link', title: 'Bez URL' }),
      400,
      'INVALID_INPUT',
    );
    expectProblem(
      await a
        .post('/api/v1/resources')
        .send({ type: 'link', title: 'x', url: 'javascript:alert(1)' }),
      400,
      'INVALID_INPUT',
    );
    expectProblem(
      await a.post('/api/v1/resources').send({ type: 'file', title: 'x' }),
      400,
      'INVALID_INPUT',
    );
    expectProblem(
      await a.patch(`/api/v1/resources/${link.id}`).send({ bodyMd: 'x' }),
      422,
      'FIELD_NOT_APPLICABLE',
    );
    expectProblem(
      await a.patch(`/api/v1/resources/${doc.id}`).send({ url: 'https://example.com' }),
      422,
      'FIELD_NOT_APPLICABLE',
    );

    const diagram = ok<{ id: string; type: string }>(
      await a
        .post('/api/v1/resources')
        .send({ type: 'diagram', title: 'Cykl', bodyMd: 'graph TD; A-->B' }),
      201,
    );
    expect(diagram.type).toBe('diagram');
    const t1 = await tag(a, 'Diagramy');
    expect(
      ok<{ tagIds: string[] }>(
        await a.patch(`/api/v1/resources/${diagram.id}`).send({ tagIds: [t1, t1] }),
      ).tagIds,
    ).toEqual([t1]);
    expect(
      ok<{ tagIds: string[] }>(
        await a.patch(`/api/v1/resources/${diagram.id}`).send({ tagIds: [] }),
      ).tagIds,
    ).toEqual([]);

    ok(await a.delete(`/api/v1/resources/${doc.id}`), 204);
    expectProblem(await a.get(`/api/v1/resources/${doc.id}`), 404, 'NOT_FOUND');
    expectProblem(await b.get(`/api/v1/resources/${link.id}`), 404, 'NOT_FOUND');
    expectProblem(
      await b.patch(`/api/v1/resources/${link.id}`).send({ title: 'x' }),
      404,
      'NOT_FOUND',
    );
  });
});

describe.skipIf(!e2eAvailable)('notes and cards', () => {
  it('generates cards per template; validates fields per template', async () => {
    expect((await note(a, {})).cards.map((c) => c.ord)).toEqual([0]);
    expect((await note(a, { template: 'basic_reverse' })).cards.map((c) => c.ord)).toEqual([0, 1]);
    const cloze = await note(a, {
      template: 'cloze',
      fields: { text: '{{c1::a}} {{c3::b}} {{c1::c}}' },
    });
    expect(cloze.cards.map((c) => c.ord)).toEqual([0, 2]);

    const bad = await a
      .post('/api/v1/notes')
      .send({ template: 'cloze', fields: { text: 'bez luk' } });
    expectProblem(bad, 400, 'INVALID_INPUT');
    expect(bad.body.issues?.[0]?.path).toBe('body.fields.text');
    expectProblem(
      await a.post('/api/v1/notes').send({ template: 'basic', fields: { front: 'Q' } }),
      400,
      'INVALID_INPUT',
    );
    expectProblem(
      await a.patch(`/api/v1/notes/${cloze.id}`).send({ template: 'basic' }),
      400,
      'INVALID_INPUT',
    );
  });

  it('editing cloze fields keeps review state, soft-deletes removed clozes and restores them with state', async () => {
    const n = await note(a, { template: 'cloze', fields: { text: '{{c1::a}} {{c2::b}}' } });
    const [c1, c2] = n.cards;
    // symulacja powtórek: obie karty mają już stan
    await t.db.query(
      `UPDATE cards SET state = 'review', reps = 5, stability = 12.5, last_review_at = now() - interval '1 day', due = now() + interval '9 days'
       WHERE user_id = $1 AND note_id = $2`,
      [aId, n.id],
    );

    const removed = ok<{ cards: { id: string; ord: number }[] }>(
      await a.patch(`/api/v1/notes/${n.id}`).send({ fields: { text: '{{c1::a}} b' } }),
    );
    expect(removed.cards.map((c) => c.id)).toEqual([c1?.id]);

    const back = ok<{ cards: { id: string; ord: number; state: string }[] }>(
      await a
        .patch(`/api/v1/notes/${n.id}`)
        .send({ fields: { text: '{{c1::a2}} {{c2::b}} {{c4::d}}' } }),
    );
    expect(back.cards.map((c) => [c.ord, c.state])).toEqual([
      [0, 'review'],
      [1, 'review'],
      [3, 'new'],
    ]);
    expect(back.cards[1]?.id).toBe(c2?.id); // ta sama karta, przywrócona
    const [state] = await t.db.query<{ reps: number; stability: number }>(
      `SELECT reps, stability FROM cards WHERE user_id = $1 AND id = $2`,
      [aId, c2?.id],
    );
    expect(state).toEqual({ reps: 5, stability: 12.5 });
  });

  it('source resource and anchor: ownership, anchor requires a source, unlinking clears the anchor', async () => {
    const r = await resource(a, { type: 'diagram', bodyMd: 'graph TD; A-->B' });
    const n = await note(a, { sourceResourceId: r.id, sourceAnchor: { type: 'node', id: 'A' } });
    expect(
      ok<{ sourceAnchor: unknown }>(await a.get(`/api/v1/notes/${n.id}`)).sourceAnchor,
    ).toEqual({ type: 'node', id: 'A' });
    expectProblem(
      await a
        .post('/api/v1/notes')
        .send({ template: 'basic', fields: { front: 'Q', back: 'A' }, sourceAnchor: { page: 1 } }),
      422,
      'INVALID_REFERENCE',
    );
    expectProblem(
      await b
        .post('/api/v1/notes')
        .send({ template: 'basic', fields: { front: 'Q', back: 'A' }, sourceResourceId: r.id }),
      422,
      'INVALID_REFERENCE',
    );
    const cleared = ok<{ sourceResourceId: string | null; sourceAnchor: unknown }>(
      await a.patch(`/api/v1/notes/${n.id}`).send({ sourceResourceId: null }),
    );
    expect(cleared).toMatchObject({ sourceResourceId: null, sourceAnchor: null });
  });

  it('client-provided UUIDv7 ids; duplicates conflict; isolation of notes', async () => {
    const id = uuidv7();
    expect((await note(a, { id })).id).toBe(id);
    expectProblem(
      await a
        .post('/api/v1/notes')
        .send({ id, template: 'basic', fields: { front: 'Q', back: 'A' } }),
      409,
      'CONFLICT',
    );
    expectProblem(
      await a
        .post('/api/v1/notes')
        .send({
          id: '0190f5f6-0000-4000-8000-000000000001',
          template: 'basic',
          fields: { front: 'Q', back: 'A' },
        }),
      400,
      'INVALID_INPUT',
    );
    expectProblem(await b.get(`/api/v1/notes/${id}`), 404, 'NOT_FOUND');
    expectProblem(
      await b.patch(`/api/v1/notes/${id}`).send({ fields: { front: 'x', back: 'y' } }),
      404,
      'NOT_FOUND',
    );
    expectProblem(await b.delete(`/api/v1/notes/${id}`), 404, 'NOT_FOUND');
    // B używa tego samego id dla swojej notatki: PK (user_id, id) na to pozwala, dane A nietknięte
    expect((await note(b, { id })).id).toBe(id);
    expect(ok<{ fields: { front: string } }>(await a.get(`/api/v1/notes/${id}`)).fields.front).toBe(
      'Q',
    );
  });

  it('delete note → note and cards gone', async () => {
    const n = await note(a, { template: 'basic_reverse' });
    ok(await a.delete(`/api/v1/notes/${n.id}`), 204);
    expectProblem(await a.get(`/api/v1/notes/${n.id}`), 404, 'NOT_FOUND');
    const [live] = await t.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM cards WHERE user_id = $1 AND note_id = $2 AND deleted_at IS NULL`,
      [aId, n.id],
    );
    expect(live?.n).toBe(0);
  });
});
