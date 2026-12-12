import { Component, computed, effect, inject, signal, untracked, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiClient, type ResponseOf } from '../../core/api/api-client';
import { NotifyService } from '../../core/ui/notify.service';
import { FoldersStore } from '../library/data/folders.store';
import { FolderSelect } from '../library/shared/folder-select';
import {
  sourceParam,
  sourceQuery,
  type CramOrder,
  type StudyCounts,
  type StudySource,
} from './study-types';

// Ekran startowy nauki (pkt 5 specyfikacji): liczniki (nauka / powtórki / nowe) i pozostałe limity
// dla wybranego źródła; „Ucz się” według harmonogramu albo wyraźnie oznaczony cram.

type SavedFilter = ResponseOf<'/api/v1/saved-filters', 'get'>[number];

@Component({
  selector: 'app-study-start',
  imports: [
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatRadioModule,
    MatSelectModule,
    FolderSelect,
    TranslocoPipe,
  ],
  templateUrl: './start.html',
  styleUrl: './start.scss',
})
export class StudyStartPage implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly folders = inject(FoldersStore);

  protected readonly kind = signal<StudySource['kind']>('all');
  protected readonly folderId = signal<string | null>(null);
  protected readonly savedId = signal<string | null>(null);
  protected readonly saved = signal<SavedFilter[]>([]);
  protected readonly counts = signal<StudyCounts | null>(null);
  protected readonly loading = signal(false);
  protected readonly cramOrder = signal<CramOrder>('random');
  protected readonly cramLimit = signal<number>(50);

  protected readonly source = computed<StudySource | null>(() => {
    const kind = this.kind();
    if (kind === 'all') return { kind };
    const id = kind === 'folder' ? this.folderId() : this.savedId();
    return id ? { kind, id } : null;
  });
  protected readonly due = computed(() => {
    const c = this.counts();
    return c ? c.learning + c.review + c.new : 0;
  });
  protected readonly remaining = computed(() => {
    const c = this.counts();
    return c
      ? {
          newLeft: Math.max(0, c.limits.newPerDay - c.doneToday.new),
          newLimit: c.limits.newPerDay,
          reviewLeft: Math.max(0, c.limits.reviewsPerDay - c.doneToday.review),
          reviewLimit: c.limits.reviewsPerDay,
        }
      : null;
  });

  constructor() {
    effect(() => {
      const source = this.source();
      untracked(() => void this.loadCounts(source));
    });
  }

  async ngOnInit(): Promise<void> {
    void this.folders.load().catch(() => undefined);
    try {
      this.saved.set(
        (await this.api.get('/api/v1/saved-filters')).filter((f) => f.target === 'card'),
      );
    } catch {
      this.saved.set([]);
    }
  }

  private async loadCounts(source: StudySource | null): Promise<void> {
    if (!source) {
      this.counts.set(null);
      return;
    }
    this.loading.set(true);
    try {
      this.counts.set(await this.api.get('/api/v1/study/counts', { query: sourceQuery(source) }));
    } catch (err) {
      this.notify.error(err);
    } finally {
      this.loading.set(false);
    }
  }

  protected start(): void {
    const source = this.source();
    if (source)
      void this.router.navigate(['/study/session'], {
        queryParams: { source: sourceParam(source) },
      });
  }

  protected cram(): void {
    const source = this.source();
    if (!source) return;
    const limit = Math.max(1, Math.min(200, Math.trunc(Number(this.cramLimit())) || 50));
    void this.router.navigate(['/study/session'], {
      queryParams: { source: sourceParam(source), mode: 'cram', order: this.cramOrder(), limit },
    });
  }
}
