import { TestBed } from '@angular/core/testing';
import { documentHeadings, MarkdownView, renderMarkdown } from './markdown';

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
    expect(renderMarkdown('# Tytuł\n\n**pogrubienie**')).toContain(
      '<h1 data-heading-slug="tytuł">Tytuł</h1>',
    );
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

describe('heading anchors', () => {
  it('gives every heading the anchor slug, numbering repeats, and lists them for the editor', () => {
    const md = '# Cykl `Krebsa`\n\nWstęp\n=====\n\n## Wstęp\n\n```\n# kod\n```';
    const root = document.createElement('div');
    root.innerHTML = renderMarkdown(md);
    expect(
      [...root.querySelectorAll('[data-heading-slug]')].map((h) =>
        h.getAttribute('data-heading-slug'),
      ),
    ).toEqual(['cykl-krebsa', 'wstęp', 'wstęp-2']);
    expect(documentHeadings(md)).toEqual([
      { text: 'Cykl Krebsa', slug: 'cykl-krebsa' },
      { text: 'Wstęp', slug: 'wstęp' },
      { text: 'Wstęp', slug: 'wstęp-2' },
    ]);
  });

  it('a heading cannot smuggle markup through its slug', () => {
    const root = document.createElement('div');
    root.innerHTML = renderMarkdown('# "><img src=x onerror=alert(1)>');
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('h1')?.getAttribute('data-heading-slug')).toBe(
      'img-srcx-onerroralert1',
    );
  });
});

describe('MarkdownView', () => {
  it('keeps heading slugs but no scripts or handlers in the rendered DOM', async () => {
    const fixture = TestBed.createComponent(MarkdownView);
    fixture.componentRef.setInput(
      'text',
      '# Cykl Krebsa\n\n<img src=x onerror=alert(1)> [x](javascript:alert(1)) <svg onload=alert(1)>',
    );
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('h1')?.getAttribute('data-heading-slug')).toBe('cykl-krebsa');
    expect(dangerous(root.innerHTML)).toEqual([]);
    expect(root.querySelector('svg')).toBeNull();
  });

  it('highlights the anchored heading', async () => {
    const fixture = TestBed.createComponent(MarkdownView);
    fixture.componentRef.setInput('text', '# Wstęp\n\n## Cykl Krebsa\n\ntekst');
    fixture.componentRef.setInput('anchor', 'cykl-krebsa');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.anchor-target')?.textContent).toBe('Cykl Krebsa');
  });
});
