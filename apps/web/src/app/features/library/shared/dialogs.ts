import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports, type HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmRadioGroupImports } from '@spartan-ng/helm/radio-group';
import { firstValueFrom } from 'rxjs';
import { buildTree, canMove, visibleNodes } from '../data/tree';
import type { Folder } from '../data/types';

export { confirm, ConfirmDialog } from '../../../core/ui/confirm-dialog';

// Dialogi biblioteki (Spartan, D-83): nazwa (nowy folder, zmiana nazwy), wybór folderu docelowego
// (klawiaturowy odpowiednik przeciągania) i usunięcie folderu z decyzją o zawartości.
// Każdy dialog ma tytuł podpięty przez aria-labelledby (identyfikatory są stałe: naraz otwarty
// jest najwyżej jeden dialog).

interface PromptData {
  readonly titleKey: string;
  readonly labelKey: string;
  readonly value: string;
}

@Component({
  imports: [
    HlmDialogImports,
    HlmFieldImports,
    HlmInputImports,
    HlmButtonImports,
    FormsModule,
    TranslocoPipe,
  ],
  template: `
    <form (ngSubmit)="save()" class="grid gap-4">
      <hlm-dialog-header>
        <h2 hlmDialogTitle id="prompt-dialog-title">{{ data.titleKey | transloco }}</h2>
      </hlm-dialog-header>
      <div hlmField>
        <label hlmFieldLabel for="prompt-dialog-value">{{ data.labelKey | transloco }}</label>
        <input
          hlmInput
          id="prompt-dialog-value"
          name="value"
          [(ngModel)]="value"
          required
          maxlength="200"
          autocomplete="off"
        />
      </div>
      <hlm-dialog-footer>
        <button hlmBtn variant="outline" type="button" (click)="ref.close()">
          {{ 'common.cancel' | transloco }}
        </button>
        <button hlmBtn type="submit" [disabled]="!value().trim()">
          {{ 'common.save' | transloco }}
        </button>
      </hlm-dialog-footer>
    </form>
  `,
})
export class PromptDialog {
  protected readonly data = injectBrnDialogContext<PromptData>();
  protected readonly ref = inject<BrnDialogRef<string>>(BrnDialogRef);
  protected readonly value = signal(this.data.value);
  protected save(): void {
    const value = this.value().trim();
    if (value) this.ref.close(value);
  }
}

interface PickerData {
  readonly folders: readonly Folder[];
  /** Przenoszony folder (wykluczony razem z potomkami); null przy przenoszeniu innych obiektów. */
  readonly moving: string | null;
  readonly current: string | null;
}

@Component({
  imports: [HlmDialogImports, HlmButtonImports, TranslocoPipe],
  template: `
    <hlm-dialog-header>
      <h2 hlmDialogTitle id="picker-dialog-title">{{ 'library.folders.moveTo' | transloco }}</h2>
    </hlm-dialog-header>
    <ul class="m-0 grid max-h-[60vh] list-none gap-0.5 overflow-y-auto p-0">
      <li>
        <button
          hlmBtn
          variant="ghost"
          type="button"
          class="w-full justify-start"
          [disabled]="data.current === null"
          (click)="pick(null)"
        >
          {{ 'library.folders.root' | transloco }}
        </button>
      </li>
      @for (node of nodes; track node.folder.id) {
        <li>
          <button
            hlmBtn
            variant="ghost"
            type="button"
            class="w-full justify-start"
            [style.padding-inline-start.px]="10 + node.depth * 16"
            [disabled]="!allowed(node.folder.id)"
            (click)="pick(node.folder.id)"
          >
            {{ node.folder.name }}
          </button>
        </li>
      }
    </ul>
    <hlm-dialog-footer>
      <button hlmBtn variant="outline" type="button" (click)="ref.close()">
        {{ 'common.cancel' | transloco }}
      </button>
    </hlm-dialog-footer>
  `,
})
export class FolderPickerDialog {
  protected readonly data = injectBrnDialogContext<PickerData>();
  protected readonly ref = inject<BrnDialogRef<{ target: string | null }>>(BrnDialogRef);
  protected readonly nodes = visibleNodes(
    buildTree(this.data.folders),
    new Set(this.data.folders.map((f) => f.id)),
  );
  protected allowed(id: string): boolean {
    return (
      id !== this.data.current &&
      (this.data.moving === null || canMove(this.data.folders, this.data.moving, id))
    );
  }
  protected pick(target: string | null): void {
    this.ref.close({ target });
  }
}

@Component({
  imports: [
    HlmDialogImports,
    HlmButtonImports,
    HlmRadioGroupImports,
    HlmLabelImports,
    FormsModule,
    TranslocoPipe,
  ],
  template: `
    <hlm-dialog-header>
      <h2 hlmDialogTitle id="delete-folder-title">
        {{ 'library.folders.deleteTitle' | transloco: { name: data.name } }}
      </h2>
      <p hlmDialogDescription id="delete-folder-body">
        {{ 'library.folders.deleteBody' | transloco }}
      </p>
    </hlm-dialog-header>
    <hlm-radio-group
      [(ngModel)]="contents"
      aria-labelledby="delete-folder-title"
      class="grid gap-3"
    >
      <div class="flex items-center gap-3">
        <hlm-radio value="moveToRoot" inputId="delete-folder-move">
          <hlm-radio-indicator indicator />
        </hlm-radio>
        <label hlmLabel for="delete-folder-move">{{
          'library.folders.moveToRoot' | transloco
        }}</label>
      </div>
      <div class="flex items-center gap-3">
        <hlm-radio value="delete" inputId="delete-folder-all">
          <hlm-radio-indicator indicator />
        </hlm-radio>
        <label hlmLabel for="delete-folder-all">{{
          'library.folders.deleteAll' | transloco
        }}</label>
      </div>
    </hlm-radio-group>
    <hlm-dialog-footer>
      <button hlmBtn variant="outline" type="button" (click)="ref.close()">
        {{ 'common.cancel' | transloco }}
      </button>
      <button hlmBtn variant="destructive" type="button" (click)="ref.close(contents())">
        {{ 'common.delete' | transloco }}
      </button>
    </hlm-dialog-footer>
  `,
})
export class DeleteFolderDialog {
  protected readonly data = injectBrnDialogContext<{ name: string }>();
  protected readonly ref = inject<BrnDialogRef<'moveToRoot' | 'delete'>>(BrnDialogRef);
  protected readonly contents = signal<'moveToRoot' | 'delete'>('moveToRoot');
}

/** Wspólne otwarcie: kontekst jako dane, tytuł podpięty, wynik jako Promise. */
async function open<R, C>(
  dialog: HlmDialogService,
  component: Parameters<HlmDialogService['open']>[0],
  context: C,
  labelledBy: string,
): Promise<R | undefined> {
  const ref = dialog.open<R, C>(component, {
    context,
    ariaLabelledBy: labelledBy,
    showCloseButton: false,
    contentClass: 'sm:max-w-md',
  });
  return (await firstValueFrom(ref.closed$)) ?? undefined;
}

export async function prompt(
  dialog: HlmDialogService,
  data: PromptData,
): Promise<string | undefined> {
  return open<string, PromptData>(dialog, PromptDialog, data, 'prompt-dialog-title');
}
export async function pickFolder(
  dialog: HlmDialogService,
  data: PickerData,
): Promise<{ target: string | null } | undefined> {
  return open<{ target: string | null }, PickerData>(
    dialog,
    FolderPickerDialog,
    data,
    'picker-dialog-title',
  );
}
export async function askDeleteFolder(
  dialog: HlmDialogService,
  name: string,
): Promise<'moveToRoot' | 'delete' | undefined> {
  return open<'moveToRoot' | 'delete', { name: string }>(
    dialog,
    DeleteFolderDialog,
    { name },
    'delete-folder-title',
  );
}
