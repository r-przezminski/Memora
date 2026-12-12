import { Component, computed, inject, signal, type OnInit } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiClient } from '../../core/api/api-client';
import { SessionService } from '../../core/auth/session.service';
import type { StudyCounts } from '../study/study-types';

/** Strona startowa: powitanie i liczniki powtórek na dziś ze skrótem do nauki. */
@Component({
  selector: 'app-home',
  imports: [MatCardModule, MatButtonModule, MatIconModule, RouterLink, TranslocoPipe],
  template: `
    <h1>{{ 'home.title' | transloco: { name: name() } }}</h1>
    <mat-card appearance="outlined" class="card">
      <mat-card-content>
        <p>{{ 'home.intro' | transloco }}</p>
        @if (counts(); as c) {
          <p class="counts" [attr.aria-label]="'study.countsLabel' | transloco: c">
            <span class="learning">{{ c.learning }}</span> ·
            <span class="review">{{ c.review }}</span> ·
            <span class="new">{{ c.new }}</span>
          </p>
        }
      </mat-card-content>
      <mat-card-actions>
        <a mat-flat-button routerLink="/study"
          ><mat-icon aria-hidden="true">school</mat-icon>{{ 'home.study' | transloco }}</a
        >
        <a mat-button routerLink="/library">{{ 'home.library' | transloco }}</a>
      </mat-card-actions>
    </mat-card>
  `,
  styles: `
    .card {
      max-width: 640px;
    }
    .counts {
      font: var(--mat-sys-headline-small);
    }
    .learning {
      color: var(--mat-sys-error);
    }
    .review {
      color: var(--mat-sys-primary);
    }
    .new {
      color: var(--mat-sys-tertiary);
    }
  `,
})
export class HomePage implements OnInit {
  private readonly session = inject(SessionService);
  private readonly api = inject(ApiClient);
  protected readonly name = computed(() => this.session.profile()?.displayName ?? '');
  protected readonly counts = signal<StudyCounts | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.counts.set(await this.api.get('/api/v1/study/counts'));
    } catch {
      this.counts.set(null);
    }
  }
}
