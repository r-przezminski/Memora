import {
  columnChoices,
  formFrom,
  guessFormat,
  isFinal,
  isWorking,
  issuesOf,
  optionsFor,
  previewOf,
  progressOf,
  resultOf,
  type ImportJob,
} from './import-model';

const job = (over: Partial<ImportJob>): ImportJob => ({
  id: '01a27000-0000-7000-8000-000000000001',
  format: 'csv',
  status: 'preview_ready',
  fileId: null,
  options: {},
  report: null,
  error: null,
  createdAt: '2026-12-15T10:00:00.000Z',
  updatedAt: '2026-12-15T10:00:00.000Z',
  finishedAt: null,
  ...over,
});

describe('import model', () => {
  it('guesses the format from the extension', () => {
    expect(['a.csv', 'b.TSV', 'c.md', 'd.json', 'e.txt', 'f.pdf'].map(guessFormat)).toEqual([
      'csv',
      'tsv',
      'markdown',
      'native_json',
      'anki_text',
      null,
    ]);
  });

  it('classifies statuses', () => {
    expect(isWorking('parsing') && isWorking('importing') && !isWorking('preview_ready')).toBe(
      true,
    );
    expect(
      isFinal('done') && isFinal('failed') && isFinal('cancelled') && !isFinal('parsing'),
    ).toBe(true);
  });

  it('reads a text preview defensively (missing fields become empty values)', () => {
    const preview = previewOf(
      job({
        report: {
          stage: 'preview',
          encoding: 'utf-8',
          detected: {
            delimiter: ';',
            header: ['Pytanie', 'Odpowiedź', 'Tagi'],
            mapping: { front: 0, back: 1 },
          },
          totals: { notes: 12, errors: 1 },
          plan: { create: 10, update: 0, skip: 2, cards: 10, skipReasons: { duplicate: 2 } },
          newTags: 3,
          folderPaths: 0,
          errors: [{ row: 7, message: 'missing front' }],
          sample: [{ row: 2, template: 'basic', fields: { front: 'Q', back: 'A' }, tags: ['x'] }],
        },
      }),
    );
    expect(preview).toMatchObject({
      kind: 'text',
      notes: 12,
      errorCount: 1,
      plan: { create: 10, skip: 2, skipReasons: { duplicate: 2 } },
      header: ['Pytanie', 'Odpowiedź', 'Tagi'],
      mapping: { front: 0, back: 1 },
      errors: [{ row: 7, message: 'missing front' }],
    });
    expect(previewOf(job({ report: { stage: 'preview' } }))).toMatchObject({
      kind: 'text',
      notes: 0,
      errors: [],
      header: null,
    });
    expect(previewOf(job({ report: { stage: 'import' } }))).toBeNull();
    expect(previewOf(job({ report: null }))).toBeNull();
  });

  it('reads a native preview, progress, result and issues', () => {
    const native = previewOf(
      job({
        format: 'native_json',
        report: { stage: 'preview', counts: { notes: 5, cards: 7 }, existingIds: 1 },
      }),
    );
    expect(native).toMatchObject({
      kind: 'native',
      counts: { notes: 5, cards: 7 },
      existingIds: 1,
    });
    const importing = job({
      status: 'importing',
      report: { progress: { processed: 40, total: 100 } },
    });
    expect(progressOf(importing)).toEqual({ processed: 40, total: 100 });
    expect(progressOf(job({ report: { progress: { processed: 5 } } }))).toBeNull();
    expect(resultOf(job({ report: { result: { create: 3, cards: 4, note: 'x' } } }))).toEqual({
      create: 3,
      cards: 4,
    });
    expect(issuesOf(job({ report: { issues: [{ path: 'notes.0', message: 'bad' }] } }))).toEqual([
      'notes.0: bad',
    ]);
  });

  it('offers header columns or numbered columns for the mapping', () => {
    const withHeader = previewOf(
      job({ report: { stage: 'preview', detected: { header: ['Q', ''], mapping: {} } } }),
    );
    expect(columnChoices(withHeader)).toEqual([
      { value: 0, label: '1: Q' },
      { value: 1, label: '2: —' },
    ]);
    const noHeader = previewOf(
      job({
        report: { stage: 'preview', detected: { header: null, mapping: { front: 0, tags: 5 } } },
      }),
    );
    expect(columnChoices(noHeader).map((c) => c.value)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('round-trips options: only keys the format accepts, unmapped columns omitted', () => {
    const csv = job({
      options: {
        delimiter: ';',
        hasHeader: false,
        template: 'cloze',
        columns: { text: 0, tags: 2 },
        duplicatePolicy: 'update',
      },
    });
    const form = formFrom(csv);
    expect(form).toMatchObject({
      delimiter: ';',
      hasHeader: false,
      template: 'cloze',
      duplicatePolicy: 'update',
    });
    expect(form.columns).toMatchObject({ text: 0, tags: 2, front: null });
    expect(optionsFor('csv', form)).toEqual({
      duplicatePolicy: 'update',
      folderId: null,
      encoding: 'auto',
      delimiter: ';',
      hasHeader: false,
      template: 'cloze',
      columns: { text: 0, tags: 2 },
    });
    expect(optionsFor('markdown', form)).toEqual({
      duplicatePolicy: 'update',
      folderId: null,
      encoding: 'auto',
    });
    expect(optionsFor('native_json', { ...form, restoreSettings: false })).toEqual({
      restoreSettings: false,
    });
    expect(formFrom(job({ format: 'tsv' })).delimiter).toBe('\t');
  });
});
