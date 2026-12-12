import { describe, expect, it } from 'vitest';
import { cardOrdinals, cardSides, dedupeKey, parseCloze, validateNoteFields } from './notes.js';

describe('parseCloze', () => {
  it('parses answers and hints, keeps order', () => {
    expect(parseCloze('A {{c1::żółć}} i {{c2::wątroba::narząd}} oraz {{c1::kwasy}}')).toEqual([
      { n: 1, answer: 'żółć' },
      { n: 2, answer: 'wątroba', hint: 'narząd' },
      { n: 1, answer: 'kwasy' },
    ]);
  });

  it('handles multi-line answers and ignores malformed markup', () => {
    expect(parseCloze('{{c3::linia 1\nlinia 2}}')).toEqual([{ n: 3, answer: 'linia 1\nlinia 2' }]);
    expect(parseCloze('{{c1:brak drugiego dwukropka}} {c1::pojedyncze} {{x1::nie}}')).toEqual([]);
  });
});

describe('validateNoteFields', () => {
  it('basic / basic_reverse need a non-empty front and a back (may be empty)', () => {
    expect(validateNoteFields('basic', { front: 'Q', back: '' })).toEqual([]);
    expect(validateNoteFields('basic_reverse', { front: ' ', back: 'A' })).toEqual([
      { path: 'fields.front', message: 'must not be empty' },
    ]);
    expect(validateNoteFields('basic', { front: 'Q' })).toEqual([
      { path: 'fields.back', message: 'required' },
    ]);
    expect(validateNoteFields('basic', { front: 'Q', back: 'A', text: 'x' })).toEqual([
      { path: 'fields.text', message: 'unknown field for template basic' },
    ]);
    expect(validateNoteFields('basic', ['Q'])).toEqual([
      { path: 'fields', message: 'must be an object' },
    ]);
  });

  it('cloze needs at least one valid cloze', () => {
    expect(validateNoteFields('cloze', { text: '{{c1::a}}', extra: 'e' })).toEqual([]);
    expect(validateNoteFields('cloze', { text: 'no clozes' })[0]?.message).toContain(
      'at least one cloze',
    );
    expect(validateNoteFields('cloze', { text: '{{c0::a}}' })[0]?.message).toContain(
      'between 1 and 999',
    );
    expect(validateNoteFields('cloze', { text: '{{c1000::a}}' })[0]?.message).toContain(
      'between 1 and 999',
    );
    expect(validateNoteFields('cloze', { text: '{{c2:: }}' })[0]?.message).toContain(
      'empty answer',
    );
  });

  it('rejects too long fields', () => {
    expect(validateNoteFields('basic', { front: 'x'.repeat(100_001), back: '' })[0]?.path).toBe(
      'fields.front',
    );
  });
});

describe('cardOrdinals', () => {
  it('per template', () => {
    expect(cardOrdinals('basic', { front: 'Q', back: 'A' })).toEqual([0]);
    expect(cardOrdinals('basic_reverse', { front: 'Q', back: 'A' })).toEqual([0, 1]);
    expect(cardOrdinals('cloze', { text: '{{c3::a}} {{c1::b}} {{c3::c}} {{c10::d}}' })).toEqual([
      0, 2, 9,
    ]);
  });
});

describe('cardSides', () => {
  it('basic_reverse swaps sides for ord 1', () => {
    expect(cardSides('basic_reverse', { front: 'Q', back: 'A' }, 1)).toEqual({
      front: 'A',
      back: 'Q',
    });
  });

  it('cloze hides only the current cloze (hint if given), back shows all answers + extra', () => {
    const fields = { text: 'Kolor {{c1::żółci}} to {{c2::zielony::kolor}}.', extra: 'Wątroba' };
    expect(cardSides('cloze', fields, 0)).toEqual({
      front: 'Kolor […] to zielony.',
      back: 'Kolor żółci to zielony.\n\nWątroba',
    });
    expect(cardSides('cloze', fields, 1).front).toBe('Kolor żółci to [kolor].');
  });
});

describe('dedupeKey', () => {
  it('ignores case, diacritics (also ł) and whitespace; depends on template and primary field only', () => {
    const a = dedupeKey('basic', { front: '  Żółć   i WĄTROBA ', back: 'x' });
    expect(a).toBe('basic:zolc i watroba');
    expect(dedupeKey('basic', { front: 'zolc i watroba', back: 'inna odpowiedź' })).toBe(a);
    expect(dedupeKey('basic_reverse', { front: 'zolc i watroba', back: '' })).not.toBe(a);
    expect(dedupeKey('cloze', { text: 'Kolor {{c1::ŁĄKI}}' })).toBe('cloze:kolor {{c1::laki}}');
    expect(dedupeKey('basic', { front: 'x'.repeat(400), back: '' })).toHaveLength(255);
  });

  it('cardSides can mark the answer of the current cloze on the back', () => {
    const fields = { text: 'Stolica {{c1::Polski}} to {{c2::Warszawa::miasto}}', extra: 'Notatka' };
    expect(cardSides('cloze', fields, 1, { markAnswer: true })).toEqual({
      front: 'Stolica Polski to [miasto]',
      back: 'Stolica Polski to **Warszawa**\n\nNotatka',
    });
    expect(cardSides('cloze', fields, 0, { markAnswer: true }).back).toBe(
      'Stolica **Polski** to Warszawa\n\nNotatka',
    );
    expect(cardSides('cloze', fields, 0).back).toBe('Stolica Polski to Warszawa\n\nNotatka');
    expect(cardSides('basic', { front: 'a', back: 'b' }, 0, { markAnswer: true })).toEqual({
      front: 'a',
      back: 'b',
    });
  });
});
