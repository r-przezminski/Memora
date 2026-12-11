import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

// Identyfikator żądania nadawany w PIERWSZYM middleware (przed parserem body), żeby był dostępny
// także w błędach parsowania; logger pino przejmuje ten sam identyfikator.
// Zaufany x-request-id od proxy jest przyjmowany tylko w bezpiecznym formacie.

const REQUEST_ID = /^[A-Za-z0-9._-]{8,128}$/;

type WithId = IncomingMessage & { id?: string };

export function ensureRequestId(req: IncomingMessage, res: ServerResponse): string {
  const r = req as WithId;
  if (typeof r.id === 'string') return r.id;
  const header = req.headers['x-request-id'];
  const id = typeof header === 'string' && REQUEST_ID.test(header) ? header : randomUUID();
  r.id = id;
  res.setHeader('x-request-id', id);
  return id;
}

export function requestIdMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  ensureRequestId(req, res);
  next();
}
