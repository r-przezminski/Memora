import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { FilterValidationError } from '@memora/filters';
import type { Request, Response } from 'express';
import { InvalidCursorError } from '../filters/cursor.js';
import { StudyError } from '../scheduling/study-errors.js';
import {
  ApiError,
  PROBLEM_CONTENT_TYPE,
  RequestValidationError,
  type ProblemDetails,
  type ProblemIssue,
} from './problem.js';

// Globalny filtr: KAŻDY błąd wychodzi jako application/problem+json z polem `code`.
// Nieznane błędy → 500 bez szczegółów (pełna informacja tylko w logu, z requestId).

interface Mapped {
  status: number;
  code: string;
  detail?: string;
  issues?: readonly ProblemIssue[];
}

/** Ograniczenia, których nazwy mają znaczenie dla klienta (pozostałe nie wyciekają w odpowiedzi). */
const CONSTRAINT_PROBLEMS: Record<string, { status: number; code: string; detail: string }> = {
  folders_no_cycle: {
    status: 409,
    code: 'FOLDER_CYCLE',
    detail: 'A folder cannot be moved into its own subtree',
  },
  folders_not_own_parent: {
    status: 409,
    code: 'FOLDER_CYCLE',
    detail: 'A folder cannot be its own parent',
  },
  folders_parent_alive: {
    status: 409,
    code: 'PARENT_DELETED',
    detail: 'The parent folder is deleted',
  },
  folders_sibling_name_uq: {
    status: 409,
    code: 'NAME_TAKEN',
    detail: 'A folder with this name already exists here',
  },
  tags_name_lower_uq: {
    status: 409,
    code: 'NAME_TAKEN',
    detail: 'A tag with this name already exists',
  },
  saved_filters_name_uq: {
    status: 409,
    code: 'NAME_TAKEN',
    detail: 'A saved filter with this name already exists',
  },
};

const TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

const HTTP_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'RATE_LIMITED',
};

function isPgError(err: unknown): err is { code: string; constraint?: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as { code?: unknown }).code === 'string' &&
    /^[0-9A-Z]{5}$/.test((err as { code: string }).code) &&
    'severity' in err
  );
}

/** Błędy body-parsera (np. za duże ciało, zły JSON) docierają jako zwykłe Error z polem `type`/`status`. */
function bodyParserError(err: unknown): Mapped | null {
  const e = err as { type?: unknown; status?: unknown };
  if (typeof e?.type !== 'string' || typeof e.status !== 'number') return null;
  if (e.type === 'entity.too.large')
    return { status: 413, code: 'PAYLOAD_TOO_LARGE', detail: 'Request body is too large' };
  if (e.type === 'entity.parse.failed')
    return { status: 400, code: 'INVALID_JSON', detail: 'Request body is not valid JSON' };
  if (e.type === 'encoding.unsupported' || e.type === 'charset.unsupported') {
    return { status: 415, code: 'UNSUPPORTED_MEDIA_TYPE', detail: 'Unsupported request encoding' };
  }
  return null;
}

export function mapError(err: unknown): Mapped {
  if (err instanceof ApiError)
    return {
      status: err.status,
      code: err.code,
      detail: err.message,
      ...(err.issues ? { issues: err.issues } : {}),
    };
  if (err instanceof RequestValidationError) {
    return {
      status: 400,
      code: 'INVALID_INPUT',
      detail: `Invalid request ${err.part}`,
      issues: err.issues,
    };
  }
  if (err instanceof FilterValidationError) {
    return { status: 400, code: 'INVALID_FILTER', detail: 'Invalid filter', issues: err.issues };
  }
  if (err instanceof InvalidCursorError)
    return { status: 400, code: 'INVALID_CURSOR', detail: err.message };
  if (err instanceof StudyError)
    return { status: err.httpStatus, code: err.code, detail: err.message };

  // Nest opakowuje niektóre błędy body-parsera w HttpException (oryginał w `cause`).
  const parser =
    bodyParserError(err) ?? (err instanceof HttpException ? bodyParserError(err.cause) : null);
  if (parser) return parser;

  if (isPgError(err)) {
    const known = err.constraint ? CONSTRAINT_PROBLEMS[err.constraint] : undefined;
    if (known) return known;
    switch (err.code) {
      case '23505':
        return {
          status: 409,
          code: 'CONFLICT',
          detail: 'The resource conflicts with an existing one',
        };
      case '23503':
        return {
          status: 422,
          code: 'INVALID_REFERENCE',
          detail: 'A referenced resource does not exist',
        };
      case '23514':
      case '23502':
      case '22P02':
        return {
          status: 422,
          code: 'CONSTRAINT_VIOLATION',
          detail: 'The request violates a data constraint',
        };
    }
  }

  if (err instanceof HttpException) {
    const status = err.getStatus();
    return {
      status,
      code: HTTP_CODES[status] ?? `HTTP_${status}`,
      detail: status === 404 ? 'Resource not found' : err.message,
    };
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'INTERNAL',
    detail: 'Unexpected server error',
  };
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('ProblemFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request & { id?: unknown }>();
    const res = http.getResponse<Response>();
    const mapped = mapError(exception);

    if (mapped.status >= 500) {
      this.logger.error({ err: exception, requestId: req.id }, 'Unhandled error');
    }

    const problem: ProblemDetails = {
      type: 'about:blank',
      title: TITLES[mapped.status] ?? 'Error',
      status: mapped.status,
      code: mapped.code,
      ...(mapped.detail !== undefined ? { detail: mapped.detail } : {}),
      instance: req.originalUrl,
      ...(req.id !== undefined ? { requestId: String(req.id) } : {}),
      ...(mapped.issues ? { issues: mapped.issues } : {}),
    };
    if (res.headersSent) return;
    res.status(mapped.status).type(PROBLEM_CONTENT_TYPE).send(JSON.stringify(problem));
  }
}
