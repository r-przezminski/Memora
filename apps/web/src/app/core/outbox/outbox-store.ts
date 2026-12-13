import type { OutboxEntry } from './answer-outbox';

// Przechowywanie skrzynki odpowiedzi (D-98): każdy wpis pod własnym kluczem
// `memora.outbox.<userId>.<logId>`, więc kilka kart przeglądarki z tym samym kontem nie nadpisuje
// sobie nawzajem list (wcześniej cała lista leżała pod jednym kluczem i ostatni zapis wygrywał).
// Kolejność wysyłki: po logId (UUIDv7 rośnie z czasem odpowiedzi), niezależnie od karty.

export const KEY_PREFIX = 'memora.outbox.';

export const entryPrefix = (userId: string): string => `${KEY_PREFIX}${userId}.`;
const legacyKey = (userId: string): string => `${KEY_PREFIX}${userId}`;

function valid(e: unknown): e is OutboxEntry {
  const entry = e as OutboxEntry | null;
  return (
    !!entry &&
    typeof entry === 'object' &&
    !!entry.answer &&
    typeof entry.answer.logId === 'string' &&
    typeof entry.status === 'string'
  );
}

/** Wpisy konta z magazynu (posortowane po logId); stary format (jedna lista) jest przenoszony. */
export function loadEntries(storage: Storage | undefined, userId: string): OutboxEntry[] {
  if (!storage) return [];
  const legacy = storage.getItem(legacyKey(userId));
  if (legacy !== null) {
    try {
      const list: unknown = JSON.parse(legacy);
      if (Array.isArray(list))
        for (const e of list.filter(valid))
          storage.setItem(`${entryPrefix(userId)}${e.answer.logId}`, JSON.stringify(e));
    } catch {
      // uszkodzona lista: nic do przeniesienia
    }
    storage.removeItem(legacyKey(userId));
  }
  const prefix = entryPrefix(userId);
  const entries: OutboxEntry[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const e: unknown = JSON.parse(storage.getItem(key) ?? 'null');
      if (valid(e)) entries.push(e);
    } catch {
      // pomijamy uszkodzony wpis
    }
  }
  return entries.sort((a, b) => a.answer.logId.localeCompare(b.answer.logId));
}

/** Zapisuje tylko zmienione wpisy i usuwa zniknięte (bez przepisywania cudzych). */
export function persistDiff(
  storage: Storage | undefined,
  userId: string,
  prev: readonly OutboxEntry[],
  next: readonly OutboxEntry[],
): void {
  if (!storage) return;
  const prefix = entryPrefix(userId);
  const before = new Map(prev.map((e) => [e.answer.logId, e]));
  for (const e of next) {
    if (before.get(e.answer.logId) !== e)
      storage.setItem(`${prefix}${e.answer.logId}`, JSON.stringify(e));
    before.delete(e.answer.logId);
  }
  for (const logId of before.keys()) storage.removeItem(`${prefix}${logId}`);
}

interface LockManagerLike {
  request<T>(
    name: string,
    options: { ifAvailable: boolean },
    callback: (lock: unknown) => Promise<T>,
  ): Promise<T>;
}

/**
 * Jeden nadawca naraz dla konta (Web Locks, wspólne dla kart przeglądarki): zwraca false, gdy
 * wysyła już inna karta. Bez Web Locks (stare przeglądarki, testy) zawsze wykonuje: serwer i tak
 * nie dubluje odpowiedzi (ten sam logId).
 */
export async function withSenderLock(userId: string, fn: () => Promise<void>): Promise<boolean> {
  const locks = (globalThis.navigator as { locks?: LockManagerLike } | undefined)?.locks;
  if (!locks) {
    await fn();
    return true;
  }
  return locks.request(`memora-outbox-${userId}`, { ifAvailable: true }, async (lock) => {
    if (!lock) return false;
    await fn();
    return true;
  });
}
