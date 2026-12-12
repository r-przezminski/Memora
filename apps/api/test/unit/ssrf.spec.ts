import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_LINK_POLICY,
  isPublicAddress,
  systemResolver,
  type LinkFetchPolicy,
  type ResolvedAddress,
  type Resolver,
} from '../../src/links/address-policy.js';
import { safeFetchHtml, type SafeFetchOptions } from '../../src/links/safe-fetch.js';

// Ochrona SSRF (faza 3, wymaganie główne; D-73). Prawdziwe połączenia z lokalnym serwerem HTTP,
// DNS symulowany wstrzykniętym resolverem. Polityka testowa przepuszcza wyłącznie 127.0.0.1 na
// porcie serwera testowego – wszystko inne ocenia jak produkcja albo surowiej.

let server: Server;
let other: Server;
let port = 0;
let otherPort = 0;
const seen: IncomingMessage[] = [];

const html = (title: string) =>
  `<!doctype html><html><head><title>${title}</title></head><body>x</body></html>`;

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push(req);
    const u = new URL(req.url ?? '/', 'http://x');
    const to = u.searchParams.get('to');
    if (u.pathname === '/page')
      return res
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(html('Strona testowa'));
    if (u.pathname === '/redirect' && to) return res.writeHead(302, { location: to }).end();
    if (u.pathname.startsWith('/chain/')) {
      const n = Number(u.pathname.split('/')[2]);
      return n > 0
        ? res.writeHead(301, { location: `/chain/${n - 1}` }).end()
        : res.writeHead(200, { 'content-type': 'text/html' }).end(html('Koniec'));
    }
    if (u.pathname === '/big')
      return res
        .writeHead(200, { 'content-type': 'text/html' })
        .end(`<title>Duza</title>${'a'.repeat(3_000_000)}`);
    if (u.pathname === '/slow') return void res.writeHead(200, { 'content-type': 'text/html' }); // nigdy nie kończy
    if (u.pathname === '/json')
      return res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    if (u.pathname === '/cp1250')
      return res
        .writeHead(200, { 'content-type': 'text/html; charset=windows-1250' })
        .end(
          Buffer.concat([
            Buffer.from('<title>'),
            Buffer.from([0x9c, 0xe6, 0xb9]),
            Buffer.from('</title>'),
          ]),
        );
    return res.writeHead(404).end();
  });
  other = createServer((_req, res) =>
    res.writeHead(200, { 'content-type': 'text/html' }).end(html('INNY')),
  );
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  await new Promise<void>((r) => other.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
  otherPort = (other.address() as AddressInfo).port;
});

afterAll(async () => {
  server.closeAllConnections();
  other.closeAllConnections();
  await new Promise((r) => server.close(r));
  await new Promise((r) => other.close(r));
});

/** Polityka testowa: tylko 127.0.0.1 i tylko port serwera testowego. */
const testPolicy = (): LinkFetchPolicy => ({
  isAllowedAddress: (ip) => ip === '127.0.0.1',
  allowedPorts: new Set([port]),
});

/** Resolver ze stałej mapy; liczy wywołania. Wartość-tablica tablic = kolejne odpowiedzi. */
function fakeDns(map: Record<string, string[] | string[][]>): Resolver & { calls: string[] } {
  const state = new Map<string, number>();
  const calls: string[] = [];
  const fn = async (host: string): Promise<ResolvedAddress[]> => {
    calls.push(host);
    const entry = map[host];
    if (!entry) throw Object.assign(new Error(`ENOTFOUND ${host}`), { code: 'ENOTFOUND' });
    const n = state.get(host) ?? 0;
    state.set(host, n + 1);
    const answer =
      (Array.isArray(entry[0])
        ? (entry as string[][])[Math.min(n, entry.length - 1)]
        : (entry as string[])) ?? [];
    return answer.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  };
  return Object.assign(fn, { calls });
}

const opts = (over: Partial<SafeFetchOptions> = {}): SafeFetchOptions => ({
  policy: testPolicy(),
  resolve: fakeDns({}),
  timeoutMs: 2000,
  maxBytes: 1024 * 1024,
  maxRedirects: 5,
  ...over,
});

describe('address policy', () => {
  it('allows only public unicast addresses', () => {
    for (const ok of ['8.8.8.8', '93.184.216.34', '2001:4860:4860::8888', '::ffff:8.8.8.8'])
      expect(isPublicAddress(ok), ok).toBe(true);
    for (const bad of [
      '127.0.0.1',
      '127.255.255.254',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '100.100.100.200',
      '0.0.0.0',
      '255.255.255.255',
      '224.0.0.1',
      '198.18.0.1',
      '192.0.0.1',
      '192.0.2.1',
      '::',
      '::1',
      'fe80::1',
      'fe80::1%eth0',
      'fd00:ec2::254',
      'fc00::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      '64:ff9b::7f00:1',
      '2002:7f00:1::',
      '2001::1',
      '2001:db8::1',
      'nie-adres',
    ])
      expect(isPublicAddress(bad), bad).toBe(false);
  });
});

describe('system resolver', () => {
  it('returns every address of a name (localhost → loopback, all blocked by the policy)', async () => {
    const addrs = await systemResolver('localhost');
    expect(addrs.length).toBeGreaterThan(0);
    for (const a of addrs)
      expect(DEFAULT_LINK_POLICY.isAllowedAddress(a.address), a.address).toBe(false);
  });
});

describe('safeFetchHtml: URLs blocked before any connection (production policy)', () => {
  const prod = (resolve = fakeDns({})) => opts({ policy: DEFAULT_LINK_POLICY, resolve });

  it('internal addresses in every encoding', async () => {
    const urls = [
      'http://127.0.0.1/',
      'http://0x7f.0.0.1/',
      'http://0x7f000001/',
      'http://2130706433/',
      'http://127.1/',
      'http://0177.0.0.1/',
      'http://017700000001/',
      'http://１２７.０.０.１/',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:7f00:1]/',
      'http://[0:0:0:0:0:ffff:127.0.0.1]/',
      'http://[64:ff9b::7f00:1]/',
      'http://[2002:7f00:1::]/',
      'http://[fe80::1]/',
      'http://[fd00:ec2::254]/latest/meta-data/',
      'http://169.254.169.254/latest/meta-data/',
      'http://100.100.100.200/',
      'http://0.0.0.0/',
      'http://0/',
      'http://10.0.0.1/',
      'http://192.168.0.1/',
      'http://172.16.0.1/',
      'http://[::]/',
      'http://localhost/',
      'http://LOCALHOST./',
      'http://admin.localhost/',
    ];
    const resolve = fakeDns({});
    for (const url of urls) {
      const r = await safeFetchHtml(url, prod(resolve));
      expect(r, url).toMatchObject({ ok: false, reason: 'blocked' });
    }
    expect(resolve.calls).toEqual([]); // żadna z nich nie dotarła nawet do DNS
  });

  it('schemes, credentials and ports', async () => {
    const resolve = fakeDns({ 'example.com': ['93.184.216.34'] });
    for (const url of [
      'file:///etc/passwd',
      'ftp://example.com/',
      'gopher://example.com:70/',
      'data:text/html,<title>x</title>',
      'javascript:alert(1)',
    ])
      expect(await safeFetchHtml(url, prod(resolve)), url).toMatchObject({
        ok: false,
        reason: 'invalid_url',
      });
    expect(await safeFetchHtml('http://user:pass@example.com/', prod(resolve))).toMatchObject({
      reason: 'invalid_url',
    });
    for (const url of [
      'http://example.com:22/',
      'http://example.com:6379/',
      'https://example.com:8443/',
      'http://example.com:0/',
    ])
      expect(await safeFetchHtml(url, prod(resolve)), url).toMatchObject({
        ok: false,
        reason: 'blocked',
      });
    expect(await safeFetchHtml('not a url', prod(resolve))).toMatchObject({
      reason: 'invalid_url',
    });
    expect(resolve.calls).toEqual([]);
  });

  it('names resolving to internal addresses (any of them) are blocked at connect time', async () => {
    const resolve = fakeDns({
      'internal.test': ['10.0.0.5'],
      'meta.test': ['169.254.169.254'],
      'v6.test': ['::1'],
      'mapped.test': ['::ffff:10.0.0.1'],
      'nat64.test': ['64:ff9b::a00:1'],
      'ula.test': ['fd12:3456::1'],
      'mixed.test': ['93.184.216.34', '127.0.0.1'],
    });
    for (const host of [
      'internal.test',
      'meta.test',
      'v6.test',
      'mapped.test',
      'nat64.test',
      'ula.test',
      'mixed.test',
    ]) {
      expect(await safeFetchHtml(`http://${host}/`, prod(resolve)), host).toMatchObject({
        ok: false,
        reason: 'blocked',
      });
    }
    expect(new Set(resolve.calls).size).toBe(7);
  });
});

describe('safeFetchHtml against a local server (test policy: only this server)', () => {
  it('fetches an allowed page without cookies or credentials and without compression', async () => {
    seen.length = 0;
    const r = await safeFetchHtml(`http://127.0.0.1:${port}/page`, opts());
    expect(r).toMatchObject({ ok: true, truncated: false });
    expect(r.ok && r.html).toContain('Strona testowa');
    const req = seen[0];
    expect(req?.headers['cookie']).toBeUndefined();
    expect(req?.headers['authorization']).toBeUndefined();
    expect(req?.headers['accept-encoding']).toBe('identity');
    expect(req?.headers['user-agent']).toBe('MemoraLinkPreview/1.0');
  });

  it('every redirect is checked again: internal address, other port, bad scheme, internal name', async () => {
    const resolve = fakeDns({ 'internal.test': ['10.0.0.1'] });
    const targets = [
      'http://169.254.169.254/latest/meta-data/',
      `http://127.0.0.1:${otherPort}/`, // ten sam host, inny port
      'http://[::1]/',
      'file:///etc/passwd',
      `http://internal.test:${port}/page`,
      `http://2130706433:${port}/page`, // ten sam serwer zapisany liczbą – nadal 127.0.0.1, dozwolony
    ];
    const results = [];
    for (const to of targets) {
      seen.length = 0;
      const r = await safeFetchHtml(
        `http://127.0.0.1:${port}/redirect?to=${encodeURIComponent(to)}`,
        opts({ resolve }),
      );
      results.push(r.ok ? 'ok' : r.reason);
      if (!r.ok) expect(seen, to).toHaveLength(1); // tylko pierwsze żądanie dotarło do serwera
    }
    expect(results).toEqual(['blocked', 'blocked', 'blocked', 'invalid_url', 'blocked', 'ok']);
  });

  it('redirect limit', async () => {
    expect(await safeFetchHtml(`http://127.0.0.1:${port}/chain/5`, opts())).toMatchObject({
      ok: true,
    });
    expect(await safeFetchHtml(`http://127.0.0.1:${port}/chain/6`, opts())).toMatchObject({
      ok: false,
      reason: 'too_many_redirects',
    });
  });

  it('DNS rebinding: one resolution per connection, and we connect to the checked address', async () => {
    // Pierwsza odpowiedź dozwolona, kolejne wewnętrzne: połączenie idzie pod sprawdzony adres.
    const flip = fakeDns({ 'rebind.test': [['127.0.0.1'], ['10.0.0.1']] });
    seen.length = 0;
    const r = await safeFetchHtml(`http://rebind.test:${port}/page`, opts({ resolve: flip }));
    expect(r.ok).toBe(true);
    expect(flip.calls).toEqual(['rebind.test']);
    expect(seen[0]?.headers['host']).toBe(`rebind.test:${port}`);
    // Odwrotnie: pierwsza odpowiedź wewnętrzna → zablokowane, bez drugiej próby.
    const flop = fakeDns({ 'rebind.test': [['10.0.0.1'], ['127.0.0.1']] });
    expect(
      await safeFetchHtml(`http://rebind.test:${port}/page`, opts({ resolve: flop })),
    ).toMatchObject({ ok: false, reason: 'blocked' });
    expect(flop.calls).toEqual(['rebind.test']);
  });

  it('limits: size, time, content type, status; charset decoding', async () => {
    const big = await safeFetchHtml(`http://127.0.0.1:${port}/big`, opts({ maxBytes: 100_000 }));
    expect(big).toMatchObject({ ok: true, truncated: true });
    expect(big.ok && big.html.length).toBe(100_000);
    const t0 = Date.now();
    expect(
      await safeFetchHtml(`http://127.0.0.1:${port}/slow`, opts({ timeoutMs: 300 })),
    ).toMatchObject({ ok: false, reason: 'timeout' });
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(await safeFetchHtml(`http://127.0.0.1:${port}/json`, opts())).toMatchObject({
      ok: false,
      reason: 'not_html',
    });
    expect(await safeFetchHtml(`http://127.0.0.1:${port}/missing`, opts())).toMatchObject({
      ok: false,
      reason: 'http_error',
      detail: 'HTTP 404',
    });
    const cp = await safeFetchHtml(`http://127.0.0.1:${port}/cp1250`, opts());
    expect(cp.ok && cp.html).toBe('<title>śćą</title>');
  });
});
