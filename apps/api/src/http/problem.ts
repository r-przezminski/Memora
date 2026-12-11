import { z } from 'zod';

// Błędy API w formacie RFC 9457 Problem Details (application/problem+json).
// Rozszerzenia: `code` (stały identyfikator dla klienta), `issues` (problemy walidacji {path, message}),
// `requestId` (korelacja z logami).

export interface ProblemIssue {
  readonly path: string;
  readonly message: string;
}

export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly code: string;
  readonly detail?: string;
  readonly instance?: string;
  readonly requestId?: string;
  readonly issues?: readonly ProblemIssue[];
}

export const problemSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.int(),
    code: z.string(),
    detail: z.string().optional(),
    instance: z.string().optional(),
    requestId: z.string().optional(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  })
  .meta({ id: 'Problem', description: 'RFC 9457 Problem Details' });

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/** Błąd aplikacji rzucany przez kontrolery i serwisy, mapowany 1:1 na Problem Details. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues?: readonly ProblemIssue[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Błąd walidacji wejścia (ciało, query, parametry ścieżki). */
export class RequestValidationError extends Error {
  constructor(
    readonly part: 'body' | 'query' | 'params',
    readonly issues: readonly ProblemIssue[],
  ) {
    super(`Invalid request ${part}`);
    this.name = 'RequestValidationError';
  }
}

/** Ścieżka problemu zod jako "a.b[0].c" (spójnie z FilterValidationError). */
export function issuePath(prefix: string, path: readonly PropertyKey[]): string {
  return path.reduce<string>(
    (acc, key) =>
      typeof key === 'number' ? `${acc}[${key}]` : acc ? `${acc}.${String(key)}` : String(key),
    prefix,
  );
}
