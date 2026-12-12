import { describe, expect, it } from 'vitest';
import { parseLinkMetadata } from '../../src/links/html-meta.js';

describe('parseLinkMetadata', () => {
  it('prefers Open Graph, falls back to <title> and meta description', () => {
    const html = `<html><head>
      <title>Zwykły tytuł</title>
      <meta property="og:title" content="Tytuł &amp; podtytuł">
      <meta name='description' content='Opis &#x17C;ółwia &quot;cytat&quot;'>
      <meta property="og:site_name" content="Wiki">
      <meta property="og:image" content="/img/a.png?x=1&amp;y=2">
    </head><body><title>nie ten</title></body></html>`;
    expect(parseLinkMetadata(html, 'https://example.com/wiki/Kot')).toEqual({
      title: 'Tytuł & podtytuł',
      description: 'Opis żółwia "cytat"',
      siteName: 'Wiki',
      image: 'https://example.com/img/a.png?x=1&y=2',
    });
    expect(parseLinkMetadata('<title>\n  Tylko   tytuł\n</title>', 'https://e.com/').title).toBe(
      'Tylko tytuł',
    );
  });

  it('finds the title after very large inline scripts and ignores tags inside scripts', () => {
    const script = `<script>var x = "${'a'.repeat(900_000)}"; document.write('<meta property="og:title" content="FAKE">');</script>`;
    const html = `<html><head>${script}<style>.x{content:"<title>FAKE</title>"}</style><title>Prawdziwy tytuł</title></head></html>`;
    expect(parseLinkMetadata(html, 'https://e.com/').title).toBe('Prawdziwy tytuł');
    expect(
      parseLinkMetadata('<head><script>unclosed <title>X</title>', 'https://e.com/').title,
    ).toBeNull();
  });

  it('returns plain, bounded text and rejects non-http images', () => {
    const html = `<head><title><script>alert(1)</script>Tytuł\u0000\u202e</title>
      <meta property="og:description" content="${'x'.repeat(5000)}">
      <meta property="og:image" content="javascript:alert(1)"></head>`;
    const m = parseLinkMetadata(html, 'https://e.com/');
    expect(m.title).toBe('Tytuł'); // zawartość <script> usuwana w całości
    expect(m.description).toHaveLength(2000);
    expect(m.image).toBeNull();
    expect(
      parseLinkMetadata(
        '<meta property="og:image" content="data:image/png;base64,AAAA">',
        'https://e.com/',
      ).image,
    ).toBeNull();
    expect(parseLinkMetadata('', 'https://e.com/')).toEqual({
      title: null,
      description: null,
      siteName: null,
      image: null,
    });
    expect(
      parseLinkMetadata('<title>&#0;&#xD800;&#99999999;ok</title>', 'https://e.com/').title,
    ).toBe('ok');
  });
});
