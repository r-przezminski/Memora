import type { NextFunction, Request, Response } from 'express';
import type { Env } from '../config/env.js';

// Nagłówki bezpieczeństwa odpowiedzi API (D-93). API zwraca JSON (i przekierowania z linków
// w mailach), nigdy dokumentu do wyświetlenia, więc polityka jest najostrzejsza możliwa:
// - CSP bez żadnych źródeł i bez osadzania (gdyby odpowiedź otwarto jako dokument);
// - nosniff, brak ramek, brak Referer na zewnątrz, izolacja okna i zasobu;
// - Cache-Control: no-store – odpowiedzi niosą dane użytkownika (proxy i przeglądarka nie
//   zachowują ich po wylogowaniu); handler może nadpisać tę wartość;
// - HSTS tylko przy publicznym adresie https (na http przeglądarki i tak go ignorują).

export const API_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-site',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cache-Control': 'no-store',
};

export const HSTS = 'max-age=31536000; includeSubDomains';

export function securityHeadersMiddleware(env: Env) {
  const headers: Record<string, string> = { ...API_SECURITY_HEADERS };
  if (new URL(env.APP_URL).protocol === 'https:') headers['Strict-Transport-Security'] = HSTS;
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.set(headers);
    next();
  };
}
