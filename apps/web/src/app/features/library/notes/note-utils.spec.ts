import { formatTime, parseTime, wrapCloze } from './note-utils';

describe('note editor helpers', () => {
  it('wraps the selection in the next cloze number (or the same one)', () => {
    const t = 'Stolicą Polski jest Warszawa';
    const r = wrapCloze(t, 20, 28);
    expect(r.text).toBe('Stolicą Polski jest {{c1::Warszawa}}');
    expect(r.text.slice(r.selectionStart, r.selectionEnd)).toBe('Warszawa');
    const r2 = wrapCloze(r.text, 0, 7);
    expect(r2.text).toBe('{{c2::Stolicą}} Polski jest {{c1::Warszawa}}');
    expect(wrapCloze(r2.text, 16, 22, true).text).toBe(
      '{{c2::Stolicą}} {{c2::Polski}} jest {{c1::Warszawa}}',
    );
    expect(wrapCloze('abc', 1, 1).text).toBe('a{{c1::}}bc');
  });

  it('parses and formats time anchors', () => {
    expect(parseTime('75')).toBe(75);
    expect(parseTime('2:05')).toBe(125);
    expect(parseTime('1:02:03')).toBe(3723);
    for (const bad of ['', '1:75', 'a', '1::2', '-3']) expect(parseTime(bad), bad).toBeNull();
    expect(formatTime(125)).toBe('2:05');
    expect(formatTime(3723)).toBe('1:02:03');
  });
});
