import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  type OnInit,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiClient } from '../../core/api/api-client';
import { LanguageService } from '../../core/i18n/i18n';
import { NotifyService } from '../../core/ui/notify.service';
import { FoldersStore } from './data/folders.store';
import { CursorPager, formatCount } from './data/pager';
import { TagsStore } from './data/tags.store';
import { pathOf } from './data/tree';
import { RESOURCE_TYPES, TYPE_ICONS, type CardItem, type ResourceItem } from './data/types';
import { FolderTree } from './folders/folder-tree';
import { InfiniteScroll } from './shared/infinite-scroll';
import { FilterBar } from '../../filters/filter-bar';
import { withFolder } from '../../filters/model';
import { decodeFilter, encodeFilter } from '../../filters/url-codec';

// Biblioteka: drzewo folderów + lista zasobów albo kart wybranego folderu (z podfolderami).
// Stan w adresie (?folder=…&tab=cards), więc odświeżenie i „wstecz” zachowują widok.

type Tab = 'resources' | 'cards';
const PAGE = 50;

/** Krótki tekst karty do listy: bez składni luk cloze i Markdown na początku linii. */
export function cardExcerpt(card: Pick<CardItem, 'template' | 'fields'>): string {
  const raw =
    card.template === 'cloze' ? (card.fields['text'] ?? '') : (card.fields['front'] ?? '');
  return raw
    .replace(/\{\{c\d+::(.*?)(?:::.*?)?\}\}/g, '$1')
    .replace(/^[#>*\-\s]+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

@Component({
  selector: 'app-library',
  imports: [
    FolderTree,
    FilterBar,
    InfiniteScroll,
    RouterLink,
    DatePipe,
    MatTabsModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatChipsModule,
    MatProgressBarModule,
    TranslocoPipe,
  ],
  templateUrl: './library.html',
  styleUrl: './library.scss',
})
export class LibraryPage implements OnInit {
  readonly folder = input<string | undefined>();
  readonly tab = input<string | undefined>();
  /** Filtr użytkownika w adresie (skompresowany AST, D-78). */
  readonly f = input<string | undefined>();

  protected readonly folders = inject(FoldersStore);
  protected readonly tags = inject(TagsStore);
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  protected readonly lang = inject(LanguageService).lang;

  protected readonly types = RESOURCE_TYPES;
  protected readonly icons = TYPE_ICONS;
  protected readonly folderId = computed(() => this.folder() ?? null);
  protected readonly activeTab = computed<Tab>(() =>
    this.tab() === 'cards' ? 'cards' : 'resources',
  );
  protected readonly path = computed(() => pathOf(this.folders.folders(), this.folderId()));

  /** Zdekodowany filtr z adresu (null = brak albo dla innej zakładki). */
  protected readonly userFilter = signal<Record<string, unknown> | null>(null);
  private readonly filterReady = signal(false);
  protected readonly target = computed(() => (this.activeTab() === 'cards' ? 'card' : 'resource'));

  /** Filtr wysyłany do API: filtr użytkownika (albo domyślny) z warunkiem folderu. */
  private query(target: 'card' | 'resource'): Record<string, unknown> {
    const base = this.userFilter() ?? { v: 1, target, sort: [{ field: 'updatedAt', dir: 'desc' }] };
    return withFolder(base, this.folderId());
  }

  protected readonly resources = new CursorPager<ResourceItem>((cursor, withCount) =>
    this.api.post('/api/v1/resources/query', {
      body: {
        filter: this.query('resource'),
        limit: PAGE,
        ...(cursor ? { cursor } : {}),
        withCount,
      },
    }),
  );

  protected readonly cards = new CursorPager<CardItem>((cursor, withCount) =>
    this.api.post('/api/v1/cards/query', {
      body: {
        filter: this.query('card'),
        limit: PAGE,
        ...(cursor ? { cursor } : {}),
        withCount,
      },
    }),
  );

  protected readonly pager = computed(() =>
    this.activeTab() === 'cards' ? this.cards : this.resources,
  );
  protected readonly countLabel = computed(() => formatCount(this.pager().count(), this.lang()));

  constructor() {
    // Filtr z adresu → userFilter (dekodowanie asynchroniczne; filtr innej encji jest pomijany).
    effect(() => {
      const encoded = this.f();
      const target = this.target();
      void decodeFilter(encoded).then((value) => {
        const ok =
          value !== null &&
          typeof value === 'object' &&
          (value as Record<string, unknown>)['target'] === target;
        this.userFilter.set(ok ? (value as Record<string, unknown>) : null);
        this.filterReady.set(true);
      });
    });
    // Zmiana folderu, zakładki albo filtra → lista od początku.
    effect(() => {
      this.folderId();
      this.userFilter();
      const pager = this.pager();
      if (!this.filterReady()) return;
      untracked(() => void pager.reset());
    });
    effect(() => {
      const err = this.pager().error();
      if (err) untracked(() => this.notify.error(err));
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      await Promise.all([this.folders.load(), this.tags.load()]);
    } catch (err) {
      this.notify.error(err);
    }
  }

  protected async onFilter(ast: Record<string, unknown> | null): Promise<void> {
    const f = ast ? await encodeFilter(ast) : null;
    await this.router.navigate([], {
      queryParams: { f },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected navigate(params: { folder?: string | null; tab?: Tab }): void {
    void this.router.navigate([], {
      queryParams: {
        folder: params.folder === undefined ? this.folderId() : params.folder,
        tab: (params.tab ?? this.activeTab()) === 'cards' ? 'cards' : null,
      },
    });
  }

  protected excerpt = cardExcerpt;

  protected fileInfo(item: ResourceItem): string {
    if (item.type === 'file') {
      const size =
        item.sizeBytes === null
          ? ''
          : ` · ${new Intl.NumberFormat(this.lang(), { style: 'unit', unit: 'kilobyte', maximumFractionDigits: 0 }).format(item.sizeBytes / 1024)}`;
      return `${item.mime ?? ''}${size}`;
    }
    return item.urlHost ?? '';
  }
}
