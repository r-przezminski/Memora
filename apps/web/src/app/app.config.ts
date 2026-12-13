import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  type ApplicationConfig,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { APP_MODULES } from './app.modules';
import { routes } from './app.routes';
import { sessionExpiredInterceptor } from './core/auth/guards';
import { LanguageService, provideI18n } from './core/i18n/i18n';
import { MODULE_REGISTRY } from './core/modules/registry';
import { ThemeService } from './core/theme/theme.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch(), withInterceptors([sessionExpiredInterceptor])),
    ...provideI18n(),
    { provide: MODULE_REGISTRY, useValue: APP_MODULES },
    provideAppInitializer(() => {
      inject(ThemeService); // ustawia motyw (klasa dark, color-scheme) przed pierwszym renderem
      inject(LanguageService); // ustawia <html lang> zgodnie z wybranym językiem
    }),
  ],
};
