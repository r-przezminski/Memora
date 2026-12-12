import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import type { MatDialog } from '@angular/material/dialog';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatRadioModule } from '@angular/material/radio';
import { TranslocoPipe } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { canMove, visibleNodes, buildTree } from '../data/tree';
import type { Folder } from '../data/types';

// Dialogi biblioteki: nazwa (nowy folder, zmiana nazwy), potwierdzenie, wybór folderu docelowego
// (klawiaturowy odpowiednik przeciągania) i usunięcie folderu z decyzją o zawartości.

interface PromptData {
  readonly titleKey: string;
  readonly labelKey: string;
  readonly value: string;
}

@Component({
  imports: [
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    FormsModule,
    TranslocoPipe,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.titleKey | transloco }}</h2>
    <form (ngSubmit)="save()">
      <mat-dialog-content>
        <mat-form-field class="full">
          <mat-label>{{ data.labelKey | transloco }}</mat-label>
          <input
            matInput
            name="value"
            [(ngModel)]="value"
            required
            maxlength="200"
            cdkFocusInitial
          />
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | transloco }}</button>
        <button mat-flat-button type="submit" [disabled]="!value().trim()">
          {{ 'common.save' | transloco }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: '.full { width: 100%; min-width: 280px; }',
})
export class PromptDialog {
  protected readonly data = inject<PromptData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PromptDialog, string>);
  protected readonly value = signal(this.data.value);
  protected save(): void {
    const value = this.value().trim();
    if (value) this.ref.close(value);
  }
}

interface ConfirmData {
  readonly titleKey: string;
  readonly messageKey: string;
  readonly params?: Record<string, unknown>;
  readonly confirmKey: string;
}

@Component({
  imports: [MatDialogModule, MatButtonModule, TranslocoPipe],
  template: `
    <h2 mat-dialog-title>{{ data.titleKey | transloco }}</h2>
    <mat-dialog-content>{{ data.messageKey | transloco: data.params }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close cdkFocusInitial>{{ 'common.cancel' | transloco }}</button>
      <button mat-flat-button [mat-dialog-close]="true">{{ data.confirmKey | transloco }}</button>
    </mat-dialog-actions>
  `,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmData>(MAT_DIALOG_DATA);
}

interface PickerData {
  readonly folders: readonly Folder[];
  /** Przenoszony folder (wykluczony razem z potomkami); null przy przenoszeniu innych obiektów. */
  readonly moving: string | null;
  readonly current: string | null;
}

@Component({
  imports: [MatDialogModule, MatListModule, MatButtonModule, TranslocoPipe],
  template: `
    <h2 mat-dialog-title>{{ 'library.folders.moveTo' | transloco }}</h2>
    <mat-dialog-content>
      <mat-selection-list
        [multiple]="false"
        (selectionChange)="pick($event.options[0]?.value)"
        [attr.aria-label]="'library.folders.moveTo' | transloco"
      >
        <mat-list-option [value]="ROOT" [disabled]="data.current === null">{{
          'library.folders.root' | transloco
        }}</mat-list-option>
        @for (node of nodes; track node.folder.id) {
          <mat-list-option [value]="node.folder.id" [disabled]="!allowed(node.folder.id)">
            <span [style.padding-inline-start.px]="node.depth * 16">{{ node.folder.name }}</span>
          </mat-list-option>
        }
      </mat-selection-list>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | transloco }}</button>
    </mat-dialog-actions>
  `,
})
export class FolderPickerDialog {
  protected readonly ROOT = '__root__';
  protected readonly data = inject<PickerData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<FolderPickerDialog, { target: string | null }>);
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
  protected pick(value: unknown): void {
    if (typeof value === 'string') this.ref.close({ target: value === this.ROOT ? null : value });
  }
}

@Component({
  imports: [MatDialogModule, MatButtonModule, MatRadioModule, FormsModule, TranslocoPipe],
  template: `
    <h2 mat-dialog-title>{{ 'library.folders.deleteTitle' | transloco: { name: data.name } }}</h2>
    <mat-dialog-content>
      <p>{{ 'library.folders.deleteBody' | transloco }}</p>
      <mat-radio-group
        [(ngModel)]="contents"
        [attr.aria-label]="'library.folders.deleteTitle' | transloco: { name: data.name }"
        class="options"
      >
        <mat-radio-button value="moveToRoot">{{
          'library.folders.moveToRoot' | transloco
        }}</mat-radio-button>
        <mat-radio-button value="delete">{{
          'library.folders.deleteAll' | transloco
        }}</mat-radio-button>
      </mat-radio-group>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | transloco }}</button>
      <button mat-flat-button [mat-dialog-close]="contents()">
        {{ 'common.delete' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: '.options { display: grid; gap: 8px; }',
})
export class DeleteFolderDialog {
  protected readonly data = inject<{ name: string }>(MAT_DIALOG_DATA);
  protected readonly contents = signal<'moveToRoot' | 'delete'>('moveToRoot');
}

/** Skróty do otwierania dialogów z wynikiem jako Promise. */
export async function prompt(dialog: MatDialog, data: PromptData): Promise<string | undefined> {
  return firstValueFrom(
    dialog.open<PromptDialog, PromptData, string>(PromptDialog, { data }).afterClosed(),
  );
}
export async function confirm(dialog: MatDialog, data: ConfirmData): Promise<boolean> {
  return (await firstValueFrom(dialog.open(ConfirmDialog, { data }).afterClosed())) === true;
}
export async function pickFolder(
  dialog: MatDialog,
  data: PickerData,
): Promise<{ target: string | null } | undefined> {
  return firstValueFrom(
    dialog
      .open<FolderPickerDialog, PickerData, { target: string | null }>(FolderPickerDialog, { data })
      .afterClosed(),
  );
}
export async function askDeleteFolder(
  dialog: MatDialog,
  name: string,
): Promise<'moveToRoot' | 'delete' | undefined> {
  return firstValueFrom(
    dialog
      .open<DeleteFolderDialog, { name: string }, 'moveToRoot' | 'delete'>(DeleteFolderDialog, {
        data: { name },
      })
      .afterClosed(),
  );
}
