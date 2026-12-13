import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTestI18n } from '../../../../testing/i18n.testing';
import { APP_MODULES } from '../../../app.modules';
import { MODULE_REGISTRY } from '../../../core/modules/registry';
import { NoteEditPage } from './note-edit';

// Nowa notatka z adresu ?source=…&anchor=… (D-88): źródło i kotwica wypełnione od razu.

describe('NoteEditPage', () => {
  it('prefills the source and its anchor from the address', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestI18n(),
        { provide: MODULE_REGISTRY, useValue: APP_MODULES },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(NoteEditPage);
    const id = '01a26f5d-e955-7679-95a0-cb7ad541dee5';
    fixture.componentRef.setInput('source', id);
    fixture.componentRef.setInput('anchor', 'K'); // publiczna nazwa = parametr adresu
    fixture.detectChanges();
    for (let i = 0; i < 20; i++) {
      for (const req of http.match(() => true)) {
        if (req.request.url === `/api/v1/resources/${id}`)
          req.flush({
            id,
            type: 'diagram',
            title: 'Oddychanie',
            bodyMd: 'flowchart LR\n  K --> L',
            folderId: null,
            file: null,
            embed: null,
            link: null,
            extract: null,
          });
        else req.flush([]);
      }
      await new Promise((r) => setTimeout(r));
    }
    await fixture.whenStable();
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      '#note-anchor',
    );
    expect(input?.value).toBe('K');
  });
});
