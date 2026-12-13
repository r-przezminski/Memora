import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTestI18n } from '../../../testing/i18n.testing';
import { retryDelayMs, UnavailablePage } from './unavailable';

@Component({ template: '' })
class Blank {}

describe('UnavailablePage (D-98)', () => {
  it('backs off from 2 s up to 30 s', () => {
    expect([0, 1, 2, 3, 4, 10].map(retryDelayMs)).toEqual([2000, 4000, 8000, 16000, 30000, 30000]);
  });

  it('retry: still down → stays; API back → returns to the requested page', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'auth/unavailable', component: UnavailablePage },
          { path: 'library', component: Blank },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestI18n(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/auth/unavailable?returnUrl=%2Flibrary');
    const fixture = TestBed.createComponent(UnavailablePage);
    fixture.componentRef.setInput('returnUrl', '/library');
    fixture.detectChanges();
    const button = () => fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const wait = () => new Promise((r) => setTimeout(r));

    button().click();
    http.expectOne('/api/v1/me').error(new ProgressEvent('error'));
    await wait();
    expect(router.url).toBe('/auth/unavailable?returnUrl=%2Flibrary');

    button().click();
    http.expectOne('/api/v1/me').flush({
      id: '00000000-0000-7000-8000-000000000001',
      email: 'a@example.com',
      emailVerified: true,
      displayName: null,
      timezone: 'UTC',
      dayStartHour: 4,
    });
    for (let i = 0; i < 20 && router.url !== '/library'; i++) await wait();
    expect(router.url).toBe('/library');
    fixture.destroy();
  });
});
