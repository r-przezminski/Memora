import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { TranslocoPipe } from '@jsverse/transloco';
import { AppIcon } from '../../../core/ui/icon';
import { NotifyService } from '../../../core/ui/notify.service';
import { FoldersStore } from '../data/folders.store';
import { canMove } from '../data/tree';
import { askDeleteFolder, pickFolder, prompt } from '../shared/dialogs';

// Drzewo folderów (wzorzec ARIA "tree"): jeden element w kolejności tabulacji (roving tabindex),
// strzałki ↑/↓ przechodzą, →/← rozwijają i zwijają, Enter/Spacja wybiera, Home/End.
// Odpowiedniki klawiaturowe przeciągania: Alt+↑/↓ zmienia kolejność, M otwiera „Przenieś do…”,
// F2 zmienia nazwę, Delete usuwa. Przeciąganie myszą: upuszczenie na folder przenosi pod niego,
// na „Wszystkie” – do korzenia.

const ALL = '__all__';

@Component({
  selector: 'app-folder-tree',
  imports: [HlmButtonImports, HlmDropdownMenuImports, HlmTooltipImports, AppIcon, TranslocoPipe],
  templateUrl: './folder-tree.html',
  styleUrl: './folder-tree.scss',
})
export class FolderTree {
  readonly selected = input<string | null>(null);
  readonly selectedChange = output<string | null>();

  protected readonly store = inject(FoldersStore);
  private readonly dialog = inject(HlmDialogService);
  private readonly notify = inject(NotifyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly ALL = ALL;
  /** Element z fokusem (roving tabindex); domyślnie wybrany folder albo „Wszystkie”. */
  protected readonly focused = signal<string | null>(null);
  protected readonly dragging = signal<string | null>(null);
  protected readonly dropTarget = signal<string | null>(null);
  protected readonly rows = computed(() => [ALL, ...this.store.visible().map((n) => n.folder.id)]);
  protected readonly tabStop = computed(() => this.focused() ?? this.selected() ?? ALL);

  protected select(id: string): void {
    this.focused.set(id);
    this.selectedChange.emit(id === ALL ? null : id);
  }

  protected async onKey(event: KeyboardEvent, id: string): Promise<void> {
    const rows = this.rows();
    const index = rows.indexOf(id);
    const node = this.store.visible().find((n) => n.folder.id === id);
    const focus = (target: string | undefined) => {
      if (!target) return;
      this.focused.set(target);
      // Po przerysowaniu (element mógł zmienić miejsce w DOM, np. po zmianie kolejności).
      afterNextRender(
        () => this.host.nativeElement.querySelector<HTMLElement>(`[data-id="${target}"]`)?.focus(),
        { injector: this.injector },
      );
    };
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && id !== ALL) {
      event.preventDefault();
      await this.run(() => this.store.reorder(id, event.key === 'ArrowUp' ? -1 : 1));
      focus(id);
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focus(rows[index + 1]);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focus(rows[index - 1]);
        break;
      case 'Home':
        event.preventDefault();
        focus(rows[0]);
        break;
      case 'End':
        event.preventDefault();
        focus(rows.at(-1));
        break;
      case 'ArrowRight':
        event.preventDefault();
        if (node?.hasChildren && !node.expanded) this.store.toggle(id, true);
        else if (node?.expanded) focus(rows[index + 1]);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        if (node?.expanded) this.store.toggle(id, false);
        else focus(node?.folder.parentId ?? ALL);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        this.select(id);
        break;
      case 'F2':
        if (id !== ALL) {
          event.preventDefault();
          await this.rename(id);
        }
        break;
      case 'Delete':
        if (id !== ALL) {
          event.preventDefault();
          await this.remove(id);
        }
        break;
      case 'm':
      case 'M':
        if (id !== ALL && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          await this.moveTo(id);
        }
        break;
    }
  }

  async create(parentId: string | null): Promise<void> {
    const name = await prompt(this.dialog, {
      titleKey: 'library.folders.new',
      labelKey: 'library.folders.name',
      value: '',
    });
    if (!name) return;
    await this.run(async () => {
      const folder = await this.store.create(name, parentId);
      this.select(folder.id);
    });
  }

  protected async rename(id: string): Promise<void> {
    const folder = this.store.byId(id);
    if (!folder) return;
    const name = await prompt(this.dialog, {
      titleKey: 'library.folders.rename',
      labelKey: 'library.folders.name',
      value: folder.name,
    });
    if (name && name !== folder.name) await this.run(() => this.store.rename(id, name));
  }

  protected async moveTo(id: string): Promise<void> {
    const folder = this.store.byId(id);
    if (!folder) return;
    const choice = await pickFolder(this.dialog, {
      folders: this.store.folders(),
      moving: id,
      current: folder.parentId,
    });
    if (choice) await this.run(() => this.store.move(id, choice.target));
  }

  protected async reorder(id: string, delta: -1 | 1): Promise<void> {
    await this.run(() => this.store.reorder(id, delta));
  }

  protected async remove(id: string): Promise<void> {
    const folder = this.store.byId(id);
    if (!folder) return;
    const contents = await askDeleteFolder(this.dialog, folder.name);
    if (!contents) return;
    await this.run(async () => {
      await this.store.remove(id, contents);
      if (this.selected() === id || !this.store.byId(this.selected() ?? '')) this.select(ALL);
    });
  }

  // --- przeciąganie myszą -------------------------------------------------

  protected dragStart(event: DragEvent, id: string): void {
    this.dragging.set(id);
    event.dataTransfer?.setData('text/plain', id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  protected dragOver(event: DragEvent, target: string): void {
    const moving = this.dragging();
    if (!moving) return;
    const parent = target === ALL ? null : target;
    if (
      canMove(this.store.folders(), moving, parent) &&
      this.store.byId(moving)?.parentId !== parent
    ) {
      event.preventDefault();
      this.dropTarget.set(target);
    }
  }

  protected async drop(event: DragEvent, target: string): Promise<void> {
    event.preventDefault();
    const moving = this.dragging();
    this.dragEnd();
    if (moving) await this.run(() => this.store.move(moving, target === ALL ? null : target));
  }

  protected dragEnd(): void {
    this.dragging.set(null);
    this.dropTarget.set(null);
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
    } catch (err) {
      this.notify.error(err);
    }
  }
}
