// Nagłówki bezpieczeństwa frontu (D-93): jedno źródło dla `ng serve` w konfiguracji produkcyjnej
// (angular.json, testy przeglądarkowe) i dla serwera statycznego w obrazie Docker (etap 7i).
// Plik bez zależności, uruchamiany bezpośrednio przez Node (usuwanie typów), także w
// scripts/check-headers.mjs, który pilnuje zgodności z angular.json.
//
// CSP:
// - skrypty wyłącznie z własnego originu: żadnych skryptów w treści strony (Beasties wyłączony,
//   kontrola w check-bundle.mjs), żadnego eval;
// - style 'unsafe-inline': Angular, CDK i Mermaid wstawiają elementy <style> w trakcie działania,
//   a statyczny hosting nie da nonce; wstrzyknięcie samego CSS nie uruchamia kodu;
// - S3/MinIO: upload presigned POST (connect), podgląd PDF w ramce (frame), obrazy (img);
// - ramki: odtwarzacze YouTube (nocookie) i Vimeo (D-73); nas nie wolno osadzać nigdzie.
// Referrer: strict-origin-when-cross-origin, bo odtwarzacz YouTube bez Referer odmawia działania.

export interface WebHeaderOptions {
  /** Origin S3 widziany przez przeglądarkę (S3_PUBLIC_ENDPOINT albo S3_ENDPOINT). */
  readonly s3Origin: string;
  /** Origin API, gdy inny niż frontu (bez reverse proxy pod /api). */
  readonly apiOrigin?: string;
  /** Publiczny adres https: HSTS i upgrade-insecure-requests. */
  readonly https: boolean;
}

export const EMBED_ORIGINS = ['https://www.youtube-nocookie.com', 'https://player.vimeo.com'];

export function contentSecurityPolicy(o: WebHeaderOptions): string {
  const s3 = new URL(o.s3Origin).origin;
  const api = o.apiOrigin ? [new URL(o.apiOrigin).origin] : [];
  const directives: [string, ...string[]][] = [
    ['default-src', "'self'"],
    ['script-src', "'self'"],
    ['style-src', "'self'", "'unsafe-inline'"],
    ['img-src', "'self'", 'data:', 'blob:', s3],
    ['font-src', "'self'", 'data:'],
    ['connect-src', "'self'", ...api, s3],
    ['frame-src', ...EMBED_ORIGINS, s3],
    ['worker-src', "'self'"],
    ['manifest-src', "'self'"],
    ['media-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['frame-ancestors', "'none'"],
  ];
  if (o.https) directives.push(['upgrade-insecure-requests']);
  return directives.map((d) => d.join(' ')).join('; ');
}

export function webSecurityHeaders(o: WebHeaderOptions): Record<string, string> {
  const fullscreen = ['self', ...EMBED_ORIGINS.map((e) => `"${e}"`)].join(' ');
  return {
    'Content-Security-Policy': contentSecurityPolicy(o),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': `camera=(), microphone=(), geolocation=(), payment=(), usb=(), fullscreen=(${fullscreen})`,
    ...(o.https ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}

/** Konfiguracja lokalna (compose: MinIO na :9000), używana przez `ng serve` produkcyjne. */
export const LOCAL_HEADER_OPTIONS: WebHeaderOptions = {
  s3Origin: 'http://localhost:9000',
  https: false,
};
