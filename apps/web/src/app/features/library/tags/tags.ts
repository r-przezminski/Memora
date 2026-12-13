import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { AppIcon } from '../../../core/ui/icon';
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
    HlmButtonImports,
    HlmFieldImports,
    HlmInputImports,
    HlmTooltipImports,
    AppIcon,
    TranslocoPipe,
  ],
  template: `
    <a hlmBtn variant="ghost" size="sm" routerLink="/library"
      ><app-icon name="arrow_back" />{{ 'nav.library' | transloco }}</a
    >
    <h1 class="mt-2">{{ 'library.tags.title' | transloco }}</h1>
    <form class="flex max-w-xl flex-wrap items-end gap-3" (ngSubmit)="create()">
      <div hlmField class="min-w-60 flex-1">
        <label hlmFieldLabel for="tag-new-name">{{ 'library.tags.newName' | transloco }}</label>
        <input hlmInput id="tag-new-name" name="name" [(ngModel)]="name" maxlength="100" />
      </div>
      <button hlmBtn type="submit" [disabled]="!name().trim() || busy()">
        {{ 'common.create' | transloco }}
      </button>
    </form>
    <ul class="mt-6 grid max-w-xl list-none gap-1 p-0">
      @for (tag of store.tags(); track tag.id) {
        <li class="flex items-center gap-3 rounded-md px-1 py-0.5 hover:bg-muted/50">
          <input
            type="color"
            class="size-8 cursor-pointer rounded border-0 bg-transparent p-0"
            [value]="tag.color ?? '#888888'"
            (change)="recolor(tag, $any($event.target).value)"
            [attr.aria-label]="'library.tags.color' | transloco: { name: tag.name }"
          />
          <span class="flex-1">{{ tag.name }}</span>
          <button
            hlmBtn
            variant="ghost"
            size="icon-sm"
            type="button"
            (click)="rename(tag)"
            [attr.aria-label]="'library.tags.rename' | transloco: { name: tag.name }"
            [hlmTooltip]="'library.tags.rename' | transloco: { name: tag.name }"
          >
            <app-icon name="edit" />
          </button>
          <button
            hlmBtn
            variant="ghost"
            size="icon-sm"
            type="button"
            (click)="remove(tag)"
            [attr.aria-label]="'library.tags.delete' | transloco: { name: tag.name }"
            [hlmTooltip]="'library.tags.delete' | transloco: { name: tag.name }"
          >
            <app-icon name="delete" />
          </button>
        </li>
      } @empty {
        <li class="text-muted-foreground">{{ 'library.tags.empty' | transloco }}</li>
      }
    </ul>
  `,
})
export class TagsPage implements OnInit {
  protected readonly store = inject(TagsStore);
  private readonly dialog = inject(HlmDialogService);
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
    const ok = await confirm(this.dialog, {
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
