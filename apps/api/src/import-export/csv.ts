// CSV/TSV: czytnik zgodny z RFC 4180 (cudzysłowy, "" w polu, nowe linie w polu w cudzysłowie)
// z limitami oraz zapis z ochroną przed CSV injection. Czyste funkcje.

export type Delimiter = ',' | ';' | '\t' | '|';
export const DELIMITERS: readonly Delimiter[] = [',', ';', '\t', '|'];

export interface CsvLimits {
  readonly maxRows: number;
  readonly maxColumns: number;
  readonly maxFieldLength: number;
}

export const DEFAULT_CSV_LIMITS: CsvLimits = {
  maxRows: 50_000,
  maxColumns: 100,
  maxFieldLength: 100_000,
};

export interface CsvRecord {
  /** Numer linii pliku, w której zaczyna się rekord (od 1). */
  readonly line: number;
  readonly cells: string[];
}

export class CsvLimitError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(message);
    this.name = 'CsvLimitError';
  }
}

/** Separator wybrany po pierwszych liniach: ten, który daje stałą (>1) liczbę kolumn. */
export function detectDelimiter(text: string): Delimiter {
  const sample = text
    .split('\n')
    .filter((l) => l.trim() !== '' && !l.startsWith('#'))
    .slice(0, 20);
  let best: Delimiter = ',';
  let bestScore = 0;
  for (const d of DELIMITERS) {
    const counts = sample.map((line) => line.split(d).length);
    const first = counts[0] ?? 1;
    const consistent = counts.filter((c) => c === first).length;
    const score = first > 1 ? consistent * first : 0;
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Parsuje cały tekst (już zdekodowany, końce linii \n) na rekordy. Puste linie są pomijane.
 * Przekroczenie limitów rzuca CsvLimitError (cały import jest wtedy odrzucany z czytelnym powodem).
 * Niedomknięty cudzysłów na końcu pliku też jest błędem.
 */
export function parseDelimited(
  text: string,
  delimiter: Delimiter,
  limits: CsvLimits = DEFAULT_CSV_LIMITS,
): CsvRecord[] {
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let field = '';
  let inQuotes = false;
  let quotedField = false;
  let line = 1;
  let recordLine = 1;

  const endField = () => {
    if (field.length > limits.maxFieldLength) {
      throw new CsvLimitError(
        `a field is longer than ${limits.maxFieldLength} characters`,
        recordLine,
      );
    }
    cells.push(field);
    if (cells.length > limits.maxColumns)
      throw new CsvLimitError(`more than ${limits.maxColumns} columns`, recordLine);
    field = '';
    quotedField = false;
  };
  const endRecord = () => {
    endField();
    if (!(cells.length === 1 && cells[0] === '')) {
      records.push({ line: recordLine, cells });
      if (records.length > limits.maxRows)
        throw new CsvLimitError(`more than ${limits.maxRows} rows`, recordLine);
    }
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line++;
        field += ch;
        if (field.length > limits.maxFieldLength) {
          throw new CsvLimitError(
            `a field is longer than ${limits.maxFieldLength} characters`,
            recordLine,
          );
        }
      }
      continue;
    }
    if (ch === '"' && field === '' && !quotedField) {
      inQuotes = true;
      quotedField = true;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === '\n') {
      endRecord();
      line++;
      recordLine = line;
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new CsvLimitError('unterminated quoted field', recordLine);
  if (field !== '' || cells.length > 0) endRecord();
  return records;
}

// ---------------------------------------------------------------------------
// Zapis
// ---------------------------------------------------------------------------

/**
 * Komórka bezpieczna dla arkuszy (pkt 8: ochrona przed CSV injection): wartości zaczynające się od
 * = + - @ (oraz tabulatora i CR) dostają prefiks apostrofu, więc Excel/LibreOffice nie wykona formuły.
 */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Jedna komórka CSV/TSV: neutralizacja formuł + cudzysłowy, gdy trzeba. */
export function formatCell(value: string, delimiter: Delimiter): string {
  const safe = neutralizeFormula(value);
  return /["\n\r]/.test(safe) || safe.includes(delimiter) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function formatRow(values: readonly string[], delimiter: Delimiter): string {
  return `${values.map((v) => formatCell(v, delimiter)).join(delimiter)}\n`;
}
