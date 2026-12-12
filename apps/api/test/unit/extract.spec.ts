import { describe, expect, it } from 'vitest';
import { ExtractionError, runExtraction, type ExtractLimits } from '../../src/files/extract.js';
import { docx, pdf } from '../support/fixtures.js';

// Ekstrakcja w osobnym wątku: treść, obcinanie i odporność na złośliwe/uszkodzone pliki.
// (Nie dotyka bazy, ale uruchamia prawdziwe parsery w prawdziwych wątkach – bez mocków.)

const LIMITS: ExtractLimits = { timeoutMs: 20_000, maxMemoryMb: 256, maxChars: 1_000_000 };
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const failure = async (p: Promise<unknown>): Promise<string> => {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ExtractionError);
  return (err as ExtractionError).reason;
};

describe('runExtraction', () => {
  it('extracts PDF text page by page', async () => {
    const out = await runExtraction(
      pdf(['Pierwsza strona', 'Druga (strona) z nawiasami']),
      'application/pdf',
      LIMITS,
    );
    expect(out.pages).toBe(2);
    expect(out.text.split('\f').map((p) => p.trim())).toEqual([
      'Pierwsza strona',
      'Druga (strona) z nawiasami',
    ]);
    expect(out.truncated).toBe(false);
  });

  it('extracts DOCX paragraphs and UTF-8 text, strips BOM and NUL', async () => {
    const d = await runExtraction(docx(['Zażółć gęślą jaźń', 'Drugi akapit']), DOCX, LIMITS);
    expect(d.text).toContain('Zażółć gęślą jaźń');
    expect(d.text).toContain('Drugi akapit');
    const t = await runExtraction(Buffer.from('\ufeff# Nagłówek\0 tekst'), 'text/markdown', LIMITS);
    expect(t.text).toBe('# Nagłówek tekst');
  });

  it('truncates long text and flags it', async () => {
    const out = await runExtraction(Buffer.from('x'.repeat(5000)), 'text/plain', {
      ...LIMITS,
      maxChars: 1000,
    });
    expect(out).toMatchObject({ truncated: true });
    expect(out.text).toHaveLength(1000);
  });

  it('corrupted and fake files fail cleanly', async () => {
    const good = pdf(['Tresc']);
    expect(await failure(runExtraction(good.subarray(0, 40), 'application/pdf', LIMITS))).toBe(
      'unreadable',
    );
    expect(
      await failure(
        runExtraction(Buffer.from('%PDF-1.7\n' + 'śmieci '.repeat(500)), 'application/pdf', LIMITS),
      ),
    ).toBe('unreadable');
    expect(
      await failure(runExtraction(Buffer.from('PK\x03\x04 nie zip', 'latin1'), DOCX, LIMITS)),
    ).toBe('unreadable');
    // po błędach kolejna ekstrakcja działa normalnie
    expect((await runExtraction(good, 'application/pdf', LIMITS)).text).toBe('Tresc');
  });

  it('a slow extraction is killed by the timeout', async () => {
    const big = pdf(Array.from({ length: 300 }, (_, i) => `Strona ${i}`));
    expect(await failure(runExtraction(big, 'application/pdf', { ...LIMITS, timeoutMs: 50 }))).toBe(
      'timeout',
    );
  });

  it('memory exhaustion kills only the extraction thread', async () => {
    // DOCX z ogromnym akapitem: mammoth buduje drzewo dokumentu w pamięci.
    const huge = docx(
      Array.from({ length: 20_000 }, (_, i) => `akapit ${i} ${'słowo '.repeat(200)}`),
    );
    expect(
      await failure(runExtraction(huge, DOCX, { ...LIMITS, maxMemoryMb: 16, timeoutMs: 60_000 })),
    ).toBe('memory');
    expect((await runExtraction(docx(['nadal działa']), DOCX, LIMITS)).text).toContain(
      'nadal działa',
    );
  }, 90_000);
});
