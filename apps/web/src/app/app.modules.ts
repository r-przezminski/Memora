import type { FeatureModule } from './core/modules/registry';

// Rejestr modułów aplikacji (jedyne miejsce, które dodaje trasy i pozycje menu).
export const APP_MODULES: readonly FeatureModule[] = [
  {
    id: 'auth',
    path: 'auth',
    access: 'public',
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    id: 'home',
    path: '',
    access: 'auth',
    nav: { labelKey: 'nav.home', icon: 'home', order: 0 },
    loadChildren: () => import('./features/home/home.routes').then((m) => m.HOME_ROUTES),
  },
  {
    id: 'library',
    path: 'library',
    access: 'auth',
    nav: { labelKey: 'nav.library', icon: 'local_library', order: 10 },
    loadChildren: () => import('./features/library/library.routes').then((m) => m.LIBRARY_ROUTES),
  },
  {
    id: 'settings',
    path: 'settings',
    access: 'auth',
    nav: { labelKey: 'nav.settings', icon: 'settings', order: 100 },
    loadChildren: () =>
      import('./features/settings/settings.routes').then((m) => m.SETTINGS_ROUTES),
  },
];
