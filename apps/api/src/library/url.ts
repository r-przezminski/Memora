// Normalizacja URL zasobów (resources.url_normalized): wykrywanie duplikatów linków.
// Bez sieci: pobieranie metadanych (z ochroną SSRF) to faza 3.
// Reguły: małe litery schematu i hosta, bez domyślnego portu, bez fragmentu, bez parametrów
// śledzących (utm_*, fbclid, gclid), posortowane parametry, bez końcowego "/" w ścieżce (poza "/").

const TRACKING = /^(utm_[a-z]+|fbclid|gclid|mc_eid|mc_cid)$/i;

export function normalizeUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  url.username = '';
  url.password = '';
  if (
    (url.protocol === 'http:' && url.port === '80') ||
    (url.protocol === 'https:' && url.port === '443')
  )
    url.port = '';
  const params = [...url.searchParams.entries()]
    .filter(([k]) => !TRACKING.test(k))
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = new URLSearchParams(params).toString();
  if (url.pathname.length > 1 && url.pathname.endsWith('/'))
    url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString();
}
