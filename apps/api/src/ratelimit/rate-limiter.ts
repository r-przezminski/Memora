import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import { ENV, type Env } from '../config/env.js';
import { REDIS } from '../infra/infra.module.js';
import { Metrics } from '../metrics/metrics.js';

// Rate limiting w Redisie (D-59): okno stałe, atomowo jednym skryptem Lua (INCR + PEXPIRE przy
// pierwszym trafieniu w oknie). Klucz: <prefiks>:<koszyk>:<podmiot>. Przy niedostępnym Redisie
// limiter PRZEPUSZCZA żądanie (fail-open) i loguje ostrzeżenie: awaria Redisa nie może zablokować
// użytkowników, a limity są ochroną przed nadużyciem, nie kontrolą dostępu. Przy zerwanym
// połączeniu przepuszcza natychmiast (bez czekania na ponowne połączenie).

export type Bucket = 'auth' | 'account' | 'api' | 'answers';

export interface RateDecision {
  readonly allowed: boolean;
  readonly limit: number;
  readonly remaining: number;
  /** Sekundy do końca okna. */
  readonly resetSec: number;
}

const SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
return { count, ttl }
`;

@Injectable()
export class RateLimiter {
  private readonly logger = new Logger('RateLimiter');
  private readonly limits: Record<Bucket, number>;
  private readonly windows: Record<Bucket, number>;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly metrics: Metrics,
  ) {
    this.limits = {
      auth: env.RATE_LIMIT_AUTH,
      account: env.RATE_LIMIT_ACCOUNT,
      api: env.RATE_LIMIT_API,
      answers: env.RATE_LIMIT_ANSWERS,
    };
    const windowMs = env.RATE_LIMIT_WINDOW_SEC * 1000;
    this.windows = {
      auth: windowMs,
      account: env.RATE_LIMIT_ACCOUNT_WINDOW_SEC * 1000,
      api: windowMs,
      answers: windowMs,
    };
  }

  async consume(bucket: Bucket, subject: string): Promise<RateDecision> {
    const limit = this.limits[bucket];
    const windowMs = this.windows[bucket];
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      // W trakcie (ponownego) łączenia nie czekamy w kolejce ioredis: fail-open od razu, żeby
      // awaria Redisa nie dodawała sekund do każdego żądania (D-93).
      else if (this.redis.status !== 'ready') throw new Error(`redis ${this.redis.status}`);
      const [count, ttl] = (await this.redis.eval(
        SCRIPT,
        1,
        `${this.env.RATE_LIMIT_PREFIX}:${bucket}:${subject}`,
        String(windowMs),
      )) as [number, number];
      const resetSec = Math.max(1, Math.ceil((ttl > 0 ? ttl : windowMs) / 1000));
      if (count > limit) this.metrics.rateLimited.inc({ bucket });
      return { allowed: count <= limit, limit, remaining: Math.max(0, limit - count), resetSec };
    } catch (err) {
      this.logger.warn({ err, bucket }, 'Rate limiter unavailable, allowing request (fail-open)');
      return { allowed: true, limit, remaining: limit, resetSec: Math.ceil(windowMs / 1000) };
    }
  }
}

/** Nagłówki RateLimit-* (draft IETF) i Retry-After przy odmowie. */
export function setRateHeaders(res: Response, d: RateDecision): void {
  res.setHeader('RateLimit-Limit', String(d.limit));
  res.setHeader('RateLimit-Remaining', String(d.remaining));
  res.setHeader('RateLimit-Reset', String(d.resetSec));
  if (!d.allowed) res.setHeader('Retry-After', String(d.resetSec));
}
