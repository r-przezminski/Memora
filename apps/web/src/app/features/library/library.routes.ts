import type { Routes } from '@angular/router';

export const LIBRARY_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./library').then((m) => m.LibraryPage) },
  { path: 'tags', loadComponent: () => import('./tags/tags').then((m) => m.TagsPage) },
  {
    path: 'import',
    loadComponent: () => import('./import/import-start').then((m) => m.ImportStartPage),
  },
  {
    path: 'import/:id',
    loadComponent: () => import('./import/import-job').then((m) => m.ImportJobPage),
  },
  {
    path: 'resources/new',
    loadComponent: () => import('./resources/resource-edit').then((m) => m.ResourceEditPage),
  },
  {
    path: 'resources/:id',
    loadComponent: () => import('./resources/resource-edit').then((m) => m.ResourceEditPage),
  },
  {
    path: 'notes/new',
    loadComponent: () => import('./notes/note-edit').then((m) => m.NoteEditPage),
  },
  {
    path: 'notes/:id',
    loadComponent: () => import('./notes/note-edit').then((m) => m.NoteEditPage),
  },
];
