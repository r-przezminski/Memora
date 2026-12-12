// Wątek ekstrakcji tekstu (worker_threads). Uruchamiany wyłącznie przez runExtraction()
// (extract.ts), z limitem pamięci (resourceLimits) i czasu (terminate). Parsuje niezaufane pliki,
// więc żaden błąd, zapętlenie ani zużycie pamięci nie może dotknąć procesu workera kolejek.
//
// Plik celowo bez importów względnych i bez składni TS wymagającej transpilacji: po buildzie
// działa jako .js, a w testach Node ładuje go wprost z .ts (usuwanie typów).

import { parentPort, workerData } from 'node:worker_threads';

interface Input {
  readonly bytes: Uint8Array;
  readonly mime: string;
  readonly maxChars: number;
}

type Output =
  | { ok: true; text: string; truncated: boolean; pages: number | null }
  | { ok: false; message: string };

/** Znak NUL nie mieści się w typie text PostgreSQL. */
const NUL = String.fromCharCode(0);
const clean = (s: string): string => s.replaceAll(NUL, '');

async function extract(input: Input): Promise<{ text: string; pages: number | null }> {
  if (input.mime === 'application/pdf') {
    const { extractText, getDocumentProxy } = await import('unpdf');
    // isEvalSupported: false – pdf.js nie kompiluje kodu z czcionek (por. CVE-2024-4367).
    // unpdf przekazuje opcje do getDocument bez zmian; jego typy tej opcji nie opisują.
    const options = { isEvalSupported: false, stopAtErrors: false };
    const doc = await getDocumentProxy(input.bytes, options);
    const { totalPages, text } = await extractText(doc, { mergePages: false });
    // Strony oddzielone znakiem nowej strony (konwencja pdftotext) – podstawa kotwic stron.
    return { text: text.map((page) => page.trim()).join('\n\f\n'), pages: totalPages };
  }
  if (input.mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const mammoth = (await import('mammoth')).default;
    const result = await mammoth.extractRawText({ buffer: Buffer.from(input.bytes) });
    return { text: result.value, pages: null };
  }
  if (input.mime === 'text/plain' || input.mime === 'text/markdown') {
    // TextDecoder domyślnie zdejmuje BOM (ignoreBOM: false).
    return { text: new TextDecoder('utf-8').decode(input.bytes), pages: null };
  }
  throw new Error(`no extractor for ${input.mime}`);
}

async function main(): Promise<void> {
  const input = workerData as Input;
  let out: Output;
  try {
    const { text, pages } = await extract(input);
    const cleaned = clean(text).trim();
    const truncated = cleaned.length > input.maxChars;
    out = {
      ok: true,
      text: truncated ? cleaned.slice(0, input.maxChars) : cleaned,
      truncated,
      pages,
    };
  } catch (err) {
    out = {
      ok: false,
      message: err instanceof Error ? err.message.slice(0, 200) : 'unknown error',
    };
  }
  parentPort?.postMessage(out);
}

void main();
