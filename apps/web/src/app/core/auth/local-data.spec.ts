import { forgetAccountData } from './local-data';

/** Prosty magazyn zgodny z interfejsem Storage (bez zależności od jsdom). */
function memoryStorage(entries: Record<string, string>): Storage {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
}

describe('forgetAccountData', () => {
  it('removes the account keys and keeps device preferences and other accounts', () => {
    const a = '0193e5a0-0000-7000-8000-00000000000a';
    const b = '0193e5a0-0000-7000-8000-00000000000b';
    const storage = memoryStorage({
      [`memora.outbox.${a}`]: '[{}]',
      [`memora.outbox.${b}`]: '[{}]',
      'memora.folders.expanded': '["x"]',
      'memora.lang': 'pl',
      'memora.theme': 'dark',
    });
    expect(forgetAccountData(storage, a).sort()).toEqual(
      [`memora.outbox.${a}`, 'memora.folders.expanded'].sort(),
    );
    expect(storage.getItem(`memora.outbox.${a}`)).toBeNull();
    expect(storage.getItem(`memora.outbox.${b}`)).toBe('[{}]');
    expect(storage.getItem('memora.lang')).toBe('pl');
    expect(storage.getItem('memora.theme')).toBe('dark');
    expect(forgetAccountData(undefined, a)).toEqual([]);
  });
});
