import { Component, computed, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import { FoldersStore } from '../data/folders.store';
import { buildTree, visibleNodes } from '../data/tree';

/** Wybór folderu (lista z wcięciami według drzewa); null = bez folderu. */
@Component({
  selector: 'app-folder-select',
  imports: [MatFormFieldModule, MatSelectModule, FormsModule, TranslocoPipe],
  template: `
    <mat-form-field class="full">
      <mat-label>{{ labelKey() | transloco }}</mat-label>
      <mat-select [value]="value()" (selectionChange)="value.set($event.value)">
        <mat-option [value]="null">{{ 'library.folders.none' | transloco }}</mat-option>
        @for (node of nodes(); track node.folder.id) {
          <mat-option [value]="node.folder.id">
            <span [style.padding-inline-start.px]="node.depth * 16">{{ node.folder.name }}</span>
          </mat-option>
        }
      </mat-select>
    </mat-form-field>
  `,
  styles: '.full { width: 100%; }',
})
export class FolderSelect {
  readonly value = model<string | null>(null);
  readonly labelKey = input('library.folder');
  private readonly store = inject(FoldersStore);
  protected readonly nodes = computed(() => {
    const folders = this.store.folders();
    return visibleNodes(buildTree(folders), new Set(folders.map((f) => f.id)));
  });
}
