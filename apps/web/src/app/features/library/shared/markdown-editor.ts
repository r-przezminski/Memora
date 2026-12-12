import {
  Component,
  ElementRef,
  inject,
  input,
  model,
  viewChild,
  type AfterViewInit,
  type OnDestroy,
} from '@angular/core';
import type { EditorView } from '@codemirror/view';

// Edytor Markdown (D-75): CodeMirror 6 ładowany leniwie (osobny chunk) przy pierwszym użyciu.
// Kolory z tokenów Material (jasny/ciemny motyw bez osobnej konfiguracji).

@Component({
  selector: 'app-markdown-editor',
  template: '<div #host class="host" [attr.aria-label]="label()"></div>',
  styles: `
    .host {
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 4px;
      min-height: 320px;
    }
  `,
})
export class MarkdownEditor implements AfterViewInit, OnDestroy {
  readonly value = model('');
  readonly label = input('');
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private view?: EditorView;
  private readonly el = inject(ElementRef);

  async ngAfterViewInit(): Promise<void> {
    const [{ basicSetup }, { EditorView: View }, { markdown }] = await Promise.all([
      import('codemirror'),
      import('@codemirror/view'),
      import('@codemirror/lang-markdown'),
    ]);
    if (!this.el.nativeElement.isConnected) return;
    const theme = View.theme({
      '&': {
        color: 'var(--mat-sys-on-surface)',
        backgroundColor: 'var(--mat-sys-surface-container-lowest)',
        minHeight: '320px',
      },
      '.cm-content': {
        caretColor: 'var(--mat-sys-primary)',
        fontFamily: 'ui-monospace, monospace',
      },
      '.cm-gutters': {
        backgroundColor: 'var(--mat-sys-surface-container)',
        color: 'var(--mat-sys-on-surface-variant)',
        border: 'none',
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
        backgroundColor: 'var(--mat-sys-primary-container)',
      },
      '.cm-activeLine, .cm-activeLineGutter': {
        backgroundColor: 'var(--mat-sys-surface-container-high)',
      },
    });
    this.view = new View({
      doc: this.value(),
      parent: this.host().nativeElement,
      extensions: [
        basicSetup,
        markdown(),
        theme,
        View.lineWrapping,
        View.contentAttributes.of({ 'aria-label': this.label() }),
        View.updateListener.of((u) => {
          if (u.docChanged) this.value.set(u.state.doc.toString());
        }),
      ],
    });
  }

  ngOnDestroy(): void {
    this.view?.destroy();
  }
}
