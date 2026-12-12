import { formatMessage } from './icu';

describe('formatMessage (ICU subset)', () => {
  const cards =
    '{n, plural, =0 {brak kart} one {# karta} few {# karty} many {# kart} other {# karty}}';

  it('Polish plural forms via Intl.PluralRules', () => {
    const f = (n: number) => formatMessage(cards, { n }, 'pl');
    expect([0, 1, 2, 4, 5, 12, 22, 25, 1.5].map(f)).toEqual([
      'brak kart',
      '1 karta',
      '2 karty',
      '4 karty',
      '5 kart',
      '12 kart',
      '22 karty',
      '25 kart',
      '1,5 karty',
    ]);
  });

  it('English plurals, select, parameters and nesting', () => {
    expect(formatMessage('{n, plural, one {# card} other {# cards}}', { n: 1 }, 'en')).toBe(
      '1 card',
    );
    expect(formatMessage('{n, plural, one {# card} other {# cards}}', { n: 1000 }, 'en')).toBe(
      '1,000 cards',
    );
    expect(
      formatMessage('Hi {name}, {g, select, a {A} other {B}}', { name: 'Ola', g: 'a' }, 'en'),
    ).toBe('Hi Ola, A');
    expect(
      formatMessage(
        '{n, plural, one {{who} has # card} other {{who} has # cards}}',
        { n: 2, who: 'Ola' },
        'en',
      ),
    ).toBe('Ola has 2 cards');
    expect(formatMessage('no params # here', {}, 'en')).toBe('no params # here');
    expect(formatMessage('missing {x}.', {}, 'en')).toBe('missing .');
    expect(formatMessage('unclosed {x', {}, 'en')).toBe('unclosed {x');
  });
});
