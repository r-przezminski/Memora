# Wdrożenie w kontenerach (D-99)

## Obrazy

Jeden plik `docker/app.Dockerfile`, trzy cele (bazowy `node:24-bookworm-slim`, użytkownik `node`):

| Cel       | Obraz            | Zawartość                                                     | Uruchomienie                                                            |
| --------- | ---------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `api`     | `memora/api`     | `dist` API, produkcyjne `node_modules` (`pnpm deploy --prod`) | API: domyślne `CMD`; worker: `node --enable-source-maps dist/worker.js` |
| `migrate` | `memora/migrate` | dbmate (wersja z lockfile) i `db/*.sql`                       | jednorazowo przed startem API (`up`)                                    |
| `web`     | `memora/web`     | build frontu z prekompresją (brotli, gzip) i `server.mjs`     | jedyne publiczne wejście                                                |

```bash
docker build -f docker/app.Dockerfile --target api -t memora/api:local .
docker build -f docker/app.Dockerfile --target migrate -t memora/migrate:local .
docker build -f docker/app.Dockerfile --target web -t memora/web:local .
```

Dockerfile działa z BuildKit i z klasycznym builderem (bez cache mount). `docker compose build` wymaga komponentu `buildx`; bez niego budujemy jak wyżej i uruchamiamy compose z `--no-build`.

## Serwer web (`apps/web/server.mjs`)

- Pliki statyczne: `.br`/`.gz` według `Accept-Encoding`, ETag i 304, pliki z hashem `max-age=31536000, immutable`, reszta `no-cache`, fallback SPA na `index.html`, ochrona przed wyjściem poza katalog.
- `/api/*` przekazywane strumieniowo do `API_UPSTREAM` z `X-Forwarded-For/Proto/Host`. Ten sam origin dla frontu i API: ciasteczko sesji i `connect-src 'self'`.
- Nagłówki bezpieczeństwa z `security-headers.mts` (D-93). `S3_PUBLIC_ORIGIN` trafia do CSP; `PUBLIC_HTTPS=true` włącza HSTS i `upgrade-insecure-requests`.
- `GET /healthz` dla healthchecka. Testy: `apps/web/scripts/server.test.mjs` (w `pnpm test`).

## Compose produkcyjny (`docker-compose.prod.yml`)

```bash
cp .env.prod.example .env.prod      # sekrety: openssl rand -hex 32; plik poza repozytorium
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --no-build --wait
docker compose -f docker-compose.prod.yml --env-file .env.prod --profile monitoring up -d   # Prometheus
```

- **Kolejność:** postgres → `migrate` (musi się udać) → API → worker i web. Redis z hasłem, MinIO z prywatnym bucketem (`minio-init`).
- **Baza:** skrypt `docker/postgres/10-memora-owner.sh` przy pustym wolumenie tworzy właściciela tabel **bez superużytkownika** (`CREATEROLE` dla roli RLS z migracji 012, D-96) i bazę. Rozszerzenia są „trusted”, więc tworzy je właściciel. Konto `postgres` służy tylko do inicjalizacji.
- **Utwardzenie kontenerów aplikacji:** system plików tylko do odczytu (`/tmp` jako tmpfs), `cap_drop: ALL`, `no-new-privileges`, healthchecki (API `/api/health`, worker metryki, web `/healthz`).
- **Logi:** sterownik `json-file`, 5 × 10 MB na usługę. Dłuższa retencja (zalecane 30 dni, jak kopie i usunięte dane) w systemie logów platformy.
- **Metryki:** `METRICS_PORT=9464` w sieci compose (bez publikacji), Prometheus w profilu `monitoring` z `ops/prometheus/alerts.yml`; konfigurację sprawdza `promtool` (wyżej: SUCCESS, 12 reguł). Alertmanager i odbiorcy: konfiguracja platformy.
- **TLS:** kończy zewnętrzny terminator (reverse proxy platformy) przed `web`. Wtedy `PUBLIC_HTTPS=true`, `TRUST_PROXY=2` (terminator i web), a `PUBLIC_URL` i `S3_PUBLIC_ENDPOINT` po `https`. MinIO musi być osiągalny dla przeglądarki pod `S3_PUBLIC_ENDPOINT` (presigned URL).
- **Poczta:** SMTP z `SMTP_USER`/`SMTP_PASSWORD`; w produkcji wymagany STARTTLS (albo `SMTP_SECURE=true` dla portu 465).
- **Skalowanie API:** proces jest bezstanowy (sesje w bazie, limity i kolejki w Redisie): kilka replik `api` za `web` albo równoważenie obciążenia (D-97: ok. 510 żądań/s na proces).

## Kopie zapasowe w tym układzie

`scripts/backup/backup.sh` z `DATABASE_URL` i `S3_*` wskazującymi na usługi compose (porty opublikowane lokalnie albo uruchomienie w sieci compose), harmonogram przez cron hosta, `BACKUP_PASSPHRASE` obowiązkowe, `BACKUP_METRICS_FILE` dla `node_exporter`. Kopię synchronizować poza serwer (inny dostawca albo region). Szczegóły: `backup.md`.

## Próba lokalna (wykonana 2026-12-14)

Plik środowiska z wygenerowanymi sekretami, `NODE_ENV=development` (reguły produkcyjne słusznie wymagają `https`), profile `local` i `monitoring`:

- wszystkie usługi zdrowe (kontenery aplikacji tylko do odczytu), migracje z właścicielem bez superużytkownika;
- przez `web:8080`:
  - CSP i cache frontu, brotli;
  - `/api/health`;
  - rejestracja z linkiem z Mailpita (link przez `localhost:8080`), weryfikacja, logowanie, notatka, liczniki;
  - upload pliku presigned POST do MinIO (204) i przetworzenie w workerze (`ready`, wyciąg);
- role: `memora` bez superużytkownika i bez `BYPASSRLS`, `memora_app` bez `BYPASSRLS`, RLS na 19 tabelach;
- Prometheus: cele `memora-api` i `memora-worker` `up`, 12 reguł zdrowych; `promtool check config` SUCCESS.
- Znalezione i poprawione:
  - `uuid` i `pg` tylko w `devDependencies` API (w obrazie brak modułu; test `runtime-deps.spec.ts` pilnuje teraz importów);
  - opcjonalny peer `vitest` w `better-auth` wciągał vite, sass i jsdom do produkcyjnego drzewa (`.pnpmfile.cjs`; obraz API 619 → 460 MB);
  - brak uwierzytelniania i TLS dla SMTP.
