import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

// Ekstrakcja tekstu z plików zasobów (faza 3b, D-72) w osobnym wątku z twardymi limitami:
// - pamięć: resourceLimits (sterta V8); przekroczenie kończy wątek (ERR_WORKER_OUT_OF_MEMORY);
// - czas: terminate() po timeoutMs;
// - długość: tekst obcinany do maxChars (flaga truncated).
// Każdy błąd wątku zamienia się w ExtractionError; proces wywołujący zostaje nietknięty.

export const EXTRACTABLE_MIME: ReadonlySet<string> = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
]);

export interface ExtractLimits {
  readonly timeoutMs: number;
  readonly maxMemoryMb: number;
  readonly maxChars: number;
}

export interface Extracted {
  readonly text: string;
  readonly truncated: boolean;
  /** Liczba stron (PDF); strony w tekście rozdziela "\f". */
  readonly pages: number | null;
}

export type ExtractionFailure = 'timeout' | 'memory' | 'unreadable';

/** Błąd treści pliku (deterministyczny): nie ponawiamy. */
export class ExtractionError extends Error {
  constructor(
    readonly reason: ExtractionFailure,
    detail?: string,
  ) {
    super(detail ? `${reason}: ${detail}` : reason);
  }
}

type WorkerOutput =
  | { ok: true; text: string; truncated: boolean; pages: number | null }
  | { ok: false; message: string };

/** Po buildzie wątek jest plikiem .js; w testach (źródła) – .ts ładowanym z usuwaniem typów. */
function workerUrl(): URL {
  const js = new URL('./extract.worker.js', import.meta.url);
  return existsSync(fileURLToPath(js)) ? js : new URL('./extract.worker.ts', import.meta.url);
}

export function runExtraction(
  bytes: Uint8Array,
  mime: string,
  limits: ExtractLimits,
): Promise<Extracted> {
  // Własna kopia bajtów: bufor jest przekazywany (transfer) do wątku.
  const copy = new Uint8Array(bytes);
  return new Promise<Extracted>((resolve, reject) => {
    let settled = false;
    const worker = new Worker(workerUrl(), {
      workerData: { bytes: copy, mime, maxChars: limits.maxChars },
      transferList: [copy.buffer],
      resourceLimits: {
        maxOldGenerationSizeMb: limits.maxMemoryMb,
        maxYoungGenerationSizeMb: Math.min(64, Math.max(8, Math.floor(limits.maxMemoryMb / 8))),
        stackSizeMb: 4,
      },
      // Bez flag procesu-rodzica (np. --input-type, --inspect): wątek startuje zawsze tak samo.
      execArgv: [],
      stdout: true, // pdf.js ostrzega na konsolę; nie zaśmiecamy logów workera
      stderr: true,
    });
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
      void worker.terminate();
    };
    const timer = setTimeout(
      () => finish(() => reject(new ExtractionError('timeout'))),
      limits.timeoutMs,
    );
    worker.once('message', (out: WorkerOutput) =>
      finish(() =>
        out.ok
          ? resolve({ text: out.text, truncated: out.truncated, pages: out.pages })
          : reject(new ExtractionError('unreadable', out.message)),
      ),
    );
    worker.once('error', (err: Error & { code?: string }) =>
      finish(() =>
        reject(
          err.code === 'ERR_WORKER_OUT_OF_MEMORY'
            ? new ExtractionError('memory')
            : new ExtractionError('unreadable', err.message.slice(0, 200)),
        ),
      ),
    );
    worker.once('exit', (code) =>
      finish(() => reject(new ExtractionError('unreadable', `extractor exited with code ${code}`))),
    );
  });
}
