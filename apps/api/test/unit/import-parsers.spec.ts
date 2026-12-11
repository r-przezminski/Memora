import { describe, expect, it } from 'vitest';
import {
  CsvLimitError,
  DEFAULT_CSV_LIMITS,
  detectDelimiter,
  formatRow,
  neutralizeFormula,
  parseDelimited,
} from '../../src/import-export/csv.js';
import {
  NATIVE_FORMAT_VERSION,
  parseNative,
  type NativeExport,
} from '../../src/import-export/native-format.js';
import { parseAnki } from '../../src/import-export/parse-anki.js';
import { parseMarkdown } from '../../src/import-export/parse-markdown.js';
import {
  MappingError,
  parseTabular,
  tabularOptionsSchema,
} from '../../src/import-export/parse-tabular.js';
import { decode, htmlToText } from '../../src/import-export/text.js';

const limits = DEFAULT_CSV_LIMITS;
const enc = (s: string) => new TextEncoder().encode(s);

describe('decode', () => {
  it('UTF-8 with and without BOM; CRLF normalized; NFC', () => {
    expect(decode(new Uint8Array([0xef, 0xbb, 0xbf, ...enc('a;b\r\nż')]))).toEqual({
      text: 'a;b\nż',
      encoding: 'utf-8',
      hadBom: true,
    });
    // "ż" w postaci rozłożonej (z + kropka) → NFC
    expect(decode(enc('ż')).text).toBe('ż');
  });

  it('UTF-16 LE/BE with BOM', () => {
    const le = new Uint8Array([0xff, 0xfe, ...Buffer.from('Żółć', 'utf16le')]);
    expect(decode(le)).toMatchObject({ text: 'Żółć', encoding: 'utf-16le' });
    const be = Buffer.from('Żółć', 'utf16le').swap16();
    expect(decode(new Uint8Array([0xfe, 0xff, ...be]))).toMatchObject({
      text: 'Żółć',
      encoding: 'utf-16be',
    });
  });

  it('auto-detects windows-1250 when bytes are not valid UTF-8; explicit encoding is honoured', () => {
    const cp1250 = new Uint8Array([0xaf, 0xf3, 0xb3, 0xe6]); // "Żółć" w windows-1250
    expect(decode(cp1250)).toMatchObject({ text: 'Żółć', encoding: 'windows-1250' });
    // 0xB6: windows-1250 = "¶", ISO-8859-2 = "ś" → jawne kodowanie zmienia wynik
    expect(decode(new Uint8Array([0xb6, 0x80]), 'iso-8859-2').text.startsWith('ś')).toBe(true);
    expect(decode(new Uint8Array([0xb6, 0x80])).text.startsWith('¶')).toBe(true);
  });
});

describe('htmlToText (Anki fields)', () => {
  it('keeps structure, bold/italic as Markdown, drops tags, scripts and sound refs, decodes entities', () => {
    expect(
      htmlToText(
        'A<br>B<div>C</div><b>mocne</b> <i>kursywa</i>&nbsp;&amp;&#322;&#x17C;[sound:a.mp3]<script>x()</script><img src="a.png">',
      ),
    ).toBe('A\nBC\n**mocne** *kursywa* &łż');
  });
});

describe('CSV reader (RFC 4180)', () => {
  it('quotes, escaped quotes, delimiters and newlines inside quoted fields; line numbers', () => {
    const text = 'front,back\n"a, b","say ""hi"""\n"multi\nline",x\n\nlast,y';
    expect(parseDelimited(text, ',')).toEqual([
      { line: 1, cells: ['front', 'back'] },
      { line: 2, cells: ['a, b', 'say "hi"'] },
      { line: 3, cells: ['multi\nline', 'x'] },
      { line: 6, cells: ['last', 'y'] },
    ]);
  });

  it('detects the delimiter (Polish Excel uses ";")', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\n1\t2')).toBe('\t');
    expect(detectDelimiter('a,b\n1,2')).toBe(',');
  });

  it('enforces limits and rejects unterminated quotes', () => {
    expect(() => parseDelimited('a\nb\nc', ',', { ...limits, maxRows: 2 })).toThrow(CsvLimitError);
    expect(() => parseDelimited('a,b,c', ',', { ...limits, maxColumns: 2 })).toThrow(/columns/);
    expect(() =>
      parseDelimited(`"${'x'.repeat(20)}"`, ',', { ...limits, maxFieldLength: 10 }),
    ).toThrow(/longer/);
    expect(() => parseDelimited('"open', ',')).toThrow(/unterminated/);
  });
});

describe('CSV writer (injection protection)', () => {
  it('neutralizes formulas and quotes when needed', () => {
    for (const v of ['=SUM(A1)', '+1', '-2', '@cmd', '\tx'])
      expect(neutralizeFormula(v)).toBe(`'${v}`);
    expect(neutralizeFormula('zwykły tekst')).toBe('zwykły tekst');
    expect(formatRow(['=1+1', 'a,b', 'say "hi"', 'x\ny'], ',')).toBe(
      `'=1+1,"a,b","say ""hi""","x\ny"\n`,
    );
    expect(parseDelimited(formatRow(['a,b', 'say "hi"'], ','), ',')[0]?.cells).toEqual([
      'a,b',
      'say "hi"',
    ]);
  });
});

describe('parseTabular', () => {
  const opts = (o: object) => tabularOptionsSchema.parse(o);

  it('guesses columns from a Polish header; tags and folder paths; row errors with line numbers', () => {
    const text =
      'Pytanie;Odpowiedź;Tagi;Talia\nStolica Polski?;Warszawa;geo #mapa;Geografia::Europa\n;bez przodu;;\nQ2;A2;;';
    const out = parseTabular(text, opts({}), limits);
    expect(out.delimiter).toBe(';');
    expect(out.mapping).toEqual({ front: 0, back: 1, tags: 2, folder: 3 });
    expect(out.notes[0]).toMatchObject({
      row: 2,
      template: 'basic',
      fields: { front: 'Stolica Polski?', back: 'Warszawa' },
      tags: ['geo', 'mapa'],
      folderPath: ['Geografia', 'Europa'],
    });
    expect(out.errors).toEqual([{ row: 3, message: 'fields.front: must not be empty' }]);
    expect(out.notes).toHaveLength(2);
  });

  it('explicit mapping by name or index; cloze template; header-less files', () => {
    const cloze = parseTabular(
      'id,txt\nx1,Kolor {{c1::żółci}}',
      opts({ template: 'cloze', columns: { text: 'txt', externalId: 0 } }),
      limits,
    );
    expect(cloze.notes[0]).toMatchObject({
      template: 'cloze',
      fields: { text: 'Kolor {{c1::żółci}}' },
      externalId: 'x1',
    });
    const noHeader = parseTabular('Q\tA\nQ2\tA2', opts({ hasHeader: false }), limits);
    expect(noHeader.notes.map((n) => n.fields)).toEqual([
      { front: 'Q', back: 'A' },
      { front: 'Q2', back: 'A2' },
    ]);
    expect(() => parseTabular('a,b\n1,2', opts({ columns: { front: 'nope' } }), limits)).toThrow(
      MappingError,
    );
  });

  it('strips control characters and rejects invalid cloze rows', () => {
    const out = parseTabular(
      'text\n"bez luk"\n"ok {{c1::x}}\u0007"',
      opts({ template: 'cloze' }),
      limits,
    );
    expect(out.errors[0]?.row).toBe(2);
    expect(out.notes[0]?.fields).toEqual({ text: 'ok {{c1::x}}' });
  });
});

describe('parseAnki', () => {
  it('reads headers, HTML, notetypes, decks, tags and guids', () => {
    const text = [
      '#separator:tab',
      '#html:true',
      '#guid column:1',
      '#notetype column:2',
      '#deck column:3',
      '#tags column:6',
      'g1\tBasic\tBio::Komórka\tCo to <b>ATP</b>?\tNośnik&nbsp;energii\tbio egzamin',
      'g2\tBasic (and reversed card)\tBio\tA\tB\t',
      'g3\tCloze\tBio\tKolor {{c1::żółci}}<br>extra?\tDodatkowe\t',
    ].join('\n');
    const out = parseAnki(text, limits);
    expect(out.errors).toEqual([]);
    expect(out.notes[0]).toMatchObject({
      row: 7,
      template: 'basic',
      fields: { front: 'Co to **ATP**?', back: 'Nośnik energii' },
      folderPath: ['Bio', 'Komórka'],
      tags: ['bio', 'egzamin'],
      externalId: 'anki:g1',
    });
    expect(out.notes[1]?.template).toBe('basic_reverse');
    expect(out.notes[2]).toMatchObject({
      template: 'cloze',
      fields: { text: 'Kolor {{c1::żółci}}\nextra?', extra: 'Dodatkowe' },
    });
  });

  it('rejects unsupported separators', () => {
    expect(() => parseAnki('#separator:space\na b', limits)).toThrow(MappingError);
  });
});

describe('parseMarkdown (Obsidian SR syntax)', () => {
  it('single-line, multi-line, reverse and cloze notes; tags; headings and prose skipped; code is not a card', () => {
    const md = [
      '# Biologia',
      '',
      'Zwykły akapit bez fiszek.',
      '',
      'Stolica Polski :: Warszawa #geo',
      'Mitochondrium ::: centrum energetyczne komórki',
      '',
      'Co to ATP?',
      'Pytanie w dwóch liniach',
      '?',
      'Adenozynotrifosforan',
      '#bio',
      '',
      'Kolor {{c1::żółci}} to {{c2::zielony}} #kolory',
      '',
      '```cpp',
      'std::vector<int> v :: nie fiszka',
      '',
      '```',
    ].join('\n');
    const out = parseMarkdown(md, 1000);
    expect(out.errors).toEqual([]);
    expect(out.notes.map((n) => [n.row, n.template, n.fields, n.tags])).toEqual([
      [5, 'basic', { front: 'Stolica Polski', back: 'Warszawa' }, ['geo']],
      [6, 'basic_reverse', { front: 'Mitochondrium', back: 'centrum energetyczne komórki' }, []],
      [
        8,
        'basic',
        { front: 'Co to ATP?\nPytanie w dwóch liniach', back: 'Adenozynotrifosforan' },
        ['bio'],
      ],
      [14, 'cloze', { text: 'Kolor {{c1::żółci}} to {{c2::zielony}}' }, ['kolory']],
    ]);
    expect(out.skipped).toBe(3); // nagłówek, akapit prozy, blok kodu
  });

  it('enforces the note limit', () => {
    expect(() => parseMarkdown('a :: b\nc :: d\ne :: f', 2)).toThrow(CsvLimitError);
  });
});

describe('parseNative', () => {
  const minimal = (): NativeExport => ({
    formatVersion: NATIVE_FORMAT_VERSION,
    app: 'memora',
    exportedAt: '2026-12-12T10:00:00.123456Z',
    settings: {
      timezone: 'Europe/Warsaw',
      dayStartHour: 4,
      newPerDay: 20,
      reviewsPerDay: 200,
      desiredRetention: 0.9,
      fsrsParams: null,
      preferences: {},
    },
    folders: [
      {
        id: '0190f5f6-0000-7000-8000-000000000001',
        parentId: null,
        name: 'Bio',
        position: 0,
        createdAt: '2026-12-12T10:00:00.123456Z',
        updatedAt: '2026-12-12T10:00:00.123456Z',
      },
    ],
    tags: [],
    resources: [],
    notes: [
      {
        id: '0190f5f6-0000-7000-8000-000000000002',
        template: 'basic',
        fields: { front: 'Q', back: 'A' },
        folderId: '0190f5f6-0000-7000-8000-000000000001',
        tagIds: [],
        sourceResourceId: null,
        sourceAnchor: null,
        sourceReveal: 'after_answer',
        externalId: null,
        dedupeKey: null,
        cards: [],
        createdAt: '2026-12-12T10:00:00Z',
        updatedAt: '2026-12-12T10:00:00Z',
      },
    ],
    reviewLogs: [],
    savedFilters: [],
  });

  it('accepts a valid export', () => {
    expect(parseNative(JSON.stringify(minimal()), 10)).toMatchObject({ ok: true });
  });

  it('rejects invalid JSON, unknown keys (also __proto__), broken references and limits', () => {
    expect(parseNative('{', 10)).toMatchObject({ ok: false });
    const proto = JSON.stringify(minimal()).replace(
      '"app":"memora"',
      '"app":"memora","__proto__":{"x":1}',
    );
    expect(parseNative(proto, 10)).toMatchObject({ ok: false });

    const broken = minimal();
    const [first] = broken.notes;
    if (!first) throw new Error('fixture');
    broken.notes[0] = {
      ...first,
      folderId: '0190f5f6-0000-7000-8000-000000000099',
      tagIds: ['0190f5f6-0000-7000-8000-000000000098'],
    };
    const res = parseNative(JSON.stringify(broken), 10);
    expect(res.ok).toBe(false);
    if (!res.ok)
      expect(res.issues.map((i) => i.path)).toEqual(['notes.0.folderId', 'notes.0.tagIds.0']);

    expect(parseNative(JSON.stringify(minimal()), 0)).toMatchObject({ ok: false });
  });
});

describe('parseTabular: round-trip helpers', () => {
  const opts = (o: object) => tabularOptionsSchema.parse(o);

  it('per-row template column and removal of the formula-protection prefix', () => {
    const csv =
      'template,front,back,text,extra,tags,folder,external_id\n' +
      "basic,'=1+1,'-minus,,,a b,X::Y,memora:1\n" +
      'basic_reverse,Q,A,,,,,memora:2\n' +
      'cloze,,,Kolor {{c1::żółci}},Wątroba,,,memora:3\n' +
      'weird,Q,A,,,,,\n';
    const out = parseTabular(csv, opts({}), DEFAULT_CSV_LIMITS);
    expect(out.notes.map((n) => [n.template, n.fields, n.externalId])).toEqual([
      ['basic', { front: '=1+1', back: '-minus' }, 'memora:1'],
      ['basic_reverse', { front: 'Q', back: 'A' }, 'memora:2'],
      ['cloze', { text: 'Kolor {{c1::żółci}}', extra: 'Wątroba' }, 'memora:3'],
    ]);
    expect(out.errors).toEqual([{ row: 5, message: 'unknown template "weird"' }]);
  });
});
