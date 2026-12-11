import type { NextFunction, Request, Response } from 'express';
import type { Env } from '../config/env.js';
import { PROBLEM_CONTENT_TYPE, type ProblemDetails } from './problem.js';

// Ochrona CSRF (druga linia obok SameSite=Lax ciasteczka sesji): żądania zmieniające stan
// z nagłówkiem Origin spoza zaufanej listy są odrzucane, ZANIM trafią do Better Auth lub Nesta.
// Brak nagłówka Origin (curl, wywołania serwer–serwer) jest dopuszczony: przeglądarki zawsze
// wysyłają Origin przy żądaniach cross-site z metodami innymi niż GET/HEAD.

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function originCheckMiddleware(env: Env) {
  const trusted = new Set([...env.CORS_ORIGINS, new URL(env.APP_URL).origin]);
  return (req: Request & { id?: unknown }, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (SAFE_METHODS.has(req.method) || origin === undefined || trusted.has(origin)) return next();
    const problem: ProblemDetails = {
      type: 'about:blank',
      title: 'Forbidden',
      status: 403,
      code: 'UNTRUSTED_ORIGIN',
      detail: 'Request origin is not allowed',
      instance: req.originalUrl,
      ...(req.id !== undefined ? { requestId: String(req.id) } : {}),
    };
    res.status(403).type(PROBLEM_CONTENT_TYPE).send(JSON.stringify(problem));
  };
}
