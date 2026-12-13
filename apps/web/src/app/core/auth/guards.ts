import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router, type CanMatchFn, type UrlTree } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { SessionService } from './session.service';

// Dostęp do tras i reakcja na wygaśnięcie sesji.

/** Sprawdzenie sesji, gdy jej stan nie jest znany (start) albo API było niedostępne. */
async function ensureSession(session: SessionService): Promise<void> {
  const status = session.status();
  if (status === 'unknown' || status === 'unavailable') await session.refresh().catch(() => {});
}

/** Ekran „serwer niedostępny” z powrotem na żądaną stronę (D-98). */
function unavailable(router: Router, returnUrl: string): UrlTree {
  return router.createUrlTree(['/auth/unavailable'], {
    queryParams: returnUrl === '/' ? {} : { returnUrl },
  });
}

/** Trasa tylko dla zalogowanych: inaczej /auth/login?returnUrl=… (albo ekran niedostępności). */
export const authGuard: CanMatchFn = async (_route, segments): Promise<boolean | UrlTree> => {
  const session = inject(SessionService);
  const router = inject(Router);
  await ensureSession(session);
  if (session.isAuthenticated()) return true;
  const returnUrl = `/${segments.map((s) => s.path).join('/')}`;
  if (session.status() === 'unavailable') return unavailable(router, returnUrl);
  return router.createUrlTree(['/auth/login'], {
    queryParams: returnUrl === '/' ? {} : { returnUrl },
  });
};

/** Trasa tylko dla niezalogowanych (logowanie, rejestracja): zalogowany trafia na start. */
export const guestGuard: CanMatchFn = async (): Promise<boolean | UrlTree> => {
  // inject() tylko przed pierwszym await: później nie ma już kontekstu wstrzykiwania (NG0203).
  const session = inject(SessionService);
  const router = inject(Router);
  // Pełny żądany adres (trasy gości są zagnieżdżone pod /auth).
  const requested = router.currentNavigation()?.extractedUrl.toString() ?? '/';
  await ensureSession(session);
  if (session.status() === 'unavailable') return unavailable(router, requested);
  return session.isAuthenticated() ? router.createUrlTree(['/']) : true;
};

/** /returnUrl tylko jako ścieżka wewnętrzna (bez open redirect). */
export function safeReturnUrl(value: string | null | undefined): string {
  return value && /^\/(?!\/)[^\\]*$/.test(value) ? value : '/';
}

/**
 * 401 z API poza sprawdzaniem sesji i trasami auth: sesja wygasła → stan anonimowy i logowanie
 * z powrotem na bieżącą stronę.
 */
export const sessionExpiredInterceptor: HttpInterceptorFn = (req, next) => {
  const session = inject(SessionService);
  const router = inject(Router);
  return next(req).pipe(
    catchError((err: unknown) => {
      const silent = req.url.startsWith('/api/auth/') || req.url === '/api/v1/me';
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        !silent &&
        session.isAuthenticated()
      ) {
        session.clear();
        void router.navigate(['/auth/login'], { queryParams: { returnUrl: router.url } });
      }
      return throwError(() => err);
    }),
  );
};
