import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiClient } from '../../../core/api/api-client';
import { buildTree, canMove, reorder, visibleNodes } from './tree';
import type { Folder } from './types';

// Foldery użytkownika (lista płaska z API → drzewo) i stan rozwinięcia (pamiętany lokalnie).

const EXPANDED_KEY = 'memora.folders.expanded';

@Injectable({ providedIn: 'root' })
export class FoldersStore {
  private readonly api = inject(ApiClient);
  private readonly state = signal<Folder[]>([]);
  private readonly expandedState = signal<ReadonlySet<string>>(this.readExpanded());
  readonly folders = this.state.asReadonly();
  readonly loaded = signal(false);
  readonly tree = computed(() => buildTree(this.state()));
  readonly expanded = this.expandedState.asReadonly();
  readonly visible = computed(() => visibleNodes(this.tree(), this.expandedState()));

  async load(): Promise<void> {
    this.state.set(await this.api.get('/api/v1/folders'));
    this.loaded.set(true);
  }

  byId(id: string | null): Folder | undefined {
    return id ? this.state().find((f) => f.id === id) : undefined;
  }

  toggle(id: string, open?: boolean): void {
    const next = new Set(this.expandedState());
    if (open ?? !next.has(id)) next.add(id);
    else next.delete(id);
    this.expandedState.set(next);
    globalThis.localStorage?.setItem(EXPANDED_KEY, JSON.stringify([...next]));
  }

  async create(name: string, parentId: string | null): Promise<Folder> {
    const created = await this.api.post('/api/v1/folders', { body: { name, parentId } });
    this.state.update((list) => [...list, created]);
    if (parentId) this.toggle(parentId, true);
    return created;
  }

  async rename(id: string, name: string): Promise<void> {
    const updated = await this.api.patch('/api/v1/folders/{id}', {
      params: { id },
      body: { name },
    });
    this.replace(updated);
  }

  /** Przeniesienie pod innego rodzica (null = korzeń). Ruch do własnego potomka jest odrzucany. */
  async move(id: string, parentId: string | null): Promise<boolean> {
    const current = this.byId(id);
    if (!current || current.parentId === parentId || !canMove(this.state(), id, parentId))
      return false;
    const updated = await this.api.patch('/api/v1/folders/{id}', {
      params: { id },
      body: { parentId },
    });
    this.replace(updated);
    if (parentId) this.toggle(parentId, true);
    return true;
  }

  /** Zmiana kolejności wśród rodzeństwa (klawiatura: Alt+↑/↓). */
  async reorder(id: string, delta: -1 | 1): Promise<boolean> {
    const changes = reorder(this.state(), id, delta);
    for (const c of changes) {
      this.replace(
        await this.api.patch('/api/v1/folders/{id}', {
          params: { id: c.id },
          body: { position: c.position },
        }),
      );
    }
    return changes.length > 0;
  }

  async remove(id: string, contents: 'delete' | 'moveToRoot'): Promise<void> {
    await this.api.delete('/api/v1/folders/{id}', { params: { id }, query: { contents } });
    // Usunięcie obejmuje poddrzewo (kaskada w bazie): odświeżamy całą listę.
    await this.load();
  }

  private replace(folder: Folder): void {
    this.state.update((list) => list.map((f) => (f.id === folder.id ? folder : f)));
  }

  private readExpanded(): ReadonlySet<string> {
    try {
      const raw: unknown = JSON.parse(globalThis.localStorage?.getItem(EXPANDED_KEY) ?? '[]');
      return new Set(
        Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [],
      );
    } catch {
      return new Set();
    }
  }
}
