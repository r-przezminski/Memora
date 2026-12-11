import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';
import { getEndpointSpec } from '../http/endpoint.js';
import { ApiError } from '../http/problem.js';
import type { UserContext } from '../identity/session.guard.js';
import { RateLimiter, setRateHeaders } from './rate-limiter.js';

// Limit na użytkownika dla tras Nesta. Interceptor działa PO guardach, więc zna userId z sesji.
// Trasy publiczne (bez sesji) i z rateLimit: false są pomijane; auth ma własny limit na IP.

@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  constructor(private readonly limiter: RateLimiter) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (ctx.getType() !== 'http') return next.handle();
    const spec = getEndpointSpec(ctx.getHandler());
    const req = ctx.switchToHttp().getRequest<Request & { user?: UserContext }>();
    const bucket = spec?.rateLimit ?? 'api';
    if (bucket === false || spec?.auth === false || !req.user) return next.handle();

    const decision = await this.limiter.consume(bucket, req.user.userId);
    setRateHeaders(ctx.switchToHttp().getResponse<Response>(), decision);
    if (!decision.allowed)
      throw new ApiError(429, 'RATE_LIMITED', `Too many requests, retry in ${decision.resetSec} s`);
    return next.handle();
  }
}
