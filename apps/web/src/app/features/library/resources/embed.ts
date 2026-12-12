// Adres odtwarzacza filmu do iframe (D-74): wyłącznie embedUrl z API i tylko gdy pasuje do
// zamkniętej listy wzorców (druga linia obrony przed wstrzyknięciem adresu do iframe).

const YOUTUBE = /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}$/;
const VIMEO = /^https:\/\/player\.vimeo\.com\/video\/\d{1,12}\?(?:h=[0-9a-f]{6,20}&)?dnt=1$/i;

export interface Embed {
  readonly provider: 'youtube' | 'vimeo';
  readonly embedUrl: string;
  readonly startSeconds: number | null;
}

/** Adres z czasem startu albo null, gdy adres nie jest zaufanym odtwarzaczem. */
export function playerUrl(embed: Embed | null, startSeconds?: number | null): string | null {
  if (!embed) return null;
  const start = startSeconds ?? embed.startSeconds;
  const t =
    start !== null && start !== undefined && Number.isInteger(start) && start > 0 ? start : null;
  if (embed.provider === 'youtube' && YOUTUBE.test(embed.embedUrl)) {
    return t ? `${embed.embedUrl}?start=${t}` : embed.embedUrl;
  }
  if (embed.provider === 'vimeo' && VIMEO.test(embed.embedUrl)) {
    return t ? `${embed.embedUrl}#t=${t}s` : embed.embedUrl;
  }
  return null;
}
