// Test typów klienta API (kompilowany razem z aplikacją, nic nie wykonuje).
import type { BodyOf, PathsWith, ResponseOf } from './api-client';

type Expect<T extends true> = T;
type Equal<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;

export type Checks = [
  Expect<Equal<ResponseOf<'/api/v1/me', 'get'>['dayStartHour'], number>>,
  Expect<
    Equal<
      BodyOf<'/api/v1/me', 'patch'>,
      { displayName?: string; timezone?: string; dayStartHour?: number }
    >
  >,
  Expect<'/api/v1/notes/{id}' extends PathsWith<'delete'> ? true : false>,
  Expect<'/api/v1/me/settings' extends PathsWith<'delete'> ? false : true>,
  Expect<Equal<BodyOf<'/api/v1/me', 'delete'>, { password: string; confirm: 'DELETE' }>>,
  Expect<Equal<ResponseOf<'/api/v1/notes/{id}', 'delete'>, undefined>>,
];
