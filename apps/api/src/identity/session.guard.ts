import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import { fromNodeHeaders } from 'better-auth/node';
import type { Request } from 'express';
import type { Database } from '../db/database.js';
import { getEndpointSpec } from '../http/endpoint.js';
import { dbUser } from '../db/context.js';
import { ApiError } from '../http/problem.js';
import { DATABASE } from '../infra/infra.module.js';
import { AUTH, type Auth } from './auth.js';

// Globalny guard: KAŻDA trasa wymaga ważnej sesji, chyba że @Endpoint({ auth: false }).
// Trasa bez @Endpoint też wymaga sesji (bezpieczna wartość domyślna). Kontekst użytkownika
// (id, strefa, początek dnia) trafia do żądania i jest jedynym źródłem user_id dla serwisów:
// nigdy nie bierzemy user_id z ciała ani parametrów żądania (niezmiennik 1).

export interface UserContext {
  readonly userId: string;
  readonly email: string;
  readonly timezone: string;
  readonly dayStartHour: number;
}

type RequestWithUser = Request & { user?: UserContext };

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const spec = getEndpointSpec(ctx.getHandler());
    if (spec?.auth === false) return true;

    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required');
    // RLS (D-96): od teraz zapytania tego żądania widzą tylko wiersze tego użytkownika.
    const store = dbUser.getStore();
    if (store) store.userId = session.user.id;

    const user = await this.db
      .selectFrom('users')
      .select(['id', 'email', 'timezone', 'day_start_hour'])
      .where('id', '=', session.user.id)
      .executeTakeFirst();
    if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required');

    req.user = {
      userId: user.id,
      email: user.email,
      timezone: user.timezone,
      dayStartHour: user.day_start_hour,
    };
    return true;
  }
}

/** Kontekst zalogowanego użytkownika (ustawia SessionGuard). */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UserContext => {
    const user = ctx.switchToHttp().getRequest<RequestWithUser>().user;
    if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required');
    return user;
  },
);
