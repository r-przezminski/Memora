import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiClient, buildUrl } from './api-client';
import { ApiProblem } from './problem';

describe('ApiClient', () => {
  let api: ApiClient;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('fills path parameters (encoded), query and body; sends cookies', async () => {
    const pending = api.patch('/api/v1/notes/{id}', {
      params: { id: 'a/b?c' },
      body: { fields: { front: 'x', back: 'y' } },
    });
    const req = http.expectOne('/api/v1/notes/a%2Fb%3Fc');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual({ fields: { front: 'x', back: 'y' } });
    req.flush({ id: '1' });
    await expect(pending).resolves.toEqual({ id: '1' });
    expect(() => buildUrl('/api/v1/notes/{id}', {})).toThrow('missing path parameter "id"');
  });

  it('turns Problem Details into ApiProblem with issues and Retry-After', async () => {
    const pending = api.post('/api/v1/folders', { body: { name: '' } });
    http.expectOne('/api/v1/folders').flush(
      {
        type: 'about:blank',
        title: 'Invalid input',
        status: 400,
        code: 'INVALID_INPUT',
        issues: [{ path: 'body.name', message: 'too short' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    const err = await pending.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiProblem);
    expect(err).toMatchObject({ status: 400, code: 'INVALID_INPUT' });
    expect((err as ApiProblem).issuesFor('name')).toEqual([
      { path: 'body.name', message: 'too short' },
    ]);

    const limited = api.get('/api/v1/me');
    http
      .expectOne('/api/v1/me')
      .flush(
        { code: 'RATE_LIMITED', title: 'Too many requests' },
        { status: 429, statusText: 'x', headers: { 'Retry-After': '7' } },
      );
    await expect(limited).rejects.toMatchObject({ status: 429, retryAfterSeconds: 7 });

    const offline = api.get('/api/v1/me');
    http.expectOne('/api/v1/me').error(new ProgressEvent('error'));
    await expect(offline).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
  });
});
