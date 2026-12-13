import { Component, computed, inject, input, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { FoldersStore } from '../data/folders.store';
import { buildTree, visibleNodes } from '../data/tree';

let nextId = 0;
/** Wcięcie poziomu w natywnej liście (opcje nie przyjmują marginesów). */
const INDENT = '   ';

/** Wybór folderu (natywna lista z wcięciami według drzewa, D-83); null = bez folderu. */
@Component({
  selector: 'app-folder-select',
  imports: [HlmFieldImports, HlmNativeSelectImports, TranslocoPipe],
  template: `
    <div hlmField>
      <label hlmFieldLabel [for]="selectId">{{ labelKey() | transloco }}</label>
      <hlm-native-select
        [selectId]="selectId"
        [value]="value() ?? ''"
        (valueChange)="value.set($event || null)"
      >
        <option hlmNativeSelectOption value="">{{ 'library.folders.none' | transloco }}</option>
        @for (node of nodes(); track node.folder.id) {
          <option hlmNativeSelectOption [value]="node.folder.id">
            {{ indent(node.depth) }}{{ node.folder.name }}
          </option>
        }
      </hlm-native-select>
    </div>
  `,
})
export class FolderSelect {
  readonly value = model<string | null>(null);
  readonly labelKey = input('library.folder');
  protected readonly selectId = `folder-select-${nextId++}`;
  private readonly store = inject(FoldersStore);
  protected readonly nodes = computed(() => {
    const folders = this.store.folders();
    return visibleNodes(buildTree(folders), new Set(folders.map((f) => f.id)));
  });
  protected indent(depth: number): string {
    return INDENT.repeat(depth);
  }
}
