import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injectable,
  input,
  signal,
  type Type,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import type { SourceAnchor } from '@memora/notes';
import {
  MODULE_REGISTRY,
  type AnchorOption,
  type ResourceContribution,
  type ResourceDto,
  type ResourceViewContext,
} from './registry';

// Punkt rozszerzeń dla typów zasobów (D-86): wkłady modułów z rejestru w jednym miejscu.
// Biblioteka, panel źródła i edytor notatki pytają o typ, nie o konkretny moduł.

const LIBRARY_RESOURCE = '/library/resources';

@Injectable({ providedIn: 'root' })
export class ResourceContributions {
  private readonly byType: ReadonlyMap<string, ResourceContribution>;
  private readonly views = new Map<string, Promise<Type<unknown> | null>>();

  constructor() {
    const map = new Map<string, ResourceContribution>();
    for (const module of inject(MODULE_REGISTRY)) {
      for (const c of module.resources ?? []) {
        if (map.has(c.type))
          throw new Error(`resource type "${c.type}" is contributed by more than one module`);
        map.set(c.type, c);
      }
    }
    this.byType = map;
  }

  hasView(type: string): boolean {
    return this.byType.get(type)?.view !== undefined;
  }

  /** Komponent widoku typu (ładowany raz); null, gdy żaden moduł go nie zgłasza. */
  view(type: string): Promise<Type<unknown> | null> {
    const loader = this.byType.get(type)?.view;
    if (!loader) return Promise.resolve(null);
    let pending = this.views.get(type);
    if (!pending) {
      pending = loader();
      this.views.set(type, pending);
    }
    return pending;
  }

  /** Adres strony zasobu: własny edytor modułu albo ogólna strona biblioteki. */
  editLink(type: string, id: string): string {
    return this.byType.get(type)?.editor?.edit(id) ?? `${LIBRARY_RESOURCE}/${id}`;
  }

  /** Adres tworzenia zasobu danego typu (z folderem). */
  createLink(
    type: string,
    folderId: string | null,
  ): { readonly path: string; readonly query: Readonly<Record<string, string | null>> } {
    return (
      this.byType.get(type)?.editor?.create(folderId) ?? {
        path: `${LIBRARY_RESOURCE}/new`,
        query: { type, folder: folderId },
      }
    );
  }

  /** Podpowiedzi kotwic dla zasobu (pusta lista, gdy moduł ich nie zgłasza albo zawiodą). */
  async anchorOptions(resource: ResourceDto): Promise<readonly AnchorOption[]> {
    const fn = this.byType.get(resource.type)?.anchorOptions;
    if (!fn) return [];
    try {
      return await fn(resource);
    } catch {
      return [];
    }
  }
}

/**
 * Widok zasobu z modułu (NgComponentOutlet z wejściami resource/anchor/context). Bez wkładu
 * dla typu pokazuje treść zapasową (ng-content), czyli dotychczasowy widok ekranu.
 */
@Component({
  selector: 'app-resource-view',
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (component(); as c) {
      <ng-container *ngComponentOutlet="c; inputs: inputs()" />
    } @else if (!hasView()) {
      <ng-content />
    }
  `,
})
export class ResourceView {
  readonly resource = input.required<ResourceDto>();
  readonly anchor = input<SourceAnchor | null>(null);
  readonly context = input.required<ResourceViewContext>();

  private readonly contributions = inject(ResourceContributions);
  protected readonly hasView = computed(() => this.contributions.hasView(this.resource().type));
  protected readonly component = signal<Type<unknown> | null>(null);
  protected readonly inputs = computed(() => ({
    resource: this.resource(),
    anchor: this.anchor(),
    context: this.context(),
  }));

  constructor() {
    effect(() => {
      const type = this.resource().type;
      this.component.set(null);
      void this.contributions.view(type).then((c) => {
        if (this.resource().type === type) this.component.set(c);
      });
    });
  }
}
