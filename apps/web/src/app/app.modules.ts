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
    id: 'study',
    path: 'study',
    access: 'auth',
    nav: { labelKey: 'nav.study', icon: 'school', order: 5 },
    loadChildren: () => import('./features/study/study.routes').then((m) => m.STUDY_ROUTES),
  },
  {
    id: 'library',
    path: 'library',
    access: 'auth',
    nav: { labelKey: 'nav.library', icon: 'local_library', order: 10 },
    loadChildren: () => import('./features/library/library.routes').then((m) => m.LIBRARY_ROUTES),
    resources: [
      {
        // Kotwice dokumentu: slugi nagłówków (te same, które nadaje podgląd Markdown; D-84).
        type: 'document',
        anchorOptions: async (r) =>
          (await import('./features/library/shared/markdown'))
            .documentHeadings(r.bodyMd ?? '')
            .map((h) => ({ value: h.slug, label: h.text })),
      },
    ],
  },
  {
    id: 'diagrams',
    path: 'diagrams',
    access: 'auth',
    nav: { labelKey: 'diagrams.nav', icon: 'account_tree', order: 12 },
    i18nScope: 'diagrams',
    loadChildren: () =>
      import('./features/diagrams/diagrams.routes').then((m) => m.DIAGRAMS_ROUTES),
    resources: [
      {
        // Diagram Mermaid: render po stronie klienta, kotwice węzłów, własny edytor (D-87, D-88).
        type: 'diagram',
        editor: {
          edit: (id) => `/diagrams/${id}`,
          create: (folderId) => ({ path: '/diagrams/new', query: { folder: folderId } }),
        },
        view: () => import('./features/diagrams/diagram-view').then((m) => m.DiagramView),
        anchorOptions: async (r) =>
          (await import('./features/diagrams/mermaid')).flowchartNodes(r.bodyMd ?? ''),
      },
    ],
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
