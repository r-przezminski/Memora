// Serwer frontu w obrazie Docker (D-99). Jedno publiczne wejście aplikacji:
// - pliki statyczne buildu (prekompresja brotli/gzip, ETag, cache: pliki z hashem na rok, reszta
//   no-cache), fallback SPA na index.html dla tras bez rozszerzenia;
// - /api/* przekazywane strumieniowo do API (ten sam origin: ciasteczko sesji i CSP connect 'self');
// - nagłówki bezpieczeństwa z security-headers.mts (to samo źródło co ng serve w testach, D-93).
// Zmienne: PORT (8080), API_UPSTREAM (http://api:3000), S3_PUBLIC_ORIGIN (adres S3 widziany przez
// przeglądarkę), PUBLIC_HTTPS (true za terminatorem TLS: HSTS, upgrade-insecure-requests,
// X-Forwarded-Proto=https), STATIC_ROOT (./browser).
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { webSecurityHeaders } from './security-headers.mts';

const PORT = Number(process.env.PORT ?? 8080);
const ROOT = resolve(process.env.STATIC_ROOT ?? join(import.meta.dirname, 'browser'));
const UPSTREAM = new URL(process.env.API_UPSTREAM ?? 'http://api:3000');
const HTTPS = process.env.PUBLIC_HTTPS === 'true';
const S3 = process.env.S3_PUBLIC_ORIGIN;
if (!S3) throw new Error('S3_PUBLIC_ORIGIN is required (S3 address seen by the browser)');
const SECURITY = webSecurityHeaders({ s3Origin: S3, https: HTTPS });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};
/** Pliki z hashem w nazwie (outputHashing: all) są niezmienne. */
const HASHED = /-[A-Z0-9]{8}\.(js|css|woff2?)$/;
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

/** Ścieżka pliku wewnątrz ROOT (null przy próbie wyjścia poza katalog). */
function filePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const full = normalize(join(ROOT, decoded));
  return full === ROOT || full.startsWith(ROOT + sep) ? full : null;
}

function fileStat(path) {
  try {
    const s = statSync(path);
    return s.isFile() ? s : null;
  } catch {
    return null;
  }
}

function serveFile(req, res, path, stat) {
  const ext = extname(path);
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const headers = {
    ...SECURITY,
    'Content-Type': TYPES[ext] ?? 'application/octet-stream',
    'Cache-Control': HASHED.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache',
    ETag: etag,
    Vary: 'Accept-Encoding',
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers).end();
    return;
  }
  const accept = String(req.headers['accept-encoding'] ?? '');
  let body = path;
  for (const [encoding, suffix] of [
    ['br', '.br'],
    ['gzip', '.gz'],
  ]) {
    if (accept.includes(encoding) && fileStat(path + suffix)) {
      body = path + suffix;
      headers['Content-Encoding'] = encoding;
      break;
    }
  }
  headers['Content-Length'] = fileStat(body).size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') res.end();
  else createReadStream(body).pipe(res);
}

function proxy(req, res) {
  const headers = {};
  for (const [k, v] of Object.entries(req.headers))
    if (!HOP_BY_HOP.has(k) && v !== undefined) headers[k] = v;
  const prior = req.headers['x-forwarded-for'];
  headers['x-forwarded-for'] = prior
    ? `${prior}, ${req.socket.remoteAddress}`
    : (req.socket.remoteAddress ?? '');
  headers['x-forwarded-proto'] = HTTPS ? 'https' : 'http';
  headers['x-forwarded-host'] = req.headers.host ?? '';
  headers.host = UPSTREAM.host;
  const upstream = httpRequest(
    {
      hostname: UPSTREAM.hostname,
      port: UPSTREAM.port,
      path: req.url,
      method: req.method,
      headers,
    },
    (up) => {
      const out = {};
      for (const [k, v] of Object.entries(up.headers))
        if (!HOP_BY_HOP.has(k) && v !== undefined) out[k] = v;
      res.writeHead(up.statusCode ?? 502, out);
      up.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (res.headersSent) return res.destroy();
    res
      .writeHead(502, { 'Content-Type': 'application/problem+json', 'Cache-Control': 'no-store' })
      .end(
        JSON.stringify({
          type: 'about:blank',
          title: 'Bad Gateway',
          status: 502,
          code: 'UPSTREAM',
        }),
      );
  });
  req.pipe(upstream);
}

const indexHtml = join(ROOT, 'index.html');
readFileSync(indexHtml); // brak buildu = błąd przy starcie, nie przy pierwszym żądaniu

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return proxy(req, res);
  if (url.pathname === '/healthz')
    return res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return res.writeHead(405, { ...SECURITY, Allow: 'GET, HEAD' }).end();
  const path = filePath(url.pathname);
  if (!path) return res.writeHead(400, SECURITY).end();
  const stat = fileStat(path);
  if (stat) return serveFile(req, res, path, stat);
  // Trasa SPA (bez rozszerzenia) → index.html; brakujący plik z rozszerzeniem → 404.
  if (!extname(url.pathname)) return serveFile(req, res, indexHtml, statSync(indexHtml));
  res.writeHead(404, { ...SECURITY, 'Content-Type': 'text/plain' }).end('Not found');
});

server.listen(PORT, () => console.log(JSON.stringify({ msg: 'web listening', port: PORT })));
const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
