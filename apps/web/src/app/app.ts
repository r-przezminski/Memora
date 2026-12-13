import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HlmToaster } from '@spartan-ng/helm/sonner';
import { ThemeService } from './core/theme/theme.service';

// Korzeń aplikacji: gniazdo routera i kontener powiadomień (Sonner). Powłokę z menu dostają
// moduły 'auth' (rejestr modułów).
@Component({
  imports: [RouterOutlet, HlmToaster],
  selector: 'app-root',
  // Kontener toastów leniwie (@defer): inaczej Sonner, `cn` i część CDK trafiają do bundla startowego.
  // Stan toastów jest globalny, więc komunikat zgłoszony przed załadowaniem pokaże się po nim.
  template: `
    <router-outlet />
    @defer (on idle) {
      <hlm-toaster [theme]="theme.dark() ? 'dark' : 'light'" position="bottom-center" />
    }
  `,
})
export class App {
  protected readonly theme = inject(ThemeService);
}
