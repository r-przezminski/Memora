import { HttpErrorResponse } from '@angular/common/http';

// Błędy API jako Problem Details (RFC 9457, D-39): { type, title, status, code, detail, issues }.
// `issues[].path` wskazuje miejsce błędu (np. "body.title", "body.filter.where.items.0.value").

export interface ProblemIssue {
  readonly path: string;
  readonly message: string;
}

export class ApiProblem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly title: string,
    readonly detail: string | null,
    readonly issues: readonly ProblemIssue[],
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(detail ?? title);
  }

  /** Problemy dotyczące pola ciała żądania (ścieżka "body.<name>" albo "body.<name>.…"). */
  issuesFor(field: string): ProblemIssue[] {
    return this.issues.filter(
      (i) => i.path === `body.${field}` || i.path.startsWith(`body.${field}.`),
    );
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** HttpErrorResponse → ApiProblem (także błąd sieci i odpowiedzi bez Problem Details). */
export function toProblem(error: unknown): ApiProblem {
  if (error instanceof ApiProblem) return error;
  if (!(error instanceof HttpErrorResponse)) {
    return new ApiProblem(
      0,
      'CLIENT_ERROR',
      'Unexpected error',
      error instanceof Error ? error.message : null,
      [],
    );
  }
  if (error.status === 0) return new ApiProblem(0, 'NETWORK', 'Network error', null, []);
  const body: unknown = error.error;
  const retryAfter = Number(error.headers?.get('retry-after'));
  const retry = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null;
  if (isRecord(body)) {
    const issues = Array.isArray(body['issues'])
      ? body['issues']
          .filter(isRecord)
          .map((i) => ({ path: String(i['path'] ?? ''), message: String(i['message'] ?? '') }))
      : [];
    return new ApiProblem(
      error.status,
      typeof body['code'] === 'string' ? body['code'] : `HTTP_${error.status}`,
      typeof body['title'] === 'string' ? body['title'] : error.statusText,
      typeof body['detail'] === 'string' ? body['detail'] : null,
      issues,
      retry,
    );
  }
  return new ApiProblem(
    error.status,
    `HTTP_${error.status}`,
    error.statusText || 'Error',
    null,
    [],
    retry,
  );
}
