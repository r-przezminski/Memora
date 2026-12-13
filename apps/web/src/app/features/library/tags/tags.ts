import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NotifyService } from '../../../core/ui/notify.service';
import { TagsStore } from '../data/tags.store';
import type { Tag } from '../data/types';
import { confirm, prompt } from '../shared/dialogs';

/** Zarządzanie tagami: tworzenie, zmiana nazwy i koloru, usuwanie (znika z notatek i zasobów). */
@Component({
  selector: 'app-tags',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    TranslocoPipe,
  ],
  template: `
    <a mat-button routerLink="/library"
      ><mat-icon aria-hidden="true">arrow_back</mat-icon>{{ 'nav.library' | transloco }}</a
    >
    <h1>{{ 'library.tags.title' | transloco }}</h1>
    <form class="new" (ngSubmit)="create()">
      <mat-form-field>
        <mat-label>{{ 'library.tags.newName' | transloco }}</mat-label>
        <input matInput name="name" [(ngModel)]="name" maxlength="100" />
      </mat-form-field>
      <button mat-flat-button type="submit" [disabled]="!name().trim() || busy()">
        {{ 'common.create' | transloco }}
      </button>
    </form>
    <ul class="list">
      @for (tag of store.tags(); track tag.id) {
        <li>
          <input
            type="color"
            [value]="tag.color ?? '#888888'"
            (change)="recolor(tag, $any($event.target).value)"
            [attr.aria-label]="'library.tags.color' | transloco: { name: tag.name }"
          />
          <span class="name">{{ tag.name }}</span>
          <button
            mat-icon-button
            (click)="rename(tag)"
            [attr.aria-label]="'library.tags.rename' | transloco: { name: tag.name }"
          >
            <mat-icon aria-hidden="true">edit</mat-icon>
          </button>
          <button
            mat-icon-button
            (click)="remove(tag)"
            [attr.aria-label]="'library.tags.delete' | transloco: { name: tag.name }"
          >
            <mat-icon aria-hidden="true">delete</mat-icon>
          </button>
        </li>
      } @empty {
        <li class="empty">{{ 'library.tags.empty' | transloco }}</li>
      }
    </ul>
  `,
  styles: `
    .new {
      display: flex;
      gap: 12px;
      align-items: baseline;
      flex-wrap: wrap;
    }
    .list {
      list-style: none;
      padding: 0;
      max-width: 560px;
    }
    li {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 4px 0;
    }
    .name {
      flex: 1;
    }
    input[type='color'] {
      width: 32px;
      height: 32px;
      border: 0;
      background: none;
      padding: 0;
    }
    .empty {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class TagsPage implements OnInit {
  protected readonly store = inject(TagsStore);
  private readonly dialog = inject(MatDialog);
  private readonly confirmDialog = inject(HlmDialogService);
  private readonly notify = inject(NotifyService);
  protected readonly name = signal('');
  protected readonly busy = signal(false);

  async ngOnInit(): Promise<void> {
    await this.run(() => this.store.load());
  }

  protected async create(): Promise<void> {
    const name = this.name().trim();
    if (!name) return;
    await this.run(async () => {
      await this.store.create(name);
      this.name.set('');
    });
  }

  protected async rename(tag: Tag): Promise<void> {
    const name = await prompt(this.dialog, {
      titleKey: 'library.tags.renameTitle',
      labelKey: 'library.tags.newName',
      value: tag.name,
    });
    if (name && name !== tag.name) await this.run(() => this.store.update(tag.id, { name }));
  }

  protected async recolor(tag: Tag, color: string): Promise<void> {
    if (/^#[0-9a-fA-F]{6}$/.test(color)) await this.run(() => this.store.update(tag.id, { color }));
  }

  protected async remove(tag: Tag): Promise<void> {
    const ok = await confirm(this.confirmDialog, {
      titleKey: 'library.tags.deleteTitle',
      messageKey: 'library.tags.deleteBody',
      params: { name: tag.name },
      confirmKey: 'common.delete',
    });
    if (ok) await this.run(() => this.store.remove(tag.id));
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.busy.set(false);
    }
  }
}
