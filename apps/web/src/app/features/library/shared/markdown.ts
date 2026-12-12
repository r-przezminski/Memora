import { Component, computed, input } from '@angular/core';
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
  styles: `
    .markdown {
      overflow-wrap: anywhere;
    }
    .markdown :is(pre, code) {
      background: var(--mat-sys-surface-container-high);
      border-radius: 4px;
    }
    .markdown pre {
      padding: 8px;
      overflow: auto;
    }
    .markdown img {
      max-width: 100%;
    }
  `,
})
export class MarkdownView {
  readonly text = input('');
  protected readonly html = computed(() => renderMarkdown(this.text()));
}
