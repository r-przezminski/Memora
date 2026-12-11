import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import { ENV, type Env } from '../config/env.js';
import { REDIS } from '../infra/infra.module.js';

// Rate limiting w Redisie (D-59): okno stałe, atomowo jednym skryptem Lua (INCR + PEXPIRE przy
// pierwszym trafieniu w oknie). Klucz: <prefiks>:<koszyk>:<podmiot>. Przy niedostępnym Redisie
// limiter PRZEPUSZCZA żądanie (fail-open) i loguje ostrzeżenie: awaria Redisa nie może zablokować
// użytkowników, a limity są ochroną przed nadużyciem, nie kontrolą dostępu.

export type Bucket = 'auth' | 'api' | 'answers';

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
  private readonly windowMs: number;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.limits = {
      auth: env.RATE_LIMIT_AUTH,
      api: env.RATE_LIMIT_API,
      answers: env.RATE_LIMIT_ANSWERS,
    };
    this.windowMs = env.RATE_LIMIT_WINDOW_SEC * 1000;
  }

  async consume(bucket: Bucket, subject: string): Promise<RateDecision> {
    const limit = this.limits[bucket];
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      const [count, ttl] = (await this.redis.eval(
        SCRIPT,
        1,
        `${this.env.RATE_LIMIT_PREFIX}:${bucket}:${subject}`,
        String(this.windowMs),
      )) as [number, number];
      const resetSec = Math.max(1, Math.ceil((ttl > 0 ? ttl : this.windowMs) / 1000));
      return { allowed: count <= limit, limit, remaining: Math.max(0, limit - count), resetSec };
    } catch (err) {
      this.logger.warn({ err, bucket }, 'Rate limiter unavailable, allowing request (fail-open)');
      return { allowed: true, limit, remaining: limit, resetSec: Math.ceil(this.windowMs / 1000) };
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
