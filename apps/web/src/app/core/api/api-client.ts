import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { toProblem } from './problem';
import type { paths } from './schema.gen';

// Typowany klient API (D-75): ścieżki, parametry, ciała i odpowiedzi wyprowadzone z typów
// wygenerowanych z openapi.json, więc rozjazd z API wychodzi przy kompilacji. Cienka nakładka
// na HttpClient (interceptory Angulara), wynik jako Promise; błędy zawsze jako ApiProblem.

export type ApiPath = keyof paths;
type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

type Op<P extends ApiPath, M extends Method> = paths[P] extends Record<M, infer O> ? O : never;
export type PathsWith<M extends Method> = {
  [P in ApiPath]: paths[P] extends Record<M, infer O>
    ? O extends undefined | never
      ? never
      : P
    : never;
}[ApiPath];

type Json<C> = C extends { content: { 'application/json': infer T } } ? T : never;
export type ResponseOf<P extends ApiPath, M extends Method> =
  Op<P, M> extends { responses: infer R }
    ? R extends { 200: infer X }
      ? Json<X>
      : R extends { 201: infer X }
        ? Json<X>
        : undefined
    : never;
export type BodyOf<P extends ApiPath, M extends Method> =
  Op<P, M> extends { requestBody: infer B }
    ? Json<B>
    : Op<P, M> extends { requestBody?: infer B }
      ? Json<NonNullable<B>>
      : never;
type PathParamsOf<P extends ApiPath, M extends Method> =
  Op<P, M> extends { parameters: { path: infer X } } ? X : never;
type QueryOf<P extends ApiPath, M extends Method> =
  Op<P, M> extends { parameters: { query?: infer Q } } ? Q : never;

export interface RequestOptions<P extends ApiPath, M extends Method> {
  readonly params?: PathParamsOf<P, M> extends never ? undefined : PathParamsOf<P, M>;
  readonly query?: QueryOf<P, M> extends never ? undefined : QueryOf<P, M>;
  readonly body?: BodyOf<P, M> extends never ? undefined : BodyOf<P, M>;
}

/** "/api/v1/notes/{id}" + {id} → "/api/v1/notes/<id>" (wartości kodowane). */
export function buildUrl(path: string, params: Record<string, unknown> = {}): string {
  return path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined || value === null) throw new Error(`missing path parameter "${name}"`);
    return encodeURIComponent(String(value));
  });
}

function toParams(query: Record<string, unknown> | undefined): HttpParams | undefined {
  if (!query) return undefined;
  let params = new HttpParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue;
    params = params.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  return params;
}

@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);

  async request<P extends ApiPath, M extends Method>(
    method: M,
    path: P,
    options: RequestOptions<P, M> = {},
  ): Promise<ResponseOf<P, M>> {
    const url = buildUrl(path, (options.params ?? {}) as Record<string, unknown>);
    try {
      return await firstValueFrom(
        this.http.request<ResponseOf<P, M>>(method.toUpperCase(), url, {
          body: options.body,
          params: toParams(options.query as Record<string, unknown> | undefined),
          withCredentials: true,
        }),
      );
    } catch (err) {
      throw toProblem(err);
    }
  }

  get<P extends PathsWith<'get'>>(path: P, options?: RequestOptions<P, 'get'>) {
    return this.request('get', path, options);
  }
  post<P extends PathsWith<'post'>>(path: P, options?: RequestOptions<P, 'post'>) {
    return this.request('post', path, options);
  }
  patch<P extends PathsWith<'patch'>>(path: P, options?: RequestOptions<P, 'patch'>) {
    return this.request('patch', path, options);
  }
  delete<P extends PathsWith<'delete'>>(path: P, options?: RequestOptions<P, 'delete'>) {
    return this.request('delete', path, options);
  }
}
