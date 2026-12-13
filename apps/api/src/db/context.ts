import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

// Kontekst użytkownika dla RLS (D-96). Każde żądanie HTTP dostaje magazyn z userId = null
// (SessionGuard wpisuje zalogowanego), każde zadanie kolejki – userId z danych zadania. Instancja
// DATABASE przyjmuje na połączeniu rolę memora_app z tym użytkownikiem: zapytanie, które zapomni
// o warunku user_id, i tak nie zobaczy cudzych wierszy.
// Kod poza żądaniem i zadaniem (start aplikacji, testy wołające serwisy wprost, skrypty) nie ma
// magazynu i pracuje w roli właściciela, jak SYSTEM_DATABASE.

export interface DbUserStore {
  userId: string | null;
}

export const dbUser = new AsyncLocalStorage<DbUserStore>();

/** Uruchamia fn w kontekście użytkownika (zadania kolejek). */
export function runAsUser<T>(userId: string | null, fn: () => T): T {
  return dbUser.run({ userId }, fn);
}

/** Middleware: kontekst bez użytkownika dla całego żądania (guard uzupełnia userId). */
export function dbContextMiddleware(_req: Request, _res: Response, next: NextFunction): void {
  dbUser.run({ userId: null }, next);
}
