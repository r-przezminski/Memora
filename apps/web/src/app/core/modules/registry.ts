import type { IconName } from '../ui/icon';
import { InjectionToken } from '@angular/core';
import type { LoadChildrenCallback, Route, Routes } from '@angular/router';
import { authGuard } from '../auth/guards';

// Rejestr modułów (pkt 2 specyfikacji): trasa i pozycja menu w jednym wpisie. Routing i menu
// powstają wyłącznie z rejestru, więc nowy moduł (np. diagramy w fazie 6) dodaje się jednym
// wpisem, bez zmian w powłoce.

export interface ModuleNav {
  /** Klucz tłumaczenia etykiety. */
  readonly labelKey: string;
  /** Nazwa ikony Material Symbols. */
  readonly icon: IconName;
  /** Kolejność w menu (rosnąco). */
  readonly order: number;
}

export interface FeatureModule {
  readonly id: string;
  /** Ścieżka względem korzenia ('' = strona startowa). */
  readonly path: string;
  readonly loadChildren: LoadChildrenCallback;
  /**
   * 'auth' = tylko zalogowani, w powłoce z menu; 'public' = bez powłoki i bez wymogu sesji
   * (moduł sam zakłada strażników na swoich trasach, np. guestGuard dla logowania).
   */
  readonly access: 'auth' | 'public';
  readonly nav?: ModuleNav;
}

export const MODULE_REGISTRY = new InjectionToken<readonly FeatureModule[]>('MODULE_REGISTRY');

/** Pozycje menu z rejestru, posortowane. */
export function navItems(
  modules: readonly FeatureModule[],
): (ModuleNav & { id: string; link: string })[] {
  return modules
    .filter(
      (m): m is FeatureModule & { nav: ModuleNav } => m.access === 'auth' && m.nav !== undefined,
    )
    .map((m) => ({ ...m.nav, id: m.id, link: `/${m.path}` }))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

/**
 * Trasy z rejestru: moduły 'public' na najwyższym poziomie, moduły 'auth' jako dzieci powłoki
 * (layout z menu). Na końcu przekierowanie nieznanych adresów na start.
 */
export function routesFromModules(
  modules: readonly FeatureModule[],
  shell: Route['loadComponent'],
): Routes {
  const toRoute = (m: FeatureModule): Route => ({
    path: m.path,
    loadChildren: m.loadChildren,
    data: { moduleId: m.id },
  });
  return [
    ...modules.filter((m) => m.access === 'public').map(toRoute),
    {
      path: '',
      loadComponent: shell,
      canMatch: [authGuard],
      children: modules.filter((m) => m.access === 'auth').map(toRoute),
    },
    { path: '**', redirectTo: '' },
  ];
}
