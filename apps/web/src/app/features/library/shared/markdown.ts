import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { uniqueSlugs } from '@memora/notes';
import DOMPurify from 'dompurify';
import MarkdownIt from 'markdown-it';

// Podgląd Markdown (D-43, D-61): markdown-it z wyłączonym HTML, wynik dodatkowo przez DOMPurify;
// linki otwierane w nowej karcie bez przekazywania referera i dostępu do okna.

const md = new MarkdownIt({ html: false, linkify: true, breaks: true });

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer nofollow');
  }
});

type Tokens = ReturnType<typeof md.parse>;

/** Nagłówki dokumentu ze slugami (kolejność z dokumentu; ten sam algorytm co kotwice, D-84). */
function headings(tokens: Tokens): { index: number; text: string; slug: string }[] {
  const found = tokens.flatMap((t, index) => {
    if (t.type !== 'heading_open') return [];
    const inline = tokens[index + 1]?.children ?? [];
    const text = inline
      .filter((c) => c.type === 'text' || c.type === 'code_inline')
      .map((c) => c.content)
      .join('');
    return [{ index, text }];
  });
  const slugs = uniqueSlugs(found.map((h) => h.text));
  return found.map((h, i) => ({ ...h, slug: slugs[i] ?? '' }));
}

/**
 * Markdown → bezpieczny HTML. Nagłówki dostają `data-heading-slug` (nie `id`: treść użytkownika nie
 * może nadpisać identyfikatorów strony ani globalnych zmiennych okna).
 */
export function renderMarkdown(text: string): string {
  const tokens = md.parse(text, {});
  for (const h of headings(tokens)) tokens[h.index]?.attrSet('data-heading-slug', h.slug);
  return DOMPurify.sanitize(md.renderer.render(tokens, md.options, {}), {
    USE_PROFILES: { html: true },
  });
}

/** Nagłówki dokumentu (tekst i slug) – podpowiedzi kotwic w edytorze notatki. */
export function documentHeadings(text: string): { text: string; slug: string }[] {
  return headings(md.parse(text, {})).map(({ text: t, slug }) => ({ text: t, slug }));
}

@Component({
  selector: 'app-markdown',
  template: '<div class="markdown" [innerHTML]="html()"></div>',
  // Treść z innerHTML nie dostaje atrybutów enkapsulacji, więc style są globalne (wszystkie
  // selektory zaczynają się od .markdown).
  encapsulation: ViewEncapsulation.None,
  styles: `
    .markdown {
      overflow-wrap: anywhere;
    }
    .markdown :is(pre, code) {
      background: var(--muted);
      border-radius: 4px;
    }
    .markdown pre {
      padding: 8px;
      overflow: auto;
    }
    .markdown img {
      max-width: 100%;
    }
    /* Typografia treści (preflight Tailwinda zeruje marginesy, listy i nagłówki). */
    .markdown :is(p, ul, ol, pre, blockquote, table) {
      margin: 0 0 0.75em;
    }
    .markdown > :last-child {
      margin-bottom: 0;
    }
    .markdown ul {
      list-style: disc;
      padding-inline-start: 1.5em;
    }
    .markdown ol {
      list-style: decimal;
      padding-inline-start: 1.5em;
    }
    .markdown :is(h1, h2, h3, h4) {
      margin: 0.75em 0 0.5em;
      font-weight: 600;
      line-height: 1.3;
    }
    .markdown h1 {
      font-size: 1.5em;
    }
    .markdown h2 {
      font-size: 1.25em;
    }
    .markdown h3 {
      font-size: 1.1em;
    }
    .markdown > :first-child {
      margin-top: 0;
    }
    .markdown blockquote {
      border-inline-start: 3px solid var(--border);
      padding-inline-start: 0.75em;
      color: var(--muted-foreground);
    }
    .markdown code {
      padding: 0.1em 0.3em;
      font-family: var(--font-mono);
      font-size: 0.9em;
    }
    .markdown pre code {
      padding: 0;
    }
    .markdown .anchor-target {
      background: color-mix(in oklch, var(--chart-4) 30%, transparent);
      border-radius: var(--radius-sm);
      outline: 4px solid color-mix(in oklch, var(--chart-4) 30%, transparent);
      scroll-margin-top: 12px;
    }
    .markdown :is(th, td) {
      border: 1px solid var(--border);
      padding: 4px 8px;
    }
  `,
})
export class MarkdownView {
  readonly text = input('');
  /** Slug nagłówka do pokazania (kotwica źródła): przewinięcie i podświetlenie po renderze. */
  readonly anchor = input<string | null>(null);
  private readonly sanitizer = inject(DomSanitizer);
  /**
   * Wynik DOMPurify oznaczony jako zaufany: drugi sanitizer (Angulara) wycinałby atrybuty
   * `data-heading-slug`, a nie dodaje ochrony ponad DOMPurify (test XSS w markdown.spec.ts).
   */
  protected readonly html = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(renderMarkdown(this.text())),
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterRenderEffect(() => {
      this.html();
      const slug = this.anchor();
      const root = this.host.nativeElement;
      root.querySelector('.anchor-target')?.classList.remove('anchor-target');
      if (!slug) return;
      const target = root.querySelector<HTMLElement>(`[data-heading-slug="${CSS.escape(slug)}"]`);
      if (!target) return;
      target.classList.add('anchor-target');
      target.scrollIntoView({ block: 'start' });
    });
  }
}
