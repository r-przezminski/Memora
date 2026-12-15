import { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';

// Błędy połączenia Redisa w logu (D-100). Bez nasłuchu `error` ioredis wypisuje każdą nieudaną
// próbę ponownego połączenia jako „Unhandled error event” na stderr, poza loggerem JSON (przy
// awarii Redisa: kilka linii na sekundę). Tu: ostrzeżenie najwyżej raz na 30 s i informacja
// o powrocie połączenia.

const THROTTLE_MS = 30_000;

export function watchRedisErrors(client: Redis, name: string): Redis {
  const logger = new Logger('Redis');
  let lastWarn = 0;
  let failing = false;
  client.on('error', (err: Error) => {
    failing = true;
    if (Date.now() - lastWarn < THROTTLE_MS) return;
    lastWarn = Date.now();
    logger.warn({ client: name, err: err.message }, 'Redis connection error');
  });
  client.on('ready', () => {
    if (!failing) return;
    failing = false;
    lastWarn = 0;
    logger.log({ client: name }, 'Redis connection restored');
  });
  return client;
}
