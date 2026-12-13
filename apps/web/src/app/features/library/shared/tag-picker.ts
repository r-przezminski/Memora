import { Component, computed, inject, model, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmComboboxImports } from '@spartan-ng/helm/combobox';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { NotifyService } from '../../../core/ui/notify.service';
import { TagsStore } from '../data/tags.store';

/** Wartość specjalnej pozycji „utwórz tag” (nie jest identyfikatorem żadnego tagu). */
const CREATE = '__create__';
let nextId = 0;

/**
 * Tagi obiektu (Spartan combobox z chipsami, D-83): podpowiedzi filtrowane po nazwie; gdy wpisanej
 * nazwy nie ma, lista proponuje „Utwórz tag …” (Enter albo kliknięcie tworzy i dodaje tag).
 */
@Component({
  selector: 'app-tag-picker',
  imports: [HlmComboboxImports, HlmFieldImports, TranslocoPipe],
  template: `
    <div hlmField>
      <label hlmFieldLabel [for]="inputId">{{ 'library.tags.title' | transloco }}</label>
      <hlm-combobox-multiple
        [value]="value()"
        (valueChange)="changed($event)"
        [(search)]="query"
        [itemToString]="label"
      >
        <hlm-combobox-chips class="w-full">
          <ng-template hlmComboboxValues let-values>
            @for (id of values; track id) {
              <hlm-combobox-chip
                [value]="id"
                [removeLabel]="'library.tags.remove' | transloco: { name: label(id) }"
                [style.--tag-color]="tags.byId().get(id)?.color ?? null"
                >{{ label(id) }}</hlm-combobox-chip
              >
            }
          </ng-template>
          <input
            hlmComboboxChipInput
            [id]="inputId"
            [placeholder]="'library.tags.add' | transloco"
          />
        </hlm-combobox-chips>
        <hlm-combobox-content *hlmComboboxPortal>
          <hlm-combobox-empty>{{ 'library.tags.empty' | transloco }}</hlm-combobox-empty>
          <div hlmComboboxList>
            @for (tag of tags.tags(); track tag.id) {
              <hlm-combobox-item [value]="tag.id">{{ tag.name }}</hlm-combobox-item>
            }
            @if (canCreate()) {
              <hlm-combobox-item [value]="CREATE">{{
                'library.tags.createNamed' | transloco: { name: query().trim() }
              }}</hlm-combobox-item>
            }
          </div>
        </hlm-combobox-content>
      </hlm-combobox-multiple>
    </div>
  `,
})
export class TagPicker {
  readonly value = model<string[]>([]);
  protected readonly tags = inject(TagsStore);
  private readonly notify = inject(NotifyService);
  protected readonly CREATE = CREATE;
  protected readonly inputId = `tag-picker-${nextId++}`;
  protected readonly query = signal('');
  /** Pozycja „utwórz” tylko dla nazwy, której jeszcze nie ma (bez rozróżniania wielkości liter). */
  protected readonly canCreate = computed(() => {
    const name = this.query().trim().toLowerCase();
    return name !== '' && !this.tags.tags().some((t) => t.name.toLowerCase() === name);
  });
  /** Tekst pozycji do filtrowania i chipsów; pozycja „utwórz” zawsze pasuje do wpisanej frazy. */
  protected readonly label = (id: string): string =>
    id === CREATE ? this.query() : (this.tags.byId().get(id)?.name ?? '…');

  protected async changed(ids: string[] | null | undefined): Promise<void> {
    const list = ids ?? [];
    if (!list.includes(CREATE)) {
      // Dodanie tagu czyści wpisaną frazę (usunięcie chipa jej nie rusza).
      if (list.length > this.value().length) this.query.set('');
      this.value.set(list);
      return;
    }
    const rest = list.filter((id) => id !== CREATE);
    const name = this.query().trim();
    try {
      const tag = await this.tags.create(name);
      this.value.set(rest.includes(tag.id) ? rest : [...rest, tag.id]);
      this.query.set('');
    } catch (err) {
      this.value.set(rest);
      this.notify.error(err);
    }
  }
}
