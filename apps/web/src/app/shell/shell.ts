import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { map } from 'rxjs';
import { SessionService } from '../core/auth/session.service';
import { LANGS, LanguageService, type Lang } from '../core/i18n/i18n';
import { MODULE_REGISTRY, navItems } from '../core/modules/registry';
import { ThemeService, type ThemeMode } from '../core/theme/theme.service';
import { NotifyService } from '../core/ui/notify.service';

// Powłoka dla zalogowanych: pasek z menu użytkownika, języka i motywu oraz nawigacja z rejestru
// modułów (na wąskich ekranach wysuwana).
@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatToolbarModule,
    MatSidenavModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatTooltipModule,
    TranslocoPipe,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly session = inject(SessionService);
  protected readonly language = inject(LanguageService);
  protected readonly theme = inject(ThemeService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);

  protected readonly nav = navItems(inject(MODULE_REGISTRY));
  protected readonly langs = LANGS;
  protected readonly themes: readonly ThemeMode[] = ['system', 'light', 'dark'];
  protected readonly handset = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 799px)')
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );
  protected readonly userLabel = computed(() => {
    const p = this.session.profile();
    return p?.displayName || p?.email || '';
  });

  protected setLang(lang: Lang): void {
    this.language.set(lang);
  }

  protected async signOut(): Promise<void> {
    try {
      await this.session.signOut();
    } catch (err) {
      this.notify.error(err);
    }
    await this.router.navigateByUrl('/auth/login');
  }
}
