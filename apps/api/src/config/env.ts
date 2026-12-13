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

  // Rate limiting w Redisie (D-45, D-59): okno stałe, limity na okno.
  RATE_LIMIT_WINDOW_SEC: z.coerce.number().int().min(1).max(3600).default(60),
  /** Trasy auth zmieniające stan (logowanie, rejestracja, reset hasła): na adres IP. */
  RATE_LIMIT_AUTH: z.coerce.number().int().min(1).default(10),
  /** Pozostałe trasy API: na użytkownika. */
  RATE_LIMIT_API: z.coerce.number().int().min(1).default(300),
  /** Odpowiedzi w nauce (POST /study/answer): na użytkownika. */
  RATE_LIMIT_ANSWERS: z.coerce.number().int().min(1).default(120),
  /** Prefiks kluczy w Redisie (izolacja środowisk i testów). */
  RATE_LIMIT_PREFIX: z
    .string()
    .regex(/^[a-z0-9:_-]{1,40}$/)
    .default('rl'),
  /** Express "trust proxy": false (domyślnie), liczba zaufanych proxy albo lista adresów/podsieci. */
  TRUST_PROXY: z
    .string()
    .default('false')
    .transform((v): boolean | number | string =>
      v === 'false' ? false : v === 'true' ? true : /^\d+$/.test(v) ? Number(v) : v,
    ),

  // Limity liczby rekordów na użytkownika (D-45).
  QUOTA_RESOURCES: z.coerce.number().int().min(1).default(50_000),
  QUOTA_NOTES: z.coerce.number().int().min(1).default(200_000),
  QUOTA_FOLDERS: z.coerce.number().int().min(1).default(10_000),
  QUOTA_TAGS: z.coerce.number().int().min(1).default(10_000),
  QUOTA_SAVED_FILTERS: z.coerce.number().int().min(1).default(500),

  // S3 / MinIO (D-62): bucket prywatny, dostęp do plików wyłącznie przez krótkotrwałe presigned URL.
  S3_ENDPOINT: z.url({ protocol: /^https?$/ }).default('http://localhost:9000'),
  /** Adres S3 widziany przez przeglądarkę (gdy różni się od S3_ENDPOINT, np. w Dockerze). */
  S3_PUBLIC_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z
    .string()
    .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/)
    .default('memora-files'),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  /** Czas ważności presigned URL (sekundy). */
  PRESIGN_TTL_SEC: z.coerce.number().int().min(30).max(3600).default(300),

  // Pliki zasobów (D-70, D-71).
  FILE_MAX_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .default(50 * 1024 * 1024),
  /** Suma rozmiarów plików zasobów jednego użytkownika. */
  FILE_QUOTA_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .default(2 * 1024 * 1024 * 1024),

  // Ekstrakcja tekstu (D-72): limity jednego pliku, wątek z twardym limitem czasu i pamięci.
  EXTRACT_TIMEOUT_MS: z.coerce.number().int().min(50).default(60_000),
  EXTRACT_MAX_MEMORY_MB: z.coerce.number().int().min(16).max(4096).default(512),
  /** Dłuższy tekst jest obcinany (metadata.extract.truncated); CHECK w bazie: 20 mln. */
  EXTRACT_MAX_CHARS: z.coerce.number().int().min(1000).max(20_000_000).default(5_000_000),

  // Metadane linków (D-73). Polityka adresów (SSRF) nie jest konfigurowalna zmiennymi.
  LINK_FETCH_ENABLED: bool.default(true),
  LINK_FETCH_TIMEOUT_MS: z.coerce.number().int().min(100).max(30_000).default(5000),
  LINK_FETCH_MAX_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(10_000_000)
    .default(1024 * 1024),
  LINK_FETCH_MAX_REDIRECTS: z.coerce.number().int().min(0).max(10).default(5),

  // Import i eksport (D-63).
  IMPORT_MAX_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .default(20 * 1024 * 1024),
  IMPORT_MAX_ROWS: z.coerce.number().int().min(1).default(50_000),
  IMPORT_BATCH_SIZE: z.coerce.number().int().min(10).max(10_000).default(1000),
  /** Ile zadań jednego użytkownika może czekać w kolejce (aktywne jest zawsze najwyżej jedno). */
  IMPORT_MAX_PENDING: z.coerce.number().int().min(1).max(20).default(3),
  /** true = ten proces uruchamia workery kolejek (dist/worker.js; testy e2e w tym samym procesie). */
  RUN_WORKERS: bool.default(false),
  /** Współbieżność workera (łącznie dla wszystkich użytkowników, na kolejkę). */
  QUEUE_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),

  // Retencja i sprzątanie (D-92), uruchamiane codziennie przez worker.
  /** Po ilu dniach miękko usunięte rekordy (i ich pliki) są usuwane na stałe. */
  RETENTION_DELETED_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
  /** Po ilu dniach znikają zakończone importy i eksporty wraz z plikami. */
  RETENTION_TRANSFER_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  /** Harmonogram (cron, UTC); pusty = bez automatycznego uruchamiania. */
  RETENTION_CRON: z
    .string()
    .regex(/^$|^(\S+\s+){4}\S+$/)
    .default('30 3 * * *'),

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
