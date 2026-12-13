import { Logger } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Env } from '../config/env.js';
import { PROBLEM_CONTENT_TYPE, type ProblemDetails } from '../http/problem.js';
import { type RateLimiter, setRateHeaders } from '../ratelimit/rate-limiter.js';
import { AUTH_BASE_PATH, authRouteTemplate, isAllowedAuthRoute, type Auth } from './auth.js';

// Middleware Expressa dla tras Better Auth (/api/auth/*). Zamontowany PRZED parserem JSON Nesta,
// bo handler biblioteki (Fetch API) sam czyta surowe ciało żądania.
// Błędy biblioteki (JSON {code, message}) zamieniamy na Problem Details (D-39), żeby klient
// obsługiwał jeden format błędów w całym API.

const logger = new Logger('AuthHandler');

/** Trasy z adresem e-mail w ciele: limit na konto (D-93). */
const ACCOUNT_ROUTES = new Set([
  '/sign-in/email',
  '/sign-up/email',
  '/request-password-reset',
  '/send-verification-email',
]);

/** Ciało JSON jako obiekt (null, gdy to nie obiekt; błędne ciało oceni Better Auth). */
function jsonOf(body: Buffer | null): Record<string, unknown> | null {
  if (!body || body.length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(body.toString('utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function emailOf(json: Record<string, unknown> | null): string | null {
  const email = json?.['email'];
  return typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
}

/**
 * Pola z adresem powrotu (Better Auth dokleja do nich token z maila, np. resetu hasła). Wolno
 * tylko ścieżkę względną albo zaufany origin: inaczej link z prawdziwej domeny przekierowałby
 * token na obcą stronę (przejęcie konta, D-93).
 */
const REDIRECT_FIELDS = ['callbackURL', 'redirectTo', 'newUserCallbackURL', 'errorCallbackURL'];

export function isSafeRedirect(value: unknown, trusted: ReadonlySet<string>): boolean {
  if (typeof value !== 'string') return value === undefined || value === null;
  if (/^\/(?![/\\])/.test(value) && !/\p{Cc}/u.test(value)) return true;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && trusted.has(url.origin);
  } catch {
    return false;
  }
}
const LIMIT_RE = /^(\d+)(kb|mb)$/;

function bodyLimitBytes(limit: string): number {
  const m = LIMIT_RE.exec(limit);
  const n = Number(m?.[1] ?? 1);
  return m?.[2] === 'kb' ? n * 1024 : n * 1024 * 1024;
}

async function readBody(req: Request, limit: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buf.length;
    if (size > limit) return null;
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function sendProblem(
  res: Response,
  req: Request & { id?: unknown },
  status: number,
  code: string,
  detail: string,
): void {
  const problem: ProblemDetails = {
    type: 'about:blank',
    title:
      status === 401
        ? 'Unauthorized'
        : status === 403
          ? 'Forbidden'
          : status === 404
            ? 'Not Found'
            : status === 429
              ? 'Too Many Requests'
              : status >= 500
                ? 'Internal Server Error'
                : 'Bad Request',
    status,
    code,
    detail,
    instance: req.originalUrl,
    ...(req.id !== undefined ? { requestId: String(req.id) } : {}),
  };
  res.status(status).type(PROBLEM_CONTENT_TYPE).send(JSON.stringify(problem));
}

export function authMiddleware(auth: Auth, env: Env, limiter: RateLimiter) {
  const limit = bodyLimitBytes(env.BODY_LIMIT);
  const prefix = `${AUTH_BASE_PATH}/`;
  const trusted = new Set(
    [...env.CORS_ORIGINS, env.WEB_URL, env.APP_URL].map((u) => new URL(u).origin),
  );

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.path.startsWith(prefix)) return next();
    // Metryki i log bez query i bez tokenów w ścieżce (szablon z listy dozwolonych tras).
    const template = authRouteTemplate(req.method, req.path.slice(AUTH_BASE_PATH.length));
    const route = template ? `${AUTH_BASE_PATH}${template}` : 'unmatched';
    (res.locals as { metricsRoute?: string }).metricsRoute = route;
    const started = process.hrtime.bigint();
    res.on('finish', () =>
      logger.log(
        {
          requestId: (req as Request & { id?: unknown }).id,
          method: req.method,
          route,
          status: res.statusCode,
          ms: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
        },
        'auth request',
      ),
    );
    if (
      req.method !== 'OPTIONS' &&
      !isAllowedAuthRoute(req.method, req.path.slice(AUTH_BASE_PATH.length))
    ) {
      return sendProblem(res, req, 404, 'NOT_FOUND', 'Resource not found');
    }
    try {
      // Limit na adres IP dla tras zmieniających stan (logowanie, rejestracja, reset hasła…).
      // req.ip uwzględnia TRUST_PROXY; bez zaufanego proxy to adres połączenia.
      if (req.method === 'POST') {
        const decision = await limiter.consume('auth', req.ip ?? 'unknown');
        setRateHeaders(res, decision);
        if (!decision.allowed) {
          return sendProblem(
            res,
            req,
            429,
            'RATE_LIMITED',
            `Too many requests, retry in ${decision.resetSec} s`,
          );
        }
      }
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      const body = hasBody ? await readBody(req, limit) : null;
      if (hasBody && body === null)
        return sendProblem(res, req, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');

      const json = jsonOf(body);
      const query = new URL(req.originalUrl, env.APP_URL).searchParams;
      for (const field of REDIRECT_FIELDS) {
        if (
          !isSafeRedirect(json?.[field], trusted) ||
          !isSafeRedirect(query.get(field) ?? undefined, trusted)
        )
          return sendProblem(
            res,
            req,
            403,
            'INVALID_REDIRECT',
            `${field} must be a path or a trusted origin`,
          );
      }

      // Limit na konto: zgadywanie hasła jednego konta z wielu adresów IP. Klucz to HMAC adresu
      // (w Redisie nie ma samych e-maili); ta sama odpowiedź dla istniejących i nieistniejących kont.
      const email =
        req.method === 'POST' && ACCOUNT_ROUTES.has(req.path.slice(AUTH_BASE_PATH.length))
          ? emailOf(json)
          : null;
      if (email) {
        const subject = createHmac('sha256', env.AUTH_SECRET).update(email).digest('base64url');
        const decision = await limiter.consume('account', subject);
        if (!decision.allowed) {
          setRateHeaders(res, decision);
          return sendProblem(
            res,
            req,
            429,
            'RATE_LIMITED',
            `Too many requests, retry in ${decision.resetSec} s`,
          );
        }
      }

      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (Array.isArray(value)) value.forEach((v) => headers.append(name, v));
        else if (value !== undefined) headers.set(name, value);
      }
      // Adres z konfiguracji, nie z nagłówka Host (nie ufamy klientowi w budowaniu URL-i).
      const url = new URL(req.originalUrl, env.APP_URL);
      const request = new Request(url, {
        method: req.method,
        headers,
        ...(body && body.length > 0 ? { body: new Uint8Array(body) } : {}),
      });

      const response = await auth.handler(request);
      const contentType = response.headers.get('content-type') ?? '';

      if (response.status >= 400 && contentType.includes('application/json')) {
        const payload = (await response.json().catch(() => ({}))) as {
          code?: unknown;
          message?: unknown;
        };
        const code =
          typeof payload.code === 'string' && payload.code
            ? payload.code
            : `HTTP_${response.status}`;
        const detail =
          typeof payload.message === 'string' ? payload.message : 'Authentication error';
        for (const cookie of response.headers.getSetCookie()) res.append('set-cookie', cookie);
        return sendProblem(res, req, response.status, code, detail);
      }

      res.status(response.status);
      response.headers.forEach((value, name) => {
        if (name !== 'set-cookie' && name !== 'content-length') res.setHeader(name, value);
      });
      for (const cookie of response.headers.getSetCookie()) res.append('set-cookie', cookie);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      // Poza kontekstem Nesta: filtr wyjątków tu nie działa, więc odpowiadamy sami.
      logger.error(
        { err, requestId: (req as Request & { id?: unknown }).id },
        'Auth handler failed',
      );
      if (!res.headersSent) sendProblem(res, req, 500, 'INTERNAL', 'Unexpected server error');
    }
  };
}
