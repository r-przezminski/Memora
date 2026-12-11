import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { Env } from '../config/env.js';
import { PROBLEM_CONTENT_TYPE, type ProblemDetails } from '../http/problem.js';
import { type RateLimiter, setRateHeaders } from '../ratelimit/rate-limiter.js';
import { AUTH_BASE_PATH, isAllowedAuthRoute, type Auth } from './auth.js';

// Middleware Expressa dla tras Better Auth (/api/auth/*). Zamontowany PRZED parserem JSON Nesta,
// bo handler biblioteki (Fetch API) sam czyta surowe ciało żądania.
// Błędy biblioteki (JSON {code, message}) zamieniamy na Problem Details (D-39), żeby klient
// obsługiwał jeden format błędów w całym API.

const logger = new Logger('AuthHandler');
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

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.path.startsWith(prefix)) return next();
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
