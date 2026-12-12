import { Component, computed, inject, model, signal } from '@angular/core';
import {
  MatAutocompleteModule,
  type MatAutocompleteSelectedEvent,
} from '@angular/material/autocomplete';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { NotifyService } from '../../../core/ui/notify.service';
import { TagsStore } from '../data/tags.store';

/** Tagi obiektu: chipsy + podpowiedzi; Enter z nową nazwą tworzy tag. */
@Component({
  selector: 'app-tag-picker',
  imports: [
    MatFormFieldModule,
    MatChipsModule,
    MatAutocompleteModule,
    MatIconModule,
    TranslocoPipe,
  ],
  template: `
    <mat-form-field class="full">
      <mat-label>{{ 'library.tags.title' | transloco }}</mat-label>
      <mat-chip-grid #grid [attr.aria-label]="'library.tags.title' | transloco">
        @for (id of value(); track id) {
          <mat-chip-row
            (removed)="remove(id)"
            [style.--tag-color]="tags.byId().get(id)?.color ?? null"
          >
            {{ tags.byId().get(id)?.name ?? '…' }}
            <button
              matChipRemove
              [attr.aria-label]="
                'library.tags.remove' | transloco: { name: tags.byId().get(id)?.name ?? '' }
              "
            >
              <mat-icon aria-hidden="true">cancel</mat-icon>
            </button>
          </mat-chip-row>
        }
        <input
          [placeholder]="'library.tags.add' | transloco"
          [matChipInputFor]="grid"
          [matAutocomplete]="auto"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
          (matChipInputTokenEnd)="createOrAdd()"
        />
      </mat-chip-grid>
      <mat-autocomplete #auto (optionSelected)="selected($event)">
        @for (tag of suggestions(); track tag.id) {
          <mat-option [value]="tag.id">{{ tag.name }}</mat-option>
        }
      </mat-autocomplete>
    </mat-form-field>
  `,
  styles: '.full { width: 100%; }',
})
export class TagPicker {
  readonly value = model<string[]>([]);
  protected readonly tags = inject(TagsStore);
  private readonly notify = inject(NotifyService);
  protected readonly query = signal('');
  protected readonly suggestions = computed(() => {
    const q = this.query().trim().toLowerCase();
    const chosen = new Set(this.value());
    return this.tags
      .tags()
      .filter((t) => !chosen.has(t.id) && t.name.toLowerCase().includes(q))
      .slice(0, 20);
  });

  protected remove(id: string): void {
    this.value.update((ids) => ids.filter((x) => x !== id));
  }

  protected selected(event: MatAutocompleteSelectedEvent): void {
    const id = String(event.option.value);
    if (!this.value().includes(id)) this.value.update((ids) => [...ids, id]);
    this.query.set('');
  }

  protected async createOrAdd(): Promise<void> {
    const name = this.query().trim();
    if (!name) return;
    const existing = this.tags.tags().find((t) => t.name.toLowerCase() === name.toLowerCase());
    try {
      const tag = existing ?? (await this.tags.create(name));
      if (!this.value().includes(tag.id)) this.value.update((ids) => [...ids, tag.id]);
      this.query.set('');
    } catch (err) {
      this.notify.error(err);
    }
  }
}
