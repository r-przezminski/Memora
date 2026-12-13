import { Component, computed, input, ViewEncapsulation } from '@angular/core';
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

export function renderMarkdown(text: string): string {
  return DOMPurify.sanitize(md.render(text), { USE_PROFILES: { html: true } });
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
    .markdown :is(th, td) {
      border: 1px solid var(--border);
      padding: 4px 8px;
    }
  `,
})
export class MarkdownView {
  readonly text = input('');
  protected readonly html = computed(() => renderMarkdown(this.text()));
}
