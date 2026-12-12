import { signal } from '@angular/core';

// Lista z paginacją kursorową (keyset, pkt 5) do infinite scroll: kolejne strony doklejane,
// licznik z limitem (np. „1000+”). Odpowiedź starego zapytania po reset() jest ignorowana.

export interface CursorPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
  readonly count?: { readonly count: number; readonly capped: boolean } | undefined;
}

export class CursorPager<T> {
  readonly items = signal<readonly T[]>([]);
  readonly loading = signal(false);
  readonly done = signal(false);
  readonly count = signal<{ count: number; capped: boolean } | null>(null);
  readonly error = signal<unknown>(null);
  private cursor: string | null = null;
  private generation = 0;

  constructor(
    private readonly fetchPage: (
      cursor: string | null,
      withCount: boolean,
    ) => Promise<CursorPage<T>>,
  ) {}

  /** Od początku (np. po zmianie folderu albo filtra). */
  async reset(): Promise<void> {
    this.generation++;
    this.items.set([]);
    this.cursor = null;
    this.done.set(false);
    this.count.set(null);
    this.error.set(null);
    this.loading.set(false);
    await this.loadMore();
  }

  async loadMore(): Promise<void> {
    if (this.loading() || this.done()) return;
    const generation = this.generation;
    const first = this.cursor === null && this.items().length === 0;
    this.loading.set(true);
    try {
      const page = await this.fetchPage(this.cursor, first);
      if (generation !== this.generation) return;
      this.items.update((list) => [...list, ...page.items]);
      this.cursor = page.nextCursor;
      this.done.set(page.nextCursor === null);
      if (page.count) this.count.set({ ...page.count });
    } catch (err) {
      if (generation === this.generation) this.error.set(err);
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  /** Lokalna aktualizacja wiersza (np. po edycji) bez przeładowania listy. */
  replace(match: (item: T) => boolean, next: T): void {
    this.items.update((list) => list.map((i) => (match(i) ? next : i)));
  }
}

/** „1 234” albo „1000+” dla licznika z limitem. */
export function formatCount(
  count: { count: number; capped: boolean } | null,
  locale: string,
): string {
  if (!count) return '';
  const n = new Intl.NumberFormat(locale).format(count.count);
  return count.capped ? `${n}+` : n;
}
