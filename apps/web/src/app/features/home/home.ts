import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { SessionService } from '../../core/auth/session.service';

/** Strona startowa (biblioteka i nauka dojdą w kolejnych etapach jako osobne moduły). */
@Component({
  selector: 'app-home',
  imports: [MatCardModule, MatButtonModule, RouterLink, TranslocoPipe],
  template: `
    <h1>{{ 'home.title' | transloco: { name: name() } }}</h1>
    <mat-card appearance="outlined" class="card">
      <mat-card-content>
        <p>{{ 'home.intro' | transloco }}</p>
      </mat-card-content>
      <mat-card-actions>
        <a mat-button routerLink="/settings">{{ 'nav.settings' | transloco }}</a>
      </mat-card-actions>
    </mat-card>
  `,
  styles: `
    .card {
      max-width: 640px;
    }
  `,
})
export class HomePage {
  private readonly session = inject(SessionService);
  protected readonly name = computed(() => this.session.profile()?.displayName ?? '');
}
