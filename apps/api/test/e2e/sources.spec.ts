import type supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';
import { pdf, PNG_1PX } from '../support/fixtures.js';
import { settled, uploaded } from '../support/files.js';

// Etap 3d: zasób "film" (osadzanie YouTube/Vimeo) i kotwice źródła notatki sprawdzane według
// typu zasobu (D-74).

let t: TestApp;
let a: supertest.Agent;
const R: Record<string, string> = {};

type Problem = { code: string; issues?: { path: string; message: string }[] };
type Video = { id: string; title: string; processingStatus: string; embed: unknown };

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp();
  a = (await registeredUser(t)).agent;
  const make = async (body: Record<string, unknown>) => {
    const res = await a.post('/api/v1/resources').send(body);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return (res.body as { id: string }).id;
  };
  R['diagram'] = await make({ type: 'diagram', title: 'Cykl', bodyMd: 'graph TD; A-->B' });
  R['document'] = await make({ type: 'document', title: 'Notatki', bodyMd: '# Cykl Krebsa' });
  R['link'] = await make({ type: 'link', title: 'Wiki', url: 'https://pl.wikipedia.org/wiki/Kot' });
  R['video'] = await make({ type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ?t=42' });
  R['pdf'] = await make({
    type: 'file',
    fileId: await uploaded(a, 'w.pdf', pdf(['Strona 1', 'Strona 2'])),
  });
  R['png'] = await make({ type: 'file', fileId: await uploaded(a, 'x.png', PNG_1PX) });
  await settled(a, R['pdf']);
  await settled(a, R['png']);
});

afterAll(async () => {
  await t?.close();
});

const note = (source: string, anchor?: unknown) =>
  a.post('/api/v1/notes').send({
    template: 'basic',
    fields: { front: 'p', back: 'o' },
    sourceResourceId: R[source],
    ...(anchor !== undefined ? { sourceAnchor: anchor } : {}),
  });

const invalidAnchor = (res: { status: number; body: unknown }) => {
  expect(res.status, JSON.stringify(res.body)).toBe(422);
  const p = res.body as Problem;
  expect(p.code).toBe('INVALID_ANCHOR');
  expect(p.issues?.[0]?.path).toBe('body.sourceAnchor');
  return p.issues?.[0]?.message ?? '';
};

describe.skipIf(!e2eAvailable)('video resources', () => {
  it('YouTube/Vimeo get a player; other URLs stay plain; changing the URL recomputes it', async () => {
    const yt = (await a.get(`/api/v1/resources/${R['video']}`)).body as Video;
    expect(yt).toMatchObject({
      title: 'youtu.be', // bez pobierania metadanych (wyłączone w testach): host
      processingStatus: 'none',
      embed: {
        provider: 'youtube',
        videoId: 'dQw4w9WgXcQ',
        embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
        startSeconds: 42,
      },
    });
    const other = (
      await a
        .post('/api/v1/resources')
        .send({ type: 'video', title: 'Plik', url: 'https://example.com/film.mp4' })
    ).body as Video;
    expect(other.embed).toBeNull();
    const toVimeo = (
      await a.patch(`/api/v1/resources/${other.id}`).send({ url: 'https://vimeo.com/76979871' })
    ).body as Video;
    expect(toVimeo.embed).toMatchObject({
      provider: 'vimeo',
      embedUrl: 'https://player.vimeo.com/video/76979871?dnt=1',
    });
    const back = (
      await a.patch(`/api/v1/resources/${other.id}`).send({ url: 'https://example.com/inny.mp4' })
    ).body as Video;
    expect(back.embed).toBeNull();
    expect(
      (await a.post('/api/v1/resources').send({ type: 'video', url: 'ftp://example.com/x' }))
        .status,
    ).toBe(400);
  });
});

describe.skipIf(!e2eAvailable)('resource list items', () => {
  it('carry file type and size, video provider and tags', async () => {
    const tag = (await a.post('/api/v1/tags').send({ name: 'lista' })).body as { id: string };
    await a.patch(`/api/v1/resources/${R['link']}`).send({ tagIds: [tag.id] });
    const res = await a.post('/api/v1/resources/query').send({ limit: 50 });
    expect(res.status).toBe(200);
    type Item = {
      id: string;
      mime: string | null;
      sizeBytes: number | null;
      embedProvider: string | null;
      tagIds: string[];
      processingStatus: string;
    };
    const byId = new Map((res.body as { items: Item[] }).items.map((i) => [i.id, i]));
    expect(byId.get(R['pdf'] ?? '')).toMatchObject({
      mime: 'application/pdf',
      processingStatus: 'done',
      embedProvider: null,
    });
    expect(byId.get(R['pdf'] ?? '')?.sizeBytes).toBeGreaterThan(100);
    expect(byId.get(R['video'] ?? '')).toMatchObject({
      embedProvider: 'youtube',
      mime: null,
      sizeBytes: null,
    });
    expect(byId.get(R['link'] ?? '')?.tagIds).toEqual([tag.id]);
    expect(byId.get(R['diagram'] ?? '')?.tagIds).toEqual([]);
  });
});

describe.skipIf(!e2eAvailable)('source anchors by resource type', () => {
  it('accepts the anchor kind of each type and stores it normalized', async () => {
    for (const [source, anchor] of [
      ['diagram', { type: 'node', id: 'A' }],
      ['video', { type: 'time', seconds: 42 }],
      ['document', { type: 'heading', slug: 'cykl-krebsa' }],
      ['pdf', { type: 'page', page: 2 }],
    ] as const) {
      const res = await note(source, anchor);
      expect(res.status, `${source}: ${JSON.stringify(res.body)}`).toBe(201);
      expect((res.body as { sourceAnchor: unknown }).sourceAnchor).toEqual(anchor);
    }
    for (const source of ['link', 'png', 'video'])
      expect((await note(source)).status, source).toBe(201);
  });

  it('rejects anchors that do not fit the source', async () => {
    expect(invalidAnchor(await note('diagram', { type: 'page', page: 1 }))).toContain('"node"');
    expect(invalidAnchor(await note('link', { type: 'node', id: 'A' }))).toContain(
      'takes no anchor',
    );
    expect(invalidAnchor(await note('png', { type: 'page', page: 1 }))).toContain(
      'takes no anchor',
    );
    expect(invalidAnchor(await note('pdf', { type: 'page', page: 3 }))).toBe(
      'the document has 2 pages',
    );
    invalidAnchor(await note('video', { type: 'time', seconds: -5 }));
    invalidAnchor(await note('diagram', { type: 'node', id: 'A', style: 'fill:red' }));
    invalidAnchor(await note('diagram', { type: 'node', id: '<img src=x>' }));
  });

  it('on update: the anchor is checked against the new source; unlinking clears it', async () => {
    const created = (await note('diagram', { type: 'node', id: 'A' })).body as { id: string };
    const move = await a
      .patch(`/api/v1/notes/${created.id}`)
      .send({ sourceResourceId: R['video'] });
    expect(invalidAnchor(move)).toContain('send sourceAnchor');
    const both = await a
      .patch(`/api/v1/notes/${created.id}`)
      .send({ sourceResourceId: R['video'], sourceAnchor: { type: 'time', seconds: 7 } });
    expect(both.status).toBe(200);
    expect((both.body as { sourceAnchor: unknown }).sourceAnchor).toEqual({
      type: 'time',
      seconds: 7,
    });
    invalidAnchor(
      await a
        .patch(`/api/v1/notes/${created.id}`)
        .send({ sourceAnchor: { type: 'node', id: 'A' } }),
    );
    const toLink = await a
      .patch(`/api/v1/notes/${created.id}`)
      .send({ sourceResourceId: R['link'], sourceAnchor: null });
    expect(toLink.status).toBe(200);
    expect((toLink.body as { sourceAnchor: unknown }).sourceAnchor).toBeNull();
    const back = await a
      .patch(`/api/v1/notes/${created.id}`)
      .send({ sourceResourceId: R['diagram'], sourceAnchor: { type: 'node', id: 'B' } });
    const unlinked = await a
      .patch(`/api/v1/notes/${(back.body as { id: string }).id}`)
      .send({ sourceResourceId: null });
    expect(unlinked.body).toMatchObject({ sourceResourceId: null, sourceAnchor: null });
    // zmiana innych pól nie sprawdza kotwicy od nowa
    expect(
      (await a.patch(`/api/v1/notes/${created.id}`).send({ fields: { front: 'x', back: 'y' } }))
        .status,
    ).toBe(200);
  });

  it("another user's resource is never a valid source, with or without an anchor", async () => {
    const b = (await registeredUser(t)).agent;
    const res = await b.post('/api/v1/notes').send({
      template: 'basic',
      fields: { front: 'p', back: 'o' },
      sourceResourceId: R['diagram'],
      sourceAnchor: { type: 'node', id: 'A' },
    });
    expect(res.status).toBe(422);
    expect((res.body as Problem).code).toBe('INVALID_REFERENCE');
  });
});
