import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { authGuard, guestGuard, safeReturnUrl, sessionExpiredInterceptor } from './guards';
import { SessionService } from './session.service';

@Component({ template: '' })
class Blank {}

/** Nawigacja jest asynchroniczna: czekamy, aż strażnik wyśle żądanie. */
async function nextRequest(http: HttpTestingController, url: string) {
  for (let i = 0; i < 50; i++) {
    const [found] = http.match(url);
    if (found) return found;
    await new Promise((r) => setTimeout(r));
  }
  throw new Error(`no request to ${url}`);
}

const profile = {
  id: '00000000-0000-7000-8000-000000000001',
  email: 'a@example.com',
  emailVerified: true,
  displayName: null,
  timezone: 'UTC',
  dayStartHour: 4,
};

describe('auth guards', () => {
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'auth/login', component: Blank },
          { path: 'auth/unavailable', component: Blank },
          { path: 'auth/register', canMatch: [guestGuard], component: Blank },
          { path: '', component: Blank },
          { path: 'private/page', canMatch: [authGuard], component: Blank },
        ]),
        provideHttpClient(withInterceptors([sessionExpiredInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  it('safeReturnUrl accepts only internal paths (no open redirect)', () => {
    expect(safeReturnUrl('/settings?x=1')).toBe('/settings?x=1');
    for (const bad of [
      '//evil.example',
      'https://evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '',
      null,
      undefined,
    ])
      expect(safeReturnUrl(bad), String(bad)).toBe('/');
  });

  it('without a session the guard checks /me once and redirects to login with returnUrl', async () => {
    const nav = router.navigateByUrl('/private/page');
    (await nextRequest(http, '/api/v1/me')).flush(
      { code: 'UNAUTHORIZED' },
      { status: 401, statusText: 'x' },
    );
    await nav;
    expect(router.url).toBe('/auth/login?returnUrl=%2Fprivate%2Fpage');
    expect(TestBed.inject(SessionService).status()).toBe('anonymous');
  });

  it('API unavailable at start (network, 5xx): unavailable page with returnUrl, not login (D-98)', async () => {
    const session = TestBed.inject(SessionService);
    const nav = router.navigateByUrl('/private/page');
    (await nextRequest(http, '/api/v1/me')).error(new ProgressEvent('error'));
    await nav;
    expect(router.url).toBe('/auth/unavailable?returnUrl=%2Fprivate%2Fpage');
    expect(session.status()).toBe('unavailable');

    // Guest page too: login would not work without the API either.
    const guest = router.navigateByUrl('/auth/register');
    (await nextRequest(http, '/api/v1/me')).flush('x', { status: 503, statusText: 'x' });
    await guest;
    expect(router.url).toBe('/auth/unavailable?returnUrl=%2Fauth%2Fregister');

    // API back with a valid session: the guard checks again and lets the user in.
    const back = router.navigateByUrl('/private/page');
    (await nextRequest(http, '/api/v1/me')).flush(profile);
    await back;
    expect(router.url).toBe('/private/page');
    expect(session.status()).toBe('authenticated');
  });

  it('with a session the guard lets the user in', async () => {
    const nav = router.navigateByUrl('/private/page');
    (await nextRequest(http, '/api/v1/me')).flush(profile);
    await nav;
    expect(router.url).toBe('/private/page');
  });

  it('a signed-in user opening a guest page after a fresh load is sent home', async () => {
    // Sesja nieznana → strażnik czeka na /me, a dopiero potem buduje przekierowanie.
    const nav = router.navigateByUrl('/auth/register');
    (await nextRequest(http, '/api/v1/me')).flush(profile);
    await nav;
    expect(router.url).toBe('/');
  });

  it('a 401 from any API call ends the session and sends the user to login', async () => {
    const session = TestBed.inject(SessionService);
    session.setProfile(profile);
    await router.navigateByUrl('/private/page');
    const call = firstValueFrom(TestBed.inject(HttpClient).get('/api/v1/folders')).catch(
      () => 'failed',
    );
    http
      .expectOne('/api/v1/folders')
      .flush({ code: 'UNAUTHORIZED' }, { status: 401, statusText: 'x' });
    expect(await call).toBe('failed');
    await TestBed.inject(Router).navigated;
    await new Promise((r) => setTimeout(r));
    expect(session.status()).toBe('anonymous');
    expect(router.url).toBe('/auth/login?returnUrl=%2Fprivate%2Fpage');
  });
});
