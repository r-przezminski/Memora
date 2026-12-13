import { betterAuth } from 'better-auth';
import { openAPI } from 'better-auth/plugins';
import type { Kysely } from 'kysely';
import { v7 as uuidv7 } from 'uuid';
import type { Env } from '../config/env.js';
import type { Database } from '../db/database.js';
import type { Mailer } from '../mail/mailer.js';

// Konfiguracja Better Auth (D-38). Biblioteka używa naszej tabeli `users` (mapowanie pól na
// snake_case) oraz tabel auth_* z migracji 009; wszystkie identyfikatory to UUIDv7 (niezmiennik 2).

export const AUTH_BASE_PATH = '/api/auth';
export const SESSION_COOKIE_PREFIX = 'memora';

const timestamps = { createdAt: 'created_at', updatedAt: 'updated_at' } as const;

export function createAuth(env: Env, db: Database, mailer: Mailer) {
  return betterAuth({
    appName: 'Memora',
    baseURL: env.APP_URL,
    basePath: AUTH_BASE_PATH,
    secret: env.AUTH_SECRET,
    trustedOrigins: env.CORS_ORIGINS,
    // Adapter Kysely Better Auth nie zna naszych typów; to ta sama instancja (ta sama pula).
    database: { db: db as unknown as Kysely<Record<string, never>>, type: 'postgres' },
    user: {
      modelName: 'users',
      fields: { name: 'display_name', emailVerified: 'email_verified', ...timestamps },
    },
    session: {
      modelName: 'auth_sessions',
      fields: {
        userId: 'user_id',
        expiresAt: 'expires_at',
        ipAddress: 'ip_address',
        userAgent: 'user_agent',
        ...timestamps,
      },
    },
    account: {
      modelName: 'auth_accounts',
      fields: {
        userId: 'user_id',
        accountId: 'account_id',
        providerId: 'provider_id',
        accessToken: 'access_token',
        refreshToken: 'refresh_token',
        idToken: 'id_token',
        accessTokenExpiresAt: 'access_token_expires_at',
        refreshTokenExpiresAt: 'refresh_token_expires_at',
        ...timestamps,
      },
    },
    verification: {
      modelName: 'auth_verifications',
      fields: { expiresAt: 'expires_at', ...timestamps },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await mailer.send({
          to: user.email,
          subject: 'Memora: reset hasła',
          text: `Aby ustawić nowe hasło, otwórz link (ważny 1 godzinę):\n\n${url}\n\nJeśli to nie Ty, zignoruj tę wiadomość.`,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) => {
        await mailer.send({
          to: user.email,
          subject: 'Memora: potwierdź adres e-mail',
          text: `Potwierdź adres, otwierając link:\n\n${url}`,
        });
      },
    },
    advanced: {
      cookiePrefix: SESSION_COOKIE_PREFIX,
      // Secure przy publicznym https (D-93), w produkcji zawsze (envIssues wymaga tam https).
      useSecureCookies: env.NODE_ENV === 'production' || new URL(env.APP_URL).protocol === 'https:',
      database: { generateId: () => uuidv7(), validateSchema: env.AUTH_VALIDATE_SCHEMA },
    },
    // Rate limiting robi warstwa API w Redisie (etap 1e, D-45).
    rateLimit: { enabled: false },
    plugins: [openAPI({ disableDefaultReference: true })],
    logger: { disabled: env.NODE_ENV === 'test' },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * Trasy Better Auth udostępniane na zewnątrz (względem AUTH_BASE_PATH). Wszystko spoza listy
 * kończy się 404 w auth-handler.ts (mniejsza powierzchnia ataku: bez logowania społecznościowego,
 * łączenia kont, tokenów dostawców, zmiany maila; usunięcie konta = własny endpoint RODO).
 * Ta sama lista wyznacza, co trafia do openapi.json.
 */
export const AUTH_ROUTES: readonly { method: 'GET' | 'POST'; path: string }[] = [
  { method: 'POST', path: '/sign-up/email' },
  { method: 'POST', path: '/sign-in/email' },
  { method: 'POST', path: '/sign-out' },
  { method: 'GET', path: '/get-session' },
  { method: 'GET', path: '/verify-email' },
  { method: 'POST', path: '/send-verification-email' },
  { method: 'POST', path: '/request-password-reset' },
  { method: 'GET', path: '/reset-password/{token}' },
  { method: 'POST', path: '/reset-password' },
  { method: 'POST', path: '/change-password' },
  { method: 'GET', path: '/list-sessions' },
  { method: 'POST', path: '/revoke-session' },
  { method: 'POST', path: '/revoke-sessions' },
  { method: 'POST', path: '/revoke-other-sessions' },
];

const routeMatchers = AUTH_ROUTES.map((r) => ({
  method: r.method,
  re: new RegExp(`^${r.path.replace(/\{[^}]+\}/g, '[^/]+')}$`),
}));

/**
 * Szablon dozwolonej trasy (np. `/reset-password/{token}`) do metryk i logów: token z adresu
 * nigdy nie trafia do etykiet ani wpisów (D-95). Spoza listy: null.
 */
export function authRouteTemplate(method: string, relativePath: string): string | null {
  const m = method === 'HEAD' ? 'GET' : method;
  const i = routeMatchers.findIndex((r) => r.method === m && r.re.test(relativePath));
  return i < 0 ? null : (AUTH_ROUTES[i]?.path ?? null);
}

/** Czy trasa (ścieżka względna wobec AUTH_BASE_PATH) jest na liście dozwolonych. */
export function isAllowedAuthRoute(method: string, relativePath: string): boolean {
  const m = method === 'HEAD' ? 'GET' : method;
  return routeMatchers.some((r) => r.method === m && r.re.test(relativePath));
}
export const AUTH = Symbol('AUTH');
