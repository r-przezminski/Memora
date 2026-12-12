import { describe, expect, it } from 'vitest';
import { isUtf8Text, sniffFile, SNIFF_HEAD_BYTES } from '../../src/files/sniff.js';
import { docx, pdf, PNG_1PX, zip } from '../support/fixtures.js';

const sniff = (bytes: Uint8Array, name = 'file.bin') =>
  sniffFile(
    bytes.subarray(0, SNIFF_HEAD_BYTES),
    bytes.length,
    async (s, e) => bytes.subarray(s, e + 1),
    name,
  );

describe('sniffFile', () => {
  it('recognizes allowed binary types by content, not by name', async () => {
    expect(await sniff(pdf(['Hello']), 'x.txt')).toBe('application/pdf');
    expect(await sniff(PNG_1PX, 'x.pdf')).toBe('image/png');
    expect(await sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]))).toBe('image/jpeg');
    expect(await sniff(Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1'))).toBe('image/gif');
    expect(await sniff(Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1'))).toBe('image/webp');
    expect(await sniff(docx(['Akapit']), 'x.pdf')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
  });

  it('rejects other ZIPs, macro documents and executables', async () => {
    expect(await sniff(zip({ 'a.txt': 'x' }))).toBeNull();
    expect(await sniff(docx(['x'], { 'word/vbaProject.bin': 'macro' }))).toBeNull();
    expect(
      await sniff(Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(100)])),
    ).toBeNull(); // bez katalogu centralnego
    expect(await sniff(Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'latin1'), 'x.pdf')).toBeNull();
    expect(await sniff(Buffer.from('\x7fELF\x02\x01\x01\x00', 'latin1'), 'x.txt')).toBeNull();
    expect(await sniff(Buffer.alloc(0), 'x.txt')).toBeNull();
  });

  it('accepts UTF-8 text (markdown by extension) and rejects binary or invalid UTF-8', async () => {
    expect(await sniff(Buffer.from('# Tytuł\nzażółć'), 'notatki.md')).toBe('text/markdown');
    expect(await sniff(Buffer.from('\ufeffzwykły tekst'), 'a.TXT')).toBe('text/plain');
    expect(await sniff(Buffer.from('tekst\0binarny'), 'a.txt')).toBeNull();
    expect(await sniff(Buffer.from([0x61, 0xff, 0xfe, 0x62]), 'a.txt')).toBeNull(); // nie UTF-8
    expect(await sniff(Buffer.from('za\xbf\xf3\xb3\xe6', 'latin1'), 'a.txt')).toBeNull(); // cp1250
  });

  it('tolerates a multibyte character cut at the end of the sample', () => {
    const text = Buffer.from('ż'.repeat(10)); // 20 bajtów
    expect(isUtf8Text(text.subarray(0, 19), false)).toBe(true);
    expect(isUtf8Text(text.subarray(0, 19), true)).toBe(false);
    const long = Buffer.from(`${'a'.repeat(SNIFF_HEAD_BYTES - 1)}ż tail`);
    return expect(sniff(long, 'a.txt')).resolves.toBe('text/plain');
  });
});
