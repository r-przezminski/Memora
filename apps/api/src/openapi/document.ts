import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { buildOpenApi, type OpenApiResult } from '../http/openapi.js';
import { AUTH, type Auth } from '../identity/auth.js';
import { authOpenApi } from '../identity/auth-openapi.js';

// Dokument OpenAPI aplikacji (bez bazy i Redisa: połączenia są leniwe, nic się nie łączy).
// Używane przez skrypt openapi:generate i test świeżości apps/api/openapi.json.

export const OPENAPI_INFO = { title: 'Memora API', version: '1' } as const;

export async function generateOpenApi(): Promise<OpenApiResult> {
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgres://openapi@localhost:1/openapi',
    REDIS_URL: 'redis://localhost:1',
    AUTH_SECRET: 'openapi-generation-only-not-a-real-secret',
    AUTH_VALIDATE_SCHEMA: 'false',
    S3_ACCESS_KEY: 'openapi',
    S3_SECRET_KEY: 'openapi',
  });
  const app = await createApp(env);
  try {
    return buildOpenApi(app, OPENAPI_INFO, [await authOpenApi(app.get<Auth>(AUTH))]);
  } finally {
    await app.close();
  }
}
