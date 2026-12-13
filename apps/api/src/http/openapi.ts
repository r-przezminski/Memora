import { RequestMethod, VERSION_NEUTRAL, type INestApplication } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, VERSION_METADATA } from '@nestjs/common/constants.js';
import { DiscoveryService } from '@nestjs/core';
import { z } from 'zod';
import { getEndpointSpec, type EndpointSpec } from './endpoint.js';
import { problemSchema } from './problem.js';

// Generator OpenAPI 3.1 z tras Nesta i metadanych @Endpoint (schematy zod → JSON Schema przez
// z.toJSONSchema). Zwraca też listę tras bez @Endpoint: test akceptacyjny wymaga, by była pusta.

export const API_PREFIX = 'api';
export const DEFAULT_VERSION = '1';

type JsonObject = Record<string, unknown>;

export interface OpenApiResult {
  readonly document: JsonObject;
  readonly undocumented: readonly string[];
}

const METHODS: Partial<Record<RequestMethod, string>> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.DELETE]: 'delete',
};

const DEFAULT_ERRORS = [400, 429, 500];

const joinPath = (...parts: (string | undefined)[]): string =>
  `/${parts
    .filter((p): p is string => Boolean(p))
    .map((p) => p.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/')}`;

/** :id → {id} (format OpenAPI). */
const toOpenApiPath = (path: string): string => path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

/**
 * Konwersja zod → JSON Schema. Schematy nazwane (.meta({ id })) trafiają do components.schemas,
 * a lokalne "#/$defs/X" są przepisywane na "#/components/schemas/X" (w OpenAPI $ref jest liczony
 * od korzenia dokumentu, więc lokalne $defs byłyby nierozwiązywalne).
 */
class SchemaCollector {
  readonly components: Record<string, JsonObject> = {};

  convert(schema: z.ZodType, io: 'input' | 'output'): JsonObject {
    const raw = z.toJSONSchema(schema, {
      io,
      unrepresentable: 'any',
      reused: 'inline',
    }) as JsonObject;
    delete raw['$schema'];
    const defs = (raw['$defs'] ?? {}) as Record<string, JsonObject>;
    delete raw['$defs'];
    const renamed: Record<string, string> = {};
    for (const [id, def] of Object.entries(defs)) {
      let name = id;
      const existing = this.components[name];
      if (existing && JSON.stringify(existing) !== JSON.stringify(def))
        name = `${id}${io === 'input' ? 'Input' : 'Output'}`;
      renamed[id] = name;
    }
    const rewrite = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(rewrite);
      if (value && typeof value === 'object') {
        const out: JsonObject = {};
        for (const [k, v] of Object.entries(value as JsonObject)) {
          out[k] =
            k === '$ref' && typeof v === 'string' && v.startsWith('#/$defs/')
              ? `#/components/schemas/${renamed[v.slice('#/$defs/'.length)] ?? v.slice('#/$defs/'.length)}`
              : rewrite(v);
        }
        return out;
      }
      return value;
    };
    for (const [id, def] of Object.entries(defs)) {
      const name = renamed[id] ?? id;
      this.components[name] = rewrite(def) as JsonObject;
    }
    return rewrite(raw) as JsonObject;
  }
}

function parameters(spec: EndpointSpec, schemas: SchemaCollector): JsonObject[] {
  const out: JsonObject[] = [];
  for (const [location, schema] of [
    ['path', spec.params],
    ['query', spec.query],
  ] as const) {
    if (!schema) continue;
    const js = schemas.convert(schema, 'input');
    const props = (js['properties'] ?? {}) as Record<string, JsonObject>;
    const required = new Set((js['required'] as string[] | undefined) ?? []);
    for (const [name, prop] of Object.entries(props)) {
      out.push({
        name,
        in: location,
        required: location === 'path' || required.has(name),
        schema: prop,
      });
    }
  }
  return out;
}

/** Dodatkowe ścieżki spoza Nesta (np. Better Auth), już w formacie OpenAPI. */
export interface ExternalPaths {
  readonly paths: Record<string, JsonObject>;
  readonly schemas: Record<string, JsonObject>;
}

export function buildOpenApi(
  app: INestApplication,
  info: { title: string; version: string },
  external: readonly ExternalPaths[] = [],
): OpenApiResult {
  const discovery = app.get(DiscoveryService);
  const schemas = new SchemaCollector();
  const problemRef = schemas.convert(problemSchema, 'output');
  const paths: Record<string, JsonObject> = {};
  const undocumented: string[] = [];

  for (const wrapper of discovery.getControllers()) {
    const metatype = wrapper.metatype as (new (...args: unknown[]) => unknown) | undefined;
    if (!metatype?.prototype) continue;
    const controllerPath =
      (Reflect.getMetadata(PATH_METADATA, metatype) as string | undefined) ?? '';
    const controllerVersion = Reflect.getMetadata(VERSION_METADATA, metatype) as unknown;
    const proto = metatype.prototype as Record<string, unknown>;

    for (const name of Object.getOwnPropertyNames(proto)) {
      const handler = proto[name];
      if (name === 'constructor' || typeof handler !== 'function') continue;
      const routePath = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
      if (routePath === undefined || method === undefined) continue;

      const handlerVersion =
        (Reflect.getMetadata(VERSION_METADATA, handler) as unknown) ?? controllerVersion;
      const version =
        handlerVersion === VERSION_NEUTRAL
          ? undefined
          : `v${String(handlerVersion ?? DEFAULT_VERSION)}`;
      const fullPath = toOpenApiPath(joinPath(API_PREFIX, version, controllerPath, routePath));
      const verb = METHODS[method];
      if (!verb) continue;

      const spec = getEndpointSpec(handler);
      if (!spec) {
        undocumented.push(`${verb.toUpperCase()} ${fullPath}`);
        continue;
      }

      const status = String(spec.status ?? 200);
      const responses: JsonObject = {
        [status]:
          spec.response === null || spec.response === undefined
            ? { description: 'Success' }
            : {
                description: 'Success',
                content: {
                  'application/json': { schema: schemas.convert(spec.response, 'output') },
                },
              },
      };
      const errorCodes = new Set([
        ...DEFAULT_ERRORS,
        ...(spec.auth === false ? [] : [401]),
        ...(spec.errors ?? []),
      ]);
      for (const code of [...errorCodes].sort()) {
        responses[String(code)] = {
          description: 'Error',
          content: { 'application/problem+json': { schema: problemRef } },
        };
      }

      const params = parameters(spec, schemas);
      paths[fullPath] = {
        ...paths[fullPath],
        [verb]: {
          operationId: `${metatype.name.replace(/Controller$/, '')}_${name}`,
          summary: spec.summary,
          ...(spec.description ? { description: spec.description } : {}),
          tags: spec.tags ?? [metatype.name.replace(/Controller$/, '')],
          ...(params.length > 0 ? { parameters: params } : {}),
          ...(spec.body
            ? {
                requestBody: {
                  required: true,
                  content: { 'application/json': { schema: schemas.convert(spec.body, 'input') } },
                },
              }
            : {}),
          responses,
          ...(spec.auth === false ? { security: [] } : {}),
        },
      };
    }
  }

  for (const ext of external) {
    Object.assign(paths, ext.paths);
    Object.assign(schemas.components, ext.schemas);
  }
  const sortedPaths = Object.fromEntries(
    Object.entries(paths).sort(([a], [b]) => a.localeCompare(b)),
  );
  return {
    document: {
      openapi: '3.1.0',
      info,
      paths: sortedPaths,
      components: {
        schemas: Object.fromEntries(
          Object.entries(schemas.components).sort(([a], [b]) => a.localeCompare(b)),
        ),
        securitySchemes: {
          session: {
            type: 'apiKey',
            in: 'cookie',
            name: 'memora.session_token',
            description:
              'HttpOnly session cookie (SameSite=Lax); over https named __Secure-memora.session_token',
          },
        },
      },
      security: [{ session: [] }],
    },
    undocumented: undocumented.sort(),
  };
}
