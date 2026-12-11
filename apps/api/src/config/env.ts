import { z } from 'zod';

// Konfiguracja API ze zmiennych środowiskowych, walidowana przy starcie (błędna konfiguracja =
// brak startu z czytelnym komunikatem, a nie błąd w połowie działania).

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  LOG_PRETTY: bool.default(false),

  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),

  /** Dozwolone originy frontendu (CORS), po przecinku. */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:4200')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  /** Publiczny adres API (podstawa linków w mailach i baseURL Better Auth). */
  APP_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
  /** Adres frontendu (strony po weryfikacji maila i resecie hasła). */
  WEB_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:4200'),
  /** Sekret Better Auth (podpisywanie ciasteczek i tokenów); min. 32 znaki, nigdy w repo. */
  AUTH_SECRET: z.string().min(32),
  /** Walidacja schematu bazy przez Better Auth przy pierwszym wywołaniu (wyłączana tylko w generatorze OpenAPI). */
  AUTH_VALIDATE_SCHEMA: bool.default(true),

  /** Fuzz FSRS na serwerze (D-33). Testy e2e wyłączają go dla determinizmu. */
  FSRS_FUZZ: bool.default(true),

  /** smtp = wysyłka (Mailpit w devie); memory = skrzynka w pamięci (testy). */
  MAIL_TRANSPORT: z.enum(['smtp', 'memory']).default('smtp'),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  MAIL_FROM: z.string().min(3).default('Memora <no-reply@memora.local>'),

  /** Limit rozmiaru ciała żądania JSON (format body-parsera, np. "1mb"). */
  BODY_LIMIT: z
    .string()
    .regex(/^\d+(kb|mb)$/)
    .default('1mb'),
});

export type Env = z.infer<typeof envSchema>;

export class InvalidEnvError extends Error {
  constructor(issues: readonly { path: PropertyKey[]; message: string }[]) {
    super(
      `Invalid environment:\n${issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`,
    );
    this.name = 'InvalidEnvError';
  }
}

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) throw new InvalidEnvError(parsed.error.issues);
  return parsed.data;
}

export const ENV = Symbol('ENV');
