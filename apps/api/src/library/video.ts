// Osadzanie filmów (faza 3d, D-70, D-74): rozpoznawanie adresów YouTube i Vimeo z zamkniętej
// listy hostów i budowa adresu odtwarzacza. Inne adresy to zwykły link (bez osadzenia),
// kotwica czasu nadal działa (otwarcie adresu w nowej karcie). Odtwarzacz YouTube przez
// youtube-nocookie.com, Vimeo z dnt=1. Klient osadza wyłącznie embedUrl z tego pola –
// nigdy adresu podanego przez użytkownika.

export interface VideoEmbed {
  readonly provider: 'youtube' | 'vimeo';
  readonly videoId: string;
  readonly embedUrl: string;
  /** Czas startu z adresu (t=, start=), jeśli był. */
  readonly startSeconds: number | null;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** "90", "1h2m3s", "2m", "75s" → sekundy; inne → null. */
export function parseTimestamp(raw: string | null): number | null {
  if (!raw) return null;
  if (/^\d{1,7}$/.test(raw)) return Number(raw);
  const m = /^(?:(\d{1,3})h)?(?:(\d{1,4})m)?(?:(\d{1,7})s)?$/.exec(raw);
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

export function videoEmbed(raw: string): VideoEmbed | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  const start = parseTimestamp(url.searchParams.get('t') ?? url.searchParams.get('start'));

  if (host === 'youtu.be' || YOUTUBE_HOSTS.has(host)) {
    let id: string | undefined;
    if (host === 'youtu.be') id = parts[0];
    else if (parts[0] === 'watch') id = url.searchParams.get('v') ?? undefined;
    else if (['embed', 'shorts', 'live', 'v'].includes(parts[0] ?? '')) id = parts[1];
    if (!id || !YT_ID.test(id)) return null;
    return {
      provider: 'youtube',
      videoId: id,
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      startSeconds: start,
    };
  }

  if (VIMEO_HOSTS.has(host)) {
    // vimeo.com/123, vimeo.com/123/abcdef (prywatny z hashem), vimeo.com/channels/x/123,
    // player.vimeo.com/video/123?h=abcdef
    const ids = parts.filter((p) => /^\d{1,12}$/.test(p));
    const id = host === 'player.vimeo.com' ? (parts[0] === 'video' ? parts[1] : undefined) : ids[0];
    if (!id || !/^\d{1,12}$/.test(id)) return null;
    const after = parts[parts.indexOf(id) + 1];
    const hash =
      url.searchParams.get('h') ?? (after && /^[0-9a-f]{6,20}$/i.test(after) ? after : null);
    const query = new URLSearchParams({
      ...(hash && /^[0-9a-f]{6,20}$/i.test(hash) ? { h: hash } : {}),
      dnt: '1',
    });
    // Vimeo podaje czas jako #t=90s
    const vimeoStart = start ?? parseTimestamp(/^#t=(.+)$/.exec(url.hash)?.[1] ?? null);
    return {
      provider: 'vimeo',
      videoId: id,
      embedUrl: `https://player.vimeo.com/video/${id}?${query}`,
      startSeconds: vimeoStart,
    };
  }
  return null;
}
