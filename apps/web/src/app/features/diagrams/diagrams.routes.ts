import type { Routes } from '@angular/router';

// Trasy modułu diagramów (D-88): lista i edytor (nowy albo istniejący diagram).
export const DIAGRAMS_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./diagram-list').then((m) => m.DiagramListPage) },
  { path: 'new', loadComponent: () => import('./diagram-edit').then((m) => m.DiagramEditPage) },
  { path: ':id', loadComponent: () => import('./diagram-edit').then((m) => m.DiagramEditPage) },
];
