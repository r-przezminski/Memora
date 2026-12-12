// Metadane strony z HTML (D-73): tytuł, opis, nazwa witryny, adres obrazka og:image.
// HTML jest niezaufany: najpierw usuwamy <script>/<style> (np. YouTube ma ok. 900 KB skryptów
// przed <title>, a w skryptach mogą być fałszywe "<meta"), potem czytamy <head>. Rozmiar wejścia
// ogranicza limit pobierania (LINK_FETCH_MAX_BYTES). Wynik to czysty tekst z ograniczoną długością
// (bez znaczników i znaków sterujących). Obrazka nie pobieramy –
// zapisujemy tylko jego absolutny adres http(s).

export interface LinkMetadata {
  readonly title: string | null;
  readonly description: string | null;
  readonly siteName: string | null;
  readonly image: string | null;
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,8}|[a-z]{2,6});/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code =
        e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : '';
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** Tekst: encje, bez znaczników i znaków sterujących, zwinięte białe znaki, przycięty. */
function clean(raw: string | undefined, max: number): string | null {
  if (raw === undefined) return null;
  const text = decodeEntities(raw.replace(/<[^>]*>/g, ' '))
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text === '') return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function attributes(tag: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  for (const m of tag.matchAll(re)) {
    const name = (m[1] ?? '').toLowerCase();
    if (!out.has(name)) out.set(name, m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}

export function parseLinkMetadata(html: string, baseUrl: string): LinkMetadata {
  const stripped = html.replace(
    /<(script|style|noscript|template)\b[\s\S]*?(?:<\/\1\s*>|$)/gi,
    ' ',
  );
  const end = stripped.search(/<\/head\s*>|<body[\s>]/i);
  const head = end > 0 ? stripped.slice(0, end) : stripped;
  const meta = new Map<string, string>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(m[0]);
    const key = (attrs.get('property') ?? attrs.get('name'))?.toLowerCase();
    const content = attrs.get('content');
    if (key && content !== undefined && !meta.has(key)) meta.set(key, content);
  }
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(head)?.[1];

  let image: string | null = null;
  const rawImage = meta.get('og:image') ?? meta.get('og:image:url') ?? meta.get('twitter:image');
  if (rawImage) {
    try {
      const u = new URL(decodeEntities(rawImage.trim()), baseUrl);
      if ((u.protocol === 'http:' || u.protocol === 'https:') && u.href.length <= 2048)
        image = u.href;
    } catch {
      image = null;
    }
  }
  return {
    title:
      clean(meta.get('og:title'), 500) ??
      clean(titleTag, 500) ??
      clean(meta.get('twitter:title'), 500),
    description: clean(
      meta.get('og:description') ?? meta.get('description') ?? meta.get('twitter:description'),
      2000,
    ),
    siteName: clean(meta.get('og:site_name'), 200),
    image,
  };
}
