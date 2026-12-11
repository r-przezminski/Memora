// Dekodowanie plików importu i uproszczenie HTML (Anki) do tekstu/Markdown. Czyste funkcje.

export const ENCODINGS = [
  'auto',
  'utf-8',
  'utf-16le',
  'utf-16be',
  'windows-1250',
  'iso-8859-2',
  'windows-1252',
] as const;
export type Encoding = (typeof ENCODINGS)[number];

export interface Decoded {
  readonly text: string;
  /** Kodowanie faktycznie użyte (dla raportu podglądu). */
  readonly encoding: Exclude<Encoding, 'auto'>;
  readonly hadBom: boolean;
}

/**
 * Bajty → tekst. BOM zawsze wygrywa z deklaracją. "auto": BOM (UTF-8, UTF-16 LE/BE), potem UTF-8 w trybie ścisłym, a gdy bajty
 * nie są poprawnym UTF-8 – windows-1250 (najczęstsze kodowanie polskich plików z Excela).
 * Wynik ma znormalizowane końce linii (\n) i postać Unicode NFC.
 */
export function decode(bytes: Uint8Array, encoding: Encoding = 'auto'): Decoded {
  let enc: Exclude<Encoding, 'auto'>;
  let offset = 0;
  let hadBom = false;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    enc = 'utf-8';
    offset = 3;
    hadBom = true;
  } else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    enc = 'utf-16le';
    offset = 2;
    hadBom = true;
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    enc = 'utf-16be';
    offset = 2;
    hadBom = true;
  } else if (encoding !== 'auto') {
    enc = encoding;
  } else {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      enc = 'utf-8';
    } catch {
      enc = 'windows-1250';
    }
  }
  const text = new TextDecoder(enc).decode(bytes.subarray(offset));
  return { text: text.replace(/\r\n?/g, '\n').normalize('NFC'), encoding: enc, hadBom };
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === '#') {
      const code =
        body[1] === 'x' || body[1] === 'X'
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[body.toLowerCase()] ?? m;
  });
}

/**
 * Uproszczenie HTML (pola Anki) do tekstu z odrobiną Markdown: <br>, <div>, <p>, <li> → nowe linie,
 * <b>/<strong> → **, <i>/<em> → *, pozostałe znaczniki usunięte (w tym <script>/<style> z treścią),
 * referencje mediów Anki [sound:…] usunięte, encje zdekodowane.
 */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(div|p|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '- ')
      .replace(/<\/?(b|strong)\b[^>]*>/gi, '**')
      .replace(/<\/?(i|em)\b[^>]*>/gi, '*')
      .replace(/<[^>]+>/g, '')
      .replace(/\[sound:[^\]]*\]/g, ''),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
