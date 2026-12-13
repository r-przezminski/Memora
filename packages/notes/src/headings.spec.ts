import { describe, expect, it } from 'vitest';
import { checkAnchor } from './anchors.js';
import { headingSlug, uniqueSlugs } from './headings.js';

describe('heading slugs', () => {
  it('lowercases, joins words with dashes and keeps Polish letters', () => {
    expect(headingSlug('Cykl Krebsa')).toBe('cykl-krebsa');
    expect(headingSlug('  Łańcuch   oddechowy: etap 2!  ')).toBe('łańcuch-oddechowy-etap-2');
    expect(headingSlug('ATP — „waluta” energii')).toBe('atp-waluta-energii');
    expect(headingSlug('C++ & co.')).toBe('c-co');
  });

  it('every slug is a valid heading anchor', () => {
    for (const text of ['Cykl Krebsa', 'Żółć', '1. Wstęp', 'snake_case nagłówek']) {
      const slug = headingSlug(text);
      expect(checkAnchor({ type: 'heading', slug }, { resourceType: 'document' }).ok, slug).toBe(
        true,
      );
    }
  });

  it('numbers repeated headings and names empty ones', () => {
    expect(uniqueSlugs(['Wstęp', 'Wstęp', '!!!', 'Wstęp'])).toEqual([
      'wstęp',
      'wstęp-2',
      'sekcja',
      'wstęp-3',
    ]);
  });
});
