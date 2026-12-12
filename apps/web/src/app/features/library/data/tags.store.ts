import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiClient } from '../../../core/api/api-client';
import type { Tag } from './types';

@Injectable({ providedIn: 'root' })
export class TagsStore {
  private readonly api = inject(ApiClient);
  private readonly state = signal<Tag[]>([]);
  readonly tags = computed(() => [...this.state()].sort((a, b) => a.name.localeCompare(b.name)));
  readonly byId = computed(() => new Map(this.state().map((t) => [t.id, t])));

  async load(): Promise<void> {
    this.state.set(await this.api.get('/api/v1/tags'));
  }

  async create(name: string, color: string | null = null): Promise<Tag> {
    const tag = await this.api.post('/api/v1/tags', { body: { name, color } });
    this.state.update((list) => [...list, tag]);
    return tag;
  }

  async update(id: string, patch: { name?: string; color?: string | null }): Promise<void> {
    const tag = await this.api.patch('/api/v1/tags/{id}', { params: { id }, body: patch });
    this.state.update((list) => list.map((t) => (t.id === id ? tag : t)));
  }

  async remove(id: string): Promise<void> {
    await this.api.delete('/api/v1/tags/{id}', { params: { id } });
    this.state.update((list) => list.filter((t) => t.id !== id));
  }
}
