import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { ApiError, type ProblemIssue } from '../http/problem.js';

// Wspólne elementy modułów CRUD: identyfikatory, tekst, typowe błędy.

/** Identyfikator nadawany przez klienta (niezmiennik 2: UUIDv7) albo przez serwer, gdy go brak. */
export const clientId = z.uuidv7().optional();
export const newId = (): string => uuidv7();
export const idParams = z.object({ id: z.uuid() });

// D-43: tekst przechowujemy surowo, ale bez znaków sterujących C0/DEL (poza \t \n \r).
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
export const stripControlChars = (s: string): string => s.replace(CONTROL_CHARS, '');

/** Tekst użytkownika: bez znaków sterujących, przycięty, z limitem długości. */
export const cleanText = (min: number, max: number) =>
  z.string().transform(stripControlChars).pipe(z.string().trim().min(min).max(max));
/** Długi tekst (Markdown, źródło diagramu): bez znaków sterujących, bez przycinania. */
export const longText = (max: number) => z.string().max(max).transform(stripControlChars);

/** 404 bez ujawniania, czy zasób istnieje u innego użytkownika. */
export const notFound = (what: string): ApiError =>
  new ApiError(404, 'NOT_FOUND', `${what} not found`);

/** Odwołanie do nieistniejącego lub cudzego obiektu w ciele żądania. */
export const invalidReference = (issues: readonly ProblemIssue[]): ApiError =>
  new ApiError(422, 'INVALID_REFERENCE', 'A referenced resource does not exist', issues);

export const timestamps = { createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() };
export const iso = (d: Date): string => d.toISOString();

/** Krótkotrwały link do pobrania (presigned GET). */
export const downloadSchema = z
  .object({ url: z.string(), expiresAt: z.iso.datetime(), fileName: z.string() })
  .meta({ id: 'Download' });
