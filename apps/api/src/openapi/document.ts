import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { buildOpenApi, type OpenApiResult } from '../http/openapi.js';

// Dokument OpenAPI aplikacji (bez bazy i Redisa: połączenia są leniwe, nic się nie łączy).
// Używane przez skrypt openapi:generate i test świeżości apps/api/openapi.json.

export const OPENAPI_INFO = { title: 'Memora API', version: '1' } as const;

export async function generateOpenApi(): Promise<OpenApiResult> {
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgres://openapi@localhost:1/openapi',
    REDIS_URL: 'redis://localhost:1',
  });
  const app = await createApp(env);
  try {
    return buildOpenApi(app, OPENAPI_INFO);
  } finally {
    await app.close();
  }
}
