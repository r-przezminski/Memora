import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import type { SourceAnchor } from '@memora/notes';
import { firstValueFrom } from 'rxjs';
import { provideTestI18n } from '../../../testing/i18n.testing';
import { APP_MODULES } from '../../app.modules';
import { SourcePanel } from '../../features/study/source-panel';
import { provideI18n } from '../i18n/i18n';
import {
  MODULE_REGISTRY,
  type FeatureModule,
  type ResourceDto,
  type ResourceViewContext,
} from './registry';
import { ResourceContributions, ResourceView } from './resource-contributions';

// Punkt rozszerzeń dla typów zasobów (D-86): fikcyjny moduł zgłasza widok, edytor i kotwice dla
// typu, a biblioteka, panel źródła i edytor notatki korzystają z nich bez zmian w swoim kodzie.

@Component({
  selector: 'app-fake-view',
  template: `<p id="fake-view">{{ context() }}: {{ resource().title }} @ {{ anchorText() }}</p>`,
})
class FakeView {
  readonly resource = input.required<ResourceDto>();
  readonly anchor = input<SourceAnchor | null>(null);
  readonly context = input.required<ResourceViewContext>();
  protected anchorText(): string {
    const a = this.anchor();
    return a?.type === 'node' ? a.id : '-';
  }
}

// Fikcyjny typ zasobu: moduł zgłasza obsługę typu, którego nie zna żaden inny moduł.
const FAKE: FeatureModule = {
  id: 'fake-diagrams',
  path: 'fake-diagrams',
  access: 'auth',
  loadChildren: async () => [],
  resources: [
    {
      type: 'sketch',
      view: async () => FakeView,
      editor: {
        edit: (id) => `/fake-diagrams/${id}`,
        create: (folderId) => ({ path: '/fake-diagrams/new', query: { folder: folderId } }),
      },
      anchorOptions: async (r) => [{ value: 'A', label: `${r.title}: A` }],
    },
  ],
};

const resource = (over: Partial<ResourceDto> = {}): ResourceDto =>
  ({
    id: '01a26abd-96b6-7265-ad4c-c96243d42083',
    type: 'sketch',
    title: 'Schemat',
    bodyMd: 'flowchart LR\n  A --> B',
    file: null,
    embed: null,
    link: null,
    ...over,
  }) as ResourceDto;

function setup(modules: readonly FeatureModule[]) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideTestI18n(),
      { provide: MODULE_REGISTRY, useValue: modules },
    ],
  });
  return TestBed.inject(ResourceContributions);
}

describe('resource contributions (extension point)', () => {
  it('without a contribution links go to the library and there are no anchor options', async () => {
    const c = setup(APP_MODULES);
    expect(c.editLink('sketch', 'x')).toBe('/library/resources/x');
    expect(c.createLink('sketch', 'f')).toEqual({
      path: '/library/resources/new',
      query: { type: 'sketch', folder: 'f' },
    });
    expect(c.hasView('sketch')).toBe(false);
    expect(await c.anchorOptions(resource())).toEqual([]);
  });

  it('a module contributes the editor, the view and anchor options for a type', async () => {
    const c = setup([...APP_MODULES, FAKE]);
    expect(c.editLink('sketch', 'x')).toBe('/fake-diagrams/x');
    expect(c.createLink('sketch', null)).toEqual({
      path: '/fake-diagrams/new',
      query: { folder: null },
    });
    expect(c.hasView('sketch')).toBe(true);
    expect(await c.anchorOptions(resource())).toEqual([{ value: 'A', label: 'Schemat: A' }]);
    // inne typy bez zmian
    expect(c.editLink('link', 'y')).toBe('/library/resources/y');
  });

  it('the library contributes heading anchors for documents', async () => {
    const c = setup(APP_MODULES);
    const doc = resource({ type: 'document', bodyMd: '# Cykl Krebsa\n\n## Etapy' });
    expect(await c.anchorOptions(doc)).toEqual([
      { value: 'cykl-krebsa', label: 'Cykl Krebsa' },
      { value: 'etapy', label: 'Etapy' },
    ]);
  });

  it('two modules cannot claim the same resource type', () => {
    expect(() => setup([...APP_MODULES, FAKE, { ...FAKE, id: 'other' }])).toThrow(
      /contributed by more than one module/,
    );
  });

  it('a failing anchor provider yields no options instead of an error', async () => {
    const broken: FeatureModule = {
      ...FAKE,
      resources: [{ type: 'sketch', anchorOptions: () => Promise.reject(new Error('boom')) }],
    };
    expect(await setup([broken]).anchorOptions(resource())).toEqual([]);
  });
});

describe('ResourceView', () => {
  it('renders the contributed view with its inputs, else the fallback content', async () => {
    @Component({
      imports: [ResourceView],
      template: `<app-resource-view [resource]="r" context="library"
        ><p id="fallback">zapas</p></app-resource-view
      >`,
    })
    class Host {
      r = resource();
    }
    setup([...APP_MODULES, FAKE]);
    const withModule = TestBed.createComponent(Host);
    await withModule.whenStable();
    const root = withModule.nativeElement as HTMLElement;
    expect(root.querySelector('#fake-view')?.textContent).toBe('library: Schemat @ -');
    expect(root.querySelector('#fallback')).toBeNull();

    withModule.componentInstance.r = resource({ type: 'link', title: 'Strona' });
    withModule.changeDetectorRef.markForCheck();
    await withModule.whenStable();
    expect(root.querySelector('#fake-view')).toBeNull();
    expect(root.querySelector('#fallback')?.textContent).toBe('zapas');
  });

  it('the study source panel shows a contributed view without knowing the module', async () => {
    setup([...APP_MODULES, FAKE]);
    const fixture = TestBed.createComponent(SourcePanel);
    fixture.componentRef.setInput('resource', resource());
    fixture.componentRef.setInput('anchor', { type: 'node', id: 'B' });
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('#fake-view')?.textContent).toBe('study: Schemat @ B');
    expect(
      root.querySelector('a[href="/fake-diagrams/01a26abd-96b6-7265-ad4c-c96243d42083"]'),
    ).not.toBeNull();
  });
});

describe('module translation scopes', () => {
  it('a module scope loads its own dictionary file', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), ...provideI18n('pl')],
    });
    const transloco = TestBed.inject(TranslocoService);
    const loaded = firstValueFrom(transloco.load('diagrams/pl'));
    TestBed.inject(HttpTestingController)
      .expectOne('/i18n/diagrams/pl.json')
      .flush({ title: 'Diagramy' });
    expect(await loaded).toEqual({ title: 'Diagramy' });
  });

  it('module scopes declared in the registry come with the main dictionary', async () => {
    const withScopes: FeatureModule[] = [
      { ...FAKE, i18nScope: 'fake' },
      { ...FAKE, id: 'broken', resources: [], i18nScope: 'missing' },
    ];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ...provideI18n('pl'),
        { provide: MODULE_REGISTRY, useValue: withScopes },
      ],
    });
    const transloco = TestBed.inject(TranslocoService);
    const http = TestBed.inject(HttpTestingController);
    const loaded = firstValueFrom(transloco.load('pl'));
    http.expectOne('/i18n/pl.json').flush({ nav: { home: 'Start' } });
    http.expectOne('/i18n/fake/pl.json').flush({ nav: 'Szkice' });
    http
      .expectOne('/i18n/missing/pl.json')
      .flush('not found', { status: 404, statusText: 'Not Found' });
    expect(await loaded).toEqual({ nav: { home: 'Start' }, fake: { nav: 'Szkice' } });
    expect(transloco.translate('fake.nav')).toBe('Szkice');
  });
});
