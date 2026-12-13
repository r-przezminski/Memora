import { describe, expect, it } from 'vitest';
import { isSafeRedirect } from '../../src/identity/auth-handler.js';

// D-93: adres powrotu w trasach auth – tylko ścieżka względna albo zaufany origin.
const trusted = new Set(['http://localhost:4200', 'https://memora.example']);

describe('isSafeRedirect', () => {
  it('accepts relative paths, trusted origins and a missing value', () => {
    for (const ok of [
      undefined,
      null,
      '/auth/verified',
      '/auth/reset?x=1#y',
      'http://localhost:4200/auth/verified',
      'https://memora.example/',
      'https://MEMORA.example/auth',
    ])
      expect(isSafeRedirect(ok, trusted), String(ok)).toBe(true);
  });

  it('rejects foreign origins, protocol-relative and scheme tricks', () => {
    for (const bad of [
      'https://evil.test/steal',
      '//evil.test/steal',
      '/\\\\evil.test',
      '/\\evil.test',
      '/\t/evil.test',
      ' https://evil.test',
      'javascript:alert(1)',
      'data:text/html,x',
      'https://memora.example.evil.test/',
      'https://memora.example@evil.test/',
      'http://memora.example/', // inny schemat = inny origin
      'evil.test',
      '',
      42,
      { url: '/' },
    ])
      expect(isSafeRedirect(bad, trusted), JSON.stringify(bad)).toBe(false);
  });
});
