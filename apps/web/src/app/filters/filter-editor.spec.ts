import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FIELD_REGISTRY, type FieldDef } from '@memora/filters';
import { provideTestI18n } from '../../testing/i18n.testing';
import { FilterBar } from './filter-bar';
import { FilterGroupEditor } from './filter-group';
import { FILTER_FIELDS, type Registry } from './model';

// Kryterium fazy 4: dodanie fikcyjnego pola do rejestru pojawia się w edytorze bez zmian
// w komponentach. Rejestr podajemy przez token FILTER_FIELDS (aplikacja: FIELD_REGISTRY).

const FAKE: Registry = {
  ...FIELD_REGISTRY,
  card: {
    ...FIELD_REGISTRY.card,
    mood: {
      type: 'enum',
      nullable: false,
      values: ['happy', 'sad'],
      label: 'filters.field.mood',
    } satisfies FieldDef,
    pinned: { type: 'bool', nullable: false, label: 'filters.field.pinned' } satisfies FieldDef,
  },
};

const DICT = {
  filters: {
    field: { mood: 'Nastrój', pinned: 'Przypięte', text: 'Tekst', state: 'Stan' },
    value: { mood: { happy: 'radosny', sad: 'smutny' } },
    op: { in: 'jest jednym z', notIn: 'nie jest żadnym z' },
    issue: { pickValue: 'Wybierz co najmniej jedną wartość' },
    advanced: 'Zaawansowany',
    addCondition: 'Dodaj warunek',
  },
};

function setup(registry: Registry = FAKE) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideTestI18n(DICT),
      { provide: FILTER_FIELDS, useValue: registry },
    ],
  });
  return TestBed.inject(HttpTestingController);
}

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('filter editor generated from the registry', () => {
  it('a fictional field appears as a facet, a toggle and an addable condition', async () => {
    const http = setup();
    const fixture = TestBed.createComponent(FilterBar);
    fixture.componentRef.setInput('target', 'card');
    await fixture.whenStable();
    http.match('/api/v1/saved-filters').forEach((r) => r.flush([]));
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const facetLabels = [...root.querySelectorAll('mat-form-field mat-label')].map(text);
    expect(facetLabels).toContain('Nastrój');
    expect([...root.querySelectorAll('mat-chip-option')].map(text)).toContain('Przypięte');
    // bez fikcyjnych pól ich nie ma
    expect(facetLabels.filter((l) => l === 'Nastrój')).toHaveLength(1);

    // poziom 2: menu „Dodaj warunek” zawiera fikcyjne pole, a jego warunek ma operatory enum
    (root.querySelector('button[aria-controls="filter-advanced"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    const editor = fixture.debugElement.query(
      (d) => d.componentInstance instanceof FilterGroupEditor,
    )?.componentInstance as FilterGroupEditor;
    expect(editor).toBeDefined();
    const addButton = [...root.querySelectorAll('#filter-advanced button')].find((b) =>
      text(b).includes('Dodaj warunek'),
    ) as HTMLButtonElement;
    addButton.click();
    await fixture.whenStable();
    const menuItems = [...document.querySelectorAll('.mat-mdc-menu-item')].map(text);
    expect(menuItems).toContain('Nastrój');
    expect((editor as unknown as { ops(f: string): readonly string[] }).ops('mood')).toEqual([
      'in',
      'notIn',
    ]);
  });

  it('the real registry has no fictional field', async () => {
    const http = setup(FIELD_REGISTRY);
    const fixture = TestBed.createComponent(FilterBar);
    fixture.componentRef.setInput('target', 'card');
    await fixture.whenStable();
    http.match('/api/v1/saved-filters').forEach((r) => r.flush([]));
    await fixture.whenStable();
    expect(
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('mat-label')].map(text),
    ).not.toContain('Nastrój');
  });

  it('applies a valid filter, blocks an incomplete one and shows the issue at the condition', async () => {
    const http = setup();
    const fixture = TestBed.createComponent(FilterBar);
    fixture.componentRef.setInput('target', 'card');
    const emitted: unknown[] = [];
    fixture.componentInstance.applied.subscribe((v) => emitted.push(v));
    await fixture.whenStable();
    http.match('/api/v1/saved-filters').forEach((r) => r.flush([]));

    const bar = fixture.componentInstance as unknown as {
      draft: { update(fn: (d: unknown) => unknown): void; set(v: unknown): void };
      setFacetValue(f: { field: string; cond: string; kind: string }, v: unknown): void;
      setRoot(root: unknown): void;
      advanced: { set(v: boolean): void };
    };
    bar.setFacetValue({ field: 'text', cond: 'contains', kind: 'text' }, 'mitochondria');
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 400));
    expect(emitted.at(-1)).toEqual({
      v: 1,
      target: 'card',
      where: { op: 'and', items: [{ field: 'text', cond: 'contains', value: 'mitochondria' }] },
      sort: [{ field: 'updatedAt', dir: 'desc' }],
    });

    const before = emitted.length;
    bar.setRoot({ op: 'and', items: [{ field: 'mood', cond: 'in', value: [] }] });
    bar.advanced.set(true);
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 400));
    expect(emitted.length).toBe(before); // niepoprawny szkic nie jest stosowany
    const alerts = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('#filter-advanced [role="alert"]'),
    ].map(text);
    // fikcyjne pole nie przejdzie parseFilter (nie ma go w rejestrze paczki), więc komunikat jest
    // ogólny; prawdziwe pole z pustą listą daje polski komunikat przy warunku:
    bar.setRoot({ op: 'and', items: [{ field: 'state', cond: 'in', value: [] }] });
    await fixture.whenStable();
    const alerts2 = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('#filter-advanced [role="alert"]'),
    ].map(text);
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts2).toEqual(['Wybierz co najmniej jedną wartość']);
  });
});
