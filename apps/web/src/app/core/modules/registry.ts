import type { IconName } from '../ui/icon';
import { InjectionToken, type Type } from '@angular/core';
import type { SourceAnchor } from '@memora/notes';
import type { ResponseOf } from '../api/api-client';
import type { LoadChildrenCallback, Route, Routes } from '@angular/router';
import { authGuard } from '../auth/guards';

// Rejestr modułów (pkt 2 specyfikacji): trasa, pozycja menu i obsługa typów zasobów w jednym
// wpisie. Routing, menu i widoki zasobów powstają wyłącznie z rejestru, więc nowy moduł (np.
// diagramy w fazie 6) dodaje się jednym wpisem, bez zmian w powłoce i w innych modułach.

export interface ModuleNav {
  /** Klucz tłumaczenia etykiety. */
  readonly labelKey: string;
  /** Nazwa ikony (AppIcon). */
  readonly icon: IconName;
  /** Kolejność w menu (rosnąco). */
  readonly order: number;
}

/** Pełny zasób z API (GET /resources/{id}). */
export type ResourceDto = ResponseOf<'/api/v1/resources/{id}', 'get'>;

/** Gdzie wyświetlany jest widok zasobu. */
export type ResourceViewContext = 'library' | 'study';

/**
 * Kontrakt widoku zasobu zgłoszonego przez moduł (D-86): komponent dostaje te wejścia przez
 * NgComponentOutlet. Kotwica tylko w nauce (źródło karty), w bibliotece null.
 */
export interface ResourceViewInputs {
  readonly resource: ResourceDto;
  readonly anchor: SourceAnchor | null;
  readonly context: ResourceViewContext;
}

/** Podpowiedź kotwicy w edytorze notatki (wartość wpisywana w pole i czytelny opis). */
export interface AnchorOption {
  readonly value: string;
  readonly label: string;
}

/** Strony edycji zasobów danego typu, jeśli moduł ma własny edytor. */
export interface ResourceEditorLinks {
  /** Edycja istniejącego zasobu. */
  edit(id: string): string;
  /** Nowy zasób (opcjonalnie od razu w folderze). */
  create(folderId: string | null): {
    readonly path: string;
    readonly query: Readonly<Record<string, string | null>>;
  };
}

/**
 * Wkład modułu dla typu zasobu (punkt rozszerzeń, D-86): biblioteka, nauka i edytor notatki pytają
 * rejestr ogólnie, więc moduł (np. diagramy) dodaje obsługę typu bez zmian w tych ekranach.
 * Komponenty i dane ładowane leniwie (osobne chunki modułu).
 */
export interface ResourceContribution {
  /** Typ zasobu (resources.type). */
  readonly type: string;
  /** Widok zasobu: panel źródła w nauce i podgląd na stronie zasobu w bibliotece. */
  readonly view?: () => Promise<Type<unknown>>;
  /** Własny edytor zamiast ogólnej strony zasobu w bibliotece. */
  readonly editor?: ResourceEditorLinks;
  /** Podpowiedzi kotwic przy notatce z tym zasobem jako źródłem. */
  readonly anchorOptions?: (resource: ResourceDto) => Promise<readonly AnchorOption[]>;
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
  /**
   * Zakres tłumaczeń modułu (public/i18n/<zakres>/<lang>.json): wczytywany razem z głównym
   * słownikiem, klucze „<zakres>.*” (także etykieta w menu).
   */
  readonly i18nScope?: string;
  /** Obsługa typów zasobów (widoki, edytor, kotwice); patrz ResourceContribution. */
  readonly resources?: readonly ResourceContribution[];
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
