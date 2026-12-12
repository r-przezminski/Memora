import type { Routes } from '@angular/router';

export const STUDY_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./start').then((m) => m.StudyStartPage) },
  {
    path: 'session',
    loadComponent: () => import('./session-page').then((m) => m.StudySessionPage),
  },
];
