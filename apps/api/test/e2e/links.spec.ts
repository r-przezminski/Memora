import type supertest from 'supertest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 3c: metadane linków przez worker (kolejka "links") z ochroną SSRF. Polityka testowa
// wstrzyknięta przez createApp przepuszcza wyłącznie 127.0.0.1 na porcie serwera testowego.

let t: TestApp;
let server: Server;
let port = 0;
let hits: string[] = [];
let A: { agent: supertest.Agent; userId: string };

type LinkResource = {
  id: string;
  title: string;
  url: string;
  processingStatus: string;
  processingError: string | null;
  link: {
    title: string | null;
    description: string | null;
    siteName: string | null;
    image: string | null;
    finalUrl: string;
  } | null;
};

beforeAll(async () => {
  if (!e2eAvailable) return;
  server = createServer((req, res) => {
    hits.push(req.url ?? '');
    const u = new URL(req.url ?? '/', 'http://x');
    const to = u.searchParams.get('to');
    if (u.pathname === '/article')
      return res
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(
          '<html><head><title>Fotosynteza – Wikipedia</title><meta property="og:description" content="Proces &amp; reakcje">' +
            '<meta property="og:site_name" content="Wikipedia"><meta property="og:image" content="/img/leaf.png"></head></html>',
        );
    if (u.pathname === '/other')
      return res.writeHead(200, { 'content-type': 'text/html' }).end('<title>Inna strona</title>');
    if (u.pathname === '/redirect' && to) return res.writeHead(302, { location: to }).end();
    return res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
  t = await createTestApp({
    env: { LINK_FETCH_ENABLED: 'true', LINK_FETCH_TIMEOUT_MS: '2000' },
    linkFetchPolicy: {
      isAllowedAddress: (ip) => ip === '127.0.0.1',
      allowedPorts: new Set([port]),
    },
  });
  A = await registeredUser(t);
});

afterAll(async () => {
  await t?.close();
  server?.closeAllConnections();
  await new Promise((r) => (server ? server.close(r) : r(undefined)));
});

const base = () => `http://127.0.0.1:${port}`;

async function settled(agent: supertest.Agent, id: string): Promise<LinkResource> {
  for (let i = 0; i < 100; i++) {
    const r = (await agent.get(`/api/v1/resources/${id}`)).body as LinkResource;
    if (r.processingStatus === 'done' || r.processingStatus === 'failed') return r;
    await sleep(50);
  }
  throw new Error('link was not processed');
}

async function link(agent: supertest.Agent, url: string, title?: string): Promise<LinkResource> {
  const res = await agent
    .post('/api/v1/resources')
    .send({ type: 'link', url, ...(title ? { title } : {}) });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as LinkResource;
}

describe.skipIf(!e2eAvailable)('link metadata', () => {
  it('a link without a title gets the page title and metadata (after a redirect)', async () => {
    const created = await link(A.agent, `${base()}/redirect?to=/article`);
    // Odpowiedź może wyprzedzić workera albo nie: przed pobraniem tytułem jest host.
    if (created.processingStatus === 'pending') expect(created.title).toBe('127.0.0.1');
    expect(['pending', 'processing', 'done']).toContain(created.processingStatus);
    const r = await settled(A.agent, created.id);
    expect(r).toMatchObject({
      processingStatus: 'done',
      processingError: null,
      title: 'Fotosynteza – Wikipedia',
    });
    expect(r.link).toEqual({
      title: 'Fotosynteza – Wikipedia',
      description: 'Proces & reakcje',
      siteName: 'Wikipedia',
      image: `${base()}/img/leaf.png`,
      finalUrl: `${base()}/article`,
      fetchedAt: expect.any(String) as string,
    });
    expect(hits).not.toContain('/img/leaf.png'); // obrazka nie pobieramy
  });

  it('a title given by the user is kept', async () => {
    const r = await settled(A.agent, (await link(A.agent, `${base()}/article`, 'Moja nazwa')).id);
    expect(r.title).toBe('Moja nazwa');
    expect(r.link?.title).toBe('Fotosynteza – Wikipedia');
  });

  it('internal targets fail with a clear message and are never contacted', async () => {
    hits = [];
    const viaRedirect = await settled(
      A.agent,
      (
        await link(
          A.agent,
          `${base()}/redirect?to=${encodeURIComponent('http://169.254.169.254/latest/meta-data/')}`,
        )
      ).id,
    );
    expect(viaRedirect).toMatchObject({
      processingStatus: 'failed',
      link: null,
      title: '127.0.0.1',
    });
    expect(viaRedirect.processingError).toMatch(/not allowed/);
    expect(hits).toEqual([
      `/redirect?to=${encodeURIComponent('http://169.254.169.254/latest/meta-data/')}`,
    ]);

    const direct = await settled(A.agent, (await link(A.agent, 'http://10.0.0.1/admin')).id);
    expect(direct).toMatchObject({ processingStatus: 'failed' });
    expect(direct.processingError).toMatch(/not allowed/);
    const missing = await settled(A.agent, (await link(A.agent, `${base()}/missing`)).id);
    expect(missing.processingError).toBe('The page returned an error (HTTP 404)');
  });

  it('changing the URL fetches again; a manual title survives; reprocess and 409', async () => {
    const r = await settled(A.agent, (await link(A.agent, `${base()}/article`)).id);
    const renamed = await A.agent
      .patch(`/api/v1/resources/${r.id}`)
      .send({ title: 'Ręczny tytuł' });
    expect(renamed.status).toBe(200);
    const moved = await A.agent.patch(`/api/v1/resources/${r.id}`).send({ url: `${base()}/other` });
    const movedBody = moved.body as LinkResource;
    expect(['pending', 'processing', 'done']).toContain(movedBody.processingStatus);
    // stare metadane nigdy nie przetrwają zmiany adresu
    expect(movedBody.link?.finalUrl ?? `${base()}/other`).toBe(`${base()}/other`);
    const after = await settled(A.agent, r.id);
    expect(after).toMatchObject({
      title: 'Ręczny tytuł',
      link: { title: 'Inna strona', finalUrl: `${base()}/other` },
    });

    const again = await A.agent.post(`/api/v1/resources/${r.id}/reprocess`);
    expect(again.status).toBe(200);
    expect((await settled(A.agent, r.id)).processingStatus).toBe('done');
    // 409 w trakcie przetwarzania: stan ustawiony jawnie (lokalny serwer odpowiada w kilka ms,
    // więc „drugie żądanie, zanim worker skończy” byłoby wyścigiem w teście).
    await t.db.query(
      `UPDATE resources SET processing_status = 'processing' WHERE user_id = $1 AND id = $2`,
      [A.userId, r.id],
    );
    expect((await A.agent.post(`/api/v1/resources/${r.id}/reprocess`)).status).toBe(409);
  });

  it('another user cannot trigger fetching of my link', async () => {
    const r = await settled(A.agent, (await link(A.agent, `${base()}/article`)).id);
    const B = await registeredUser(t);
    expect((await B.agent.post(`/api/v1/resources/${r.id}/reprocess`)).status).toBe(404);
  });
});
