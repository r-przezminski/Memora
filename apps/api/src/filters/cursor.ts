import type { SortKey, Target } from '@memora/filters';
import type { PgType } from './sql-fields.js';

// Kursor paginacji keyset: base64url(JSON) z podpisem sortowania (target + klucze + kierunki)
// i wartościami kluczy ostatniego wiersza jako TEKST (pełna precyzja: mikrosekundy timestamptz,
// dokładna reprezentacja float8). Kursor jest walidowany regexami: nie ufamy klientowi.

export class InvalidCursorError extends Error {
  constructor(reason: string) {
    super(`Invalid cursor: ${reason}`);
    this.name = 'InvalidCursorError';
  }
}

export interface CursorPayload {
  /** Podpis sortowania, np. "card|due:asc|createdAt:desc". */
  readonly s: string;
  /** Wartości kluczy sortowania (tekst). */
  readonly k: readonly string[];
  /** id ostatniego wiersza (tiebreak). */
  readonly id: string;
}

export function sortSignature(target: Target, sort: readonly SortKey[]): string {
  return [target, ...sort.map((k) => `${k.field}:${k.dir}`)].join('|');
}

const VALUE_PATTERNS: Record<PgType, RegExp> = {
  timestamptz: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/,
  int2: /^-?\d{1,5}$/,
  int4: /^-?\d{1,10}$/,
  int8: /^-?\d{1,19}$/,
  float8: /^-?(?:\d+(?:\.\d+)?)(?:[eE][-+]?\d{1,3})?$/,
  text: /^[\s\S]{0,1000}$/,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_CURSOR_LENGTH = 2000;

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCursor(
  cursor: string,
  signature: string,
  types: readonly PgType[],
): CursorPayload {
  if (cursor.length > MAX_CURSOR_LENGTH || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw new InvalidCursorError('malformed');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidCursorError('malformed');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new InvalidCursorError('malformed');
  }
  const { s, k, id, ...rest } = parsed as Record<string, unknown>;
  if (Object.keys(rest).length > 0) throw new InvalidCursorError('unexpected properties');
  if (s !== signature) throw new InvalidCursorError('cursor does not match the current sort');
  if (typeof id !== 'string' || !UUID.test(id)) throw new InvalidCursorError('bad id');
  if (!Array.isArray(k) || k.length !== types.length) throw new InvalidCursorError('bad keys');
  k.forEach((value: unknown, i) => {
    const type = types[i];
    if (typeof value !== 'string' || type === undefined || !VALUE_PATTERNS[type].test(value)) {
      throw new InvalidCursorError(`bad key ${i}`);
    }
  });
  return { s, k: k as string[], id };
}
