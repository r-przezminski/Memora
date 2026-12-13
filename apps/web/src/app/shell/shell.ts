import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmSidebarImports, HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { SessionService } from '../core/auth/session.service';
import { LANGS, LanguageService, type Lang } from '../core/i18n/i18n';
import { MODULE_REGISTRY, navItems } from '../core/modules/registry';
import { AnswerOutbox } from '../core/outbox/answer-outbox';
import { ThemeService, type ThemeMode } from '../core/theme/theme.service';
import { confirm } from '../core/ui/confirm-dialog';
import { AppIcon } from '../core/ui/icon';
import { NotifyService } from '../core/ui/notify.service';

// Powłoka dla zalogowanych (próba Spartana): panel boczny z nawigacją z rejestru modułów
// (na wąskich ekranach wysuwany jako arkusz), pasek z menu skrzynki, języka, motywu i użytkownika.
@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    HlmSidebarImports,
    HlmButtonImports,
    HlmDropdownMenuImports,
    HlmTooltipImports,
    HlmBadgeImports,
    AppIcon,
    TranslocoPipe,
  ],
  templateUrl: './shell.html',
})
export class Shell {
  protected readonly session = inject(SessionService);
  protected readonly language = inject(LanguageService);
  protected readonly theme = inject(ThemeService);
  protected readonly sidebar = inject(HlmSidebarService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly dialog = inject(HlmDialogService);
  protected readonly outbox = inject(AnswerOutbox);

  protected readonly nav = navItems(inject(MODULE_REGISTRY));
  protected readonly langs = LANGS;
  protected readonly themes: readonly ThemeMode[] = ['system', 'light', 'dark'];
  protected readonly unsent = computed(
    () => this.outbox.pendingCount() + this.outbox.failed().length,
  );
  protected readonly userLabel = computed(() => {
    const p = this.session.profile();
    return p?.displayName || p?.email || '';
  });

  protected setLang(lang: Lang): void {
    this.language.set(lang);
  }

  /** Na telefonie wybór pozycji zamyka arkusz z nawigacją. */
  protected closeMobileNav(): void {
    if (this.sidebar.isMobile()) this.sidebar.setOpenMobile(false);
  }

  protected toggleNav(): void {
    this.sidebar.toggleSidebar();
  }

  protected async signOut(): Promise<void> {
    // Niewysłane odpowiedzi (D-82): najpierw próba wysłania, potem świadoma decyzja – nigdy po cichu.
    if (this.unsent() > 0) {
      const left = (await this.outbox.flush()) + this.outbox.failed().length;
      if (left > 0) {
        const ok = await confirm(this.dialog, {
          titleKey: 'outbox.signOutTitle',
          messageKey: 'outbox.signOutBody',
          params: { n: left },
          confirmKey: 'auth.signOut',
        });
        if (!ok) return;
        this.outbox.clear();
      }
    }
    try {
      await this.session.signOut();
    } catch (err) {
      this.notify.error(err);
    }
    await this.router.navigateByUrl('/auth/login');
  }
}
