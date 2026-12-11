import type { ExternalPaths } from '../http/openapi.js';
import { AUTH_BASE_PATH, AUTH_ROUTES, type Auth } from './auth.js';

// Opis tras Better Auth do openapi.json: schemat generowany przez plugin biblioteki, zawężony
// do AUTH_ROUTES, z prefiksem /api/auth, tagiem "Auth" i schematami z przedrostkiem "Auth"
// (bez kolizji z naszymi nazwami w components.schemas).

type Json = Record<string, unknown>;

function rewriteRefs(value: unknown, rename: (name: string) => string): unknown {
  if (Array.isArray(value)) return value.map((v) => rewriteRefs(v, rename));
  if (value && typeof value === 'object') {
    const out: Json = {};
    for (const [k, v] of Object.entries(value as Json)) {
      out[k] =
        k === '$ref' && typeof v === 'string' && v.startsWith('#/components/schemas/')
          ? `#/components/schemas/${rename(v.slice('#/components/schemas/'.length))}`
          : rewriteRefs(v, rename);
    }
    return out;
  }
  return value;
}

export async function authOpenApi(auth: Auth): Promise<ExternalPaths> {
  const generated = (await auth.api.generateOpenAPISchema()) as unknown as {
    paths?: Record<string, Record<string, Json>>;
    components?: { schemas?: Record<string, Json> };
  };
  const rename = (name: string): string => `Auth${name}`;
  const paths: Record<string, Json> = {};
  for (const route of AUTH_ROUTES) {
    const operation = generated.paths?.[route.path]?.[route.method.toLowerCase()];
    if (!operation) throw new Error(`Better Auth does not expose ${route.method} ${route.path}`);
    const fullPath = `${AUTH_BASE_PATH}${route.path}`;
    paths[fullPath] = {
      ...paths[fullPath],
      [route.method.toLowerCase()]: rewriteRefs(
        {
          ...operation,
          tags: ['Auth'],
          operationId: `Auth_${String(operation['operationId'] ?? route.path)}`,
        },
        rename,
      ),
    };
  }
  const schemas: Record<string, Json> = {};
  for (const [name, schema] of Object.entries(generated.components?.schemas ?? {})) {
    schemas[rename(name)] = rewriteRefs(schema, rename) as Json;
  }
  return { paths, schemas };
}
