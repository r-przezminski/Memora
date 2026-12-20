# Memora: kontekst dla Claude Code

Osobista baza wiedzy z fiszkami i powtórkami FSRS, od początku wielo-użytkownikowa. Główna przewaga: fiszka (notatka) jest powiązana ze źródłem (zasób + kotwica). Pełna specyfikacja: `memora-prompt-claude-code.md` (plik właściciela, nieśledzony w git; nie formatować). Decyzje: `DECISIONS.md`.

## Zasady pracy

- Plan przed kodem; każda faza wymaga akceptacji właściciela. Odstępstwa od niezmienników tylko za zgodą i z wpisem w `DECISIONS.md`.
- Weryfikuj, nie zakładaj: w raportach podawaj, co uruchomiono i z jakim wynikiem.
- Testy SQL na prawdziwym PostgreSQL 17. Mocki tylko dla czystych funkcji.
- Małe commity po angielsku; zmiana schematu = nowa migracja.
- Komentarze i dokumentacja po polsku; identyfikatory, błędy API i commity po angielsku. TS `strict`, bez `any`.

## Stack i struktura

pnpm workspaces (bez Nx) · Node 24 · TypeScript 6.0 · NestJS 12 (ESM) · Angular 22 (zoneless, signals) · PostgreSQL 17 · Kysely · Redis/BullMQ · MinIO · Mailpit · zod · ts-fsrs · Vitest · dbmate.

```
apps/api          NestJS + Kysely; dist/main.js = API, dist/worker.js = worker kolejek BullMQ (D-64)
                  (test/db, test/e2e: Postgres 17 + Redis + MinIO z Testcontainers; openapi.json w repo)
apps/web          Angular 22 (zoneless, standalone, Spartan UI + Tailwind 4, Transloco); rejestr modułów, typy API z openapi.json
packages/filters      rejestr pól, AST, walidacja (zod), daty (resolveDay); neutralny (przeglądarka + Node)
packages/scheduling   typy, applyAnswer, kolejka, adapter FSRS (osobny punkt wejścia /fsrs); neutralny
packages/notes        szablony notatek, walidacja pól, parser cloze, wyznaczanie kart; neutralny (D-44)
db/NNN_*.sql          migracje dbmate (-- migrate:up / -- migrate:down)
scripts/              narzędzia repo (check-migrations)
```

Zależności tylko w dół (apps → packages); `web` nie importuje z `api`. Paczki budowane tsup do `dist/` (D-03). ESLint pilnuje granic i zakazu API Node w paczkach.

## Niezmienniki (twarde)

1. Izolacja: PK `(user_id, id)`, złożone FK, każde (pod)zapytanie skorelowane po `user_id`; `user_id`/`id` niezmienne (trigger).
2. ID = UUIDv7 z aplikacji; `gen_random_uuid()` tylko fallback (`review_logs.id` bez fallbacku, D-12).
3. Soft delete (`deleted_at`) dla encji synchronizowalnych; `created_at`, `updated_at` (trigger).
4. `review_logs` tylko INSERT; cofnięcie = `review_voids`; liczniki, statystyki i optymalizator pomijają unieważnione logi.
5. „Dzisiaj” wyłącznie przez `resolveDay`/`resolveRelative` (strefa + `day_start_hour`, domyślnie 4).
6. SQL z filtrów: kolumny tylko ze stałych map, wartości tylko jako parametry.
7. Rejestr pól filtra = jedyne źródło prawdy (UI, walidacja, mapa SQL wymuszana typami).
8. Folder i tagi na notatce; „folder karty” tylko w `cardFolderId`.
9. FSRS tylko za interfejsem `Scheduler`; serwer jest źródłem prawdy harmonogramu.
10. `search_text` normalizowane `f_norm` (triggerem); fraza zapytania tą samą funkcją.
11. Zastosowanej migracji nie edytujemy (blokada sum w `db/migrations.lock.json`).
12. Bezpieczeństwo: SSRF, limity, sanityzacja, presigned URL, rate limiting, RODO.

## Komendy

Wymagania: Node `^22.22.3 || ^24.15` (Angular 22), Docker z compose (użytkownik w grupie `docker`), pnpm przez `corepack pnpm …` (lub `corepack enable`). `DATABASE_URL` lokalnie musi mieć `?sslmode=disable` (inaczej dbmate: „SSL is not enabled on the server”).

```
corepack pnpm install
corepack pnpm dev                    # wszystko lokalnie: compose, migracje, build, API + worker + web (Ctrl+C zatrzymuje)
docker compose up -d                 # postgres:17, redis, minio (+ bucket), mailpit
corepack pnpm db:migrate             # dbmate; DATABASE_URL z .env (lokalnie z ?sslmode=disable)
corepack pnpm typecheck              # build paczek + tsc we wszystkich projektach
corepack pnpm lint
corepack pnpm test                   # check migracji + testy jednostkowe (w tym smoke migracji na PGlite)
corepack pnpm test:db                # testy SQL na PostgreSQL 17 (Testcontainers, wymaga Dockera)
corepack pnpm test:db:pglite         # te same testy na PGlite: tylko podgląd, NIE weryfikacja
corepack pnpm db:freeze-migrations   # zamrożenie migracji po zastosowaniu na prawdziwym środowisku
corepack pnpm db:codegen             # typy Kysely (apps/api/src/db/schema.ts) z bazy z .env
corepack pnpm test:perf              # pomiary wydajności (seed ok. 25 s + EXPLAIN), generuje docs/perf/phase0-*.md
corepack pnpm --filter @memora/api openapi:generate   # odśwież apps/api/openapi.json (test pilnuje aktualności)
corepack pnpm --filter @memora/api start:dev          # build + start API z ../../.env
corepack pnpm --filter @memora/api start:worker:dev   # build + start workera kolejek z ../../.env
corepack pnpm --filter @memora/web start             # ng serve :4200, /api → :3000 (proxy.conf.json)
corepack pnpm --filter @memora/web api:types         # odśwież typy klienta z apps/api/openapi.json (test pilnuje)
corepack pnpm --filter @memora/web e2e               # Playwright + Lighthouse/axe (wymaga compose i migracji; Chrome z systemu)
docker build -f docker/app.Dockerfile --target api|migrate|web -t memora/<cel>:local .   # obrazy (D-99)
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --no-build --wait     # stos produkcyjny (docs/ops/deploy.md)
```

## Stan weryfikacji (aktualizuj po każdej zmianie)

Faza 0, etap 0a: **zamknięty** (stan na 2026-12-11):

- ✅ `typecheck`, `lint`, `test` (unit: smoke migracji up/down/up na PGlite) przechodzą.
- ✅ API (Nest 12, ESM) buduje się, startuje i importuje paczki z `dist/`; `/health` odpowiada.
- ✅ Testy schematu (`test/db`, 47 testów: izolacja, unikalności, CHECK-i, append-only, domknięcie folderów z współbieżnymi przeniesieniami, kaskady, wyszukiwanie) przechodzą na **PostgreSQL 17.12** (Testcontainers), 3 przebiegi pod rząd.
- ✅ Migracje na PG 17: `up`, pełny `rollback` 007→001 (zostaje tylko `schema_migrations`), ponowne `up`.
- ✅ `docker compose up -d --wait`: postgres, redis, minio, mailpit healthy; `minio-init` tworzy prywatny bucket. `pnpm db:migrate` zastosował 7 migracji na bazie z compose → migracje **zamrożone** (`db/migrations.lock.json`).
- ✅ `apps/web` (Angular 22.3, zoneless): `ng build` i `ng test` (Vitest, 2/2) przechodzą; bundle bez zone.js; import `@memora/scheduling` → `@memora/filters` z `dist/` trafia do bundla przeglądarkowego.
- ✅ Pełny przebieg na Node 24.24.0: `typecheck` (5 projektów), `lint`, `test`, `build`, `test:db` (PG 17, 47/47).

Faza 0, etap 0b (filtry): **zamknięty** (stan na 2026-12-11):

- ✅ `packages/filters`: rejestr pól, AST/IR, `parseFilter` (limity, ścieżki problemów, klucze prototypu), `resolveDay`/`resolveRelative` (DST: doby 23 h i 25 h). 31 testów jednostkowych.
- ✅ `apps/api/src/filters`: kompilator IR → SQL (Kysely `sql`), `listCards`/`listResources` (keyset, kursor z podpisem sortowania i wartościami jako tekst), `countByFilter` (cap). Typy bazy: `src/db/schema.ts` z `kysely-codegen` (`pnpm db:codegen`).
- ✅ Testy na PostgreSQL 17 (22 w `test/db/filters.spec.ts`): każdy typ pola i operator, NULL/NOT, OR, relacje w obie strony (też zagnieżdżone), folder z podfolderami, `hasAll`, daty względne w strefie, keyset (250 kart z remisami i różnicami 1 µs; limity 1/7/50, sort wielokluczowy z mieszanymi kierunkami), odrzucanie zmanipulowanych kursorów, `countByFilter` z capem, izolacja użytkowników. Test typów: mapa SQL bez pola z rejestru się nie kompiluje.

Faza 0, etap 0c (powtórki): **zamknięty** (stan na 2026-12-11):

- ✅ `packages/scheduling`: typy, interfejs `Scheduler`, adapter ts-fsrs (FSRS-6, osobny punkt wejścia `@memora/scheduling/fsrs`), `applyAnswer` (cram, przyszły czas, stale), `orderQueue` (mix/after/before), preferencje nauki. 17 testów, w tym kontraktowe FSRS.
- ✅ `apps/api/src/scheduling/StudyService`: `getStudyCounts`, `getStudyBatch` (limity globalne, opcjonalny filtr kart), `getCramBatch`, `answerCard` (transakcja, `FOR UPDATE`, idempotencja po logId v7, rodzeństwo), `undoReview` (najnowsza aktywna, migawka, rodzeństwo), `previewCard`; błędy `StudyError` z mapą HTTP.
- ✅ 21 testów na PostgreSQL 17 (`test/db/study.spec.ts`), m.in. limity z unieważnionymi logami i oknem dnia, filtr bez omijania limitów, idempotencja, równoległe odpowiedzi (ten sam logId; różne logId na tej samej karcie; ten sam logId na dwóch kartach), cram, stale, ucięcie przyszłego czasu, rodzeństwo i jego przywracanie, cofanie (najnowsza/nie najnowsza/ponowne), podgląd, izolacja. Test „lost update” sprawdzony mutacyjnie: bez `FOR UPDATE` pada 3/3. Cały `test:db` (90 testów) przeszedł 3 razy pod rząd.
- ✅ Bundle web: 221 kB (po przejściu paczek na `zod/mini`; wcześniej 629 kB).

Faza 0, etap 0d (wydajność): **zamknięty** (stan na 2026-12-11). **Faza 0 zamknięta**: na czystym klonie przechodzą `install`, `typecheck`, `lint`, `test`, `build` i `test:db`.

- ✅ `pnpm test:perf`: deterministyczny seed (2 użytkowników × ok. 100 tys. kart, 30 tys. notatek, 310 folderów, 100 tagów, 3 tys. zasobów, ok. 200 tys. logów), `EXPLAIN (ANALYZE, BUFFERS)` zapytań przechwyconych z prawdziwego kodu. Analiza: `docs/perf/phase0.md`; wyniki i plany (generowane): `docs/perf/phase0-results.md`, `docs/perf/phase0-plans.md`.
- ✅ Po P1 (hasAll przez `GROUP BY … HAVING`, D-36) i P2 (indeks `cards_due_idx`, migracja 008, D-37) żadne zapytanie aplikacji nie przekracza 100 ms (najwolniejsze: sort zasobów po `cardCount`, ok. 48 ms; sort `lapses`, ok. 35 ms). Migracje 001–008 zamrożone.
- Pomiary: ciepły cache, bez obciążenia współbieżnego, domyślna konfiguracja PG, laptop (i7-1165G7).

Faza 1, etap 1a (szkielet HTTP): **zamknięty** (stan na 2026-12-11):

- ✅ `createApp` (wspólna fabryka dla `main.ts`, testów e2e i generatora OpenAPI): env walidowany zod, Kysely i Redis (leniwe połączenia), `nestjs-pino` z `requestId`, Problem Details (D-39), `@Endpoint` + walidacja zod + OpenAPI 3.1 (D-40), `/api/health` (baza + Redis, 503 przy awarii), prefiks `/api/v1` (D-41).
- ✅ Testy: unit 9 (env, aktualność `openapi.json`, brak tras bez `@Endpoint`, rozwiązywalność `$ref`); e2e 11 na Postgresie 17 i Redisie z Testcontainers (health, `x-request-id`, 404, walidacja wejścia, zły JSON, 413, mapowanie błędów domenowych i Postgresa, 500 bez wycieku, 503 przy niedostępnym Redisie, generator OpenAPI). Cały `test:db`: 101/101.
- ✅ Prawdziwy proces `dist/main.js` na stacku z docker compose: health 200, 404 jako `application/problem+json`, logi JSON.

Faza 1, etap 1b (auth): **zamknięty** (stan na 2026-12-11):

- ✅ Better Auth na naszej tabeli `users` (D-47), migracja 009 (zamrożona, 9 migracji): rejestracja, wymagana weryfikacja maila, logowanie i wylogowanie, reset hasła z unieważnieniem sesji, UUIDv7 we wszystkich tabelach auth. Lista dozwolonych tras (D-48), błędy auth jako Problem Details, ochrona CSRF przez Origin (D-49), CORS także dla `/api/auth/*`.
- ✅ Globalny `SessionGuard` (sesja wymagana domyślnie) i `@CurrentUser()`; `userId` w logach. `GET/PATCH /api/v1/me` i `/api/v1/me/settings` (D-51).
- ✅ `openapi.json`: trasy Nesta i 14 tras auth; testy aktualności, braku tras bez `@Endpoint` i rozwiązywalności `$ref`.
- ✅ Testy: e2e 22 (cały `test:db`: 112/112) na Postgresie 17 i Redisie z Testcontainers, poczta w pamięci. Ręczny smoke prawdziwego procesu z SMTP: rejestracja → mail w Mailpicie → weryfikacja → logowanie → `/me`.
- ⚠️ Lokalny `.env` nadal bez `REDIS_URL` i `AUTH_SECRET` (wzorzec: `.env.example`).

Faza 1, etap 1c (CRUD): **zamknięty** (stan na 2026-12-11):

- ✅ `@memora/notes` (8 testów): pola per szablon, parser cloze `{{cN::odp::podp}}`, `cardOrdinals`, `cardSides` (podgląd).
- ✅ `/api/v1/folders` (lista, tworzenie, zmiana nazwy i przenoszenie z 409 `FOLDER_CYCLE`, usuwanie z obowiązkowym `contents=delete|moveToRoot`), `/tags`, `/saved-filters` (walidacja `parseFilter`, niezmienny target), `/resources` (document/link/diagram), `/notes` (generowanie i synchronizacja kart z zachowaniem stanu). Granice modułów, kody błędów i semantyka: D-52–D-57.
- ✅ Testy e2e CRUD: 14 (cały `test:db`: 126/126), w tym izolacja: cudze obiekty w ścieżce → 404, w ciele żądania → 422 ze ścieżką, ten sam UUID u dwóch użytkowników.

Faza 1, etap 1d (zapytania i nauka): **zamknięty** (stan na 2026-12-11):

- ✅ `POST /api/v1/cards/query`, `/resources/query` (filtr albo zapisany filtr, kursor, licznik z limitem), `GET /study/counts`, `GET /study/batch`, `POST /study/cram`, `POST /study/answer`, `POST /study/undo`, `GET /cards/:id/preview` (D-58).
- ✅ Testy e2e: 9 (cały `test:db`: 135/135): paginacja i licznik, zapisane filtry, błędy filtra i kursora, pełny cykl nauki (licznik → paczka → podgląd → odpowiedź → duplikat → cofnięcie → 409), walidacja odpowiedzi, cram, limity przy filtrze, izolacja (cudza karta, log i podgląd → 404).

Faza 1, etap 1e (limity): **zamknięty** (stan na 2026-12-11):

- ✅ Rate limiting w Redisie (D-59): auth na IP (POST), API i odpowiedzi na użytkownika, 429 z `Retry-After`, fail-open przy awarii Redisa, `TRUST_PROXY`. Limity liczby rekordów (D-60). Decyzja o Markdownie (D-61).
- ✅ Testy e2e: 5 (cały `test:db`: 140/140), m.in. limit auth odporny na podrobiony `X-Forwarded-For`, osobne koszyki per użytkownik, healthcheck bez limitu, fail-open, limity rekordów dla wszystkich typów.

Faza 1, etap 1f (akceptacja): **zamknięty**. **Faza 1 zamknięta** (stan na 2026-12-11):

- ✅ Macierz izolacji (`test/e2e/isolation.spec.ts`): każda trasa z `openapi.json` (48) ma przypadek „użytkownik B kontra dane A” (ID w ścieżce, w ciele, w filtrze, zapisany filtr A, ten sam UUID u obu). Test pokrycia wywala się przy trasie bez przypadku; migawka wszystkich danych A po atakach musi być identyczna. Sprawdzona mutacyjnie (usunięcie warunku `user_id` w odczycie zasobu → 2 przypadki padają).
- ✅ Scenariusz akceptacyjny (`test/e2e/acceptance.spec.ts`): rejestracja → mail → weryfikacja → logowanie → folder → notatka cloze → karty w kolejce → podgląd → odpowiedź (z odłożeniem rodzeństwa) → lista z filtrem → cofnięcie (stan i liczniki wracają).
- ✅ Czysty klon: `install --frozen-lockfile`, `typecheck`, `lint`, `test` (notes 8, filters 31, scheduling 17, api 9, web 2), `build`, `test:db` **191/191** (PostgreSQL 17 + Redis, Testcontainers).
- Kryteria akceptacji fazy 1: zielone testy ✅, OpenAPI opisuje wszystkie endpointy (test aktualności, zero tras bez `@Endpoint`, wszystkie `$ref` rozwiązywalne) ✅, `CLAUDE.md` zaktualizowany ✅.

Niezweryfikowane lub otwarte po fazie 1:

- obciążenie współbieżne API i rate limitera (testy są funkcjonalne);
- wysyłka przez SMTP: tylko ręczny smoke z Mailpitem;
- obrazy Docker dla api, web i worker: nie istnieją (aplikacje uruchamiamy na hoście).

Lokalny `.env` (2026-12-12): odtworzony z `.env.example` z losowym `AUTH_SECRET` (stary w `.env.bak`); API i dbmate działają z nim bez dodatkowych zmiennych.

Faza 2, etap 2a (storage, kolejki): **zamknięty** (stan na 2026-12-12):

- ✅ `StorageService` (D-62): presigned POST z polityką (klucz, typ, rozmiar), presigned GET (attachment), odczyt i zapis strumieniowy. `JobsService` (D-64): kolejki `import`/`export`, wyłączność per użytkownik, worker `dist/worker.js`. Migracja 010 `export_jobs` (zastosowana na dev, zamrożona; 10 migracji).
- ✅ Testy e2e 2a: 4 (cały `test:db`: 195/195; MinIO w Testcontainers z obrazem Chainguard). Smoke: `dist/worker.js` startuje z `.env`.

Faza 2, etap 2b (parsery): **zamknięty** (stan na 2026-12-12):

- ✅ `apps/api/src/import-export`: dekodowanie (BOM, UTF-16, cp1250), CSV/TSV (RFC 4180, autodetekcja separatora, limity, zapis z ochroną przed injection), mapowanie kolumn, Anki, Markdown (Obsidian SR), format natywny v1; `dedupeKey` w `@memora/notes` (D-65).
- ✅ Testy jednostkowe: 17 (api unit: 26/26; notes: 9/9). Bez zmian w bazie.

Faza 2, etap 2c (import): **zamknięty** (stan na 2026-12-12):

- ✅ `ImportService` (D-66, D-67): upload przez presigned POST, zadanie z idempotency key, parsowanie w workerze → podgląd (plan create/update/skip, błędy wierszy), zmiana opcji bez ponownego uploadu, zatwierdzenie, zapis partiami ze wznawianiem, anulowanie; import natywny z zachowaniem id, stanu FSRS (µs) i historii.
- ✅ Testy e2e importu: 11 (cały `test:db`: 206/206): CSV z podglądem zgodnym z wynikiem, zmiana mapowania, ponowny import (skip/update/create), Anki z guid, Markdown do folderu, wznowienie po przerwanej partii bez duplikatów, błędy pliku, idempotencja i maszyna stanów, natywny import (i ponowny bez duplikatów), izolacja.

Faza 2, etap 2d (eksport): **zamknięty** (stan na 2026-12-12):

- ✅ `ExportService` (D-68): natywny JSON (strumieniowo, µs, tylko żywe dane, logi bez unieważnionych) oraz CSV/TSV/Markdown/Anki z opcjonalnym filtrem kart; zapis strumieniowy do S3 z sha256; pobranie presigned GET. Import CSV obsługuje kolumnę `template` i zdejmuje prefiks ochronny `'`.
- ✅ Testy e2e eksportu: 5 (cały `test:db`: 211/211), w tym **round-trip natywny na czystym koncie: identyczny stan wszystkich tabel domenowych**, CSV z filtrem i idempotentnym ponownym importem, TSV/Markdown/Anki parsowane z powrotem (strony po 10), reguły API i izolacja.

Faza 2, etap 2e (HTTP, akceptacja): **zamknięty**. **Faza 2 zamknięta** (stan na 2026-12-12):

- ✅ `/api/v1/imports` (7 tras) i `/api/v1/exports` (4 trasy) z `@Endpoint` i OpenAPI (D-69); macierz izolacji obejmuje wszystkie (cały `isolation.spec.ts`: 61/61), migawka A także z `files`, `import_jobs`, `export_jobs`.
- ✅ Akceptacja fazy 2: round-trip natywny na czystym koncie daje identyczny stan (2d); ponowny import nie dubluje (2c, 2d); **50 tys. wierszy przez HTTP i worker nie blokuje innych** (API B ok. 21 ms, import B kończy się przed A); raport podglądu = zapis.
- ✅ Czysty klon: `install --frozen-lockfile`, `typecheck`, `lint`, `test`, `build`, `test:db` **223/223**.

Niezweryfikowane lub otwarte po fazie 2:

- retencja i sprzątanie plików importu/eksportu w S3 (faza 7);
- import/eksport plików zasobów (`file`) – tylko metadane;
- obciążenie wielu dużych importów naraz (test akceptacyjny: jeden duży + jeden mały).

Faza 3, etap 3a (pliki): **zamknięty** (stan na 2026-12-12):

- ✅ `POST /api/v1/resources/uploads`, zasób `file`, `GET /api/v1/resources/{id}/download` (D-70, D-71): typ po zawartości (PDF, DOCX bez makr, TXT/MD w UTF-8, PNG, JPEG, GIF, WebP), sha256 i duplikaty w workerze (kolejka `files`), limit na plik i na użytkownika. Migracja 011 (unikalny `file_id` zasobu; zastosowana na dev, zamrożona; 11 migracji).
- ✅ Testy: unit 4 (`sniff`; api unit 31/31), e2e 8 (`files.spec.ts`; m.in. podszyty plik wykonywalny, upload większy niż deklaracja, równoległe przypięcie, limit przy równoległych rezerwacjach), macierz izolacji 63/63. Sprawdzone mutacyjnie: bez blokady limitu i bez odrzucania typu padają po 1 teście (2/2 przebiegi). Cały `test:db`: 233/233.

Faza 3, etap 3b (ekstrakcja): **zamknięty** (stan na 2026-12-12):

- ✅ Ekstrakcja PDF (`unpdf`), DOCX (`mammoth`), TXT/MD w osobnym wątku z limitem pamięci i czasu (D-72); `resource_extracts` + `metadata.extract`; `POST /api/v1/resources/{id}/reprocess`.
- ✅ Testy: unit 6 (`extract.spec.ts`: strony PDF, DOCX, BOM/NUL, obcięcie, uszkodzone i podrobione pliki, timeout, OOM wątku i dalsza praca; api unit 37/37), e2e 5 (`extract.spec.ts`: filtr `text` znajduje treść z PDF i DOCX, uszkodzony PDF → `failed` i worker działa dalej, obcięcie, reprocess, izolacja). Smoke ekstrakcji z `dist`. Cały `test:db`: 239/239.
- ⚠️ Filtr `text` widzi tylko pierwsze 100 tys. znaków wyciągu (trigger z migracji 004; D-72).

Faza 3, etap 3c (linki, SSRF): **zamknięty** (stan na 2026-12-12):

- ✅ Metadane linków w workerze (kolejka `links`) przez `safeFetchHtml` z ochroną SSRF (D-73): polityka adresów `ipaddr.js`, DNS sprawdzany w hooku `lookup` przy połączeniu (rebinding), ręczne przekierowania sprawdzane od nowa, limity czasu i rozmiaru, bez kompresji i cookies; parser `<head>` (tytuł, opis, witryna, adres `og:image` bez pobierania).
- ✅ Testy: unit 12 (`ssrf.spec.ts` 10: ok. 30 zakazanych adresów IPv4/IPv6, w tym kodowania `0x7f.1`, `2130706433`, `127.1`, ósemkowe, pełnej szerokości, IPv4 zmapowane, NAT64, 6to4, metadata chmury; schematy, porty, dane logowania; nazwy rozwiązywane na adresy wewnętrzne, także mieszane; przekierowania na adresy wewnętrzne, inny port, `file:`; limit przekierowań; rebinding w obie strony; rozmiar, czas, typ, status, cp1250; `html-meta.spec.ts` 2), e2e 5 (`links.spec.ts`). Sprawdzone mutacyjnie: hook DNS bez kontroli → 3 testy padają; przekierowania bez kontroli → 1. Smoke z `dist` z prawdziwym DNS: `example.com` pobrane, `localhost.localdomain` i `127.0.0.1.nip.io` zablokowane. Cały `test:db`: 244/244.

Faza 3, etap 3d (filmy, kotwice): **zamknięty** (stan na 2026-12-12):

- ✅ Zasób `video` z `embed` (YouTube przez youtube-nocookie, Vimeo z `dnt=1`, czas startu) i metadanymi strony; kotwice źródła sprawdzane według typu zasobu (`@memora/notes`: `checkAnchor`; D-74), także przy zmianie źródła notatki.
- ✅ Testy: notes 12/12 (w tym 3 dla kotwic), api unit 53/53 (`video.spec.ts` 4), e2e 5 (`sources.spec.ts`). Sprawdzone mutacyjnie: bez sprawdzania kotwicy przy zmianie źródła pada 1 test. Cały `test:db`: 249/249.

Faza 3, etap 3e (akceptacja): **zamknięty**. **Faza 3 zamknięta** (stan na 2026-12-12):

- ✅ `test/e2e/acceptance-phase3.spec.ts`: zadania wykonuje osobny proces `dist/worker.js` z produkcyjną polityką adresów (API w teście bez workerów).
  - Uszkodzony PDF i bomba pamięciowa DOCX (limit 32 MB) kończą się `failed`, a proces workera działa dalej.
  - Filtr `text` znajduje treść poprawnego PDF.
  - Linki na `127.0.0.1`, `[::1]`, `2130706433`, `169.254.169.254`, `10.0.0.1` i `localhost` są zablokowane, a lokalny serwer nie dostaje ani jednego żądania.
  - Cudzy `file_id` → 422, cudzy plik → 404.
- ✅ Kryteria akceptacji fazy 3: testy SSRF (`ssrf.spec.ts`: adresy wewnętrzne, przekierowania, rebinding, IPv6, kodowania) ✅, uszkodzony PDF nie wywala workera ✅, filtr `text` znajduje treść z PDF ✅, izolacja cudzych `file_id` (macierz 64 przypadków + akceptacja) ✅.
- ✅ Usunięte wyścigi z workerem w testach (`reprocess` 409, stan zaraz po odpowiedzi API); cały `test:db` 3 razy pod rząd 252/252.
- ✅ Czysty klon: `install --frozen-lockfile`, `typecheck`, `lint`, `test` (notes 12, filters 31, scheduling 17, api 53, web 2), `build`, `test:db` **252/252**.

Niezweryfikowane lub otwarte po fazie 3:

- filtr `text` widzi tylko pierwsze 100 tys. znaków wyciągu (trigger z migracji 004; D-72);
- pliki w S3 po miękkim usunięciu zasobu, porzucone rezerwacje i stare eksporty nie są sprzątane (faza 7: retencja i RODO);
- limit pamięci wątku ekstrakcji nie obejmuje buforów poza stertą V8 (D-72);
- listy `/resources/query` zwracają skrócony widok zasobu (bez `file`, `link`, `embed`); pełne dane daje `GET /resources/{id}`;
- import natywny nie sprawdza kotwic według typu zasobu (D-74).

Faza 4, etap 4a (szkielet frontendu): **zamknięty** (stan na 2026-12-12):

- ✅ `apps/web` (D-75, D-76):
  - powłoka Material 3 (motyw systemowy, jasny i ciemny), menu i trasy z rejestru modułów;
  - i18n PL/EN (Transloco + własny transpiler ICU), typowany `ApiClient` z `schema.gen.ts`, Problem Details → komunikaty i błędy pól;
  - sesja, `authGuard`/`guestGuard`, obsługa 401;
  - ekrany: logowanie, rejestracja, „sprawdź pocztę”, weryfikacja, reset hasła, ustawienia (profil i nauka), start.
- ✅ Testy web: 15 (Vitest, bez zone.js): rejestr (fikcyjny moduł w menu i routingu), klient API (parametry, Problem Details, 429, sieć), strażnicy (redirect z `returnUrl`, brak open redirect, 401 w trakcie), błędy formularza, ICU (polskie formy), Transloco bez zone.js, język i `<html lang>`, strefy czasowe; test typów klienta przy kompilacji.
- ✅ Build: bundle startowy 343 kB (budżet: ostrzeżenie 400, błąd 500), `zone.js` brak.
- ✅ Smoke w przeglądarce na lokalnym stacku (API + compose):
  - przekierowanie na logowanie z `returnUrl` → rejestracja → link z Mailpita → `/auth/verified` → logowanie i powrót na `/settings`;
  - zapis strefy czasowej (trwały po odświeżeniu), przełączenie języka i motywu w locie;
  - błędne hasło → przetłumaczony komunikat; wylogowanie unieważnia sesję.
  - Znalezione i poprawione (z testami): brak `UTC` na liście stref (Chrome jej nie zwraca), `<html lang>` nieustawiany przy starcie.
- `test:db` nie uruchamiany ponownie (brak zmian w API).

Faza 4, etap 4b (biblioteka): **zamknięty** (stan na 2026-12-12):

- ✅ Moduł `library` (D-77):
  - drzewo folderów z drag&drop i pełnym odpowiednikiem klawiaturowym;
  - tagi (tworzenie w locie, kolory);
  - listy zasobów i kart z infinite scroll i licznikiem „1000+”;
  - zasoby: dokument (CodeMirror + podgląd), link, film (osadzenie), plik (upload z postępem, status, pobranie, ponowne przetworzenie), diagram (źródło);
  - notatki z podglądem kart, pomocnikiem cloze, źródłem i kotwicą.
- ✅ API: pełniejsze elementy listy zasobów (e2e w `sources.spec.ts`); parser metadanych linków odporny na duże skrypty (YouTube; test regresyjny).
- ✅ Testy web: 28 (drzewo, pager z odrzucaniem spóźnionych odpowiedzi, licznik, skrót karty, typ uploadu, `playerUrl`, Markdown bez XSS sprawdzany na DOM, pomocnik cloze i czas, locale `pl`). api unit 54/54, `test:db` 253/253. Bundle startowy 366 kB, bez zone.js.
- ✅ Smoke w przeglądarce na lokalnym stacku (API + worker + compose):
  - foldery: tworzenie, podfolder, `M` + wybór celu, `Alt+↑/↓` z zachowaniem fokusu, przeciąganie, `Delete` z usunięciem zawartości;
  - dokument z tagiem tworzonym w locie i podglądem (`<script>` jako tekst);
  - upload PDF → ekstrakcja (2 strony) → pobranie;
  - film YouTube → odtwarzacz youtube-nocookie od 42 s, tytuł podmieniony na żywo po ponownym przetworzeniu;
  - notatka cloze (`Ctrl+Shift+C`) ze źródłem PDF i kotwicą strony (strona 3 odrzucona, 2 zapisana);
  - 1013 zasobów: „1000+ zasobów”, kolejne strony przy przewijaniu.
  - Znalezione i poprawione: brak danych locale `pl` (DatePipe/DecimalPipe), utrata fokusu po zmianie kolejności, tytuł YouTube niewidoczny dla parsera.
- ⚠️ Komunikaty błędów kotwic pochodzą z `@memora/notes` po angielsku (do przetłumaczenia przy edytorze filtrów albo w 4d).

Faza 4, etap 4c (edytor filtrów): **zamknięty** (stan na 2026-12-12):

- ✅ Edytor filtrów z rejestru pól (D-78):
  - poziom 1: facety;
  - poziom 2: grupy AND/OR/NOT, relacje, daty względne i bezwzględne, sortowanie;
  - walidacja `parseFilter` z komunikatami przy warunkach;
  - stan w adresie (`?f=`, deflate + base64url);
  - zapisane filtry;
  - połączenie z drzewem folderów biblioteki.
- ✅ Testy web: 36 (model: ścieżki zgodne z `parseFilter`, operatory, facety, folder, kodek URL; edytor: **fikcyjne pole w rejestrze pojawia się w edytorze bez zmian w komponentach**, poprawny filtr stosowany, niepełny blokowany z polskim komunikatem). `scripts/check-i18n.mjs` w `pnpm test`. Bundle startowy 367 kB, bez zone.js.
- ✅ Smoke w przeglądarce:
  - facet tekstowy znajduje PDF po treści, filtr w adresie przetrwał przeładowanie;
  - warunek „Stan” pusty → komunikat i brak zastosowania, „nowa” → 1 karta, negacja → 0 kart;
  - zapis „Zapisz jako”, wyczyszczenie i wczytanie zapisanego filtra.
  - Znalezione i poprawione: nieskończona pętla aktualizacji (nowa tablica w `[ngModel]` bez zone.js; złapana przez test), setki ostrzeżeń Transloco w konsoli (`translate()` w szablonie przed wczytaniem słownika), mylący komunikat pustej listy przy aktywnym filtrze.
- `test:db` nie uruchamiany ponownie (brak zmian w API).

Faza 4, etap 4d (akceptacja): **zamknięty**. **Faza 4 zamknięta** (stan na 2026-12-12):

- ✅ Playwright (D-79) na prawdziwym stacku: rejestracja → link z Mailpita → logowanie → folder → notatki → filtr (facet tekstowy) → lista; filtr w adresie przetrwał przeładowanie. Oba testy przeszły 2 razy z rzędu.
- ✅ Lighthouse a11y: **100 na wszystkich 9 ekranach** (`docs/a11y/phase4-lighthouse.md`; wymagane ≥ 90). axe: zero poważnych naruszeń w filtrze zaawansowanym, dialogu i ciemnym motywie. Poprawione po pierwszym pomiarze: brak `<main>` na ekranach konta (98 → 100), etykieta przycisku „NIE” bez widocznego tekstu (WCAG 2.5.3).
- ✅ Brak zone.js w bundlu: `scripts/check-bundle.mjs` w `build` web (sprawdzony próbą z podłożonym znacznikiem). Bundle startowy 367 kB.
- ✅ Fikcyjne pole w rejestrze pojawia się w edytorze bez zmian w komponentach (test z 4c).
- ✅ Komunikaty błędów kotwic po polsku (zaległość z 4b, z testem mapowania wszystkich komunikatów `checkAnchor`).
- ✅ Czysty klon: `install --frozen-lockfile`, `typecheck` (z `e2e/`), `lint`, `test` (notes 12, filters 31, scheduling 17, api 54, web 37 + typy API + i18n), `build` (z kontrolą bundla), `test:db` **253/253**.

Niezweryfikowane lub otwarte po fazie 4:

- testy przeglądarkowe nie są w CI (wymagają stacku i Chrome); uruchamiane ręcznie;
- Lighthouse mierzy dostępność, nie wydajność (pomiar wydajności frontu: faza 7);
- tylko Chrome (bez Firefoksa i Safari);
- filtr zaawansowany: jeden klucz sortowania w UI (API przyjmuje do 3).

Faza 5, etap 5a (API pod naukę): **zamknięty** (stan na 2026-12-12):

- ✅ `folderId` (z podfolderami) w `GET /study/counts` i `/study/batch`, wykluczający się z `savedFilterId`, cudzy folder → 422; `GET /resources/{id}/download?disposition=inline` tylko dla PDF i obrazów (422 `INLINE_NOT_ALLOWED`); `cardSides(..., { markAnswer })` pogrubia odpowiedź bieżącej luki (D-80).
- ✅ Testy: notes 13/13, e2e `study-sources.spec.ts` 3, macierz izolacji rozszerzona (folder A w kolejce B, podgląd inline A). Cały `test:db`: 256/256. OpenAPI i typy web odświeżone.
- ⏳ Etapy 5b–5e: patrz niżej.

Faza 5, etap 5b (moduł nauki): **zamknięty** (stan na 2026-12-12):

- ✅ Moduł `study` (D-81): ekran startowy z licznikami, limitami, wyborem źródła i cramem; sesja z partiami i dociąganiem, odsłanianiem, ocenami 1–4 z interwałami, skrótami (spacja/Enter, 1–4), odkładaniem rodzeństwa i ekranem końca; strona startowa z licznikami.
- ✅ Testy web: 44 (model sesji 8: kolejność, odsłonięcie, UUIDv7, `durationMs`, dociąganie, pomijanie kart z niepotwierdzoną odpowiedzią, powrót karty po potwierdzeniu, rodzeństwo, cram; źródła; interwały). Testy Playwright z 4d przechodzą.
- ✅ Smoke w przeglądarce:
  - 6 nowych kart → sesja klawiaturą; luka ukryta, a na odwrocie pogrubiona; interwały na przyciskach;
  - liczniki 0/0/6 → 1/0/5 → 3/0/0; rodzeństwo karty dwustronnej i drugiej luki odłożone;
  - nowa sesja zaczyna od kart w nauce; cram z banerem nie zmienia liczników.
  - Znalezione i poprawione: puste `mat-select` z tłumaczonymi opcjami (także w ustawieniach od 4a), `ngModel` na `mat-select`, obsługa skrótów odporna na cel zdarzenia niebędący elementem, układ przycisków ocen.

Faza 5, etap 5c (odpowiedzi bez gubienia, cofanie): **zamknięty** (stan na 2026-12-12):

- ✅ Skrzynka nadawcza (D-82): `localStorage` per konto, wysyłka po kolei z tym samym `logId`, ponawianie (sieć/5xx/429), pauza przy 401, odrzucone widoczne i usuwane tylko ręcznie, wznowienie po przeładowaniu; wskaźnik w sesji i w pasku; wylogowanie z niewysłanymi wymaga zgody. Cofanie (`z`) niewysłanych lokalnie, wysłanych przez `/study/undo` (409 obsłużone), z przywróceniem rodzeństwa.
- ✅ Testy web: 50 (skrzynka 5: kolejność i ten sam `logId` po błędzie sieci, duplikat = sukces, trwałość i wysyłka „w locie” po przeładowaniu, odrzucone nie blokują i nie znikają, 401/429, usuwanie niewysłanych; sesja: ocena nie czeka na sieć, cofanie z rodzeństwem). Testy Playwright z 4d przechodzą.
- ✅ Smoke w przeglądarce: API zatrzymane → 2 odpowiedzi w skrzynce (licznik i odznaka), nauka trwa → przeładowanie (skrzynka w `localStorage`) → API wraca → wysyłka sama, **suma `reps` 5 → 7 (bez duplikatów)**; cofnięcie wysłanej odpowiedzi przywraca kartę i liczniki.
- Po drodze: uszkodzony `apps/web/package.json` (zmiana spoza sesji) przywrócony z gita za zgodą właściciela.

Zmiana biblioteki UI na Spartan (D-83): **zamknięta** (stan na 2026-12-13, gałąź `feat/spartan-ui`):

- ✅ Cały frontend na Spartan UI (brain z npm, helm w `src/app/ui/helm`) i Tailwind 4; `@angular/material` i font Material Symbols usunięte, ikony Lucide przez `AppIcon`. Wspólne `AppPick`, `ProgressLine`, `LanguageService.t()`.
- ✅ Testy web: 51 (w tym nawigacja z rejestru, edytor filtrów z fikcyjnym polem po zmianie selektorów, `guestGuard` po `await`), lint, typecheck, build (bez zone.js; startowy JS 355 kB).
- ✅ Playwright: scenariusz biblioteki i Lighthouse a11y **100 na wszystkich 9 ekranach**, axe bez poważnych naruszeń w filtrze, dialogu i ciemnym motywie.
- ✅ Smoke w przeglądarce:
  - logowanie z walidacją, ustawienia (natywny select stref, przełącznik), strona startowa;
  - biblioteka: drzewo, menu „Dodaj”, dialogi (nazwa, potwierdzenie z rolą alertdialog), pole tagów z tworzeniem z klawiatury, wyszukiwanie źródła notatki, podgląd Markdown;
  - filtr zaawansowany (walidacja, wartości, stan w adresie, etykiety po zmianie języka), nauka (start, sesja, odsłonięcie);
  - jasny i ciemny motyw; nawigacja jako arkusz na wąskim ekranie.
  - Znalezione i poprawione: dialogi bez nazwy (własne `id` nadpisywane przez brain), kolizje klas `.grid`/`.group` z Tailwindem, Markdown bez list (style bez enkapsulacji), wyszukiwanie tagów niewyczyszczone po wyborze.
- Po drodze (osobny commit, dotyczy też `main`): `guestGuard` wołał `inject(Router)` po `await` (NG0203 przy wejściu zalogowanego na stronę gościa).

Faza 5, etap 5d (źródło w panelu): **zamknięty** (stan na 2026-12-13):

- ✅ Źródło karty w sesji (D-84): link po odsłonięciu (albo zawsze, jeśli notatka tak ustawia), niemodalny panel obok karty (na wąskim ekranie na całość), skróty `s`/Esc. Widoki: dokument z nagłówkiem z kotwicy, film od sekundy, PDF na stronie, obraz, link, diagram (źródło). Zmiana karty zamyka panel. Slugi nagłówków w `@memora/notes`, podpowiedzi kotwic w edytorze notatki.
- ✅ Testy: notes 16 (slugi), web 60 (model źródła: widoczność, kotwice, widoki, adres PDF; Markdown: slugi, podświetlenie, XSS na DOM komponentu). Playwright z 4d przechodzi (Lighthouse 100 na 9 ekranach).
- ✅ Smoke w przeglądarce (3 karty w osobnym folderze):
  - przed odsłonięciem linku nie ma; po odsłonięciu panel z dokumentem przewiniętym do „Cykl Krebsa” i podświetlonym nagłówkiem;
  - `3` z fokusem w panelu nie ocenia, Esc zamyka i oddaje fokus;
  - karta z filmem („zawsze”) ma link przed odsłonięciem, odtwarzacz `?start=42`;
  - PDF z `#page=2` (czytnik pokazuje stronę 2 przy powiększeniu; dwie małe strony testowego pliku mieszczą się naraz);
  - wąski ekran, podpowiedź slugów w edytorze notatki.
  - Znalezione i poprawione: sanitizer Angulara wycinał `data-heading-slug` (wynik DOMPurify oznaczony jako zaufany, test na DOM komponentu), nadpisany klucz `study.source`.

Faza 5, etap 5e (akceptacja): **zamknięty**. **Faza 5 zamknięta** (stan na 2026-12-13):

- ✅ E2E (`e2e/study-flow.spec.ts`, D-85): notatka → karta w kolejce → odpowiedź → licznik spada → cofnięcie → licznik wraca (też stan serwera); zerwanie sieci (odpowiedź ze skrzynki po powrocie sieci) i zgubiona odpowiedź HTTP (ponowienie tym samym `logId`, jedna powtórka na kartę). Sprawdzone mutacyjnie: nowy `logId` przy każdej próbie wywala testy.
- ✅ Lighthouse a11y **100 na 11 ekranach** (z ekranem startowym nauki i sesją), axe bez poważnych naruszeń także w sesji z panelem źródła i w ciemnym motywie (`docs/a11y/phase5-lighthouse.md`). Poprawione po pomiarze: kontrast skrótów `kbd` w sesji (96 → 100).
- ✅ Playwright: 5 testów (a11y, biblioteka, 2 × nauka) przechodzi.
- ✅ Czysty klon: `install --frozen-lockfile`, `typecheck`, `lint`, `test` (notes 16, filters 31, scheduling 17, api 54, web 60 + typy API + i18n), `build` (bez zone.js, startowy JS 347 kB), `test:db` **256/256**.
- Kryteria akceptacji fazy 5: e2e ścieżki nauki z cofnięciem ✅, zerwanie sieci i ponowna wysyłka bez duplikatów w `review_logs` ✅.

Niezweryfikowane lub otwarte po fazie 5:

- testy przeglądarkowe nadal poza CI (wymagają stacku i Chrome);
- skrzynka nadawcza: dwie karty przeglądarki z tym samym kontem mogą nadpisać sobie listę w `localStorage` (serwer nie dubluje odpowiedzi, ale jedna karta może „zapomnieć” cudzą niewysłaną);
- przy niedostępnym API przy starcie aplikacja prowadzi do logowania (D-82; faza 7);
- diagram jako źródło pokazuje kod Mermaid (renderowanie: faza 6).

Faza 6, etap 6a (punkt rozszerzeń): **zamknięty** (stan na 2026-12-13):

- ✅ Rejestr modułów obsługuje wkłady dla typów zasobów (D-86): widok (biblioteka, panel źródła), własny edytor (linki biblioteki), podpowiedzi kotwic (edytor notatki); tłumaczenia modułów w zakresach Transloco, sprawdzane przez `check-i18n`.
- ✅ Testy web: 68, w tym 8 dla punktu rozszerzeń z fikcyjnym modułem: domyślne linki, wkład modułu, kotwice dokumentu z wpisu biblioteki, konflikt typów, awaria podpowiedzi, `<app-resource-view>` z treścią zapasową, **panel źródła pokazuje widok fikcyjnego modułu bez zmian w swoim kodzie**, słownik zakresu z własnego pliku.
- ✅ Playwright: 4 testy (Lighthouse 100 na 11 ekranach). Smoke: podpowiedzi nagłówków przez rejestr, linki biblioteki bez zmian.

Faza 6, etap 6b (renderowanie diagramów): **zamknięty** (stan na 2026-12-13):

- ✅ Moduł `features/diagrams` (D-87): Mermaid 12 leniwie, `strict`, etykiety bez HTML, zablokowane klucze konfiguracji, DOMPurify (profil SVG), motyw jak w aplikacji, podświetlenie węzła z kotwicy, eksport SVG/PNG, podpowiedzi węzłów w notatce. Podpięty wyłącznie wpisem w rejestrze (widok i kotwice dla typu `diagram`).
- ✅ Testy web: 75 (diagramy 7: oczyszczanie złośliwego SVG, sprawdzone mutacyjnie; węzły i podświetlenie; nazwy plików i rozmiar; klucze `secure`; węzły z Mermaida w jsdom). Testy rejestru nie wymieniają już listy modułów (każdy nowy moduł psuł je bez powodu).
- ✅ Smoke w przeglądarce: diagram na stronie zasobu i w panelu nauki z podświetlonym węzłem „K”, ponowny render po zmianie motywu, eksport (SVG 14,7 kB, PNG 80 kB), podpowiedzi węzłów w edytorze notatki. Playwright: 4 testy przechodzą. Startowy bundle 455 kB (bez zmian).

Faza 6, etap 6c (edytor i lista diagramów): **zamknięty** (stan na 2026-12-13):

- ✅ Moduł diagramów w menu (D-88): lista ze znacznikiem i przełącznikiem „bez fiszek” oraz linkiem do tego samego filtra w bibliotece; edytor z podglądem na żywo, zapisem (Ctrl+S) i eksportem; „Nowa fiszka z węzła”. Biblioteka prowadzi do edytora przez punkt rozszerzeń.
- ✅ Ogólne zmiany przed modułem: zakresy tłumaczeń modułów w głównym słowniku (`i18nScope`), `?anchor=` w edytorze notatki (testy, w tym mutacyjny).
- ✅ Testy web: 79. Playwright: 4 testy przechodzą.
- ✅ Smoke w przeglądarce:
  - menu „Diagramy”, lista ze znacznikiem „bez fiszek”;
  - nowy diagram: błąd składni zostawia poprzedni rysunek, zapis Ctrl+S i przejście na `/diagrams/<id>`;
  - wybór węzła „C” → edytor notatki z kotwicą `C` → notatka → diagram znika z listy „bez fiszek”; ten sam filtr w bibliotece daje 1 zasób;
  - „Dodaj → Diagram” prowadzi do `/diagrams/new`.
- Granice: zmiany modułu tylko w `features/diagrams/`, `public/i18n/diagrams/` i `app.modules.ts`.

Faza 6, etap 6d (testy XSS): **zamknięty** (stan na 2026-12-13):

- ✅ `e2e/diagram-xss.spec.ts` (D-89): 12 złośliwych źródeł Mermaida (HTML w etykietach, `javascript:`, dyrektywy `init`, CSS z `url()`, SVG z `onload`/`foreignObject`, Markdown, encje, diagram sekwencji, mapa myśli) w edytorze i na stronie zasobu. Bez okien alert, bez nowych skryptów, uchwytów i `javascript:` w DOM, bez linków i obrazów w rysunku, bez żądań do obcych serwerów; każdy ładunek ma oczekiwany wynik (10 wyrenderowanych, 2 odrzucone przez parser).
- ✅ Sprawdzone mutacyjnie na buildzie produkcyjnym: bez DOMPurify (sam albo z `loose` i etykietami HTML) test pada.
- ✅ Playwright: 5 testów przechodzi.

Faza 6, etap 6e (akceptacja): **zamknięty**. **Faza 6 zamknięta** (stan na 2026-12-13):

- ✅ Moduł dodany bez zmian szkieletu (D-90): commity modułu (`21ad12a`, `c7f35f1`) zmieniają tylko `features/diagrams/`, `public/i18n/diagrams/`, wpis w `app.modules.ts` i zależności; zmiany ogólne weszły wcześniej osobnymi commitami (D-86, D-88).
- ✅ „Diagramy bez fiszek”: test SQL na PostgreSQL 17 (`diagrams-filter.spec.ts`, 3 testy, sprawdzony mutacyjnie) i e2e (lista modułu, ten sam filtr w bibliotece).
- ✅ Test XSS (D-89) w `e2e/diagrams.spec.ts` razem ze ścieżką modułu: edytor, zapis, „bez fiszek”, „Nowa fiszka z węzła”, podświetlony węzeł w panelu nauki.
- ✅ Lighthouse a11y **100 na 13 ekranach** (z listą i edytorem diagramów), axe bez poważnych naruszeń (`docs/a11y/phase6-lighthouse.md`). Playwright: 6 testów przechodzi.
- ✅ Czysty klon: `install --frozen-lockfile`, `typecheck`, `lint`, `test` (notes 16, filters 31, scheduling 17, api 54, web 79 + typy API + i18n z zakresem `diagrams`), `build` (bez zone.js, startowy JS 349 kB), `test:db` **259/259**.
- Kryteria akceptacji fazy 6: test XSS ✅, moduł bez edycji szkieletu poza rejestrem ✅, filtr „diagramy bez fiszek” ✅.

Niezweryfikowane lub otwarte po fazie 6:

- kotwice węzłów tylko w schematach blokowych (flowchart); inne typy diagramów bez podświetlenia;
- ostrzeżenia buildu o zależnościach Mermaida w CommonJS (bez wpływu na działanie);
- lista diagramów oznacza „bez fiszek” najwyżej 200 diagramów naraz;
- testy przeglądarkowe nadal poza CI; uruchamiać przy wyłączonym podglądzie deweloperskim (D-89).

Faza 7, etap 7a (RODO: kopia i usunięcie konta): **zamknięty** (stan na 2026-12-13):

- ✅ `DELETE /api/v1/me` z hasłem i frazą `DELETE` (D-91):
  - dane usuwane od razu w jednej transakcji (kaskady po `user_id`, tokeny `auth_verifications`);
  - worker (kolejka `account`) usuwa pliki z S3 (prefiks `<userId>/`), zadania ze wszystkich kolejek i klucze Redisa, ale tylko wtedy, gdy konta już nie ma;
  - sekcja „Twoje dane” w ustawieniach: kopia natywna JSON z pobraniem i usunięcie konta (hasło, „rozumiem”, dialog destrukcyjny, czyszczenie `localStorage` konta).
- ✅ Test braku pozostałości (`account-deletion.spec.ts`): tabele z `user_id` z `information_schema`, S3, kolejki i Redis puste, drugie konto nietknięte. Sprawdzony mutacyjnie (S3, kolejki, tokeny: 3/3 wykryte). Macierz izolacji obejmuje `DELETE /me`. Cały `test:db`: **262/262**.
- ✅ Testy web: 83 (`forgetAccountData`, oczekiwanie na eksport, wybór ostatniej kopii; test typów klienta z ciałem `DELETE /me`). Playwright: 6 testów (Lighthouse a11y na 13 ekranach, w tym ustawieniach). Build bez zone.js, startowy JS 349 kB.
- ✅ Smoke na lokalnym stacku (API, worker, compose) na jednorazowym koncie:
  - kopia przygotowana, data w języku interfejsu, plik pobrany z presigned URL (JSON: 1 folder, 1 notatka);
  - złe hasło → komunikat przy polu, konto zostaje;
  - usunięcie → logowanie z komunikatem;
  - przed usunięciem dane w 9 tabelach, 1 obiekt S3 i 1 klucz Redisa; po usunięciu 0/0/0; logowanie → 401; w `localStorage` tylko język i motyw.
  - Znalezione i poprawione: data kopii w formacie angielskim, przycisk potwierdzenia bez wariantu destrukcyjnego (nowa opcja `destructive` wspólnego dialogu).
- ⚠️ Ryzyka resztkowe: kopie zapasowe (7d), `userId` w logach (7e). Plik wgrany presigned POST-em po sprzątaniu usuwa retencja z 7b.

Faza 7, etap 7b (retencja i sprzątanie): **zamknięty** (stan na 2026-12-13):

- ✅ `RetentionService` (D-92), codziennie w workerze (harmonogram BullMQ w kolejce `maintenance`, `RETENTION_CRON` domyślnie `30 3 * * *` UTC):
  - miękko usunięte rekordy po 30 dniach (karty z historią, notatki, zasoby, tagi, filtry, foldery od liści), z plikami w S3;
  - zakończone importy i eksporty po 7 dniach, z plikami;
  - wygasłe sesje i tokeny;
  - porzucone rezerwacje i obiekty S3 bez wiersza (także konta, którego już nie ma) po 24 h karencji.
- ✅ Cały `test:db`: **268/268**. Test `retention.spec.ts` (6 przypadków, zegar przesuwany o 1 h, 2, 8 i 31 dni; osobny bucket MinIO). Sprawdzony mutacyjnie (karencja, odwołania plików, kolejność folderów, wiersz `files` dla obiektów S3). Mutacja odpinania źródła pokazała, że robi to już wyzwalacz z migracji 005, więc ten krok usunięty.
- ✅ Znalezione w pełnym przebiegu i poprawione: harmonogram zgłaszany z czekaniem blokował start bez Redisa (testy fail-open i health 503); test retencji na wspólnym buckecie kasował pliki innych plików testów (każdy ma własny klon bazy).
- ✅ Smoke: `dist/worker.js` na stacku z compose startuje z kolejką `maintenance`, harmonogram w Redisie (najbliższe uruchomienie 2026-12-14 03:30 UTC). Odczyt na danych deweloperskich: przebieg nie usunąłby teraz żadnego wiersza.
- ⚠️ Skutki retencji opisane w D-92: usunięcie po 30 dniach jest ostateczne (karta z przywróconej luki wraca bez historii, ponowny import tworzy usuniętą notatkę), plik usuniętego zasobu liczy się do limitu do czasu retencji.

Faza 7, etap 7c (nagłówki, CSP, OWASP, skany): **zamknięty** (stan na 2026-12-13):

- ✅ Nagłówki bezpieczeństwa API na każdej odpowiedzi (CSP `default-src 'none'`, `no-store`, HSTS przy https). CSP frontu z jednego źródła (`apps/web/security-headers.mts`, zgodność z `angular.json` w `pnpm test`), bez skryptów w treści strony (Beasties wyłączony, kontrola w `check-bundle.mjs`). Opis i uzasadnienia: D-93.
- ✅ Znalezione i poprawione:
  - przejęcie konta przez `redirectTo` resetu hasła (token w przekierowaniu na obcą stronę); adresy powrotu tylko względne albo z zaufanego originu;
  - limit prób auth na konto (HMAC adresu), niezależny od IP;
  - limiter przy zerwanym Redisie przepuszcza od razu (wcześniej sekundy na żądanie);
  - reguły konfiguracji produkcyjnej (https, CORS bez `*`, bez sekretów z `.env.example`), ciasteczko `Secure` przy https.
- ✅ Testy:
  - `security.spec.ts` (API: nagłówki na każdym typie odpowiedzi, CORS, atrybuty ciasteczka, HSTS i `__Secure-`, otwarte przekierowania, brak wyliczania kont);
  - unit: reguły env, `isSafeRedirect`; limit na konto i czas fail-open w `limits.spec.ts`.
  - Sprawdzone mutacyjnie: brak nagłówków, stary warunek `Secure`, brak szybkiego fail-open.
  - Cały `test:db`: **275/275**; api unit 59.
- ✅ Playwright: 8 testów pod CSP (każde naruszenie oblewa test; strony współdzielone też):
  - nowy `sources-csp.spec.ts` (upload przez UI do MinIO, PDF, obraz i YouTube w panelu źródła);
  - nowy `security.spec.ts` (nagłówki frontu, zablokowany skrypt w treści).
  - Mutacje `style-src`, `connect-src` i `frame-src` wykrywane.
  - Lighthouse a11y nadal 100 na 13 ekranach.
- ✅ `pnpm audit --prod` czysty (9 zgłoszeń tylko w narzędziach deweloperskich); skan sekretów w plikach i historii gita bez znalezisk poza wartościami deweloperskimi.
- ⚠️ Otwarte:
  - `style-src 'unsafe-inline'` i brak Trusted Types;
  - limit na konto pozwala zablokować cudze logowanie na 15 min;
  - podatności narzędzi deweloperskich do aktualizacji przy nowych wersjach;
  - skaner sekretów w CI razem z CI.

Faza 7, etap 7d (kopie zapasowe): **zamknięty** (stan na 2026-12-13):

- ✅ `pnpm backup`, `pnpm backup:restore <katalog>`, `pnpm backup:drill` (`scripts/backup/`, D-94, procedura w `docs/ops/backup.md`):
  - pg_dump i lustro bucketu, szyfrowanie gpg (wymagane w produkcji), sumy kontrolne, retencja 30 dni;
  - odtworzenie tylko do pustej bazy i bucketu, z weryfikacją względem kopii;
  - sekrety poza argumentami procesów.
- ✅ Próba odtworzenia na dev:
  - 21 tabel identycznych (md5 wszystkich wierszy), 11 obiektów identycznych (klucz, rozmiar, ETag);
  - API na odtworzonych danych: logowanie konta smoke, te same karty;
  - kopia 0,9 s, odtworzenie 1,8 s, start API 1,1 s;
  - odmowy: zła fraza, uszkodzony plik, niepusta baza.
- ⚠️ Otwarte:
  - kopia poza serwerem i harmonogram przy wdrożeniu (7i);
  - brak PITR;
  - próba poza CI;
  - po odtworzeniu ręczne ponowne usunięcie kont usuniętych po czasie kopii (procedura w `docs/ops/backup.md`).

Faza 7, etap 7e (obserwowalność): **zamknięty** (stan na 2026-12-13):

- ✅ Metryki Prometheus (D-95, `docs/ops/observability.md`): osobny port w API i workerze (`METRICS_PORT`), etykiety tylko z szablonów tras. Mierzone: HTTP, filtry, limity, zadania i stany kolejek, zależności, retencja (znacznik w Redisie), czas ostatniej kopii (`BACKUP_METRICS_FILE`).
- ✅ Żądania auth logowane bez query i tokenów (wcześniej nie trafiały do logów wcale).
- ✅ Alerty `ops/prometheus/alerts.yml` (12 reguł) z testem spójności nazw metryk.
- ✅ Testy:
  - `metrics.spec.ts` (3; m.in. brak UUID, tokenów i e-maili w etykietach; endpoint niedostępny przez publiczne API); unit `alerts.spec.ts` (2);
  - mutacje: surowa ścieżka w etykiecie, literówka w regule;
  - cały `test:db`: **278/278**, api unit 61.
- ✅ Smoke na prawdziwych procesach z `.env`: metryki API i workera, `memora_dependency_up` = 1, harmonogram retencji widoczny w `memora_queue_jobs`, token z adresu resetu nieobecny w logu.
- ⚠️ Otwarte:
  - Prometheus, Alertmanager i retencja logów przy wdrożeniu (7i);
  - reguły bez `promtool`;
  - brak OpenTelemetry.

Faza 7, etap 7f (RLS): **zamknięty** (stan na 2026-12-13):

- ✅ Migracja 012 (zastosowana na dev, zamrożona; 12 migracji): rola `memora_app` bez `BYPASSRLS`, polityka `user_id = app_user_id()` na każdej tabeli z `user_id` i na `users`.
- ✅ API i worker pracują w roli `memora_app` z `app.user_id` z kontekstu żądania lub zadania (AsyncLocalStorage, jedno zapytanie przy pobraniu połączenia). `SYSTEM_DATABASE` (rola właściciela) tylko dla Better Auth, retencji i usuwania konta (D-96).
- ✅ `rls.spec.ts`: kontrola schematu i sonda z celowo pominiętym `user_id` (odczyt, zapis z cudzym `user_id`, UPDATE i DELETE bez `WHERE`) w prawdziwej aplikacji.
  - Mutacje: bez kontekstu RLS sonda pada; usunięcie `user_id` z odczytu zasobu nie psuje już macierzy izolacji (65/65), bo zatrzymuje to RLS.
  - Cały `test:db`: **280/280**; Playwright 8/8 na stacku z RLS; próba odtworzenia przechodzi (kopie z uprawnieniami).
- ✅ Narzut RLS na 100 tys. kart: +3–8 ms przy zapytaniach z tekstem, reszta w szumie (`docs/perf/phase7-rls.md`; pierwszy pomiar był zafałszowany, korekta w 7g). `test:perf` znów działa (seed zepsuty od migracji 011, poprawiony).
- ✅ Naprawiony wyścig w `sources-csp.spec.ts` (`s` w trakcie zmiany karty); 5/5 przebiegów.
- ⚠️ Otwarte:
  - kod w `SYSTEM_DATABASE` i wywołania poza kontekstem pracują bez RLS;
  - RLS nie chroni przed wstrzyknięciem SQL (to rola parametrów);
  - właściciel tabel w produkcji nie powinien być superużytkownikiem (7i).

Faza 7, etap 7g (wydajność): **zamknięty** (stan na 2026-12-14):

- ✅ `pnpm test:perf:1m`: ok. 1 mln kart użytkownika; analiza `docs/perf/phase7.md` (D-97). Migracja 013 (zastosowana na dev, zamrożona; 13 migracji): indeksy kolejki nauki (paczka 181 → 8 ms) i pomyłek (207 → 1,5 ms).
- ✅ Korekta pomiaru RLS z 7f (harness ustawia rolę jawnie): pod RLS filtr tekstowy nie używa indeksu trigramowego (1 mln kart: rzadkie słowo 47 ms, folder + tagi + tekst 134 ms; bez RLS 1–25 ms).
- ✅ Ocena Meilisearch/Typesense: na tę skalę zostajemy przy pg_trgm (uzasadnienie w D-97).
- ✅ Obciążenie (`scripts/load/api-load.mjs`): ok. 510 żądań/s na proces, 0 błędów; wąskie gardło to CPU Node, skalowanie instancjami (7i).
- ✅ Lighthouse wydajność (`e2e/performance.spec.ts`): desktop 94–100, mobile 92–99, CLS na telefonie poprawiony (biblioteka 0,14 → 0,06, nauka 0,18 → 0,08). Playwright: 9 testów.
- ✅ Cały `test:db` po migracji 013: **280/280**.
- ⚠️ Otwarte:
  - wyszukiwanie tekstowe pod RLS zostaje (decyzja 2026-12-14, D-97): na 1 mln kart filtr z tekstem 47–134 ms; wracamy do tematu, gdy p95 filtrów na produkcji przekroczy 100 ms;
  - sort zasobów po liczbie kart przy 30 tys. zasobów 1,1 s (licznik wyzwalaczem, odłożony);
  - pomiary na laptopie z domyślną konfiguracją PostgreSQL.

Faza 7, etap 7h (odporność frontu): **zamknięty** (stan na 2026-12-14):

- ✅ Start przy niedostępnym API: ekran „Serwer jest niedostępny” z ponawianiem i powrotem na żądaną stronę zamiast logowania (D-98; zamyka otwarty punkt z fazy 5).
- ✅ Skrzynka odpowiedzi w kilku kartach przeglądarki: wpisy pod osobnymi kluczami, synchronizacja `storage`, jeden nadawca (Web Locks), przejęcie wysyłki po zamkniętej karcie (D-98; zamyka otwarty punkt z fazy 5).
- ✅ Testy web: 88 (skrzynka w dwóch kartach, migracja formatu, strażniki, ekran niedostępności). Playwright: 11 testów (nowy `resilience.spec.ts`; naprawiony wyścig w `study-flow.spec.ts`). Mutacje skrzynki i sesji wykrywane.
- ✅ Build bez zone.js, startowy JS 349 kB.
- ⚠️ Pierwszy pełny przebieg Playwright szedł przy średnim obciążeniu maszyny ok. 33 od procesów spoza projektu (m.in. inny agent z dostępem do katalogu Memora); test wydajności frontu wtedy padł, przy normalnym obciążeniu przechodzi. Pomiary wydajności frontu wymagają spokojnej maszyny.

Faza 7, etap 7i (obrazy Docker): **zamknięty** (stan na 2026-12-14):

- ✅ Obrazy `api` (też worker, 460 MB), `migrate`, `web` (350 MB) z jednego Dockerfile; serwer web w Node (nagłówki z `security-headers.mts`, brotli/gzip, cache, SPA, proxy `/api`; testy `node:test`). Compose produkcyjny: właściciel bazy bez superużytkownika, migracje przed API, Redis z hasłem, kontenery tylko do odczytu, limity logów, Prometheus z regułami (`promtool` SUCCESS) (D-99, `docs/ops/deploy.md`).
- ✅ Próba całego stosu w kontenerach: front, rejestracja z mailem, logowanie, notatka, upload do MinIO i przetworzenie w workerze, RLS i role, cele Prometheusa.
- ✅ Znalezione dzięki obrazom: brakujące zależności produkcyjne API (`uuid`, `pg`; nowy test `runtime-deps.spec.ts`), vitest w produkcyjnym drzewie przez peer `better-auth` (`.pnpmfile.cjs`), brak uwierzytelniania SMTP.
- ⚠️ Otwarte (platforma): TLS i domena, Alertmanager, cron kopii i kopia poza serwerem, retencja logów, rejestr obrazów, skan obrazów; brak `buildx` na tej maszynie (`docker compose build` nie działa).
- Wolumeny próby (`memora-prod_*`) zostały na maszynie; usunięcie: `docker compose -f docker-compose.prod.yml --env-file <plik> down -v`.

Faza 7, etap 7j (akceptacja): **zamknięty**. **Faza 7 zamknięta** (stan na 2026-12-15):

- ✅ Kryteria fazy 7 ze specyfikacji spełnione, zestawienie z dowodami w D-100: RLS (D-96), RODO z testem braku pozostałości (D-91), kopie z próbą odtworzenia (D-94), obserwowalność (D-95), benchmarki do 1 mln kart i ocena wyszukiwarek (D-97), OWASP, skan zależności i sekretów (D-93); PWA pominięte zgodnie z planem.
- ✅ Czysty klon: `install --frozen-lockfile`, `typecheck`, `lint`, `test` (notes 16, filters 31, scheduling 17, api 62, serwer web 5, web 88), `build` (bez zone.js, startowy JS 349 kB), `test:db` **280/280**. Playwright **11/11** (a11y 100 na 13 ekranach, `docs/a11y/phase7-lighthouse.md`). Próba odtworzenia kopii i obraz API przechodzą.
- ✅ Poprawione w akceptacji: limit auth na IP w API uruchamianym przez Playwright, ponowienie błędu przebiegu Lighthouse, porównanie w próbie odtworzenia przed oznaczeniem przerwanych zadań (`mark-interrupted.sql`), dławione logowanie błędów Redisa (bez „Unhandled error event”).

Niezweryfikowane lub otwarte po fazie 7 (szczegóły: D-100):

- zależne od platformy: TLS i domena, Alertmanager i odbiorcy, cron kopii i kopia poza serwerem, retencja logów, rejestr i skan obrazów;
- brak CI: testy przeglądarkowe, próba odtworzenia i obrazy uruchamiane ręcznie; tylko Chrome;
- `style-src 'unsafe-inline'`, brak Trusted Types; blokada logowania cudzego konta limitem na konto;
- wydajność przy setkach tysięcy kart na użytkownika: filtr tekstowy pod RLS, sort zasobów po liczbie kart;
- PWA i offline pominięte.

Faza 8 (plan zaakceptowany 2026-12-15, bez etapów produkcyjnych: brak domeny i decyzji o serwerze; 8a CI, 8b pełne CI i obrazy, 8c UI importu, 8d akceptacja).

Faza 8, etap 8a (repozytorium i CI): **zamknięty** (stan na 2026-12-15):

- ✅ Repozytorium publiczne `github.com/r-przezminski/Memora` (SSH), skan historii przed pushem (D-101).
- ✅ GitHub Actions na każdy push i PR: kontrole, `test`, `build`, `test:db` (Testcontainers na runnerze), audyt `--prod`, gitleaks z adnotacjami; Dependabot co tydzień.
- ✅ CI zielone na `main`; celowo błędny test na tymczasowej gałęzi oblewa krok `pnpm test`.
- ⚠️ Otwarte: PR-y Dependabota do przeglądu (duże wersje pnpm i `@types/node`); akcje na Node 20 (ostrzeżenia).

Faza 8, etap 8b (pełne CI i obrazy): **zamknięty** (stan na 2026-12-15):

- ✅ „Full CI” na `main` i tagach: Playwright na stosie z compose (bez testu wydajności), próba odtworzenia kopii (konto smoke ze `scripts/dev/create-smoke-account.mjs`), obrazy `api`/`migrate`/`web` ze skanem Trivy; publikacja do GHCR z tagu (D-102).
- ✅ Tag `v0.1.0`: wszystko zielone, obrazy `ghcr.io/r-przezminski/memora-{api,migrate,web}:0.1.0` publiczne; pobrany obraz API działa.
- ✅ Akcje GitHub na Node 24; znaleziony i obejściony problem `compose up --wait` z jednorazowym `minio-init` w compose deweloperskim.
- ⚠️ Otwarte: Trivy bez przypiętej wersji; test wydajności frontu tylko lokalnie; tylko Chrome; PR-y Dependabota do przeglądu.

Faza 8, etap 8c (UI importu): **zamknięty** (stan na 2026-12-15):

- ✅ `/library/import` i `/library/import/:id` (D-103): upload z postępem, podgląd z planem i błędami wierszy, mapowanie kolumn i opcje z ponownym podglądem (zatwierdzenie zablokowane przy nieaktualnym podglądzie), postęp, wynik, anulowanie, historia; wejście z menu „Dodaj”.
- ✅ Testy web: 94 (w tym 6 dla modelu importu), lint, build (bez zone.js, startowy JS 349 kB). Playwright: 12 testów (nowy `import.spec.ts`: CSV, Anki, ponowny import bez duplikatów, anulowanie; axe na podglądzie). Lighthouse a11y **100 na 14 ekranach** (`docs/a11y/phase8-lighthouse.md`).
- ✅ Smoke w przeglądarce na lokalnym stacku: CSV z błędnym wierszem → podgląd z próbką i wykrytymi kolumnami → import → wynik 2/2. Poprawione po smoke: surowe nazwy i kolejność pól w próbce, kolejność liczb w wyniku.
- ⚠️ Komunikaty błędów wierszy z API po angielsku.

Faza 8, etap 8d (akceptacja): **zamknięty**. **Faza 8 zamknięta** w zakresie bez produkcji (stan na 2026-12-15):

- ✅ Na `main` (`f488fdd`) zielone CI i Full CI (Playwright z importem, próba odtworzenia, obrazy ze skanem); zestawienie kryteriów w D-104.
- ✅ Czysty klon: `install --frozen-lockfile`, `typecheck`, `lint`, `format:check`, `test` (notes 16, filters 31, scheduling 17, api 62, web 94), `build`, `test:db` **280/280**.

Niezweryfikowane lub otwarte po fazie 8 (szczegóły: D-104):

- wdrożenie produkcyjne (TLS, domena, Alertmanager, cron i kopia poza serwerem, retencja logów) czeka na decyzję o serwerze;
- PR-y Dependabota do przeglądu; Trivy bez przypiętej wersji;
- test wydajności frontu tylko lokalnie; tylko Chrome;
- komunikaty błędów wierszy importu po angielsku.
