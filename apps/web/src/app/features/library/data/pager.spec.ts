import { CursorPager, formatCount } from './pager';
import { cardExcerpt } from '../library';
import { declaredType } from './upload';

describe('CursorPager', () => {
  it('appends pages, stops at the end and asks for the count only once', async () => {
    const calls: [string | null, boolean][] = [];
    const pages: Record<
      string,
      { items: number[]; nextCursor: string | null; count?: { count: number; capped: boolean } }
    > = {
      start: { items: [1, 2], nextCursor: 'c1', count: { count: 3, capped: false } },
      c1: { items: [3], nextCursor: null },
    };
    const pager = new CursorPager<number>(async (cursor, withCount) => {
      calls.push([cursor, withCount]);
      return pages[cursor ?? 'start'] ?? { items: [], nextCursor: null };
    });
    await pager.reset();
    await pager.loadMore();
    await pager.loadMore(); // koniec: bez kolejnego zapytania
    expect(pager.items()).toEqual([1, 2, 3]);
    expect(pager.done()).toBe(true);
    expect(pager.count()).toEqual({ count: 3, capped: false });
    expect(calls).toEqual([
      [null, true],
      ['c1', false],
    ]);
  });

  it('ignores a slow response that arrives after reset (no mixing of folders)', async () => {
    let release: (v: { items: string[]; nextCursor: null }) => void = () => undefined;
    let n = 0;
    const pager = new CursorPager<string>(() => {
      n++;
      return n === 1
        ? new Promise((r) => (release = r))
        : Promise.resolve({ items: ['nowy'], nextCursor: null });
    });
    const first = pager.reset();
    await pager.reset();
    release({ items: ['stary'], nextCursor: null });
    await first;
    expect(pager.items()).toEqual(['nowy']);
  });

  it('formats capped counts', () => {
    expect(formatCount({ count: 1000, capped: true }, 'pl')).toBe('1000+'); // pl nie grupuje 4 cyfr
    expect(formatCount({ count: 12345, capped: false }, 'pl').replace(/\s/g, ' ')).toBe('12 345');
    expect(formatCount({ count: 12, capped: false }, 'en')).toBe('12');
    expect(formatCount(null, 'pl')).toBe('');
  });
});

describe('list helpers', () => {
  it('card excerpt drops cloze syntax and leading Markdown', () => {
    expect(
      cardExcerpt({
        template: 'cloze',
        fields: { text: '# Fakt\nStolica: {{c1::Warszawa::miasto}}' },
      }),
    ).toBe('Fakt Stolica: Warszawa');
    expect(cardExcerpt({ template: 'basic', fields: { front: '- pytanie', back: 'x' } })).toBe(
      'pytanie',
    );
  });

  it('declared upload type falls back for empty or odd types', () => {
    expect(declaredType(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).toBe(
      'application/pdf',
    );
    expect(declaredType(new File(['x'], 'a.md'))).toBe('application/octet-stream');
    expect(declaredType(new File(['x'], 'a', { type: 'text/plain; charset=utf-8' }))).toBe(
      'application/octet-stream',
    );
  });
});
