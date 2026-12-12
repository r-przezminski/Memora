// Rozpoznawanie typu pliku po zawartości (magic bytes), pkt 9 specyfikacji, D-70/D-71.
// Typ deklarowany przez klienta (Content-Type, rozszerzenie) nie decyduje: liczy się zawartość.
// Lista dozwolonych typów jest zamknięta; wszystko inne jest odrzucane.
// Czyste funkcje: dostęp do bajtów pliku przez przekazany czytnik zakresów.

export const ALLOWED_MIME = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];

/** Ile bajtów z początku pliku wystarcza do rozpoznania (i sprawdzenia UTF-8 tekstu). */
export const SNIFF_HEAD_BYTES = 8192;
/** Ogon pliku czytany w poszukiwaniu końca katalogu centralnego ZIP (EOCD + komentarz). */
const ZIP_TAIL_BYTES = 65_557;
/** Górna granica katalogu centralnego ZIP, którą chcemy czytać (DOCX ma kilkadziesiąt wpisów). */
const ZIP_MAX_CENTRAL_DIRECTORY = 1024 * 1024;

export type ReadRange = (start: number, endInclusive: number) => Promise<Uint8Array>;

const startsWith = (buf: Uint8Array, sig: readonly number[], offset = 0): boolean =>
  buf.length >= offset + sig.length && sig.every((b, i) => buf[offset + i] === b);
const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));

/**
 * Rozpoznaje typ pliku. `fileName` rozstrzyga tylko między text/plain a text/markdown
 * (zawartość tekstowa i tak musi być poprawnym UTF-8 bez bajtów NUL).
 */
export async function sniffFile(
  head: Uint8Array,
  size: number,
  readRange: ReadRange,
  fileName: string,
): Promise<AllowedMime | null> {
  if (size === 0 || head.length === 0) return null;
  if (startsWith(head, ascii('%PDF-'))) return 'application/pdf';
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(head, ascii('GIF87a')) || startsWith(head, ascii('GIF89a'))) return 'image/gif';
  if (startsWith(head, ascii('RIFF')) && startsWith(head, ascii('WEBP'), 8)) return 'image/webp';
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04])) {
    return (await isDocx(size, readRange)) ? ALLOWED_MIME[1] : null;
  }
  if (isUtf8Text(head, size <= head.length)) {
    return /\.(md|markdown)$/i.test(fileName) ? 'text/markdown' : 'text/plain';
  }
  return null;
}

/** Tekst: bez NUL, poprawny UTF-8 (urwany znak na końcu próbki dopuszczalny, jeśli plik jest dłuższy). */
export function isUtf8Text(head: Uint8Array, complete: boolean): boolean {
  if (head.includes(0)) return false;
  let sample = head;
  if (!complete) {
    // Odetnij niepełną sekwencję wielobajtową na końcu próbki (najwyżej 3 bajty).
    let cut = sample.length;
    for (let i = 1; i <= 3 && i <= sample.length; i++) {
      const b = sample[sample.length - i] ?? 0;
      if ((b & 0xc0) === 0x80) continue; // bajt kontynuacji
      const need = b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : b >= 0xc0 ? 2 : 1;
      if (need > i) cut = sample.length - i;
      break;
    }
    sample = sample.subarray(0, cut);
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample);
    return true;
  } catch {
    return false;
  }
}

/**
 * DOCX = ZIP z `[Content_Types].xml` i `word/document.xml`, bez makr (`word/vbaProject.bin`).
 * Czytamy tylko katalog centralny (nazwy wpisów), niczego nie rozpakowujemy.
 */
async function isDocx(size: number, readRange: ReadRange): Promise<boolean> {
  const names = await zipEntryNames(size, readRange);
  if (!names) return false;
  return (
    names.has('[Content_Types].xml') &&
    names.has('word/document.xml') &&
    !names.has('word/vbaProject.bin')
  );
}

export async function zipEntryNames(
  size: number,
  readRange: ReadRange,
): Promise<Set<string> | null> {
  const tailStart = Math.max(0, size - ZIP_TAIL_BYTES);
  const tail = await readRange(tailStart, size - 1);
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const entries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (cdSize === 0 || cdSize > ZIP_MAX_CENTRAL_DIRECTORY || cdOffset + cdSize > size) return null;
  const cd =
    cdOffset >= tailStart
      ? tail.subarray(cdOffset - tailStart, cdOffset - tailStart + cdSize)
      : await readRange(cdOffset, cdOffset + cdSize - 1);
  const cdView = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
  const names = new Set<string>();
  const decoder = new TextDecoder();
  let p = 0;
  for (let n = 0; n < entries; n++) {
    if (p + 46 > cd.length || cdView.getUint32(p, true) !== 0x02014b50) return null;
    const nameLen = cdView.getUint16(p + 28, true);
    const extraLen = cdView.getUint16(p + 30, true);
    const commentLen = cdView.getUint16(p + 32, true);
    if (p + 46 + nameLen > cd.length) return null;
    names.add(decoder.decode(cd.subarray(p + 46, p + 46 + nameLen)));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}
