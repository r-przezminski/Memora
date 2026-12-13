import { Component, computed, inject, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { AppIcon } from '../../core/ui/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiClient } from '../../core/api/api-client';
import { SessionService } from '../../core/auth/session.service';
import type { StudyCounts } from '../study/study-types';

/** Strona startowa: powitanie i liczniki powtórek na dziś ze skrótem do nauki. */
@Component({
  selector: 'app-home',
  imports: [HlmCardImports, HlmButtonImports, AppIcon, RouterLink, TranslocoPipe],
  template: `
    <h1>{{ 'home.title' | transloco: { name: name() } }}</h1>
    <section hlmCard class="max-w-xl">
      <div hlmCardContent class="grid gap-2">
        <p class="m-0 text-muted-foreground">{{ 'home.intro' | transloco }}</p>
        @if (counts(); as c) {
          <p
            class="m-0 text-2xl font-semibold tabular-nums"
            [attr.aria-label]="'study.countsLabel' | transloco: c"
          >
            <span class="text-destructive">{{ c.learning }}</span> ·
            <span class="text-primary">{{ c.review }}</span> ·
            <span class="text-chart-2">{{ c.new }}</span>
          </p>
        }
      </div>
      <div hlmCardFooter class="gap-2">
        <a hlmBtn routerLink="/study"><app-icon name="school" />{{ 'home.study' | transloco }}</a>
        <a hlmBtn variant="ghost" routerLink="/library">{{ 'home.library' | transloco }}</a>
      </div>
    </section>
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
