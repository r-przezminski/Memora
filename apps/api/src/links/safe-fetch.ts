import type { LookupAddress, LookupOptions } from 'node:dns';
import ipaddr from 'ipaddr.js';
import { Agent } from 'undici';
import type { LinkFetchPolicy, Resolver } from './address-policy.js';

// Pobranie strony HTML z ochroną SSRF (D-73). Zasady:
// - tylko http/https, bez danych logowania w URL, tylko porty z polityki;
// - adres IP w URL (po normalizacji WHATWG: 0x7f.1, 2130706433, 127.1 → 127.0.0.1) sprawdzany
//   przed połączeniem;
// - nazwy rozwiązywane w hooku `lookup` agenta undici, czyli w chwili nawiązywania połączenia,
//   i łączymy się dokładnie z adresem, który przeszedł kontrolę. Jedno rozwiązanie na
//   połączenie = brak okna na DNS rebinding między sprawdzeniem a połączeniem. Jeśli którykolwiek
//   rozwiązany adres jest niedozwolony, odrzucamy całą nazwę;
// - przekierowania obsługiwane ręcznie, każde sprawdzane od nowa, limit liczby;
// - limit czasu całości, limit rozmiaru (czytamy najwyżej maxBytes), bez kompresji
//   (Accept-Encoding: identity – brak bomb gzip), bez cookies i nagłówków uwierzytelniania.

export interface SafeFetchOptions {
  readonly policy: LinkFetchPolicy;
  readonly resolve: Resolver;
  readonly timeoutMs: number;
  readonly maxBytes: number;
  readonly maxRedirects: number;
}

export type FetchFailure =
  | 'invalid_url'
  | 'blocked'
  | 'timeout'
  | 'too_many_redirects'
  | 'http_error'
  | 'not_html'
  | 'network';

export type SafeFetchResult =
  | { ok: true; finalUrl: string; html: string; truncated: boolean }
  | { ok: false; reason: FetchFailure; detail: string };

const USER_AGENT = 'MemoraLinkPreview/1.0';
const REDIRECT = new Set([301, 302, 303, 307, 308]);

class BlockedError extends Error {
  readonly code = 'ESSRFBLOCKED';
}

/** Sprawdzenie URL bez sieci. Zwraca opis problemu albo null. */
export function checkUrl(
  url: URL,
  policy: LinkFetchPolicy,
): { reason: FetchFailure; detail: string } | null {
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    return { reason: 'invalid_url', detail: `scheme ${url.protocol}` };
  if (url.username || url.password) return { reason: 'invalid_url', detail: 'credentials in URL' };
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  if (!policy.allowedPorts.has(port)) return { reason: 'blocked', detail: `port ${port}` };
  // Bez nawiasów IPv6 i bez końcowej kropki FQDN ("localhost.").
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (ipaddr.isValid(host)) {
    if (!policy.isAllowedAddress(host)) return { reason: 'blocked', detail: `address ${host}` };
  } else if (host === 'localhost' || host.endsWith('.localhost')) {
    return { reason: 'blocked', detail: 'localhost' };
  }
  return null;
}

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

function guardedLookup(policy: LinkFetchPolicy, resolve: Resolver) {
  return (hostname: string, options: LookupOptions, callback: LookupCallback): void => {
    resolve(hostname).then(
      (addrs) => {
        if (addrs.length === 0) {
          callback(
            Object.assign(new Error(`no address for ${hostname}`), { code: 'ENOTFOUND' }),
            [],
          );
          return;
        }
        const bad = addrs.find((a) => !policy.isAllowedAddress(a.address));
        if (bad) {
          callback(new BlockedError(`address ${bad.address}`), []);
          return;
        }
        if (options.all)
          callback(
            null,
            addrs.map((a) => ({ address: a.address, family: a.family })),
          );
        else callback(null, addrs[0]?.address ?? '', addrs[0]?.family);
      },
      (err: NodeJS.ErrnoException) => callback(err, []),
    );
  };
}

function findCause(
  err: unknown,
  test: (e: Error & { code?: string }) => boolean,
): (Error & { code?: string }) | null {
  let e: unknown = err;
  for (let i = 0; i < 6 && e instanceof Error; i++) {
    if (test(e)) return e;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

/** Charset z nagłówka albo z <meta> (pierwsze 2 KB); domyślnie UTF-8. */
function decode(bytes: Uint8Array, contentType: string): string {
  const fromHeader = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType)?.[1];
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const fromMeta = /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(head)?.[1];
  for (const label of [fromHeader, fromMeta, 'utf-8']) {
    if (!label) continue;
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      // nieznana etykieta: następna
    }
  }
  return new TextDecoder().decode(bytes);
}

export async function safeFetchHtml(
  rawUrl: string,
  options: SafeFetchOptions,
): Promise<SafeFetchResult> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'invalid_url', detail: 'not a URL' };
  }
  // undici nie podąża za przekierowaniami (robimy to ręcznie, ze sprawdzeniem każdego kroku).
  const agent = new Agent({
    connect: { lookup: guardedLookup(options.policy, options.resolve), timeout: options.timeoutMs },
    headersTimeout: options.timeoutMs,
    bodyTimeout: options.timeoutMs,
  });
  const signal = AbortSignal.timeout(options.timeoutMs);
  try {
    for (let hop = 0; ; hop++) {
      const problem = checkUrl(url, options.policy);
      if (problem) return { ok: false, ...problem };
      const res = await agent.request({
        origin: url.origin,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers: {
          'user-agent': USER_AGENT,
          accept: 'text/html,application/xhtml+xml',
          'accept-encoding': 'identity',
        },
        signal,
      });
      if (REDIRECT.has(res.statusCode)) {
        await res.body.dump();
        const location = res.headers['location'];
        if (typeof location !== 'string')
          return { ok: false, reason: 'http_error', detail: 'redirect without location' };
        if (hop >= options.maxRedirects)
          return { ok: false, reason: 'too_many_redirects', detail: `${hop + 1}` };
        try {
          url = new URL(location, url);
        } catch {
          return { ok: false, reason: 'invalid_url', detail: 'bad redirect location' };
        }
        continue;
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        await res.body.dump();
        return { ok: false, reason: 'http_error', detail: `HTTP ${res.statusCode}` };
      }
      const contentType = String(res.headers['content-type'] ?? '');
      if (!/^\s*(text\/html|application\/xhtml\+xml)\b/i.test(contentType)) {
        await res.body.dump();
        return {
          ok: false,
          reason: 'not_html',
          detail: contentType.slice(0, 100) || 'no content type',
        };
      }
      const chunks: Buffer[] = [];
      let size = 0;
      let truncated = false;
      for await (const chunk of res.body) {
        const buf = chunk as Buffer;
        const room = options.maxBytes - size;
        if (buf.length >= room) {
          chunks.push(buf.subarray(0, room));
          size += room;
          truncated = true;
          break;
        }
        chunks.push(buf);
        size += buf.length;
      }
      if (truncated) res.body.destroy();
      return {
        ok: true,
        finalUrl: url.toString(),
        html: decode(Buffer.concat(chunks), contentType),
        truncated,
      };
    }
  } catch (err) {
    const blocked = findCause(err, (e) => e.code === 'ESSRFBLOCKED');
    if (blocked) return { ok: false, reason: 'blocked', detail: blocked.message };
    if (
      signal.aborted ||
      findCause(err, (e) => /Timeout/i.test(e.name) || e.name === 'AbortError')
    ) {
      return { ok: false, reason: 'timeout', detail: `${options.timeoutMs} ms` };
    }
    const cause = findCause(err, (e) => typeof e.code === 'string');
    return {
      ok: false,
      reason: 'network',
      detail: (cause?.code ?? (err as Error).message ?? 'error').slice(0, 100),
    };
  } finally {
    await agent.close().catch(() => undefined);
  }
}
