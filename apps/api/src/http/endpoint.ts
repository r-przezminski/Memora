import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { z } from 'zod';
import { RequestValidationError, issuePath } from './problem.js';

// @Endpoint: jedno źródło prawdy dla walidacji wejścia i dokumentacji OpenAPI.
// Schematy zod z metadanych handlera są używane przez @ValidBody/@ValidQuery/@ValidParams
// oraz przez generator openapi.json, więc dokumentacja nie może rozjechać się z walidacją.

export const ENDPOINT_METADATA = 'memora:endpoint';

export interface EndpointSpec {
  readonly summary: string;
  readonly description?: string;
  readonly tags?: readonly string[];
  readonly body?: z.ZodType;
  readonly query?: z.ZodType;
  readonly params?: z.ZodType;
  /** Schemat odpowiedzi sukcesu (null = brak ciała, np. 204). */
  readonly response?: z.ZodType | null;
  /** Kod sukcesu (domyślnie 200; Nest domyślnie zwraca 201 dla POST – ustaw @HttpCode spójnie). */
  readonly status?: number;
  /** Kody błędów dokumentowane obok domyślnych (400, 401, 429, 500). */
  readonly errors?: readonly number[];
  /** false = endpoint publiczny (bez sesji). Domyślnie wymagana sesja (etap 1b). */
  readonly auth?: boolean;
  /**
   * Koszyk limitu na użytkownika (D-59): domyślnie 'api' dla tras z sesją; 'answers' dla odpowiedzi
   * w nauce; false = bez limitu (np. healthcheck). Trasy publiczne nie mają limitu na użytkownika.
   */
  readonly rateLimit?: 'api' | 'answers' | false;
}

export const Endpoint = (spec: EndpointSpec): MethodDecorator =>
  SetMetadata(ENDPOINT_METADATA, spec);

export function getEndpointSpec(handler: unknown): EndpointSpec | undefined {
  return typeof handler === 'function'
    ? (Reflect.getMetadata(ENDPOINT_METADATA, handler) as EndpointSpec | undefined)
    : undefined;
}

type Part = 'body' | 'query' | 'params';

function validate(part: Part, ctx: ExecutionContext): unknown {
  const spec = getEndpointSpec(ctx.getHandler());
  const schema = spec?.[part];
  if (!schema) {
    // Błąd programisty: dekorator parametru bez schematu w @Endpoint.
    throw new Error(
      `@Valid${part[0]?.toUpperCase()}${part.slice(1)} used without @Endpoint({ ${part} })`,
    );
  }
  const req = ctx.switchToHttp().getRequest<Request>();
  const result = schema.safeParse(req[part] ?? {});
  if (!result.success) {
    throw new RequestValidationError(
      part,
      result.error.issues
        .slice(0, 20)
        .map((i) => ({ path: issuePath(part, i.path), message: i.message })),
    );
  }
  return result.data;
}

export const ValidBody = createParamDecorator((_: unknown, ctx: ExecutionContext) =>
  validate('body', ctx),
);
export const ValidQuery = createParamDecorator((_: unknown, ctx: ExecutionContext) =>
  validate('query', ctx),
);
export const ValidParams = createParamDecorator((_: unknown, ctx: ExecutionContext) =>
  validate('params', ctx),
);
