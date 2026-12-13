import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, type Routes } from '@angular/router';
import { provideTestI18n } from '../testing/i18n.testing';
import { APP_MODULES } from './app.modules';
import { routes } from './app.routes';
import { SessionService } from './core/auth/session.service';
import {
  MODULE_REGISTRY,
  navItems,
  routesFromModules,
  type FeatureModule,
} from './core/modules/registry';
import { Shell } from './shell/shell';

// Rejestr modułów: trasy i menu powstają wyłącznie z rejestru – nowy moduł (tu fikcyjny)
// pojawia się w menu i w routingu bez zmian w powłoce.

@Component({ template: '<p id="fake">fake module page</p>' })
class FakePage {}

const FAKE: FeatureModule = {
  id: 'fake',
  path: 'fake',
  access: 'auth',
  nav: { labelKey: 'nav.fake', icon: 'science', order: 50 },
  loadChildren: async (): Promise<Routes> => [{ path: '', component: FakePage }],
};

describe('module registry', () => {
  it('builds public routes at the top level and auth routes under the guarded shell', () => {
    const shellRoute = routes.find((r) => r.path === '' && r.children);
    expect(shellRoute?.canMatch).toHaveLength(1);
    expect(shellRoute?.children?.map((r) => r.path)).toEqual(
      APP_MODULES.filter((m) => m.access === 'auth').map((m) => m.path),
    );
    expect(routes.find((r) => r.path === 'auth')?.loadChildren).toBeTypeOf('function');
    expect(routes.at(-1)).toEqual({ path: '**', redirectTo: '' });
  });

  it('a new module appears in the menu and the router without touching the shell', async () => {
    const modules = [...APP_MODULES, FAKE];
    // Kolejność z pola order (fikcyjny: 50, między biblioteką: 10 a ustawieniami: 100), niezależnie
    // od tego, ile modułów ma aplikacja.
    const ids = navItems(modules).map((n) => n.id);
    expect(ids.indexOf('fake')).toBeGreaterThan(ids.indexOf('library'));
    expect(ids.indexOf('fake')).toBeLessThan(ids.indexOf('settings'));
    expect(navItems(modules).find((n) => n.id === 'fake')?.link).toBe('/fake');

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routesFromModules(modules, async () => Shell)),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestI18n({ nav: { fake: 'Fikcyjny' } }),
        { provide: MODULE_REGISTRY, useValue: modules },
      ],
    });
    TestBed.inject(SessionService).setProfile({
      id: '00000000-0000-7000-8000-000000000001',
      email: 'a@example.com',
      emailVerified: true,
      displayName: 'Ala',
      timezone: 'Europe/Warsaw',
      dayStartHour: 4,
    });
    const fixture = TestBed.createComponent(Shell);
    await fixture.whenStable();
    const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll('nav a')].map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
    ]);
    // Menu powłoki = pozycje z rejestru (brakujące tłumaczenia testowy Transloco zwraca jako klucz).
    expect(links).toEqual(
      navItems(modules).map((n) => [n.id === 'fake' ? 'Fikcyjny' : n.labelKey, n.link]),
    );
    expect(links).toContainEqual(['Fikcyjny', '/fake']);
  });
});
