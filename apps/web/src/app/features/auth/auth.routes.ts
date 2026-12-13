import type { Routes } from '@angular/router';
import { guestGuard } from '../../core/auth/guards';

// Ekrany konta (moduł 'public'): logowanie i rejestracja tylko bez sesji; strony docelowe linków
// z maili (weryfikacja, reset hasła) działają zawsze.
export const AUTH_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  {
    path: 'login',
    canMatch: [guestGuard],
    loadComponent: () => import('./login').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    canMatch: [guestGuard],
    loadComponent: () => import('./register').then((m) => m.RegisterPage),
  },
  {
    path: 'check-email',
    loadComponent: () => import('./check-email').then((m) => m.CheckEmailPage),
  },
  { path: 'verified', loadComponent: () => import('./verified').then((m) => m.VerifiedPage) },
  {
    path: 'forgot',
    canMatch: [guestGuard],
    loadComponent: () => import('./forgot').then((m) => m.ForgotPage),
  },
  { path: 'reset', loadComponent: () => import('./reset').then((m) => m.ResetPage) },
  {
    path: 'unavailable',
    loadComponent: () => import('./unavailable').then((m) => m.UnavailablePage),
  },
];
