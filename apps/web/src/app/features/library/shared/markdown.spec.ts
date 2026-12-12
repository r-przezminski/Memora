import { renderMarkdown } from './markdown';

/** Sprawdzenie wyniku na drzewie DOM (nie na tekście: zescapowany HTML jest dozwolony jako tekst). */
function dangerous(html: string): string[] {
  const root = document.createElement('div');
  root.innerHTML = html;
  const found: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    if (['SCRIPT', 'IMG', 'IFRAME', 'STYLE', 'OBJECT'].includes(el.tagName)) found.push(el.tagName);
    for (const attr of el.attributes) {
      if (attr.name.startsWith('on')) found.push(`${el.tagName}@${attr.name}`);
      if (/^\s*javascript:/i.test(attr.value)) found.push(`${el.tagName}@${attr.name}=javascript`);
    }
  }
  return found;
}

describe('renderMarkdown', () => {
  it('renders Markdown and never passes raw HTML or scripts through', () => {
    expect(renderMarkdown('# Tytuł\n\n**pogrubienie**')).toContain('<h1>Tytuł</h1>');
    const evil = renderMarkdown(
      '<img src=x onerror=alert(1)> <script>alert(1)</script> [x](javascript:alert(1)) <a href="javascript:alert(1)">y</a>',
    );
    expect(dangerous(evil)).toEqual([]);
    expect(evil).toContain('&lt;script&gt;'); // HTML użytkownika zostaje widocznym tekstem
    const link = renderMarkdown('[a](https://example.com)');
    expect(link).toContain('href="https://example.com"');
    expect(link).toContain('rel="noopener noreferrer nofollow"');
  });
});
