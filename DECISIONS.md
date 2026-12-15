# Rejestr decyzji

Format: **D-xx: decyzja**: uzasadnienie; kiedy rewidować. Odstępstwa od niezmienników (CLAUDE.md) wymagają zgody właściciela i wpisu tutaj.

## Faza 0

**D-01: monorepo na pnpm workspaces, bez Nx.** Zgodnie ze specyfikacją; Nx dopiero na wyraźne życzenie. pnpm 10.34 przez corepack, a dodatkowo jako devDependency w root (zagnieżdżone `pnpm` w skryptach). Systemowy corepack 0.24 nie uruchamia pnpm 12 (zmieniony układ paczki). _Rewizja:_ po aktualizacji Node/corepack można przejść na pnpm 12.

**D-02: TypeScript przypięty do ~6.0.** Angular 22 (`@angular/compiler-cli`, `@angular/build`) i Nest CLI 12 wymagają `>=6.0 <6.1`, typescript-eslint `<6.1`. TS 7 (natywny kompilator) nie jest jeszcze wspierany. _Rewizja:_ gdy Angular i Nest dopuszczą TS 7.

**D-03: paczki współdzielone budowane tsup do `dist/` (ESM, `platform: neutral`), nie surowy TS.** Sprawdzone w fazie 0: Nest 12 (ESM, `tsc` + Node) z eksportem wskazującym `src/index.ts` kompiluje się, ale w runtime kończy się `ERR_UNKNOWN_FILE_EXTENSION ".ts"` (ten Node jest dodatkowo zbudowany bez obsługi TypeScriptu). Z `dist/` API startuje i importuje `@memora/scheduling` → `@memora/filters`. Koszt: krok `build:packages` (dołączony do `typecheck`/`test`) i `tsup --watch` w devie. Angular 22 (esbuild) też poprawnie bundluje paczki z `dist/` (sprawdzone na Node 24.24.0). _Rewizja:_ jeśli Angular będzie wymagał surowego TS (np. dla HMR).

**D-04: migracje: dbmate, pliki `db/NNN_nazwa.sql` z sekcjami `-- migrate:up/down`.** Czysty SQL, niezależny od Node. Niezmiennik 11 pilnowany sumami SHA-256 w `db/migrations.lock.json` (`pnpm db:freeze-migrations` zamraża pliki przy pierwszym zastosowaniu na prawdziwym środowisku; `pnpm test` sprawdza blokadę). Bez zrzutu `schema.sql` (`--no-dump-schema`), bo wymaga lokalnego `pg_dump`. _Rewizja:_ gdy zrzut schematu będzie potrzebny (np. do przeglądów), robić go z kontenera.

**D-05: pusty dokument i diagram dozwolone (szkic).** `resources.body_md NOT NULL DEFAULT ''` bez wymogu niepustej treści: UI z autozapisem tworzy zasób, zanim pojawi się treść. _Rewizja:_ jeśli puste szkice zaczną zaśmiecać bibliotekę (wtedy np. filtr domyślny albo `status = draft`).

**D-06: `stability` i `difficulty` jako `double precision`.** To wartości zmiennoprzecinkowe FSRS; `numeric` wracałby z `pg` jako string i wymagał konwersji. `desired_retention` również `double precision`.

**D-07: indeks wyszukiwania ma limity długości.** `resources.search_text` zawiera pierwsze 20 000 znaków `body_md` (zgodnie ze specyfikacją); `resource_extracts.search_text` pierwsze 100 000 znaków wyciągu. _Rewizja:_ faza 3 (realne PDF-y) i faza 7 (ocena Meilisearch/Typesense).

**D-08: testy: Vitest wszędzie; testy SQL na PostgreSQL 17 przez Testcontainers.** Global setup uruchamia jeden kontener, migruje prawdziwym dbmate bazę-szablon, a każdy plik testów dostaje klon (`CREATE DATABASE … TEMPLATE`). Dodatkowo `TEST_DB_BACKEND=pglite` uruchamia te same testy na PGlite (Postgres w WASM, obecnie wersja 19, jedno połączenie). **To tylko podgląd, nie weryfikacja.** Testy współbieżności są tam pomijane.

**D-09: strefy czasowe w paczkach przez `@date-fns/tz`.** Działa w przeglądarce i Node, obsługuje IANA i DST. Zastosowanie w `resolveDay` (etap 0b).

**D-10: kolumny tabel łączących nazwane konkretnie.** `resource_tags(user_id, resource_id, tag_id)` i `note_tags(user_id, note_id, tag_id)` zamiast ogólnego `owner_id` ze specyfikacji; semantyka (PK, indeks odwrotny) bez zmian.

**D-11: `users` bez soft delete.** Usunięcie konta (RODO) jest twarde; wszystkie dane użytkownika usuwa kaskada `ON DELETE CASCADE` po `user_id` (logi powtórek też, bo trigger blokuje tylko UPDATE).

**D-12: `review_logs.id` bez wartości domyślnej.** Identyfikator odpowiedzi musi pochodzić od klienta (idempotencja `answerCard`), więc awaryjny `gen_random_uuid()` z niezmiennika 2 byłby tu błędem. Pozostałe tabele mają fallback zgodnie z niezmiennikiem 2.

**D-13: `notes.source_reveal` (`after_answer` | `always`, domyślnie `after_answer`).** Ustawienie per notatka z pkt 6 specyfikacji („link do źródła po odsłonięciu odpowiedzi, z możliwością ustawienia per notatka”).

**D-14: drzewo folderów.**

- Domknięcie obejmuje też foldery usunięte miękko (struktura się nie zmienia; zapytania filtrują po `folders.deleted_at`).
- Zmiany struktury jednego użytkownika serializuje blokada doradcza transakcji (`f_lock_folder_tree`).
- Folder nie może powstać ani zostać przeniesiony lub przywrócony pod usuniętym rodzicem.
- Błędy triggerów zgłaszamy jako `check_violation` z nazwą „ograniczenia” (`folders_no_cycle`, `folders_parent_alive`, `*_immutable_keys`, `review_logs_append_only`), żeby API mapowało je jak zwykłe CHECK-i.

**D-15: `user_id` i `id` niezmienne.** Trigger `trg_immutable_keys` na każdej tabeli użytkownika: dodatkowa ochrona izolacji (przeniesienie wiersza do innego konta jest zawsze błędem).

**D-16: kotwica źródła a usunięcie zasobu.** Twarde usunięcie zasobu zeruje `notes.source_resource_id` (FK `ON DELETE SET NULL (source_resource_id)`), a trigger czyści wtedy `source_anchor`. Kotwica podana bez źródła jest odrzucana (`notes_source_anchor_requires_source`).

**D-17: Nest 12 jako ESM, tymczasowo platforma Express.** Wybór Express/Fastify w fazie 1.

**D-18: MinIO z obrazów Chainguard (`chainguard/minio:latest`).** Oficjalne obrazy `minio/minio` i `minio/mc` nie są już dostępne (Docker Hub i quay.io, także starsze tagi; sprawdzone 2026-12-11). Build Chainguard to ten sam serwer MinIO (zawiera też `mc`, używane do healthchecku i utworzenia bucketu). Ograniczenie: darmowo tylko tag `latest`, bez przypinania wersji. _Rewizja:_ przed hostingiem produkcyjnym (decyzja o S3: zarządzany S3/R2 albo alternatywa typu RustFS/SeaweedFS); kod ma używać wyłącznie API S3, bez funkcji specyficznych dla MinIO.

**D-19: Node 24 LTS jako środowisko deweloperskie (przez nvm).** Angular 22 wymaga Node `^22.22.3 || ^24.15`; systemowy Node z apt (22.22.1) jest za stary. Pole `engines` w root `package.json` to dokumentuje. _Rewizja:_ przy kolejnym LTS.

## Faza 0, etap 0b (filtry)

**D-20: domyślne sortowanie list: `createdAt desc`, zawsze z tiebreakiem `id asc`.** Sortować można tylko po polach date/number NOT NULL z rejestru (także wyliczanych, np. `cardCount`; jego koszt zmierzymy w 0d).

**D-21: logika dwuwartościowa w kompilatorze.** Każdy warunek zwraca TRUE/FALSE, nigdy NULL. Dla pól nullable: warunki pozytywne `x IS NOT NULL AND …`, negatywne (`neq`, `notIn`, `notContains`) `x IS NULL OR …`. Dzięki temu `NOT` działa intuicyjnie (np. NOT „przegląd przed dziś” obejmuje karty nigdy nieprzeglądane). Zamiast `coalesce` jawne `IS NULL`, bo nie blokuje indeksów.

**D-22: kursor keyset.** `base64url(JSON {s, k, id})`: `s` to podpis sortowania (`target|pole:kierunek|…`; inny sort → `InvalidCursorError`), `k` to wartości kluczy jako tekst (timestamptz jako ISO UTC z mikrosekundami przez `to_char`, liczby przez `::text`, czyli dokładnie dla float8), `id` to tiebreak. Każda wartość jest walidowana regexem typu i trafia do SQL wyłącznie jako parametr z rzutowaniem. Bez HMAC: kursor nie daje dostępu do niczego poza tym, co i tak zwraca filtr użytkownika.

**D-23: semantyka pól wyliczanych.**

- `createdAt` i `updatedAt` filtra kart dotyczą karty, nie notatki.
- `hasSource` i relacja `source` wymagają żywego (nieusuniętego) zasobu.
- `cardCount` liczy żywe karty żywych notatek wskazujących zasób.
- `hasDueCards` oznacza karty niezawieszone, `state <> 'new'`, z terminem przed końcem dzisiejszego dnia logicznego; odłożone (buried) też się liczą.
- `buried` oznacza `buried_until > teraz`.

**D-24: typowanie Kysely w kompilatorze filtrów.** Zapytania bazowe list i liczników są w pełni typowane (`Kysely<DB>` z `kysely-codegen`). Wyjątek: warunki filtra są budowane jako `RawBuilder` (`sql` + `sql.ref`/`sql.id`), bo aliasy zakresów (zagnieżdżone relacje, `EXISTS`) powstają dynamicznie, a typy Kysely nie wyrażają dynamicznych aliasów. Bezpieczeństwo zapewnia konstrukcja: identyfikatory wyłącznie z map w `sql-fields.ts` i z licznika aliasów, wartości wyłącznie jako parametry; zgodność map z rejestrem wymusza typ `SqlFieldMap` (test `@ts-expect-error`).

**D-25: zakres wyszukiwania tekstu.** Karty przeszukują `notes.search_text`; zasoby `resources.search_text` oraz `resource_extracts.search_text` (OR). Wzorzec: `LIKE '%' || f_norm(escaped) || '%'`, przy czym escapowanie `\ % _` odbywa się przed `f_norm`.

## Faza 0, etap 0c (powtórki)

**D-26: FSRS-6 (jawnie), nie FSRS-7.** ts-fsrs 6 domyślnie używa FSRS-7, który wymaga dodatkowego stanu karty (`stabilityFast`) i liczy ułamkowe `scheduledDays`. Schemat ze specyfikacji (stability, difficulty, całkowite `scheduled_days`) odpowiada FSRS-6. Kontrakty sprawdzone testami: nowa + Good → learning za 10 min; review + Again → relearning, `lapses+1`; `preview` = `next` bez fuzz. Kroki: learning `1m, 10m`, relearning `10m`, maks. interwał 36 500 dni (na razie stałe). _Rewizja:_ przejście na FSRS-7 = migracja (`stability_fast`, ułamkowe dni) + nowy adapter; reszta systemu zna tylko interfejs `Scheduler`. ts-fsrs 6 wymaga Node ≥ 24.

**D-27: odpowiedź „stale” nie liczy się do limitów.** Odpowiedź starsza lub równa ostatniej powtórce karty trafia do logu z `affects_schedule = false`: nie zmienia harmonogramu i nie zużywa limitu dziennego.

**D-28: „najnowsza odpowiedź” do cofania = ostatnio zapisana.** `review_logs.received_at` ustawiamy na `clock_timestamp()` po zablokowaniu karty, więc kolejność odpowiada kolejności zapisu, także przy równoległych żądaniach. Logi cram i stale też są na tym stosie: żeby cofnąć wcześniejszą odpowiedź, trzeba najpierw cofnąć późniejsze. Cofnięcie logu, który nie zmienił harmonogramu, tylko go unieważnia.

**D-29: odkładanie rodzeństwa.** Odkładamy tylko karty tej samej notatki w stanie `new` lub `review`, niezawieszone i jeszcze nieodłożone na dłużej; termin to koniec dnia logicznego odpowiedzi. Cofnięcie zdejmuje odłożenie tylko tam, gdzie `buried_until` jest nadal równe ustawionemu przez ten log.

**D-30: cram.** Pomija zawieszone, obejmuje odłożone; kolejność `random` (domyślnie), `due` albo `lapses`; odpowiedzi z `mode = 'cram'` i `affects_schedule = false`.

**D-31: idempotencja `answerCard`.** `logId` musi być UUIDv7 (walidacja). Najpierw blokada karty (`FOR UPDATE OF c`), potem sprawdzenie logu: ponowienie czekające na blokadę widzi zapisany log i dostaje `duplicate: true` z aktualnym stanem. Ten sam `logId` dla innej karty daje `INVALID_INPUT` (także w wyścigu, przez naruszenie PK `review_logs_pkey`).

**D-32: limity dzienne.** „Nowe zrobione dziś” to logi z `state_before = 'new'`, a „powtórki” to `state_before = 'review'`; odpowiedzi w nauce i ponownej nauce nie zużywają limitu. Okno: dzień logiczny według `reviewed_at`; logi z `review_voids` pomijane.

**D-33: fuzz FSRS na serwerze włączony domyślnie** (`StudyService({ enableFuzz })`); testy go wyłączają. Podgląd przy włączonym fuzz może się minimalnie różnić od faktycznego terminu (etykiety przycisków są przybliżeniem).

**D-34: paczki współdzielone używają `zod/mini` (`import * as z`), a adapter FSRS jest osobnym punktem wejścia.** Pełne API zod dodawało ok. 420 kB do bundla przeglądarki, bo nie daje się przyciąć przy tree-shakingu. Pilnuje tego ESLint. API (serwer) może używać pełnego `zod`.

## Faza 0, etap 0d (wydajność)

**D-35: metoda pomiarów wydajności.** `pnpm test:perf` (osobny projekt Vitest, poza `test`/`test:db`) uruchamia deterministyczny seed w czystym SQL na PostgreSQL 17 (Testcontainers) i mierzy zapytania przechwycone loggerem Kysely z prawdziwego kodu, z `EXPLAIN (ANALYZE, BUFFERS)`. Eksperymenty z alternatywami (inne SQL, tymczasowe indeksy) są wykonywane na tej samej bazie tymczasowej i cofane: niczego nie zmieniają w modelu. Próg zgłaszania: 100 ms. _Rewizja:_ faza 7 (1 mln kart, zimny cache, obciążenie współbieżne).

**D-36: `tags hasAll` jako `(user_id, owner_id) IN (SELECT … GROUP BY … HAVING count(*) = N)`** (P1, zgoda właściciela 2026-12-11). Zastępuje skorelowane `(SELECT count(*) …) = N` z pkt 5 specyfikacji: semantyka ta sama, ale licznik jest wyliczany raz dla wszystkich właścicieli, a nie osobno dla każdego wiersza (100 tys. kart: 152 → 0,5 ms). Podzapytanie filtruje po `user_id` kontekstu, a krotka obejmuje `user_id` wiersza zewnętrznego, więc izolacja jest zachowana (testy w `filters.spec.ts`).

**D-37: indeks `cards_due_idx (user_id, due, id) WHERE deleted_at IS NULL`** (P2, migracja 008, zgoda właściciela 2026-12-11). Listy kart sortowane po terminie bez zawężającego filtra: 55 → 0,2 ms. Koszt: dodatkowy indeks aktualizowany przy każdej odpowiedzi (`answerCard` 3,8 → 4,0 ms, w granicach szumu). _Produkcja:_ podobne indeksy na dużych tabelach tworzyć `CONCURRENTLY` w migracji bez transakcji.

## Faza 1 (backend)

Decyzje zaakceptowane przez właściciela 2026-12-11 (pytania 1–11 planu fazy 1). Kolumna „etap” mówi, gdzie są wdrażane.

**D-38: auth: Better Auth** (etap 1b). Biblioteka w procesie API, na naszym Postgresie (adapter Kysely). Obejmuje: e-mail i hasło, wymaganą weryfikację maila, reset hasła (Mailpit w devie), sesje w ciasteczku `httpOnly`. Tabele `auth_*` tworzy migracja dbmate (nie narzędzie Better Auth), a `users.id` = id użytkownika Better Auth (UUIDv7). _Rewizja:_ gdyby potrzebne było SSO lub OIDC dla wielu aplikacji (wtedy Keycloak lub Zitadel).

**D-39: błędy API: RFC 9457 Problem Details** (etap 1a, wdrożone). `application/problem+json` z polami `type: about:blank`, `title`, `status`, `code` (stały identyfikator), `detail`, `instance`, `requestId` i opcjonalnie `issues: {path, message}[]`. Mapowanie w `http/problem.filter.ts`:

- `StudyError` → jego kod HTTP;
- `FilterValidationError` → 400 `INVALID_FILTER`;
- `InvalidCursorError` → 400 `INVALID_CURSOR`;
- błędy walidacji zod → 400 `INVALID_INPUT`;
- body-parser → 400 `INVALID_JSON` albo 413 `PAYLOAD_TOO_LARGE`;
- błędy Postgresa: 23505 → 409 `CONFLICT`, 23503 → 422 `INVALID_REFERENCE`, 23514 → 422 `CONSTRAINT_VIOLATION`;
- znane ograniczenia z własnymi kodami (np. `folders_no_cycle` → 409 `FOLDER_CYCLE`, unikalne nazwy → 409 `NAME_TAKEN`);
- pozostałe → 500 `INTERNAL` bez szczegółów (pełny błąd tylko w logu).

Nazwy innych ograniczeń nie wyciekają w odpowiedzi.

**D-40: walidacja i OpenAPI z tych samych schematów zod, bez `nestjs-zod`** (etap 1a, wdrożone). `nestjs-zod` nie wspiera Nest 12. Dekorator `@Endpoint({ body, query, params, response, … })` jest jedynym źródłem: parametry `@ValidBody`/`@ValidQuery`/`@ValidParams` walidują według niego, a generator buduje OpenAPI 3.1 (`z.toJSONSchema`; nazwane schematy przeniesione do `components.schemas`). `apps/api/openapi.json` jest w repo, a test pilnuje, że jest aktualny, że każda trasa ma `@Endpoint` i że wszystkie `$ref` się rozwiązują. Klient: typy przez `openapi-typescript` (faza 4).

**D-41: Express (nie Fastify), prefiks `/api`, wersjonowanie URI `/api/v1/…`; healthcheck bez wersji: `/api/health`** (etap 1a, wdrożone). Domyka D-17. Parsery body rejestrujemy sami (`bodyParser: false`): limit `BODY_LIMIT` (domyślnie 1 MB), a w 1b handler auth przed parserem JSON. Identyfikator żądania nadaje pierwszy middleware (przed parserem), więc jest też w błędach parsowania; pino używa tego samego (`x-request-id` od proxy przyjmowany tylko w bezpiecznym formacie).

**D-42: usuwanie folderu wymaga jawnego `contents=delete|moveToRoot`** (etap 1c). Bez wartości domyślnej, bo niejawne kasowanie zawartości byłoby niebezpieczne.

**D-43: Markdown przechowywany surowo, sanityzacja przy wyświetlaniu** (etap 1e/faza 4). Serwer nie renderuje Markdownu; sprawdza tylko limity długości i niedozwolone znaki sterujące. Klient renderuje z wyłączonym HTML i przepuszcza wynik przez DOMPurify.

**D-44: pola notatek i składnia cloze** (etap 1c).

- `basic` i `basic_reverse`: `{front, back}`; `cloze`: `{text, extra?}`.
- Luki: `{{cN::odpowiedź}}` i `{{cN::odpowiedź::podpowiedź}}`; ta sama liczba N to jedna karta; N z zakresu 1–999.
- Parser i generowanie kart są w nowej neutralnej paczce `@memora/notes` (web potrzebuje tej samej logiki do podglądu). To trzecia paczka poza dwiema ze specyfikacji.

**D-45: limity startowe** (etap 1e):

- body JSON 1 MB;
- 50 tys. zasobów i 200 tys. notatek na użytkownika;
- rate limit: auth 10/min na IP, API 300/min na użytkownika, odpowiedzi w nauce 120/min.

Wszystkie wartości są w konfiguracji walidowanej zod. Magazyn liczników: własna implementacja w Redisie (adapter `@nest-lab/throttler-storage-redis` nie wspiera Nest 12).

**D-46: logi strukturalne przez `nestjs-pino`** (etap 1a, wdrożone). JSON na stdout, `requestId` w każdym wpisie (od 1b także `userId`); nagłówki `authorization`, `cookie` i `set-cookie` są maskowane.

**D-47: Better Auth używa naszej tabeli `users`; tabele auth z PK zgodnym z niezmiennikiem 1** (etap 1b, wdrożone, migracja 009). Doprecyzowuje D-38.

- **Model użytkownika:** biblioteka czyta i zapisuje bezpośrednio `users` (mapowanie `name → display_name`, `emailVerified → email_verified`, znaczniki czasu na snake_case). Dzięki temu nie ma drugiej tabeli użytkowników ani synchronizacji hookiem i okna niespójności. Dodane kolumny: `email_verified`, `image`.
- **Sesje i konta:** `auth_sessions` i `auth_accounts` mają PK `(user_id, id)` plus `UNIQUE(id)`, bo biblioteka aktualizuje je po samym `id`. FK do `users` z `ON DELETE CASCADE`.
- **Świadomy wyjątek:** `auth_verifications` ma PK `id`, bo tokeny weryfikacji nie należą do użytkownika (identyfikatorem jest np. e-mail przed założeniem sesji).
- **Identyfikatory:** wszystkie to UUIDv7 (`advanced.database.generateId`).
- **Walidacja schematu:** wbudowana walidacja Better Auth przy pierwszym wywołaniu (`AUTH_VALIDATE_SCHEMA`, domyślnie włączona) potwierdza w e2e, że migracja zgadza się z oczekiwaniami biblioteki. Wyłączamy ją tylko w generatorze OpenAPI, który działa bez bazy.

**D-48: lista dozwolonych tras Better Auth** (etap 1b, wdrożone). Na zewnątrz dostępne są tylko trasy z `AUTH_ROUTES` (`identity/auth.ts`): rejestracja, logowanie i wylogowanie, sesja, weryfikacja maila, reset i zmiana hasła, lista i unieważnianie sesji. Reszta (logowanie społecznościowe, łączenie kont, tokeny dostawców, zmiana maila, `update-user`, `delete-user`, generator schematu) zwraca 404. Usunięcie konta (RODO) będzie własnym endpointem. Ta sama lista wyznacza trasy auth w `openapi.json` (schemat z pluginu biblioteki z prefiksem `/api/auth`, schematy `Auth*`). Błędy biblioteki są zamieniane na Problem Details, z jej kodem w `code` (np. `INVALID_EMAIL_OR_PASSWORD`, `EMAIL_NOT_VERIFIED`).

**D-49: ochrona CSRF na poziomie API** (etap 1b, wdrożone). Ciasteczko sesji: `memora.session_token`, `HttpOnly`, `SameSite=Lax` (w produkcji `Secure`). Dodatkowo middleware odrzuca żądania zmieniające stan (POST/PUT/PATCH/DELETE) z nagłówkiem `Origin` spoza `CORS_ORIGINS` i `APP_URL` (403 `UNTRUSTED_ORIGIN`), także dla tras auth. Powód: Better Auth sprawdza origin tylko wtedy, gdy żądanie niesie ciasteczka, więc logowanie z obcej strony (login CSRF) nie byłoby blokowane. Brak `Origin` (curl, serwer–serwer) jest dopuszczony. CORS jest rejestrowany przed trasami auth, więc preflight działa też dla `/api/auth/*`.

**D-50: rejestracja na istniejący adres zwraca 200** (zachowanie Better Auth przy wymaganej weryfikacji maila). Nie ujawnia, czy konto istnieje (ochrona przed enumeracją); drugi użytkownik nie powstaje.

**D-51: profil i ustawienia** (etap 1b, wdrożone).

- `PATCH /api/v1/me`: `displayName`, `timezone` (IANA; walidacja w API i triggerem w bazie), `dayStartHour`. Godzina 2 lub 3 w strefie ze zmianą czasu → 422 `DAY_START_UNSAFE` (pkt 5 specyfikacji).
- `PATCH /api/v1/me/settings`: limity dzienne, retencja i `study` (częściowo). Scalanie `preferences.study` odbywa się w SQL (`jsonb ||`), więc inne klucze `preferences` nie giną.
- `user_id` dla serwisów pochodzi wyłącznie z sesji (`SessionGuard` → `@CurrentUser()`), nigdy z ciała ani z parametrów żądania. Trasy bez `@Endpoint` też wymagają sesji.

**D-52: granice modułów w CRUD** (etap 1c, wdrożone).

- **organization** (foldery, tagi, zapisane filtry) udostępnia `assertFolderOwned` i `assertTagsOwned`; **library** (zasoby) udostępnia `assertResourceOwned`; **cards** (notatki, karty) korzysta z obu. Żaden moduł nie czyta cudzych tabel.
- **Usuwanie folderu z zawartością:** organization nie zna tabel notatek ani zasobów. Library i cards rejestrują handlery w `FolderContentRegistry`, a organization wywołuje je w tej samej transakcji, z tym samym `deleted_at` co dla poddrzewa folderów (późniejsze przywrócenie obejmie dokładnie tę operację).

**D-53: identyfikatory od klienta.** Ciała `POST` przyjmują opcjonalne `id`, które musi być UUIDv7 (inaczej 400); bez niego serwer nadaje UUIDv7. Ponowne użycie istniejącego `id` daje 409 `CONFLICT`. Ten sam `id` u innego użytkownika jest dozwolony (PK `(user_id, id)`) i nie wpływa na cudze dane.

**D-54: 404 kontra 422 przy cudzych lub nieistniejących obiektach.** Obiekt w ścieżce (`/notes/:id`) → 404 `NOT_FOUND`, bez ujawniania, czy istnieje u kogoś innego. Odwołanie w ciele żądania (`folderId`, `parentId`, `tagIds`, `sourceResourceId`) → 422 `INVALID_REFERENCE` ze ścieżką w `issues` (np. `body.tagIds`). Sprawdzenie odbywa się w serwisie; złożone FK w bazie są drugą linią obrony.

**D-55: synchronizacja kart przy edycji notatki.** Zbiór kart wyznacza `cardOrdinals` (`@memora/notes`):

- brakujące karty są dodawane;
- zbędne usuwane miękko;
- wcześniej usunięte wracają z zachowanym stanem FSRS (ten sam `id`).

Notatka jest blokowana na czas edycji (`FOR UPDATE`). Szablonu nie można zmienić (dodatkowe pole w `PATCH` → 400), bo ord karty ma różne znaczenie w różnych szablonach. Odpięcie źródła (`sourceResourceId: null`) czyści kotwicę; kotwica bez źródła → 422.

**D-56: zasoby w fazie 1: `document`, `link`, `diagram`** (plik i film: faza 3). Typ jest niezmienny; `url` tylko dla linków, `bodyMd` tylko dla dokumentów i diagramów (422 `FIELD_NOT_APPLICABLE`). `url_normalized` liczy `normalizeUrl` (małe litery hosta, bez fragmentu, domyślnego portu i parametrów `utm_*`/`fbclid`/`gclid`, posortowane parametry) jako podstawa wykrywania duplikatów, bez dostępu do sieci. Usunięcie zasobu jest miękkie: notatki zachowują `source_resource_id`, ale filtry i relacje pomijają usunięte zasoby.

**D-57: czyszczenie tekstu (realizacja D-43).** Wszystkie pola tekstowe (nazwy, tytuły, opisy, Markdown, pola notatek) tracą znaki sterujące C0/DEL poza `\t \n \r`; krótkie pola są dodatkowo przycinane. Treść poza tym jest przechowywana bez zmian.

**D-58: endpointy zapytań i nauki** (etap 1d, wdrożone).

- `POST /cards/query` i `/resources/query` (POST, bo filtr to drzewo JSON) przyjmują `filter` (AST) **albo** `savedFilterId`, oba naraz → 400. Bez filtra zwracają wszystkie rekordy. Dalej `cursor`, `limit` (1–200, domyślnie 50) i `withCount` (licznik z limitem 1000; `capped: true` = „1000+”). Filtr innego typu niż endpoint → 422 `TARGET_MISMATCH`; cudzy lub nieistniejący zapisany filtr → 422 `INVALID_REFERENCE`.
- Elementy listy kart zawierają pola notatki (`fields`), żeby lista mogła wyświetlić treść bez dodatkowych zapytań.
- Nauka:
  - `GET /study/counts` i `GET /study/batch?limit&savedFilterId` (filtr kolejki tylko przez zapisany filtr, bo GET nie ma ciała);
  - `POST /study/cram` (filtr albo zapisany filtr, `order`, `limit`);
  - `POST /study/answer` (`logId` UUIDv7 od klienta, `reviewedAt` ISO z offsetem);
  - `POST /study/undo`, `GET /cards/:id/preview`.
- `userId` i kontekst dnia pochodzą wyłącznie z sesji. Fuzz FSRS ustawia `FSRS_FUZZ` (domyślnie włączony, w testach e2e wyłączony).

**D-59: rate limiting w Redisie** (etap 1e, wdrożone; doprecyzowuje D-45).

- **Algorytm:** okno stałe (`RATE_LIMIT_WINDOW_SEC`, domyślnie 60 s), atomowo jednym skryptem Lua (`INCR` + `PEXPIRE`).
- **Koszyki:**
  - `auth`: na adres IP, tylko POST tras Better Auth; 10 na okno;
  - `api`: na użytkownika, wszystkie trasy z sesją; 300 na okno;
  - `answers`: na użytkownika, `POST /study/answer`, osobno od `api`; 120 na okno.
    Healthcheck i trasy publiczne nie mają limitu na użytkownika.
- **Odpowiedź:** 429 `RATE_LIMITED` (Problem Details) z `Retry-After` i nagłówkami `RateLimit-Limit/Remaining/Reset`.
- **Fail-open:** gdy Redis jest niedostępny, żądania przechodzą (ostrzeżenie w logu, healthcheck → 503), bo awaria Redisa nie może zablokować użytkowników.
- **Proxy:** `TRUST_PROXY` (domyślnie `false`): bez zaufanego proxy `X-Forwarded-For` jest ignorowany, więc nie da się nim obejść limitu (test). Za reverse proxy trzeba ustawić liczbę zaufanych proxy.

_Rewizja:_ okno przesuwne, jeśli skoki na granicach okien okażą się problemem.

**D-60: limity liczby rekordów** (etap 1e, wdrożone). Zasoby 50 tys., notatki 200 tys., foldery 10 tys., tagi 10 tys., zapisane filtry 500 (konfigurowalne `QUOTA_*`). Liczone są żywe rekordy zapytaniem ograniczonym `LIMIT quota`, przed wstawieniem i bez blokady: równoległe żądania mogą przekroczyć limit o kilka rekordów. To ochrona przed nadużyciem, nie limit rozliczeniowy. Przekroczenie → 422 `QUOTA_EXCEEDED`; usunięcie (miękkie) zwalnia miejsce.

**D-61: Markdown i tekst: stan wdrożenia D-43.** Serwer przechowuje Markdown i źródła diagramów surowo, usuwa tylko znaki sterujące (D-57) i pilnuje limitów długości (Markdown 1 mln znaków, body JSON 1 MB). Sanityzacja HTML/SVG jest obowiązkiem klienta przy renderowaniu (faza 4: Markdown z wyłączonym HTML + DOMPurify; faza 6: Mermaid `securityLevel: 'strict'`). Serwer niczego nie renderuje do HTML, więc nie ma po jego stronie ścieżki XSS.

## Faza 2 (import i eksport)

Odpowiedzi właściciela na pytania planu fazy 2 (2026-12-12): zgoda na wszystkie rekomendacje.

**D-62: magazyn plików S3/MinIO** (etap 2a, wdrożone; minimalny wycinek fazy 3).

- Bucket prywatny; przeglądarka dostaje tylko krótkotrwałe presigned URL (`PRESIGN_TTL_SEC`, domyślnie 300 s).
- **Upload:** presigned **POST** z warunkami polityki: dokładny klucz, typ zawartości, `content-length-range`. Klient nie wgra więcej, niż pozwala limit, ani pod inny klucz (testy: 400 i 403).
- **Pobieranie:** presigned GET z `Content-Disposition: attachment` (nazwa pliku oczyszczona do `[A-Za-z0-9._-]`).
- **Klucze:** wyłącznie przez `StorageService.keyFor` (`<user_id>/<kategoria>/<id>`); prefiks `user_id` wymusza też CHECK w `files`.
- `S3_PUBLIC_ENDPOINT` na wypadek innego adresu MinIO dla przeglądarki niż dla API.
- Sprawdzanie typu MIME po zawartości (magic bytes) i ekstrakcja tekstu: faza 3.

**D-63: import i eksport: ustalenia** (pytania 1–4 i 7 planu fazy 2).

- **Markdown** (składnia Obsidian Spaced Repetition):
  - `Przód :: Tył` → basic; `Przód ::: Tył` → basic_reverse;
  - wieloliniowo: linia `?` (`??` dla reverse) oddziela strony;
  - akapit z `{{cN::…}}` → cloze;
  - `#tag` → tagi; notatki oddzielone pustą linią; nagłówki ignorowane.
    Eksport Markdown używa tej samej składni.
- **Duplikaty:** `dedupe_key` = szablon + znormalizowane pole główne. Domyślnie _pomiń_; do wyboru _zaktualizuj_ albo _utwórz mimo to_.
- **Eksport natywny JSON:** pełne dane konta (foldery, tagi, zasoby z treścią, notatki, karty ze stanem FSRS, logi bez unieważnionych, zapisane filtry, ustawienia, `formatVersion`). Pliki tylko jako referencje (metadane, bez bajtów); pełny backup z plikami w fazie 7.
- **Anki „Notes in Plain Text”:** nagłówki `#separator`, `#html`, `#tags column`, `#deck column`. HTML uproszczony do tekstu i Markdown (`<br>` → nowa linia, `<b>`/`<i>` → Markdown, encje dekodowane, reszta tagów usunięta).
- **Limity:** plik importu do 20 MB i 50 tys. wierszy; zapis partiami po 1000 notatek (osobne transakcje); najwyżej 3 zadania jednego użytkownika w kolejce, aktywne jedno. Eksport CSV/TSV/Markdown zapisywany do S3 strumieniowo. Tabela `export_jobs` (migracja 010).

**D-64: kolejki i worker** (etap 2a, wdrożone).

- **Worker:** to ten sam kod co API, z innym punktem wejścia: `apps/api/dist/worker.js` (Nest bez HTTP, `RUN_WORKERS=true`). Pakiet `apps/worker` usunięty. Proces API tylko dodaje zadania; testy e2e uruchamiają workery w tym samym procesie.
- **Kolejki:** BullMQ, osobna kolejka na typ (`import`, `export`), `jobId` = id rekordu zadania (podwójne dodanie jest ignorowane), 3 próby z wykładniczym odstępem.
- **Wyłączność per użytkownik:** blokada w Redisie (SET NX + odnawianie, zwalniana tylko przez właściciela). Zadanie użytkownika, który ma już aktywne zadanie, wraca do kolejki z opóźnieniem (`DelayedError`) i nie zajmuje slotu. Inni użytkownicy działają równolegle (`QUEUE_CONCURRENCY`, domyślnie 4). Test: maks. 1 aktywne zadanie na użytkownika, inny użytkownik nie czeka.
- **Klucze Redisa:** kolejki i blokady używają prefiksu `RATE_LIMIT_PREFIX`, co izoluje testy i środowiska.

**D-65: parsery importu** (etap 2b, wdrożone; czyste funkcje w `apps/api/src/import-export`).

- **Kodowanie:** BOM (UTF-8, UTF-16 LE/BE) wygrywa; w trybie „auto” ścisły UTF-8, a przy niepoprawnych bajtach windows-1250 (polskie pliki z Excela). Można też wskazać kodowanie jawnie (m.in. ISO-8859-2). Tekst trafia dalej z końcami linii `\n` i w NFC.
- **CSV/TSV:** RFC 4180 (cudzysłowy, `""`, nowe linie w polu); separator wykrywany automatycznie (`,` `;` tab `|`). Limity: wiersze (`IMPORT_MAX_ROWS`), 100 kolumn, 100 tys. znaków na pole; niedomknięty cudzysłów → błąd całego pliku. Mapowanie kolumn po indeksie albo nazwie; bez mapowania zgadywane z nagłówka (nazwy PL/EN), bez nagłówka kolumny 0/1. Podgląd zwraca nagłówek, separator i użyte mapowanie.
- **Zapis CSV/TSV:** komórki zaczynające się od `= + - @` (oraz tab/CR) dostają prefiks `'` (ochrona przed CSV injection).
- **Anki:** nagłówki `#separator` (tab/comma/semicolon/pipe), `#html`, `#guid/notetype/deck/tags column`. `guid` → `external_id = anki:<guid>`, talia `A::B` → ścieżka folderów, typ notatki z nazwy (Cloze / reversed / Basic). HTML → tekst/Markdown (`htmlToText`; skrypty i `[sound:…]` usuwane).
- **Markdown:** jak w D-63, plus: bloki kodu nie dzielą akapitu i nie są czytane jako fiszki jednoliniowe; `::` wymaga spacji po obu stronach; licznik `skipped` dla prozy i nagłówków.
- **Wspólne dla formatów tekstowych:** każda notatka przechodzi `validateNoteFields` (jak w API), błędy wierszy mają numer linii źródła (raportowane najwyżej 1000, liczone wszystkie). Tagi: spacje/przecinki, bez `#`, 1–100 znaków, najwyżej 50 na notatkę. Folder: `::` albo `/`, najwyżej 10 poziomów.
- **Format natywny v1** (`native-format.ts`): `strictObject` wszędzie (nieznane klucze, także `__proto__`, są błędem), czasy ISO UTC z mikrosekundami, spójność odwołań w pliku (foldery, tagi, zasoby, karty logów, unikalne id i ord). Limit liczby notatek przekazuje wywołujący. Ograniczenie: rozmiar pliku `IMPORT_MAX_BYTES` (20 MB) obowiązuje też backup natywny; większe konta wymagają podniesienia limitu albo pełnego backupu z fazy 7.
- **`dedupeKey`** (w `@memora/notes`): `szablon:` + pole główne bez diakrytyków (także ł), małymi literami, ze zwiniętymi spacjami; najwyżej 255 znaków.

**D-66: przebieg importu** (etap 2c, wdrożone; `ImportService`).

- **Stany:** `uploaded → parsing → preview_ready → confirmed → importing → done`, a także `failed` i `cancelled`. Przejścia odbywają się warunkowym `UPDATE … WHERE status IN (…)`, więc nieaktualne zadania kolejki niczego nie psują.
  - Zmiana opcji (np. mapowania) jest możliwa w `preview_ready` i `failed`: ponowne parsowanie bez ponownego uploadu.
  - Anulowanie: przed zapisem (w trakcie `importing` → 409).
- **Plik:** presigned POST do `<user_id>/imports/<file_id>` (limit `IMPORT_MAX_BYTES`, dozwolone typy tekstowe i JSON). Przy parsowaniu worker liczy sha256 i oznacza plik jako gotowy. Plik w S3 jest niezmienny, więc podgląd i zapis parsują te same dane.
- **Podgląd** (`report`, stage `preview`): wykryte kodowanie i separator, nagłówek i mapowanie, liczby notatek, błędów wierszy (do 1000) i pominiętych bloków, **plan** (create/update/skip z powodami, liczba kart), nowe tagi, liczba ścieżek folderów, próbka 5 notatek. Dla formatu natywnego: liczby encji i kolizje id.
- **Plan zapisu** (`planImport`, czysta funkcja, ta sama w podglądzie i zapisie):
  - `external_id` nigdy nie jest dublowany (przy „create” też jest pomijany);
  - „update” zastępuje pola, folder i tagi istniejącej żywej notatki o tym samym szablonie (karty synchronizowane jak przy edycji, stan FSRS zachowany);
  - powtórzenia w pliku są pomijane, poza „create” dla `dedupe_key`.
    Wynik zapisu = suma planów partii; w teście zgadza się z podglądem.
- **Zapis partiami** (`IMPORT_BATCH_SIZE`): każda partia w osobnej transakcji, a postęp (`report.progress`) i wynik są zapisywane w **tej samej** transakcji. Ponowiona próba (BullMQ) wznawia od ostatniej zatwierdzonej partii bez duplikatów (test). Foldery (ścieżki pod wybranym folderem docelowym) i tagi (po nazwie bez względu na wielkość liter) są tworzone w razie potrzeby.
- **Limity:** limit notatek sprawdzany przed pierwszą partią (`QUOTA_EXCEEDED` → `failed`); do kolejki (`IMPORT_MAX_PENDING`) liczą się tylko zadania czekające na worker. Podgląd czeka na użytkownika i do limitu się nie liczy.
- **Idempotencja:** ten sam `idempotency_key` → to samo zadanie; użyty dla innego pliku lub formatu → 409 `IDEMPOTENCY_KEY_REUSED`.
- **Granice modułów:** import pisze do cudzych tabel wyłącznie przez publiczne metody (`NotesService.findImportMatches/insertImported/updateImported/insertNative`, `OrganizationService.ensureFolderPaths/ensureTags/insertNative`, `LibraryService.insertNative`, `StudyService.insertNativeLogs`, `SettingsService.restore`).
- **`dedupe_key` ustawia także API** (tworzenie i edycja pól), więc import wykrywa duplikaty notatek utworzonych ręcznie.

**D-67: import natywny (przywracanie)** (etap 2c, wdrożone).

- Rekordy o id już istniejących u użytkownika są pomijane, więc ponowny import tej samej kopii niczego nie dubluje (test).
- Fazy `base` (ustawienia, jeśli `restoreSettings`; foldery rodzicami naprzód; tagi; zapisane filtry; zasoby) → `notes` (partie z kartami w pełnym stanie FSRS) → `logs` (tylko dla kart obecnych na koncie). Postęp fazy zapisywany z każdą partią.
- Odwołania do pominiętych obiektów (np. zasoby-pliki bez bajtów) są zerowane, a nie łamią FK. Czasy z mikrosekundami odtwarzane dokładnie (test).

**D-68: eksport** (etap 2d, wdrożone; `ExportService`).

- **Przebieg:** zadanie `export_jobs` (`queued → running → done/failed`) w kolejce `export` (wyłączność per użytkownik, najwyżej `IMPORT_MAX_PENDING` w toku). Wynik zapisywany strumieniowo do S3 (`<user_id>/exports/<job_id>.<ext>`), sha256 i rozmiar liczone w locie, rekord `files`. Pobranie tylko przez presigned GET (`attachment`) po zakończeniu (inaczej 409 `EXPORT_NOT_READY`). Ponowiona próba po awarii generuje plik od nowa (ten sam klucz).
- **Natywny JSON:** nagłówek (ustawienia, foldery, tagi, zasoby, zapisane filtry), potem notatki z kartami i logi stronami (keyset po id, strona = `IMPORT_BATCH_SIZE`).
  - Tylko żywe rekordy; logi tylko żywych kart, bez unieważnionych; czasy `to_char(… US)` z mikrosekundami.
  - Odwołania do nieeksportowanych obiektów są zerowane, więc plik zawsze przechodzi `parseNative`.
  - Bez filtra (CHECK w bazie, 400 w API).
  - **Round-trip na czystym koncie daje identyczny stan** (test porównuje wszystkie tabele domenowe kolumna po kolumnie, także `search_text`, `url_normalized`, `dedupe_key` i czasy).
- **CSV/TSV/Markdown/Anki:** jednostką jest **notatka** (nie karta), opcjonalnie zawężona filtrem kart (notatka trafia do eksportu, jeśli pasuje któraś jej żywa karta). Sortowanie i keyset po (ścieżka folderu, id). `external_id` = istniejący albo `memora:<id>`, więc import własnego eksportu jest idempotentny (test).
  - **CSV/TSV:** kolumny `template, front, back, text, extra, tags, folder, external_id`, ochrona przed CSV injection; import zdejmuje prefiks `'` przed `= + - @` i obsługuje kolumnę `template` per wiersz.
  - **Anki:** nagłówki jak w imporcie, bez neutralizacji formuł (to nie arkusz).
  - **Markdown:** nagłówki z nazwą folderu, `::`/`:::` dla jednej linii, `?`/`??` dla wieloliniowych, tagi `#tag` (spacje → `_`). Pole `extra` notatek cloze nie ma odpowiednika w składni Obsidian SR i jest pomijane (raport `extrasDropped`).
- **Do zrobienia później:** sprzątanie starych plików eksportu w S3 (retencja) – faza 7.

**D-69: HTTP importu i eksportu** (etap 2e, wdrożone).

- **Import:** `POST /imports/uploads` (presigned POST, plik idzie z przeglądarki prosto do S3), `POST /imports` (z `idempotencyKey`), `GET /imports`, `GET /imports/{id}` (podgląd albo postęp i wynik w `report`), `PATCH /imports/{id}/options` (ponowne parsowanie bez uploadu), `POST /imports/{id}/confirm`, `POST /imports/{id}/cancel`.
- **Eksport:** `POST /exports`, `GET /exports`, `GET /exports/{id}`, `GET /exports/{id}/download` (presigned GET, 409 przed zakończeniem).
- Klient odpytuje stan (polling); powiadomienia push poza zakresem fazy 2.
- Limity: ogólny limit API na użytkownika (D-59) plus limity zadań (D-66, D-68) i rozmiaru pliku w polityce presigned POST.
- **Izolacja:** wszystkie 12 tras w macierzy; migawka A obejmuje `files`, `import_jobs`, `export_jobs`. Eksport B z filtrem na id A daje pusty plik. `POST /imports/uploads` jest oznaczony jako niezależny od danych innych (tworzy plik pod prefiksem wywołującego).
- **Akceptacja (test e2e, 50 tys. wierszy CSV przez HTTP i worker):** w trakcie importu A użytkownik B dostaje odpowiedź API w ok. 21 ms i przeprowadza własny import do końca, zanim A skończy. Wynik zapisu A = plan z podglądu (create, skip, karty, tagi); liczba notatek i kart w bazie zgodna.

**D-70: faza 3, ustalenia** (plan fazy 3 zaakceptowany 2026-12-12).

- **Upload: presigned POST zamiast PUT** ze specyfikacji (odstępstwo od tekstu, za zgodą). Polityka POST wymusza klucz i zakres rozmiaru; PUT nie ogranicza rozmiaru.
- **Biblioteki:** PDF `unpdf` (pdf.js), DOCX `mammoth`, MIME własna lista sygnatur (bez `file-type`), SSRF `undici` + `ipaddr.js`.
- **Dozwolone pliki:** PDF, DOCX, TXT/MD (UTF-8), PNG, JPEG, GIF, WebP. Obrazy bez ekstrakcji (bez OCR). Reszta odrzucana (422).
- **Duplikaty (ten sam sha256 u użytkownika):** nie blokują; zasób dostaje `metadata.duplicateOf`.
- **Limity (konfigurowalne):** 50 MB na plik, 2 GB na użytkownika; ekstrakcja 60 s, 512 MB, do 5 mln znaków (nadmiar obcinany z flagą); linki 5 s, 1 MB, 5 przekierowań.
- **Metadane linków:** tylko porty 80 i 443; tytuł, opis, nazwa witryny, adres `og:image` jako tekst (obrazu nie pobieramy). Pobieranie można wyłączyć zmienną środowiskową.
- **Osadzanie filmów:** YouTube (`youtube-nocookie.com`) i Vimeo; inne adresy to link z kotwicą czasu.
- **Usunięcie zasobu `file`:** miękkie; obiekt w S3 usuwa twarde usunięcie i retencja (faza 7).
- **Testy SSRF:** walidator adresów wstrzykiwany (test przepuszcza jeden port lokalnego serwera); produkcja nie ma zmiennej otwierającej adresy wewnętrzne.

**D-71: pliki zasobów** (etap 3a, wdrożone; `ResourceFilesService`).

- **Przebieg:** `POST /resources/uploads` (nazwa, zadeklarowany typ, rozmiar) rezerwuje miejsce i zwraca presigned POST z górną granicą rozmiaru równą zadeklarowanej. Po uploadzie `POST /resources {type:'file', fileId}` (tytuł domyślnie = nazwa pliku).
- **Typ po zawartości** (`src/files/sniff.ts`, zamknięta lista z D-70). DOCX = ZIP z `[Content_Types].xml` i `word/document.xml`, sprawdzany przez katalog centralny bez rozpakowywania; z `word/vbaProject.bin` (makra) odrzucany. Tekst = poprawny UTF-8 bez NUL, `.md`/`.markdown` → `text/markdown`. Niedozwolony typ → 422 `UNSUPPORTED_FILE_TYPE`, obiekt usunięty z S3, plik `failed`.
- **Zapisywany jest typ wykryty**, nie zadeklarowany; pobranie przez presigned GET wymusza ten typ i `attachment`.
- **Worker** (kolejka `files`): sha256 strumieniowo, `files.status = ready`, `processing_status` `pending → processing → done`. Ostatnia nieudana próba → `failed` z ogólnym komunikatem.
- **Duplikaty:** `metadata.duplicateOf` = najstarszy (po id) inny żywy zasób z plikiem o tym samym sha256.
- **Plik należy do jednego zasobu:** unikalny indeks `resources (user_id, file_id)` (migracja 011); równoległe próby → jeden 201, reszta 409/422. Plik importu (inna kategoria klucza) albo cudzy → 422 `INVALID_REFERENCE`.
- **Limity:** `FILE_MAX_BYTES` (50 MB) → 422 `FILE_TOO_LARGE`; `FILE_QUOTA_BYTES` (2 GB) → 422 `STORAGE_QUOTA_EXCEEDED`. Liczą się pliki zasobów poza `failed` oraz rezerwacje bez zasobu młodsze niż godzina. Rezerwacje są serializowane blokadą doradczą per użytkownik, więc równoległe żądania nie przekroczą limitu (sprawdzone mutacyjnie). Miękko usunięty zasób nadal zajmuje miejsce do twardego usunięcia (faza 7).

**D-72: ekstrakcja tekstu** (etap 3b, wdrożone; `src/files/extract.ts`, `extract.worker.ts`).

- **Gdzie:** w pipeline kolejki `files`, po sha256: PDF (`unpdf`), DOCX (`mammoth.extractRawText`), TXT/MD (UTF-8, bez BOM). Wynik trafia do `resource_extracts`, a liczba znaków, flaga obcięcia i liczba stron do `metadata.extract`. Obrazy: `done` bez wyciągu.
- **Izolacja parsera:** każda ekstrakcja w nowym `worker_thread`:
  - `resourceLimits` (sterta `EXTRACT_MAX_MEMORY_MB`, domyślnie 512);
  - `terminate()` po `EXTRACT_TIMEOUT_MS` (60 s);
  - czyste `execArgv` (flagi procesu-rodzica nie psują wątku);
  - wyjście konsoli wątku przechwycone.
    Błąd, zapętlenie albo brak pamięci kończy tylko wątek (testy: uszkodzone pliki, timeout, OOM, a potem kolejna ekstrakcja działa).
- **pdf.js:** `isEvalSupported: false` (bez kompilowania kodu z czcionek, por. CVE-2024-4367).
- **Tekst:** strony PDF rozdzielone `\f` (podstawa przyszłych kotwic stron); znaki NUL usuwane; obcięcie do `EXTRACT_MAX_CHARS` (5 mln) z `truncated: true`.
- **Błędy:** błąd treści pliku (`timeout`, `memory`, `unreadable`) → `processing_status = failed` z ogólnym komunikatem, **bez ponawiania**; stary wyciąg usuwany. Błędy infrastruktury (S3, baza) ponawia BullMQ (3 próby). Sam plik zostaje `ready` i można go pobrać.
- **`POST /resources/{id}/reprocess`:** ponowne przetworzenie; 409 `ALREADY_PROCESSING`, gdy zadanie czeka lub trwa; 422 dla zasobów bez pliku.
- **Ograniczenie wyszukiwania (do decyzji później):** trigger z migracji 004 indeksuje tylko pierwsze 100 tys. znaków wyciągu (`left(content, 100000)`), więc filtr `text` nie znajdzie treści dalej w długich plikach. Zmiana wymaga nowej migracji i pomiaru kosztu indeksu trigramowego (faza 7: ocena Meilisearch/Typesense).
- **Pamięć poza stertą:** limit V8 nie obejmuje buforów `ArrayBuffer` poza stertą; plik wejściowy jest ograniczony przez `FILE_MAX_BYTES`, a współbieżność przez `QUEUE_CONCURRENCY`.

**D-73: metadane linków i ochrona SSRF** (etap 3c, wdrożone; `src/links/*`, `ResourceLinksService`).

- **Przebieg:** utworzenie linku albo zmiana jego adresu → kolejka `links` → `safeFetchHtml` → `metadata.link` (tytuł, opis, nazwa witryny, adres `og:image`, końcowy URL, czas). Link bez tytułu dostaje tymczasowo host, a po pobraniu tytuł strony; ręcznie ustawiony tytuł nie jest nadpisywany. `POST /resources/{id}/reprocess` działa też dla linków. `LINK_FETCH_ENABLED=false` wyłącza pobieranie (linki mają wtedy `processing_status = none`).
- **Polityka adresów:** tylko publiczny unicast według `ipaddr.js` (`range() === 'unicast'`, IPv4 zmapowane w IPv6 oceniane jako IPv4). Blokowane są loopback, prywatne, link-local i metadata chmury, CGNAT, multicast, zarezerwowane, ULA (także `fd00:ec2::254`), NAT64, 6to4, Teredo. Porty tylko 80 i 443. Nazwy `localhost`/`*.localhost` blokowane już przed DNS.
- **Rebinding:** DNS rozwiązywany w hooku `lookup` agenta undici, w chwili połączenia, i łączymy się z adresem, który przeszedł kontrolę: jedno rozwiązanie na połączenie. Jeśli którykolwiek z rozwiązanych adresów jest niedozwolony, odrzucamy całą nazwę.
- **Przekierowania:** obsługiwane ręcznie (undici 8 sam nie podąża), każde sprawdzane od nowa (schemat, dane logowania w URL, port, adres literalny), najwyżej 5.
- **Limity:** 5 s na całość, 1 MB treści (dalej obcinane), tylko `text/html`/`application/xhtml+xml`, `Accept-Encoding: identity` (bez bomb kompresji), bez cookies i nagłówków uwierzytelniania, własny User-Agent. Charset z nagłówka albo `<meta>`.
- **Parser** (`html-meta.ts`): tylko `<head>` (do 512 KB), wynik jako czysty tekst o ograniczonej długości (bez znaczników, znaków sterujących i formatujących). `og:image` tylko jako absolutny adres http(s): **obrazka nie pobieramy**.
- **Błędy:** wynik pobrania (zablokowany adres, timeout, HTTP 4xx/5xx, nie-HTML) → `processing_status = failed` z ogólnym komunikatem, bez ponawiania (to cecha adresu). Błędy bazy ponawia BullMQ. Zapis tylko, jeśli adres nie zmienił się w trakcie pobierania.
- **Testy:** polityka wstrzykiwana opcją `createApp({ linkFetchPolicy })`, bez zmiennej środowiskowej. W pozostałych testach e2e pobieranie jest wyłączone (testy nie wychodzą do internetu).

**D-74: filmy i kotwice źródła** (etap 3d, wdrożone).

- **Zasób `video`:** URL plus `metadata.embed`, liczone po stronie serwera (`library/video.ts`) z zamkniętej listy hostów:
  - YouTube: `watch`, `youtu.be`, `embed`, `shorts`, `live`, `youtube-nocookie`; id = 11 znaków `[A-Za-z0-9_-]`; odtwarzacz zawsze `https://www.youtube-nocookie.com/embed/<id>`;
  - Vimeo: publiczne, prywatne z hashem, kanały, `player.vimeo.com`; odtwarzacz z `dnt=1`.
    `startSeconds` pochodzi z `t=`/`start=` (także `1h2m3s`) albo z Vimeo `#t=`. Inne adresy nie mają osadzenia (zwykły link z kotwicą czasu). **Klient osadza wyłącznie `embedUrl`**, nigdy adresu użytkownika. Zmiana adresu przelicza osadzenie. Metadane strony i tytuł pobiera ten sam worker co dla linków (D-73).
- **Kotwice** (`@memora/notes`: `anchorKindFor`, `checkAnchor`; wspólne z web):
  - diagram `{type:'node', id}` (id węzła Mermaid, do 200 znaków);
  - PDF `{type:'page', page}` (≥ 1 i ≤ liczby stron, gdy znana z ekstrakcji);
  - film `{type:'time', seconds}` (całkowite, 0–7 dni);
  - dokument `{type:'heading', slug}`.
    Linki i pliki inne niż PDF nie przyjmują kotwic. Nadmiarowe pola są odrzucane, a zapisywana jest kotwica znormalizowana.
- **Kiedy sprawdzana:** przy utworzeniu notatki i przy każdej zmianie kotwicy albo źródła. Zmiana źródła bez nowej kotwicy sprawdza dotychczasową kotwicę względem nowego źródła; niepasująca → 422 `INVALID_ANCHOR` (ścieżka `body.sourceAnchor`, komunikat „send sourceAnchor”). Odpięcie źródła czyści kotwicę.
- **Ograniczenia:**
  - import natywny przenosi kotwice bez tej walidacji (plik z naszego eksportu); kotwice zapisane przed 3d nie są poprawiane wstecz;
  - po zmianie zasobu (np. inny PDF o mniejszej liczbie stron) kotwica może wskazywać poza zakres – klient ma to traktować jak brak kotwicy.

**D-75: faza 4, ustalenia** (plan fazy 4 zaakceptowany 2026-12-12).

- **Edytor treści:** zwykły Markdown w CodeMirror 6 (leniwy chunk, tylko dokumenty) z podglądem `markdown-it` (`html: false`) + DOMPurify. Pola notatek to zwykłe pola tekstowe z pomocnikami. Tiptap odrzucony: WYSIWYG i Markdown w obie strony gubią szczegóły.
- **Biblioteka UI:** Angular Material 22 + CDK (motywy M3 z trybem ciemnym, a11y, drzewo, drag&drop, virtual scroll). Zastąpione przez Spartan UI (D-83).
- **Klient API:**
  - typy z `apps/api/openapi.json` generowane przez `openapi-typescript` (tylko typy, zero kodu w bundlu); plik w repo, test aktualności;
  - cienka nakładka na `HttpClient` Angulara;
  - paczka deklaruje TS 5, dopuszczona z TS 6 przez `peerDependencyRules` (działa, sprawdzone).
- **Stan:** serwisy na sygnałach i `resource`/`httpResource`; NgRx SignalStore tylko przy złożonym stanie.
- **i18n:** Transloco (w czasie działania, PL domyślnie, EN), klucze jak w rejestrze pól; plan B: własne i18n na sygnałach.
- **Topologia:** jedno źródło. W dev `ng serve` przekazuje `/api` do API; w produkcji reverse proxy. Ciasteczka `SameSite=Lax` i kontrola Origin (D-49) bez CORS.
- **Testy przeglądarkowe:** Playwright i Lighthouse na zainstalowanym Google Chrome (`channel: 'chrome'`); maile z Mailpita.
- **Osadzenia:** `iframe` wyłącznie z `embed.embedUrl` (z `sandbox`); `og:image` nie wyświetlamy automatycznie.
- **Budżet bundla startowego:** ostrzeżenie 400 kB, błąd 500 kB.

**D-76: szkielet frontendu** (etap 4a, wdrożone; `apps/web`).

- **Liczba mnoga bez `@messageformat/core`:** własny transpiler Transloco (`core/i18n/icu.ts`) dla podzbioru ICU: `{param}`, `plural` (`=n`, formy z `Intl.PluralRules`, `#`), `select`. Wtyczka messageformat dodawała ok. 100 kB do bundla startowego (414 → 343 kB). Doprecyzowuje D-75.
- **Ikony:** font Material Symbols hostowany lokalnie (`@material-symbols/font-400`, woff2 ok. 500 kB, ładowany jako zasób), bez zapytań do Google Fonts. Zastąpione przez Lucide (D-83).
- **Rejestr modułów** (`core/modules/registry.ts`, wpisy w `app.modules.ts`): `access: 'auth'` (pod powłoką z menu i `authGuard`) albo `'public'` (bez powłoki; moduł sam zakłada `guestGuard`). Test: fikcyjny moduł pojawia się w menu i routingu bez zmian w powłoce.
- **Sesja:** stan z `GET /api/v1/me` (`unknown` → `authenticated`/`anonymous`). Każde 401 poza trasami auth kończy sesję i prowadzi do `/auth/login?returnUrl=…`; `returnUrl` przyjmowany tylko jako ścieżka wewnętrzna (bez open redirect).
- **Trasy konta:** `/auth/login`, `/register`, `/check-email`, `/verified` (cel `callbackURL` weryfikacji), `/forgot`, `/reset` (cel `redirectTo` resetu).
- **Klient API:** `ApiClient` (ścieżki, parametry, ciała i odpowiedzi z typów), błędy jako `ApiProblem`; `issues` z `body.<pole>` przypinane do kontrolek (`applyProblemToForm`), komunikaty tłumaczone po kodzie (`errors.<CODE>`).
- **Typy API:** `pnpm --filter @memora/web api:types`; `pnpm test` (web) kończy się błędem, gdy `schema.gen.ts` nie odpowiada `openapi.json`. Plik jest wyłączony z Prettiera i ESLinta (też w `apps/web/.prettierignore`, bo Prettier czyta ignorowanie z bieżącego katalogu).
- **Konto do testów przeglądarkowych:** `SMOKE_EMAIL`/`SMOKE_PASSWORD` w `.env.example` (tylko lokalnie, maile w Mailpicie).

**D-77: biblioteka we froncie** (etap 4b, wdrożone; `apps/web/src/app/features/library`).

- **Układ:** drzewo folderów i lista zasobów albo kart wybranego folderu (z podfolderami). Stan w adresie (`?folder=…&tab=cards`). Notatki nie mają osobnej listy w API: lista idzie przez `POST /cards/query` (wiersz = karta, klik otwiera notatkę).
- **Drzewo folderów:** wzorzec ARIA `tree` (roving tabindex, strzałki, Home/End, →/← rozwijanie). Odpowiedniki klawiaturowe przeciągania: `Alt+↑/↓` (kolejność; pozycje rodzeństwa przenumerowywane 0..n-1, wysyłane tylko zmienione), `M` (dialog „Przenieś do…” bez własnych potomków), `F2`, `Delete` (wybór `moveToRoot`/`delete`). Myszą: natywne HTML5 drag&drop (upuszczenie na folder albo „Wszystkie”). Fokus wraca na element po przerysowaniu (`afterNextRender`).
- **Listy:** `CursorPager` (keyset, strona 50, `IntersectionObserver`), licznik z limitem („1000+”); odpowiedź po zmianie folderu jest odrzucana (licznik generacji).
- **Zasoby:**
  - dokument w CodeMirror 6 (leniwy chunk) z podglądem `markdown-it` (`html: false`) + DOMPurify (linki `rel="noopener noreferrer nofollow"`);
  - plik: rezerwacja → POST do S3 z postępem → utworzenie zasobu;
  - status przetwarzania odpytywany co 1,5 s;
  - film: `iframe` tylko z `embedUrl` przepuszczonym przez `playerUrl` (wzorce youtube-nocookie i player.vimeo.com), z `sandbox`;
  - link: metadane, bez wyświetlania `og:image`;
  - diagram: na razie źródło Mermaid jako tekst (faza 6).
- **Notatki:** podgląd kart tymi samymi funkcjami co serwer (`cardOrdinals`, `cardSides`). Pomocnik luk (`Ctrl+Shift+C`, ta sama luka z `Alt`). Źródło wyszukiwane polem `text`; kotwica według `anchorKindFor`/`checkAnchor` (czas jako `m:ss`); widoczność źródła po odpowiedzi albo zawsze.
- **API:** lista `/resources/query` ma `mime`, `sizeBytes`, `embedProvider`, `tagIds` i typowany `processingStatus` (podzapytania skorelowane, strona ≤ 100).
- **Poprawka parsera metadanych linków (D-73):** wycina `<script>`/`<style>`/`<noscript>`/`<template>` przed szukaniem `<head>`, bez limitu 512 kB. YouTube ma ok. 880 kB skryptów przed `<title>`, więc wcześniej tytuł się nie znajdował; przy okazji fałszywe `<meta>` w skryptach są ignorowane. Wejście nadal ogranicza `LINK_FETCH_MAX_BYTES`.
- **Locale Angulara:** `registerLocaleData(pl)` przy starcie (DatePipe/DecimalPipe).

**D-78: edytor filtrów** (etap 4c, wdrożone; `apps/web/src/app/filters`).

- **Stan = AST:** szkic edytora ma dokładnie kształt AST z `@memora/filters`. Walidacja to ten sam `parseFilter` co na serwerze, a ścieżki problemów (`where.items[1].item.value`) wskazują wprost węzły edytora. Komunikaty `parseFilter` są mapowane na tłumaczenia (`issue-text.ts`).
- **Generowanie z rejestru:** pola, operatory (`operatorsFor`), edytory wartości (według `FieldDef.type`), wartości enumów i facety poziomu 1 wynikają z rejestru podanego tokenem `FILTER_FIELDS` (domyślnie `FIELD_REGISTRY`); żaden komponent nie wymienia pól z nazwy. Test: fikcyjne pole (enum i bool) pojawia się jako facet, przełącznik i pozycja „Dodaj warunek”.
- **Poziom 1:** tekst → wyszukiwanie (`contains`), enum → wybór (`in`), tagi → `hasAny`, bool → przełącznik (`is true`). Facety edytują warunki najwyższego poziomu tego samego AST, więc oba poziomy zawsze się zgadzają.
- **Poziom 2:** grupy AND/OR, negacja każdego elementu, relacje `source`/`cards` jako zagnieżdżona grupa encji docelowej (najwyżej 2 poziomy relacji), daty względne (kotwica + dni) i bezwzględne, sortowanie po polach sortowalnych.
- **Stosowanie:** tylko poprawny szkic, z opóźnieniem 300 ms. Niepoprawny zostaje w edytorze z komunikatami przy warunkach.
- **Adres:** `?f=` zawiera AST skompresowany `deflate-raw` (natywne `CompressionStream`) w base64url, a bez `CompressionStream` surowy JSON. Dekodowanie jest odporne na śmieci i ma limit długości. Filtr dotyczy jednej encji: zmiana zakładki go czyści. Folder z drzewa jest dokładany jako warunek AND (`withFolder`).
- **Zapisane filtry:** wczytanie do edytora, „Zapisz jako…”, zapis zmian, usunięcie.
- **Bez zone.js – zasada:** w wiązaniach `[ngModel]`/`[input]` nie wolno tworzyć nowych tablic ani obiektów przy każdej detekcji zmian (stałe `EMPTY_LIST`/`EMPTY_GROUP`). Nowa tablica w `[ngModel]` powodowała nieskończoną pętlę aktualizacji; wykrył to test (wyczerpanie pamięci w procesie testów).
- **i18n:** `scripts/check-i18n.mjs` (część `pnpm test` web) sprawdza zgodność kluczy PL/EN i pokrycie rejestru (pola, wartości, operatory, kotwice). Logowanie brakujących kluczy w Transloco wyłączone.

**D-79: akceptacja frontendu** (etap 4d, wdrożone).

- **Playwright** (`apps/web/e2e`, `pnpm --filter @memora/web e2e`): zainstalowany Google Chrome (`channel: 'chrome'`, bez pobierania przeglądarek), polski interfejs. `webServer` startuje API (`start:dev`) i front (`ng serve --configuration production` z proxy) albo używa już działających. Wymaga `docker compose up -d` i migracji. Każdy przebieg zakłada nowe konto przez UI, a link weryfikacyjny bierze z Mailpita.
- **Ścieżka akceptacyjna:** rejestracja → weryfikacja → logowanie → folder → dwie notatki → lista kart → facet tekstowy zawęża listę → filtr w adresie → przeładowanie zachowuje filtr i wynik.
- **Lighthouse:** łączy się z tym samym Chrome przez port debugowania, z `disableStorageReset` (sesja zalogowana), na 9 ekranach (logowanie, rejestracja, start, biblioteka: zasoby i karty, notatka, dokument, tagi, ustawienia); próg 90. Raport w `apps/web/e2e-results/` (ignorowany), kopia wyników w `docs/a11y/phase4-lighthouse.md`.
- **axe-core** tam, gdzie Lighthouse nie sięga: rozwinięty filtr zaawansowany z warunkiem, dialog (skan po zakończeniu animacji, bo w trakcie kolory są półprzezroczyste) i ciemny motyw (biblioteka, karty, ustawienia, notatka). Próg: zero naruszeń `serious`/`critical`.
- **Kontrola bundla** (`scripts/check-bundle.mjs`, część `build` web): brak znaczników zone.js w żadnym chunku i brak polyfilli w `index.html`; sprawdzona próbą z podłożonym znacznikiem.
- **Limit auth (D-59)** dotyczy też testów: 10 żądań POST na minutę z jednego IP wystarcza na jeden pełny przebieg (ok. 4 żądania), a kolejny warto odpalić po minucie.

**D-80: faza 5, ustalenia** (plan fazy 5 zaakceptowany 2026-12-12).

- **Folder jako źródło nauki:** parametr `folderId` (z podfolderami) w `GET /study/counts` i `GET /study/batch`, wykluczający się z `savedFilterId`. Dowolny filtr nadal tylko w cramie.
- **Podgląd PDF w panelu:** `GET /resources/{id}/download?disposition=inline` tylko dla PDF i obrazów (typ wykryty po zawartości), w `iframe` z `#page=N`.
- **Skrzynka nadawcza odpowiedzi** w `localStorage`, powiązana z kontem, czyszczona przy wylogowaniu.
- **Następna karta od razu,** wysyłka odpowiedzi w tle z ponawianiem tym samym `logId`.
- **Podświetlenie odpowiedzi bieżącej luki** na odwrocie karty cloze: opcja `cardSides` w `@memora/notes`.
- **UUIDv7** z paczki `uuid`.

**D-81: moduł nauki** (etap 5b, wdrożone; `apps/web/src/app/features/study`).

- **Ekran startowy:** liczniki (nauka, powtórki, nowe) i pozostałe limity dla wybranego źródła (wszystko, folder z drzewa, zapisany filtr kart); „Ucz się (N)” według harmonogramu; osobny, oznaczony panel cramu (kolejność, liczba kart). Źródło w adresie sesji: `?source=all|folder:<id>|saved:<id>&mode=cram&order=…&limit=…`.
- **Sesja** (`StudySession`, logika testowana bez DOM):
  - partie po 30, dociąganie poniżej 10; cram ma jedną partię;
  - przód → odsłonięcie (spacja/Enter) → oceny 1–4 z interwałami z `GET /cards/{id}/preview` (dni jako „~”, bo serwer stosuje fuzz);
  - `logId` UUIDv7 nadawany w chwili oceny, `durationMs` od pokazania karty;
  - rodzeństwo (nowe/powtórki tej notatki) odkładane lokalnie jak na serwerze, tylko w nauce według harmonogramu.
  - **Karta oceniona w sesji nie wraca z partii, o którą zapytano przed potwierdzeniem jej odpowiedzi** (serwer mógł podać stary stan). Kolejność ustala licznik zdarzeń, nie zegar: potwierdzenie i zapytanie w tej samej milisekundzie byłyby nierozróżnialne (wyszło w teście).
- **Odwrót cloze:** `cardSides(..., { markAnswer: true })` pogrubia odpowiedź bieżącej luki.
- **Strona startowa aplikacji** pokazuje liczniki na dziś i skrót do nauki.
- **Bez zone.js, dwa wnioski (poprawione w całej aplikacji):**
  - `mat-select` z etykietami opcji tłumaczonymi pipe'em pokazywał pustą wartość: stan był poprawny, widok się nie odświeżał (też w ustawieniach od 4a). Takie selecty mają jawny `<mat-select-trigger>` z przetłumaczoną etykietą;
  - `mat-select` nie używa `ngModel` (asynchroniczny zapis wartości), tylko `[value]` + `(selectionChange)`. Pola wiązane `[(ngModel)]` są sygnałami.

**D-82: skrzynka nadawcza odpowiedzi i cofanie** (etap 5c, wdrożone; `core/outbox/answer-outbox.ts`).

- **Przepływ:** ocena trafia najpierw do skrzynki (`localStorage`, klucz `memora.outbox.<userId>`), sesja od razu pokazuje następną kartę. Wysyłka idzie po kolei (najstarsza pierwsza), zawsze z tym samym `logId`; `duplicate: true` to sukces.
- **Błędy:**
  - sieć, 408, 5xx → ponowienie z wykładniczym odstępem (1 s … 60 s);
  - 429 → czeka `Retry-After`;
  - 401 → pauza do ponownego zalogowania tego samego konta;
  - inne 4xx (np. 404) → odpowiedź „odrzucona”, widoczna do ręcznego usunięcia i nieblokująca kolejnych; nigdy nie znika sama.
  - Wysyłka startuje też po zdarzeniu `online` i przyciskiem „Wyślij teraz”.
- **Trwałość:** po przeładowaniu niewysłane odpowiedzi są wczytywane. Te, które były w trakcie wysyłki, idą ponownie (idempotentnie).
- **Widoczność:** licznik przy sesji („N odpowiedzi czeka na wysłanie”) i odznaka w pasku powłoki z menu (wyślij teraz, usuń odrzucone).
- **Wylogowanie:** najpierw próba wysłania (do 5 s). Gdy coś zostaje, dialog z liczbą niewysłanych; dopiero zgoda je usuwa.
- **Cofanie (`z`, przycisk):**
  - niewysłana → usunięcie ze skrzynki bez API;
  - w trakcie wysyłki → czekamy na wynik;
  - wysłana → `POST /study/undo`; 409 (`UNDO_NOT_LATEST`, `ALREADY_UNDONE`) → komunikat, wpis znika z historii sesji.
  - Karta wraca na początek kolejki w stanie sprzed odpowiedzi razem z rodzeństwem odłożonym tą odpowiedzią; liczniki się odświeżają.
- **Dialog potwierdzenia** przeniesiony do `core/ui` (używa go powłoka i biblioteka).
- **Znane ograniczenie (z 4a):** gdy API w ogóle nie odpowiada przy wejściu na stronę, strażnik tras traktuje to jak brak sesji i prowadzi do logowania. Skrzynka zostaje nietknięta i rusza po powrocie API. Lepsza obsługa: faza 7 (offline).

**D-83: Spartan UI zamiast Angular Material** (decyzja właściciela 2026-12-13 po próbie na gałęzi; wdrożone na `feat/spartan-ui`). Zastępuje część D-75 (biblioteka UI) i D-76 (ikony).

- **Stos:**
  - Spartan UI 1.x: `@spartan-ng/brain` (zachowanie, ARIA, klawiatura; z npm) i komponenty helm skopiowane do `apps/web/src/app/ui/helm` (nasz kod, generowany przez `@spartan-ng/cli`, konfiguracja w `components.json`);
  - Tailwind 4 przez PostCSS w osobnym `src/tailwind.css` (Tailwind nie przechodzi przez Sass);
  - CDK zostaje (Spartan na nim stoi; drag&drop drzewa bez zmian).
  - `@angular/material` i font Material Symbols usunięte.
- **Ikony:** Lucide przez `@ng-icons` (SVG, w bundlu tylko użyte). Wspólny `AppIcon` (`core/ui/icon.ts`) mapuje stabilne nazwy aplikacji (dawne nazwy Material Symbols, np. `delete`, `arrow_back`) na Lucide, więc rejestr modułów i mapy typów nie znają zestawu ikon. Nazwy są typowane (`IconName`).
- **Wspólne klocki:**
  - `AppPick` (`core/ui/pick.ts`): lista wyboru z etykietą, pojedyncza albo wielokrotna, opcje z gotowymi etykietami i wcięciem (filtry, nauka);
  - `ProgressLine`: pasek postępu (nieokreślony albo z wartością);
  - `LanguageService.t()` i sygnał `revision`: tłumaczenia liczone w `computed` odświeżają się po zmianie języka i wczytaniu słownika (licznik podbijany w mikrozadaniu, bo Transloco zgłasza wczytanie w trakcie renderowania; zapis sygnału wtedy to NG0600);
  - klasy `.form-page`, `.form-card`, `.form-actions`, `.form-error` i nagłówki w warstwach Tailwinda.
- **Kontrolki:**
  - strefy czasowe i wybór folderu: natywny `<select>` (setki pozycji, dobra obsługa na telefonach);
  - pole tagów: combobox z chipsami, pozycja „Utwórz tag …” dla nowej nazwy;
  - źródło notatki: autocomplete;
  - widoki biblioteki (zasoby/karty) to linki z `aria-current`, nie wzorzec ARIA tabs.
- **Motyw:** neutralny motyw Spartana (zmienne CSS w OKLCH). `ThemeService` rozstrzyga tryb `system` do jasnego albo ciemnego i ustawia na `<html>` klasę `dark` oraz `color-scheme` (natywne kontrolki). Font: stos systemowy (`system-ui`).
- **Zmiany w helm (nasze):** etykieta przycisku usuwania chipa (`removeLabel`, WCAG 4.1.2); usunięte nieużywane komponenty; drobne poprawki lintu.
- **Pułapki:**
  - klasy komponentów o nazwach narzędzi Tailwinda (`.grid`, `.group`) kolidują z klasami w szablonach, więc nazwy własne muszą być inne;
  - reguły globalne bez warstwy wygrywają z Tailwindem, więc wspólne style linków są w `@layer base`;
  - tytuł i opis dialogu podpina brain (`brn-dialog-title-N`), nie nadajemy własnych `id`;
  - `@defer` działa tylko dla komponentu w `imports` wprost (nie przez tablicę `HlmXImports`); kontener toastów ładowany leniwie, inaczej Sonner, `cn` i część CDK trafiają do bundla startowego;
  - treść z `innerHTML` (Markdown) wymaga stylów bez enkapsulacji.
- **Rozmiar** (w porównaniu z `main` na Material):
  - JS razem 1817 kB (585 kB po kompresji) wobec 2090 kB (604 kB);
  - CSS 95 kB (15 kB) wobec 9 kB (2 kB);
  - fonty 0 wobec 483 kB.
  - Startowy bundle 453 kB (110 kB po kompresji) wobec 367 kB (99 kB), bo style komponentów są w globalnym CSS zamiast w leniwych plikach JS. Budżet `initial`: ostrzeżenie 480 kB, błąd 560 kB (było 400/500).
- **Poza zakresem:** ostrzeżenie „fields.front: must not be empty” przy pustej nowej notatce i angielskie komunikaty niektórych błędów API to stan sprzed zmiany.

**D-84: źródło karty w sesji nauki** (etap 5d, wdrożone; `features/study/source*.ts`).

- **Kiedy widać źródło:** przycisk „Źródło: tytuł” pod kartą pojawia się dopiero po odsłonięciu odpowiedzi (`sourceReveal: after_answer`) albo od razu (`always`). Zasób jest pobierany dopiero wtedy, bo sam tytuł też może zdradzić odpowiedź. Zasób usunięty albo niedostępny daje komunikat zamiast przycisku.
- **Panel:**
  - niemodalny `<aside>` (rola complementary) obok karty na ekranach ≥ 1100 px; na węższych zajmuje cały obszar pod paskiem;
  - fokus na tytule po otwarciu, a po zamknięciu wraca na przycisk;
  - skrót `s` otwiera i zamyka, Esc zamyka;
  - skróty nauki (spacja, 1–4, z) nie działają z fokusem w panelu, bo tam spacja przewija treść;
  - zmiana karty (ocena, cofnięcie) zamyka panel, bo źródło następnej karty mogłoby zdradzić jej odpowiedź;
  - „Otwórz w nowej karcie” prowadzi do strony zasobu i nie przerywa sesji.
- **Widoki według typu i kotwicy:**
  - dokument: Markdown z przewinięciem do nagłówka (`heading.slug`) i jego podświetleniem;
  - film: odtwarzacz (`playerUrl`) od sekundy z kotwicy;
  - PDF: czytnik przeglądarki w iframe, adres z `disposition=inline` i `#page=N`;
  - obraz: znacznik `img`;
  - link: opis i otwarcie w nowej karcie (strony zwykle blokują osadzanie);
  - diagram: na razie źródło Mermaid (renderowanie w fazie 6);
  - inne pliki: nazwa, typ i pobranie.
- **Slugi nagłówków:** `headingSlug`/`uniqueSlugs` w `@memora/notes` (małe litery, spacje → „-”, tylko litery, cyfry, „_” i „-”, polskie litery zostają; powtórzenia „-2”, „-3”, jak w GitHubie). Renderer Markdown nadaje je atrybutem `data-heading-slug`, a nie `id`, żeby treść użytkownika nie nadpisywała identyfikatorów strony. Z tych samych tokenów markdown-it edytor notatki podpowiada kotwice (`datalist` nagłówków dokumentu źródłowego).
- **Bezpieczeństwo:**
  - wynik `renderMarkdown` (już po DOMPurify, D-43) jest oznaczany jako zaufany (`bypassSecurityTrustHtml`), bo sanitizer Angulara wycinał `data-heading-slug`; testy XSS sprawdzają DOM komponentu, nie tylko wynik funkcji;
  - adresy w iframe tylko z zaufanych wzorców: `playerUrl` (lista dostawców) i `pdfViewerUrl` (tylko http(s) z adresu z API).

**D-85: akceptacja fazy 5** (etap 5e).

- **E2E nauki** (`e2e/study-flow.spec.ts`, jedno konto na plik ze względu na limit żądań auth na IP):
  - notatka z biblioteki → karta w kolejce → odpowiedź z klawiatury → licznik spada → cofnięcie → karta i liczniki wracają, sprawdzane też stanem po stronie serwera (`reps`, `state`);
  - zerwanie sieci (`context.setOffline`): ocena w skrzynce, nauka trwa, wysyłka po powrocie sieci;
  - zgubiona odpowiedź HTTP (`route.fetch()` dociera do API, potem `route.abort()`): klient ponawia z tym samym `logId`, a serwer uznaje duplikat; każda karta ma dokładnie jedną powtórkę.
  - Sprawdzone mutacyjnie: nowy `logId` przy każdej próbie wysyłki wywala oba testy.
- **Dostępność:** Lighthouse obejmuje też ekran startowy nauki i sesję; axe sprawdza sesję po odsłonięciu z otwartym panelem źródła oraz ciemny motyw tych ekranów. Raport: `docs/a11y/phase5-lighthouse.md`.
- **Poprawka z pomiaru:** skróty `kbd` na przyciskach nauki dziedziczą kolor etykiety przycisku i mają ramkę (wcześniej szary tekst na tle przycisku dawał kontrast 2,05:1).

**D-86: punkt rozszerzeń dla typów zasobów** (etap 6a, wdrożone; `core/modules`). Jedyna zmiana szkieletu w fazie 6, zrobiona przed modułem diagramów, żeby sam moduł dało się dodać bez zmian poza rejestrem.

- **Wkład modułu:** wpis w rejestrze może mieć `resources: ResourceContribution[]`, czyli dla typu zasobu:
  - `view`: leniwie ładowany komponent z wejściami `resource`, `anchor`, `context` (`library` | `study`);
  - `editor`: adresy edycji i tworzenia zamiast ogólnej strony zasobu w bibliotece;
  - `anchorOptions`: podpowiedzi kotwic w edytorze notatki.
  - Jeden typ obsługuje najwyżej jeden moduł (błąd przy starcie).
- **Konsumenci, bez wiedzy o konkretnych modułach:**
  - `ResourceContributions` (linki, podpowiedzi) i `<app-resource-view>` (komponent modułu przez `NgComponentOutlet`, a bez wkładu dotychczasowy widok jako treść zapasowa);
  - biblioteka: linki wierszy i menu „Dodaj”, podgląd i przycisk „Otwórz w edytorze” na stronie zasobu;
  - panel źródła w nauce: widok i link do nowej karty;
  - edytor notatki: podpowiedzi kotwic.
  - Podpowiedzi nagłówków dokumentu (D-84) przeszły do wpisu biblioteki w rejestrze, co jest pierwszym użyciem mechanizmu.
- **Tłumaczenia modułów:** zakres Transloco, czyli plik `public/i18n/<moduł>/<lang>.json` ładowany razem z modułem przez ten sam loader. `check-i18n` pilnuje zgodności kluczy i obecności plików w każdym zakresie.
- **Panel źródła:** `s` zapamiętuje otwarcie także wtedy, gdy zasób jeszcze się wczytuje; panel pokazuje się po jego nadejściu (wcześniej klawisz wciśnięty za szybko nic nie robił; złapane przez test a11y).

**D-87: renderowanie diagramów** (etap 6b, wdrożone; moduł `features/diagrams`, wpis `diagrams` w rejestrze).

- **Mermaid 12** ładowany leniwie (chunk przy pierwszym diagramie; startowy bundle bez zmian, 455 kB). Konfiguracja:
  - `securityLevel: 'strict'` (bez skryptów i akcji `click`);
  - `htmlLabels: false` (etykiety jako czysty SVG, bez HTML w `foreignObject`; dzięki temu PNG z canvas nie jest „skażony”);
  - motyw `default`/`dark` według motywu aplikacji, ponowny render po zmianie;
  - limit źródła 50 tys. znaków.
  - Klucze `secure`: domyślne Mermaida oraz `htmlLabels`, `flowchart`, `dompurifyConfig`, `themeCSS`, `themeVariables`, `fontFamily`. Dyrektywa `%%{init}%%` w źródle nie osłabi renderu ani nie wstrzyknie CSS.
- **Oczyszczanie:** wynik przez DOMPurify z profilem SVG, bez `foreignObject`, `a`, `image`, `use`, `script` i bez atrybutów `href`/`src` (diagram jest obrazem, nie nawigacją); `<style>` zostaje, bo koloruje diagram. Wynik oznaczany jako zaufany, bo sanitizer Angulara usunąłby całe SVG. Błąd składni pokazuje komunikat i zostawia ostatni poprawny rysunek; resztki tymczasowego kontenera Mermaida w `<body>` są usuwane.
- **Kotwica węzła:**
  - węzeł schematu blokowego ma w SVG id `<id-svg>-flowchart-<węzeł>-<n>` (dokładne dopasowanie identyfikatora, znaki specjalne escapowane);
  - podświetlenie obrysem i przewinięcie do węzła;
  - w innych typach diagramów komunikat, że kotwice działają tylko w schematach blokowych;
  - podpowiedzi węzłów w notatce z `getDiagramFromText` (lista wierzchołków schematu blokowego).
- **Eksport:**
  - SVG: oczyszczony wynik z nagłówkiem XML;
  - PNG: canvas w skali 2× z tłem strony;
  - nazwa pliku z tytułu, bez znaków niedozwolonych.
  - Przyciski eksportu tylko na stronie zasobu, nie w panelu nauki.
- **Wpis w rejestrze:** moduł `diagrams` z wkładem dla typu `diagram` (widok, podpowiedzi kotwic). Trasy i edytor w etapie 6c. Tłumaczenia w zakresie `i18n/diagrams`.
- **Ostrzeżenia buildu:** zależności Mermaida w CommonJS (`elkjs`, `dayjs`, `@braintree/sanitize-url`) zostają; dopisanie ich do `allowedCommonJsDependencies` byłoby zmianą konfiguracji spoza modułu.

**D-88: lista i edytor diagramów** (etap 6c, wdrożone; moduł `features/diagrams`).

- **Moduł w menu** jednym wpisem rejestru: pozycja „Diagramy” (etykieta `diagrams.nav` z zakresu tłumaczeń modułu), trasy `/diagrams`, `/diagrams/new`, `/diagrams/:id`, własny edytor dla typu `diagram`. Biblioteka (wiersze, menu „Dodaj”, przycisk na stronie zasobu) prowadzi do edytora przez punkt rozszerzeń z D-86.
- **Lista:**
  - najnowsze na górze, znacznik „bez fiszek” (filtr `cardCount = 0`, do 200 diagramów w jednym zapytaniu);
  - przełącznik „tylko bez fiszek”;
  - link „ten sam filtr w bibliotece” (ten sam AST w adresie, D-78);
  - kolejne strony po kursorze.
- **Edytor:**
  - tytuł, folder, źródło Mermaid (zwykłe pole tekstowe, czcionka stała);
  - podgląd na żywo po 300 ms bez pisania, tym samym widokiem co w bibliotece i nauce (z eksportem); błąd składni zostawia ostatni poprawny rysunek;
  - zapis przyciskiem albo Ctrl+S, znacznik „niezapisane zmiany”;
  - opis, tagi i usuwanie zostają na stronie zasobu w bibliotece (link z edytora).
- **„Nowa fiszka z węzła”:** wybór węzła z zapisanej wersji diagramu otwiera edytor notatki z diagramem jako źródłem i kotwicą węzła (`?source=…&anchor=…`).
- **Dwie ogólne zmiany przed modułem** (osobne commity, poza modułem; żadna nie zna diagramów):
  - zakres tłumaczeń modułu (`i18nScope` w rejestrze) wczytywany razem z głównym słownikiem, bo bez tego etykieta modułu w menu powłoki wymagałaby wpisu we wspólnym słowniku;
  - edytor notatki czyta `?anchor=` obok `?source=` (ta sama walidacja co przy wpisaniu ręcznym).
- **Granice modułu:** zmiany etapu poza tymi dwoma commitami obejmują wyłącznie `features/diagrams/`, `public/i18n/diagrams/` i wpis w `app.modules.ts` (sprawdzone na liście zmienionych plików).

**D-89: testy XSS diagramów** (etap 6d; `e2e/diagram-xss.spec.ts`).

- **Gdzie:** w prawdziwym Chrome, bo render Mermaida potrzebuje układu SVG, którego jsdom nie ma.
- **Jak:** 12 złośliwych źródeł, każde renderowane w edytorze modułu i na stronie zasobu w bibliotece:
  - HTML w etykietach;
  - `click` z `javascript:`, `call` i `callback`;
  - dyrektywa `%%{init}%%` z `securityLevel: loose`, `htmlLabels` i `dompurifyConfig`;
  - `themeCSS`/`fontFamily` z `url()` do obcego serwera;
  - `url()` w `style`, wyjście z `classDef`;
  - etykiety Markdown, kody encji;
  - notatki i linki w diagramie sekwencji;
  - SVG z `onload` i `foreignObject`;
  - HTML w mapie myśli.
- **Kryteria:**
  - zero okien `alert`/`confirm`/`prompt` i brak `window.__xss`;
  - w całym dokumencie brak nowych skryptów (względem stanu aplikacji przed diagramami: build produkcyjny ma własny skrypt Beasties), uchwytów `on*`, adresów `javascript:`, `iframe`/`object`/`embed`/`foreignObject`;
  - w rysunku brak `a`, `img`, `image`, `use`;
  - zero żądań do obcego serwera (przechwycone i przerwane);
  - każdy ładunek ma oczekiwany wynik: 10 wyrenderowanych, 2 odrzucone przez parser Mermaida (`url()` w `style`, nawias klamrowy w `classDef`), więc test nie przechodzi „przypadkiem” na błędzie składni.
- **Sprawdzone mutacyjnie:**
  - bez DOMPurify i z `securityLevel: loose` i etykietami HTML test pada (linki `javascript:`, `img`, `foreignObject`);
  - bez samego DOMPurify też pada: tryb `strict` zostawia elementy `<a>`, które usuwa dopiero nasza warstwa.
  - Obie mutacje pokazują, że warstwy się uzupełniają.
- **Uwaga do uruchamiania:** Playwright używa już działającego serwera na :4200 (`reuseExistingServer`), więc przy włączonym podglądzie deweloperskim testy idą na buildzie deweloperskim. Testy akceptacyjne uruchamiać przy wyłączonym podglądzie (build produkcyjny).

**D-90: akceptacja fazy 6** (etap 6e).

- **Moduł bez zmian szkieletu:** commity modułu diagramów (`21ad12a` renderowanie, `c7f35f1` lista i edytor) zmieniają wyłącznie:
  - `features/diagrams/`;
  - `public/i18n/diagrams/`;
  - wpis w `app.modules.ts`;
  - zależności (`package.json`, `pnpm-lock.yaml`).
  - Zmiany ogólne potrzebne modułowi weszły osobno i wcześniej: punkt rozszerzeń (D-86), zakresy tłumaczeń w głównym słowniku i `?anchor=` w edytorze notatki (D-88), testy rejestru niezależne od listy modułów.
- **„Diagramy bez fiszek”:**
  - SQL (`test/db/diagrams-filter.spec.ts`, PostgreSQL 17): żywe diagramy bez żywej karty; zawieszona karta się liczy; usunięte karty i notatki nie (usunięcie notatki usuwa jej karty wyzwalaczem); usunięte diagramy i cudze zasoby poza wynikiem; licznik zgodny z listą. Sprawdzone mutacyjnie (liczenie usuniętych kart wywala test).
  - Interfejs (`e2e/diagrams.spec.ts`): lista modułu i ten sam filtr w bibliotece.
- **E2E ścieżki modułu:** edytor z podglądem na żywo → zapis Ctrl+S → „bez fiszek” na liście i w bibliotece → „Nowa fiszka z węzła” z kotwicą → diagram znika z „bez fiszek” → w nauce panel źródła z podświetlonym węzłem. W tym samym pliku testy XSS (D-89), jedno konto.
- **Dostępność:** Lighthouse 100 na 13 ekranach (z listą i edytorem diagramów); axe bez poważnych naruszeń, także w ciemnym motywie diagramów (`docs/a11y/phase6-lighthouse.md`).

**D-91: usunięcie konta i kopia danych (RODO)** (etap 7a).

- **API:** `DELETE /api/v1/me` z ciałem `{ password, confirm: "DELETE" }` → 202.
  - Hasło sprawdzane hashem z `auth_accounts` (dostawca `credential`, funkcja haszująca Better Auth): sama sesja nie wystarcza. Złe hasło → 403 `INVALID_PASSWORD`, brak frazy → 400. Trasa nie ma parametru id, więc dotyczy wyłącznie zalogowanego (przypadek w macierzy izolacji).
  - Kolejność: najpierw trwałe zadanie `account` w kolejce (przeżyje awarię API), potem jedna transakcja usuwa tokeny `auth_verifications` (po mailu i po id) i wiersz `users`. Resztę usuwają kaskady po `user_id`: sesje, konta auth, dane domenowe, `review_logs` (wyzwalacz append-only blokuje tylko `UPDATE`), zadania importu i eksportu. Sesja przestaje działać od razu.
- **Worker (kolejka `account`):**
  - czeka, aż wiersza `users` nie ma, więc nigdy nie sprząta istniejącego konta (po 10 min bez usunięcia kończy bez sprzątania);
  - czeka na koniec aktywnych zadań użytkownika;
  - potem usuwa jego zadania ze wszystkich kolejek, obiekty S3 z prefiksem `<userId>/` (`removePrefix` przyjmuje wyłącznie prefiks w postaci UUID ze „/”) i klucze Redisa z `userId` (limity, blokady).
  - Każdy krok da się powtórzyć bez szkody. Zadanie przechowuje tylko id i czas (bez maila) i znika po wykonaniu.
- **Przeglądarka:** sekcja „Twoje dane” w ustawieniach.
  - Kopia: eksport natywny JSON (ten sam format, który przywraca import), postęp, pobranie przez presigned URL; trwający eksport jest podejmowany po odświeżeniu strony.
  - Usunięcie: hasło, pole „rozumiem” i dialog `alertdialog` z przyciskiem destrukcyjnym.
  - Po usunięciu: wyczyszczona skrzynka odpowiedzi i klucze konta w `localStorage` (`forgetAccountData`); preferencje urządzenia (język, motyw) zostają.
- **Test braku pozostałości** (`test/e2e/account-deletion.spec.ts`, PostgreSQL 17, Redis i MinIO):
  - dwa konta z danymi w każdym obszarze; lista tabel z `user_id` brana z `information_schema`, więc nowa tabela trafia do testu sama;
  - po usunięciu A: 0 wierszy A w każdej tabeli, 0 tokenów, pusty prefiks S3, brak zadań A w kolejkach (także celowo dodanego opóźnionego), brak kluczy Redisa, logowanie nie działa;
  - konto B bez zmian (wiersze i pliki).
  - Sprawdzone mutacyjnie: bez usuwania plików z S3, bez czyszczenia kolejek i bez usuwania tokenów test pada.
- **Ryzyka resztkowe (do kolejnych etapów):**
  - presigned POST wydany przed usunięciem (ważny `PRESIGN_TTL_SEC`, domyślnie 5 min) pozwala wgrać plik pod prefiks już po sprzątaniu; sprzątanie osieroconych prefiksów w 7b;
  - kopie zapasowe zawierają usunięte konto do końca ich retencji (7d);
  - logi zawierają `userId` (pseudonim, bez maila); retencja logów w 7e;
  - skrzynka odpowiedzi w innych przeglądarkach i na innych urządzeniach zostaje do ich następnego zalogowania (wysyłka dostaje 401).

**D-92: retencja i sprzątanie** (etap 7b).

- **Terminy (zmienne środowiskowe):**
  - miękko usunięte rekordy po `RETENTION_DELETED_DAYS` = 30 dniach;
  - zakończone importy i eksporty (oraz importy porzucone przed zatwierdzeniem) po `RETENTION_TRANSFER_DAYS` = 7 dniach, wraz z plikami;
  - pliki i obiekty bez odwołań po 24 h karencji (dłużej niż najdłuższy presigned URL; chroni upload w toku i zapis eksportu, w którym obiekt powstaje przed wierszem).
- **Jedno przejście** (`RetentionService.run`), partiami po 1000, każdy krok powtarzalny:
  1. zadania importu i eksportu;
  2. karty (historia powtórek znika kaskadą), notatki, zasoby, tagi, zapisane filtry, foldery (tylko liście: bez dzieci, notatek i zasobów; kolejne poziomy w następnych partiach);
  3. wygasłe sesje i tokeny weryfikacji;
  4. pliki bez odwołań z zasobu, importu i eksportu, usunięte dawno albo starsze niż karencja (porzucone rezerwacje, pliki usuniętych zadań): najpierw wiersz, potem obiekt;
  5. obiekty S3 o kluczu `<uuid>/(files|imports|exports)/…` bez wiersza `files`, starsze niż karencja. Obejmuje to prefiksy kont, których już nie ma (np. upload po usunięciu konta, ryzyko z D-91). Klucze spoza tego schematu zostają.
- **Żywa notatka wskazująca usuwany zasób** traci źródło (`ON DELETE SET NULL`) i kotwicę (wyzwalacz z migracji 005). Pierwsza wersja odpinała to jawnie; mutacja pokazała, że schemat już to robi, więc krok usunięty, a test sprawdza wynik.
- **Uruchamianie:** harmonogram BullMQ w kolejce `maintenance` (`RETENTION_CRON`, domyślnie `30 3 * * *` UTC; pusty wyłącza).
  - Zgłasza go proces z workerami, bez czekania na Redisa (start przy awarii Redisa nie może się zawiesić: tak padły testy fail-open i health 503 w pierwszej wersji).
  - Zadanie systemowe ma `userId = "system"`, więc blokada wyłączności działa jak globalna: najwyżej jedno przejście naraz.
- **Skutki do świadomego przyjęcia:**
  - po 30 dniach usunięcie jest ostateczne: karta usunięta zmianą treści notatki (np. luka) wraca już jako nowa, bez historii;
  - ponowny import notatki usuniętej ponad 30 dni temu tworzy ją od nowa (wcześniej `external_id` usuniętej notatki ją blokował);
  - optymalizator FSRS nie zobaczy historii usuniętych kart;
  - klient synchronizacji offline dłużej niż 30 dni nie dostanie znacznika usunięcia (synchronizacji jeszcze nie ma);
  - plik zasobu miękko usuniętego liczy się do limitu miejsca, dopóki retencja go nie usunie (do 30 dni).
- **Test** (`test/e2e/retention.spec.ts`, PostgreSQL 17 i MinIO, zegar przesuwany parametrem `now`, osobny bucket):
  - po 1 h nic nie znika;
  - po 2 dniach znikają porzucona rezerwacja i obiekty bez wiersza (także konta, którego nie ma), a klucz spoza schematu zostaje;
  - po 8 dniach znikają import i eksport z plikami, a dane z importu zostają;
  - po 31 dniach: zero miękko usuniętych rekordów, żywe dane obu kont bez zmian (też historia żywych kart), notatka bez źródła i kotwicy, obiekt usuniętego pliku znika, żywy zostaje;
  - drugie przejście nic nie robi; harmonogram zarejestrowany.
  - Sprawdzone mutacyjnie: bez karencji, bez sprawdzania odwołań plików (zasób, import), z folderem-rodzicem przed dzieckiem i bez sprawdzania wiersza `files` dla obiektów S3 testy padają.
- **Wydajność** (do 7g): kroki skanują tabele po `deleted_at` bez indeksu (raz dziennie), a sprawdzanie kluczy obcych przy usuwaniu folderów szuka notatek i zasobów bez pełnego indeksu `folder_id`. Przegląd S3 listuje cały bucket.

**D-93: nagłówki, CSP, przegląd OWASP i skany** (etap 7c).

- **Nagłówki API** (`http/security-headers.ts`, na każdej odpowiedzi, także błędach i trasach auth):
  - CSP `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` (API nie zwraca dokumentów);
  - `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP `same-origin`, CORP `same-site`, `Permissions-Policy` bez kamery, mikrofonu i lokalizacji;
  - `Cache-Control: no-store` (dane użytkownika nie zostają w cache po wylogowaniu);
  - HSTS przy publicznym adresie `https`.
- **CSP frontu** (`apps/web/security-headers.mts`, jedno źródło dla `ng serve` w konfiguracji produkcyjnej i dla serwera w obrazie z 7i; `scripts/check-headers.mjs` pilnuje zgodności z `angular.json`):
  - `script-src 'self'`, bez `eval` i bez skryptów w treści strony. Beasties (krytyczny CSS w treści + skrypt podmiany) wyłączony; `check-bundle.mjs` odrzuca `index.html` ze skryptem albo uchwytem `on*`.
  - `style-src 'self' 'unsafe-inline'`: Angular, CDK i Mermaid wstawiają `<style>` w trakcie działania, a statyczny hosting nie da nonce. Mutacja bez `'unsafe-inline'` oblewa przepływ biblioteki.
  - S3 w `img-src`, `connect-src` (presigned POST) i `frame-src` (PDF); ramki tylko YouTube (nocookie) i Vimeo; `frame-ancestors 'none'`, `object-src 'none'`.
  - Referrer `strict-origin-when-cross-origin` (odtwarzacz YouTube bez Referer odmawia działania).
  - Trusted Types nie włączone: Mermaid i CodeMirror zapisują `innerHTML` bez polityk (do rozważenia w trybie report-only).
- **Testy przeglądarkowe pod CSP:**
  - fikstura `page` z `e2e/csp.ts` oraz `guardSharedPage()` dla stron współdzielonych oblewają test przy każdym naruszeniu. Pierwsza wersja obejmowała tylko fiksturę, więc trzy pliki ze stroną z `beforeAll` nie były sprawdzane; złapała to mutacja `frame-src`.
  - `sources-csp.spec.ts`: upload PDF i PNG przez UI, panel źródła z PDF, obrazem i odtwarzaczem YouTube (żądanie przechwycone lokalnie). Worker uruchamia test, bez pobierania linków. Mutacje: bez S3 w `connect-src` albo `frame-src` test pada.
  - `security.spec.ts`: nagłówki frontu i to, że wstawiony skrypt się nie wykonuje, a obrazek z obcego hosta jest blokowany.
  - Test XSS diagramów dopuszcza wyłącznie zgłoszenia zablokowanych skryptów w treści: wrogie źródła mają uchwyty `on*`, które Chrome zgłasza już przy parsowaniu w sanitizerze. Wykonanie wyklucza sam test (brak okien i `__xss`).
- **Znaleziska OWASP i poprawki:**
  - **Przejęcie konta przez reset hasła (A01/A07):** `request-password-reset` przyjmował dowolny `redirectTo`, a link z maila przekierowywał na obcą stronę z tokenem resetu. To samo dotyczyło `callbackURL` przy rejestracji i w linku weryfikacyjnym. Middleware auth odrzuca teraz (403 `INVALID_REDIRECT`) adresy powrotu w ciele i query, które nie są ścieżką względną ani zaufanym originem (`isSafeRedirect`, testy jednostkowe i e2e).
  - **Zgadywanie hasła z wielu adresów (A07):** limit na konto `RATE_LIMIT_ACCOUNT` = 20 na `RATE_LIMIT_ACCOUNT_WINDOW_SEC` = 15 min dla logowania, rejestracji, resetu i ponownej weryfikacji. Klucz to HMAC adresu (bez e-maili w Redisie). Ryzyko: ktoś może na 15 min zablokować logowanie cudzego konta.
  - **Fail-open bez opóźnień:** przy zerwanym połączeniu z Redisem limiter przepuszczał żądania dopiero po próbach ponownego połączenia (sekundy na żądanie, z dwoma koszykami ponad minuta w teście). Teraz przepuszcza od razu; test mierzy czas.
  - **Konfiguracja (A05):** CORS tylko z pełnych originów (nigdy `*`); w produkcji `https` dla API, frontu, CORS i S3, poczta tylko SMTP, bez sekretów i hasła bazy z `.env.example`. Ciasteczko sesji `Secure` (z prefiksem `__Secure-`) także przy `https` poza produkcją.
  - Sprawdzone bez zmian: brak wyliczania kont (rejestracja, reset, logowanie odpowiadają tak samo), ciasteczko `HttpOnly; SameSite=Lax`, ścisły CORS, CSRF przez Origin, izolacja (macierz), sanityzacja, SSRF, brak wycieku szczegółów w 500.
- **Skany:**
  - `pnpm audit --prod`: brak podatności. Pełny audyt: 9 zgłoszeń (1 wysokie: `zod` w `@spartan-ng/cli`; reszta `minimatch`, `glob`, `css-what`) wyłącznie w narzędziach deweloperskich (`@spartan-ng/cli`, `testcontainers`), poza bundlem i obrazem.
  - Sekrety: przegląd plików i całej historii gita wzorcami (klucze AWS, Google, GitHub, Slack, prywatne klucze, przypisania haseł i sekretów). Są tylko wartości deweloperskie i testowe z `.env.example`, compose i testów; `.env` i `.env.bak` ignorowane. Narzędzie typu gitleaks w CI: do decyzji przy CI.

**D-94: kopie zapasowe z przetestowanym odtworzeniem** (etap 7d). Procedura: `docs/ops/backup.md`.

- **Zakres:** `pg_dump` w formacie custom i lustro bucketu S3, w tej kolejności: pliki są wtedy nadzbiorem tego, na co wskazuje baza, a nadmiar usuwa retencja (D-92). Redis bez kopii: kolejki, limity i harmonogram odtwarzają się same.
- **Skrypty** (`scripts/backup/`, Bash; `pg_dump` i `mc` z obrazów Docker, ta sama wersja co serwer):
  - `backup.sh`: szyfrowanie `gpg` AES-256 przy `BACKUP_PASSPHRASE` (w produkcji wymagane), `SHA256SUMS`, manifest, `db-stats.json` (liczby wierszy i migracje), katalog `*.partial` do końca, retencja 30 dni;
  - `restore.sh`: tylko do pustej bazy i pustego bucketu; sumy kontrolne, `pg_restore` w jednej transakcji z przerwaniem przy błędzie, zgodność liczby wierszy, migracji i obiektów z kopią, zadania przerwane przez odtworzenie → `failed`;
  - `drill.sh` (`pnpm backup:drill`): kopia → odtworzenie obok źródła → md5 wszystkich wierszy każdej tabeli i klucz, rozmiar, ETag każdego obiektu → API na odtworzonych danych (logowanie konta smoke, liczba kart) → sprzątanie.
  - Sekrety tylko w zmiennych środowiskowych (libpq `PG*`, `MC_HOST_*`), nigdy w argumentach procesów. `.env` czytany bez `eval`.
- **Wynik próby (dev):** kopia 0,9 s, odtworzenie 1,8 s, start API 1,1 s; 21 tabel i 11 obiektów identycznych, logowanie 200, karty zgodne. Odmowy: zła fraza, uszkodzony plik i niepusta baza zatrzymują odtworzenie przed jakąkolwiek zmianą. Próba po sobie sprząta (0 baz i bucketów próby).
- **RPO/RTO:** kopia dobowa (np. 02:00 UTC, poza retencją o 03:30) → RPO 24 h. RTO zależy od rozmiaru; na dev sekundy, pomiar na danych rzędu produkcji w 7g.
- **RODO:** odtworzenie przywraca konta usunięte po czasie kopii. Procedura każe usunąć je ponownie (identyfikatory z logów `Account deleted`), a ich pliki usuwa retencja.
- **Otwarte:**
  - kopia poza serwerem i harmonogram uruchamiania (cron albo usługa) przy wdrożeniu (7i);
  - brak PITR (WAL);
  - próba porównuje treść przy założeniu braku ruchu w źródle;
  - brak automatycznego testu w CI (wymaga Dockera i stacku).

**D-95: obserwowalność** (etap 7e). Opis dla operatora: `docs/ops/observability.md`.

- **Metryki:** `prom-client`, własny rejestr na instancję aplikacji. Endpoint na osobnym porcie (`METRICS_PORT`, `METRICS_HOST` = `127.0.0.1`), w API i w workerze; nigdy pod publicznym `/api`, bez sesji i CORS.
  - Etykiety tras to szablony Expressa albo listy tras auth (`/api/auth/reset-password/{token}`). Trasa zbiorcza 404 Nesta (`/api*path`) i brak dopasowania to `unmatched`. Żadnych identyfikatorów, tokenów ani e-maili w etykietach (test; mutacja z surową ścieżką go oblewa).
  - Mierzone: żądania HTTP (liczba i czas), zapytania filtrów (lista i licznik), odrzucenia limitów (koszyk), zadania kolejek (wynik i czas) oraz stany kolejek (tylko workery, bez podwójnego raportowania), stan bazy i Redisa, retencja, domyślne metryki Node.
  - Czas ostatniej retencji jest w Redisie, więc przeżywa restart workera i alert nie budzi się po wdrożeniu. Czas ostatniej kopii zapisuje `backup.sh` do pliku dla `node_exporter`.
- **Logi:** żądania `/api/auth/*` (obsługiwane przed pino-http) dotąd nie były logowane wcale. Teraz mają wpis z szablonem trasy, statusem i czasem, bez query i tokenów (sprawdzone na prawdziwym procesie: token z adresu nie pojawia się w logu).
- **Alerty:** `ops/prometheus/alerts.yml` (12 reguł). Test spójności nazw metryk i wymaganych pól łapie literówkę w nazwie. Alert retencji pomija stan „jeszcze nie działała” (świeże wdrożenie); brak workera łapie osobna reguła.
- **Otwarte:**
  - konfiguracja Prometheusa, Alertmanagera i odbiorców oraz retencja logów przy wdrożeniu (7i);
  - reguły nie przeszły przez `promtool` (bez pobierania obrazu Prometheusa; do zrobienia z obrazem w 7i);
  - brak śledzenia rozproszonego (OpenTelemetry), w razie potrzeby później.

**D-96: Row Level Security jako druga linia obrony** (etap 7f).

- **Migracja 012** (zastosowana na dev, zamrożona; 12 migracji):
  - rola `memora_app` (`NOLOGIN NOBYPASSRLS`, nie jest właścicielem tabel), nadana właścicielowi do `SET ROLE`;
  - funkcja `app_user_id()` (z `app.user_id`; pusty = NULL = żadnych wierszy);
  - na każdej tabeli z `user_id` (pętla po `information_schema`) i na `users` RLS z polityką `user_isolation` (`USING` i `WITH CHECK`);
  - uprawnienia DML dla `memora_app` (także domyślne dla nowych tabel); `auth_verifications` i `schema_migrations` niedostępne.
  - Klucze obce i kaskady omijają RLS (zachowanie PostgreSQL), więc usuwanie konta i soft delete działają bez zmian.
- **Kontekst na połączeniu** (`db/database.ts`, `db/context.ts`): instancja `DATABASE` przy każdym pobraniu połączenia z puli ustawia jednym zapytaniem `role` i `app.user_id` (połączenia są współdzielone, więc zawsze oba).
  - Kontekst niesie AsyncLocalStorage: middleware po parserze ciała tworzy go dla każdego żądania (`userId = null`), `SessionGuard` wpisuje zalogowanego, `JobsService` uruchamia zadanie w kontekście jego użytkownika (zadania systemowe bez użytkownika).
  - Bez kontekstu (start aplikacji, testy wołające serwisy wprost, skrypty) połączenie pracuje w roli właściciela.
  - `SYSTEM_DATABASE` (zawsze rola właściciela) tylko tam, gdzie jest to konieczne: Better Auth (szuka konta i sesji przed poznaniem użytkownika), retencja (przekrój kont), transakcja usuwania konta (tokeny weryfikacji bez `user_id`).
- **Dowody:**
  - `rls.spec.ts`: kontrola schematu (każda tabela z `user_id` i `users`: RLS i polityka; rola bez `BYPASSRLS`) oraz sonda w prawdziwej aplikacji z celowo pominiętym warunkiem `user_id`. B widzi tylko swoje notatki i siebie w `users`; INSERT z cudzym `user_id` → 42501; UPDATE i DELETE bez `WHERE` zmieniają tylko wiersze B, a dane A bez zmian. Bez zalogowania rola `memora_app` i 0 wierszy; `auth_verifications` → 42501.
  - Mutacje: kontekst zawsze w roli właściciela → sonda pada. Usunięcie `user_id` z odczytu zasobu (ta sama mutacja, która w fazie 1 oblewała 2 przypadki macierzy) → macierz izolacji przechodzi 65/65, bo RLS zatrzymuje wyciek.
  - Cały `test:db` (280), Playwright (8) i próba odtworzenia z 7d (API na odtworzonej bazie pod RLS) przechodzą.
- **Narzut** (`docs/perf/phase7-rls.md`, seed 2 × ok. 100 tys. kart): od −12 do +2,4 ms na zapytaniach od 1 do 85 ms, czyli w granicach szumu. Koszt to jedno dodatkowe zapytanie przy pobraniu połączenia; polityka `user_id = app_user_id()` korzysta z istniejących indeksów `(user_id, …)`.
  - **Korekta (7g, D-97):** ten pomiar był zafałszowany. Zwykła instancja w `test:perf` dostawała połączenia z rolą ustawioną wcześniej przez instancję RLS, więc obie strony szły pod RLS. Po poprawce harnessu: na 100 tys. kart zapytania z tekstem +3–8 ms; na 1 mln: rzadkie słowo +45 ms, folder + tagi + tekst +110 ms. Pod RLS `LIKE` (nie leakproof) nie może użyć indeksu trigramowego; reszta zapytań bez zmian (`docs/perf/phase7.md`).
- **Kopie zapasowe:** `pg_dump` i `pg_restore` bez `--no-privileges` (uprawnienia `memora_app` wracają z kopią). Rola jest obiektem klastra: na nowym serwerze tworzy ją migracja 012; przy odtwarzaniu kopii na czystym klastrze trzeba ją najpierw utworzyć (`docs/ops/backup.md`).
- **Przy okazji:** `test:perf` był zepsuty od migracji 011 (seed przypisywał ten sam plik kilku zasobom). Poprawiony seed: każdy zasób-plik ma własny plik.
- **Granice:**
  - kod w `SYSTEM_DATABASE` jest poza RLS (trzy miejsca, nazwane w kodzie);
  - zadanie w workerze bez kontekstu (gdyby ktoś wywołał serwis poza `runExclusive`) pracuje jak właściciel;
  - wstrzyknięcie SQL mogłoby zmienić rolę (`RESET ROLE`): RLS chroni przed błędem w warunku, nie przed wstrzyknięciem (przed nim chronią parametry Kysely, niezmiennik 6);
  - w produkcji właściciel tabel nie powinien być superużytkownikiem.

**D-97: wydajność na 1 mln kart, wyszukiwanie, front, obciążenie** (etap 7g). Analiza: `docs/perf/phase7.md`.

- **`pnpm test:perf:1m`** (`PERF_SCALE=10`): użytkownik główny ok. 1 mln kart, 2 mln logów, 30 tys. zasobów; raporty `phase7-10x-*`. Harness ustawia rolę jawnie przy każdym połączeniu i `EXPLAIN` (korekta D-96). `test:perf` naprawiony (seed sprzeczny z migracją 011).
- **Migracja 013** (zastosowana na dev, zamrożona; 13 migracji):
  - indeksy częściowe kolejki (`cards_learning_due_idx`, `cards_review_due_idx`): paczka nauki 181 → 8 ms;
  - `cards_lapses_idx`: sort po pomyłkach 207 → 1,5 ms.
  - Koszt: odpowiedź 5,7 → 8–10 ms (trzy indeksy więcej na `cards`).
- **Znane przekroczenia budżetu na 1 mln:**
  - sort zasobów po liczbie kart 1,1–1,25 s przy 30 tys. zasobów (skorelowane podzapytanie; poprawka: licznik utrzymywany wyzwalaczem, odłożona);
  - filtr tekstowy pod RLS na 1 mln kart (decyzja: zostaje, niżej);
  - liczniki nauki 85 ms przy nierealnych 40 tys. kart w nauce.
- **Wyszukiwanie tekstowe pod RLS: zostaje jak jest** (decyzja właściciela, 2026-12-14). RLS obejmuje także zapytania z tekstem; w budżecie mniej więcej do 300 tys. kart na użytkownika.
  - Sygnał do powrotu do tematu: p95 `memora_filter_query_duration_seconds` (D-95) powyżej 100 ms na produkcji albo użytkownicy z setkami tysięcy kart.
  - Rozważone i odrzucone na teraz: funkcja `SECURITY DEFINER` (sprawdzona i cofnięta: częste słowa 3× wolniej), `LEAKPROOF` dla `textlike` (wymaga superużytkownika, zmienia funkcję wbudowaną), zapytania z tekstem w roli właściciela (szybkie, ale bez drugiej linii obrony). Liczby: `docs/perf/phase7.md`.
- **Meilisearch/Typesense:** na tę skalę nie (koszt usługi, synchronizacji, izolacji i RODO; łączenie z filtrami SQL ma ten sam problem dużych zbiorów). Rozważyć przy potrzebie literówek i rankingu albo p95 wyszukiwania > 300 ms na produkcji.
- **Obciążenie** (`scripts/load/api-load.mjs`): jeden proces API ok. 510 żądań/s bez błędów (20 użytkowników: p95 36–64 ms; 50: p95 85–177 ms). Wąskie gardło to wątek Node (100% CPU, PostgreSQL 10–20%), większa pula nic nie daje. Skalowanie: kilka instancji API (7i).
- **Front:** `e2e/performance.spec.ts` (Lighthouse, desktop ≥ 90, mobile ≥ 70, CLS ≤ 0,1, TBT z limitem): desktop 94–100, mobile 92–99. Poprawione przesunięcia układu na telefonie: biblioteka (drzewo o stałej wysokości) 0,14 → 0,06, nauka (karta „Na dziś” z zarezerwowanym miejscem) 0,18 → 0,08. Kompresję doda serwer w obrazie (7i).

**D-98: odporność frontu** (etap 7h).

- **Start przy niedostępnym API** (otwarte od D-82): sprawdzenie sesji rozróżnia 401 (brak sesji → logowanie) od sieci i 5xx (stan `unavailable`).
  - Strażniki kierują wtedy na `/auth/unavailable?returnUrl=…`, także ze stron logowania i rejestracji (bez API i tak by nie działały).
  - Ekran ponawia sam (2, 4, 8, 16 s, potem co 30 s, oraz po zdarzeniu `online`), ma przycisk „Spróbuj ponownie” i informację, że niewysłane odpowiedzi czekają w przeglądarce.
  - Po odpowiedzi API wraca na żądaną stronę (`safeReturnUrl`); decyzję o zalogowaniu podejmują znowu strażniki.
  - Nie wylogowuje i nie czyści skrzynki.
- **Skrzynka odpowiedzi w kilku kartach** (otwarte od D-82):
  - każdy wpis pod własnym kluczem `memora.outbox.<userId>.<logId>` (zapis tylko zmienionych wpisów), kolejność po `logId` (UUIDv7); stary format (jedna lista) przenoszony przy wczytaniu;
  - zmiany innych kart przez zdarzenie `storage`; odpowiedź tej karty wysłana przez inną kartę rozwiązuje oczekujące potwierdzenie;
  - jeden nadawca naraz (Web Locks, `ifAvailable`); karta bez blokady sprawdza co 3 s, czy nadawca żyje, a przejmując wysyłkę ponawia wpisy „sending” po zamkniętej karcie (ten sam `logId`, więc bez duplikatów);
  - bez Web Locks (starsze przeglądarki) każda karta wysyła sama; serwer i tak nie dubluje.
  - `forgetAccountData` (D-91) usuwa nowe klucze bez zmian (zawierają `userId`).
- **Testy:**
  - unit: dwie karty na wspólnym `localStorage` z podrobionymi Web Locks (wpisy się nie nadpisują, jedna karta wysyła wszystko raz, druga dostaje potwierdzenie; żywy nadawca nie traci wpisu „sending”, a po jego zamknięciu wysyłkę przejmuje druga karta); migracja starego formatu; strażniki (sieć i 503 → ekran niedostępności, powrót API → wejście); ekran (ponowienie nieudane i udane, odstępy).
  - Playwright `resilience.spec.ts` (prawdziwe Web Locks i zdarzenia `storage` w Chrome): dwie karty odpowiadają przy zablokowanej wysyłce, po odblokowaniu serwer ma dokładnie 2 powtórki, a skrzynki są puste; start przy zablokowanym `/api/v1/me` → ekran niedostępności, potem żądana strona.
  - Mutacje:
    - stary zapis całej listy → test jednostkowy pada;
    - stary zapis bez synchronizacji `storage` → test w przeglądarce pada (zostaje 1 z 2 wpisów);
    - sam stary zapis przy działającej synchronizacji nie gubi danych (dwie warstwy ochrony);
    - stara obsługa błędu sesji (wylogowanie) → testy strażników i ekranu padają.
- **Po drodze:** wyścig w `study-flow.spec.ts`. Test czekał na zniknięcie komunikatu skrzynki, który przy szybkim ponowieniu w ogóle się nie pojawia, i liczył żądania za wcześnie. Pobranie blokady Web Locks wydłużyło start wysyłki o kilka ms i to ujawniło. Test czeka teraz na żądania.
- **Granica:** cofnięcie odpowiedzi w jednej karcie rozwiązuje oczekujące potwierdzenie tej odpowiedzi w drugiej karcie tak samo jak wysłanie (wpis zniknął); wpływa to tylko na wskaźnik w tamtej karcie.

**D-99: obrazy Docker i compose produkcyjny** (etap 7i). Opis wdrożenia: `docs/ops/deploy.md`.

- **Obrazy** (`docker/app.Dockerfile`, `node:24-bookworm-slim`, użytkownik `node`, healthchecki):
  - `api`: API i worker (ten sam obraz, inne polecenie), `pnpm deploy --prod`, 460 MB;
  - `migrate`: dbmate i migracje;
  - `web`: build frontu z prekompresją i własnym serwerem Node, 350 MB.
  - Działa z klasycznym builderem; na tej maszynie brak `buildx`, więc `docker compose build` nie działa (obrazy budujemy `docker build`, compose z `--no-build`).
- **Serwer web zamiast nginx:** nagłówki z tego samego `security-headers.mts` co testy (D-93), prekompresja brotli/gzip, cache dla plików z hashem, fallback SPA, proxy `/api`. Jedno publiczne wejście i jeden origin dla frontu i API. Testy `node:test` w `pnpm test` weba.
- **Compose produkcyjny:**
  - właściciel tabel bez superużytkownika (`CREATEROLE` na potrzeby migracji 012; zamyka otwarty punkt z D-96);
  - migracje jako jednorazowe zadanie przed API;
  - Redis z hasłem;
  - kontenery aplikacji tylko do odczytu, bez uprawnień, z limitami logów;
  - Prometheus z regułami z D-95 w profilu `monitoring` (`promtool`: SUCCESS, 12 reguł; zamyka punkt z D-95);
  - Mailpit w profilu `local`.
- **Uzupełnione w kodzie:** SMTP z `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` i wymaganym STARTTLS w produkcji (wcześniej bez uwierzytelniania).
- **Znalezione dzięki obrazom:**
  - `uuid` i `pg` tylko w `devDependencies` API (obraz nie startował). Test `runtime-deps.spec.ts`: każdy import kodu w `src` musi być zależnością produkcyjną; sprawdzony na starym `package.json`.
  - `better-auth` deklaruje opcjonalny peer `vitest`, który pnpm dopasowywał do vitest z workspace (vite, sass, rolldown, jsdom w produkcyjnym drzewie, ok. 120 MB). Hook `.pnpmfile.cjs` usuwa tę deklarację (lockfile: 10 linii).
- **Próba lokalna całego stosu:** zdrowe usługi; przez `web:8080` front (CSP, brotli, cache), rejestracja z mailem, logowanie, notatka, upload presigned POST i przetworzenie w workerze; role i RLS; cele i reguły Prometheusa.
- **Otwarte (zależne od platformy):**
  - terminator TLS, domena i `S3_PUBLIC_ENDPOINT` po `https`;
  - Alertmanager i odbiorcy alertów;
  - harmonogram kopii (cron) i kopia poza serwerem (D-94);
  - retencja logów w systemie platformy;
  - rejestr obrazów i wersjonowanie (`MEMORA_VERSION`);
  - skan obrazów pod kątem podatności (np. Trivy) przy CI.

**D-100: akceptacja fazy 7** (etap 7j, 2026-12-15).

Kryteria ze specyfikacji (faza 7: hartowanie) i dowody:

| Kryterium                                                                             | Stan      | Dowód                                                                                                                                                   |
| ------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RLS jako druga linia obrony: pominięty warunek nie wycieka, pomiar narzutu            | ✅        | D-96: `rls.spec.ts` (sonda bez `user_id`), mutacja z fazy 1 zatrzymana przez RLS (macierz 65/65); narzut zmierzony i skorygowany (D-97)                 |
| RODO: eksport i twarde usunięcie konta z S3 i kolejkami, test braku pozostałości      | ✅        | D-91: `account-deletion.spec.ts` (tabele z `information_schema`, S3, kolejki, Redis; mutacje)                                                           |
| Kopie z przetestowanym odtwarzaniem                                                   | ✅        | D-94: `pnpm backup:drill` (treść tabel i obiektów 1:1, API na odtworzonych danych)                                                                      |
| Obserwowalność: logi z `requestId`/`userId`, metryki filtrów i kolejek, alerty        | ✅        | D-95: metryki, alerty (`promtool` SUCCESS w D-99), logi auth bez tokenów                                                                                |
| Benchmarki 100 tys.–1 mln kart i ocena Meilisearch/Typesense                          | ✅        | D-97: `test:perf:1m`, migracja 013, decyzja o pg_trgm i o wyszukiwaniu pod RLS                                                                          |
| OWASP (autoryzacja obiektów, nagłówki, CSP, CORS), skan zależności, sekrety poza repo | ✅        | D-93: przejęcie konta przez `redirectTo` naprawione, `security.spec.ts`, CSP w testach przeglądarkowych, `pnpm audit --prod` czysty, skan historii gita |
| PWA i offline (opcjonalne)                                                            | pominięte | decyzja z planu fazy 7; odporność na brak sieci w nauce zapewnia skrzynka (D-82, D-98)                                                                  |

Ponadto: retencja i sprzątanie (D-92), odporność frontu (D-98), obrazy i compose produkcyjny (D-99).

- **Weryfikacja końcowa:**
  - czysty klon: `install --frozen-lockfile`, `typecheck`, `lint`, `test` (notes 16, filters 31, scheduling 17, api 62, serwer web 5, web 88; 13 migracji zamrożonych), `build` (bez zone.js, startowy JS 349 kB), `test:db` **280/280**;
  - Playwright 11/11 (Lighthouse a11y 100 na 13 ekranach: `docs/a11y/phase7-lighthouse.md`; wydajność: `docs/perf/phase7-lighthouse-performance.md`);
  - próba odtworzenia kopii; obraz API zbudowany i uruchomiony.
- **Poprawione w akceptacji:**
  - **Limit auth na IP (10/min) w Playwright.** Pełny zestaw zakłada już kilkanaście kont w kilka minut, więc rejestracja dostawała 429. API uruchamiane przez Playwright ma podniesiony limit; limity sprawdza e2e API.
  - **Błąd przebiegu Lighthouse** (`NO_NAVSTART`) dawał wynik 0 i metryki `NaN`. Teraz jedno ponowienie, a kod błędu trafia do komunikatu.
  - **Fałszywa różnica w próbie odtworzenia.** Próba porównywała źródło z bazą już po oznaczeniu przerwanych zadań (na dev były 2 zasoby czekające na workera). Krok wydzielony do `mark-interrupted.sql`: próba porównuje treść 1:1, potem wykonuje krok i sprawdza, że oznaczył dokładnie wiersze w toku w źródle.
  - **Log przy niedostępnym Redisie.** `ioredis` bez nasłuchu `error` wypisywał „Unhandled error event” kilka razy na sekundę poza loggerem. Teraz jedno ostrzeżenie JSON na 30 s i informacja o powrocie połączenia (oba klienty).
- **Ryzyka resztkowe po fazie 7** (szczegóły w D-91–D-99):
  - zależne od platformy: TLS i domena, Alertmanager, cron kopii i kopia poza serwerem, retencja logów, rejestr i skan obrazów, brak `buildx` na tej maszynie;
  - bezpieczeństwo: `style-src 'unsafe-inline'`, brak Trusted Types, blokada logowania cudzego konta limitem na konto (15 min);
  - wydajność: filtr tekstowy pod RLS przy setkach tysięcy kart, sort zasobów po liczbie kart przy dziesiątkach tysięcy zasobów, pomiary na laptopie;
  - testy przeglądarkowe i próba odtworzenia poza CI (CI jeszcze nie istnieje); tylko Chrome;
  - PWA i offline pominięte.

**D-101: zdalne repozytorium i podstawowe CI** (etap 8a). Plan fazy 8 zaakceptowany 2026-12-15 bez etapów produkcyjnych (brak domeny i decyzji o serwerze): 8a CI, 8b pełne CI i obrazy, 8c UI importu, 8d akceptacja.

- **Repozytorium:** `github.com/r-przezminski/Memora`, **publiczne** (decyzja właściciela po ostrzeżeniu, że plan zakładał prywatne). Dostęp przez klucz SSH ed25519 utworzony przez właściciela na tej maszynie. Przed pierwszym pushem skan całej historii: tylko jawne wartości deweloperskie i testowe.
- **GitHub Actions** (`.github/workflows/ci.yml`, każdy push i PR, `permissions: contents: read`, anulowanie poprzednich przebiegów tej samej gałęzi):
  - `checks`: `install --frozen-lockfile`, `typecheck`, `lint`, `format:check`, `test`, `build`;
  - `test-db`: PostgreSQL 17, Redis i MinIO przez Testcontainers (Docker na runnerze, bez usług w workflow);
  - `audit`: `pnpm audit --prod`;
  - `secrets`: gitleaks na całej historii; znaleziska jako adnotacje (plik, linia, reguła, commit, wartość zredagowana), bo logi zadań wymagają zalogowania.
- **Wyjątki gitleaks** (`.gitleaks.toml`): wartości deweloperskie i testowe, sumy SHA-256 migracji (`db/migrations.lock.json`); odwołania `env.ZMIENNA` jako wartość tylko dla reguły `generic-api-key`, żeby nie wyłączać reguł konkretnych kluczy na takich liniach. Pierwszy przebieg wykazał 3 fałszywe alarmy tej heurystyki.
- **Dependabot** (`.github/dependabot.yml`): co tydzień npm (drobne wersje zgrupowane), akcje i obrazy bazowe. Pierwsze PR-y czekają na przegląd (w tym duże wersje pnpm i `@types/node`).
- **Akceptacja 8a:** na `main` (`a832f60`) wszystkie 4 zadania zielone; tymczasowa gałąź z celowo błędnym testem oblała dokładnie krok `pnpm test` (pozostałe zadania zielone), potem usunięta.
- **Do 8b:** akcje `checkout`, `setup-node`, `cache` w wersjach z Node 20 (ostrzeżenia o przestarzałym środowisku; Dependabot proponuje nowsze).

**D-102: pełne CI, obrazy w GHCR** (etap 8b).

- **Workflow „Full CI”** (`.github/workflows/full.yml`): na `main`, tagach `v*` i ręcznie; zwykłe CI (D-101) dalej na każdym pushu.
  - `e2e`: stos z compose deweloperskiego (`.env.example`), migracje, Playwright w Chrome z runnera; bez testu wydajności Lighthouse (zmienne maszyny). Wyniki jako artefakt przy błędzie.
  - `backup-drill`: konto smoke z danymi (nowy `scripts/dev/create-smoke-account.mjs`: rejestracja przez API, weryfikacja z Mailpita, idempotentny) i pełna próba odtworzenia (D-94).
  - `images`: `api`, `migrate`, `web` przez `buildx` z cache GitHub; skan Trivy blokuje krytyczne podatności z dostępną poprawką (pozostałe HIGH/CRITICAL w raporcie). Na tagu publikacja do `ghcr.io/r-przezminski/memora-{api,migrate,web}` z tagami `X.Y.Z`, `X.Y` i `sha-…`.
- **Akcje** na wersjach z Node 24 (`checkout@v7`, `setup-node@v7`, `cache@v6`; PR-y Dependabota dla nich stają się zbędne).
- **Znalezione:** `docker compose up -d --wait` w compose deweloperskim kończy się kodem 1, bo jednorazowy `minio-init` się kończy, a nic od niego nie zależy (w compose produkcyjnym zależy od niego API, więc problemu nie ma). CI podnosi usługi z jawną listą, a `minio-init` uruchamia przez `run`.
- **Akceptacja 8b:**
  - na `main` (`1a2cd2f`) wszystkie zadania CI i Full CI zielone;
  - tag `v0.1.0`: Playwright, próba odtworzenia, 3 obrazy zbudowane, przeskanowane i opublikowane;
  - obrazy dostępne bez logowania (publiczne jak repozytorium); `memora-api:0.1.0` pobrany: użytkownik `node`, etykiety źródła i wersji.
- **Otwarte:**
  - Trivy przez obraz `aquasec/trivy:latest` (bez przypięcia wersji; Dependabot go nie aktualizuje);
  - test wydajności frontu tylko lokalnie;
  - testy przeglądarkowe tylko w Chrome.

**D-103: interfejs importu** (etap 8c).

- **Trasy** w module biblioteki (bez nowego modułu w rejestrze): `/library/import` (plik, format z podpowiedzią z rozszerzenia, folder docelowy, historia ostatnich importów) i `/library/import/:id` (zadanie). Wejście z menu „Dodaj” biblioteki.
- **Start:** rezerwacja `POST /imports/uploads` → plik prosto do S3 (presigned POST, pasek postępu) → `POST /imports` z kluczem idempotencji UUIDv7. Plik większy niż `maxBytes` odrzucany przed wysyłką.
- **Zadanie:** stan odpytywany co sekundę, dopóki pracuje worker (`uploaded`, `parsing`, `confirmed`, `importing`).
  - Podgląd z raportu workera: liczba notatek, plan (utworzenie, aktualizacja, pominięcie z powodami, karty), błędy wierszy (pierwsze 20), próbka 5 notatek; dla kopii natywnej liczności, istniejące id i pominięte pliki zasobów.
  - Ustawienia: polityka duplikatów, folder, kodowanie; dla CSV/TSV separator, nagłówek, szablon i mapowanie kolumn (domyślnie wykryte przez serwer, opisane w liście); dla kopii natywnej odtworzenie ustawień. Zmiana → „Odśwież podgląd” (`PATCH /options`, ponowne parsowanie bez uploadu). **Zatwierdzenie zablokowane, dopóki podgląd nie uwzględnia zmian**, więc zapis zawsze odpowiada temu, co użytkownik widział.
  - Zatwierdzenie z postępem (przetworzone/wszystkie), wynik w stałej kolejności, anulowanie, błąd z listą problemów pliku.
- **Raport czytany defensywnie** (`import-model.ts`): API opisuje go w OpenAPI jako dowolny obiekt; brakujące pola dają puste wartości zamiast błędu ekranu.
- **Testy:** unit 6 (`import-model.spec.ts`: format z rozszerzenia, odczyt podglądu tekstowego i natywnego, postęp, wynik, kolumny, opcje tylko dozwolone dla formatu); Playwright `import.spec.ts` (osobny proces workera): CSV z błędem wiersza, zmiana nagłówka z odświeżeniem podglądu (4 ↔ 3), blokada zatwierdzenia przy nieaktualnym podglądzie, wynik = podgląd = karty na serwerze; eksport tekstowy Anki, ponowny import tego pliku (2 pominięte jako zaimportowane wcześniej), anulowanie, historia; axe bez poważnych naruszeń na podglądzie. Lighthouse a11y 100 także na ekranie importu (14 ekranów, `docs/a11y/phase8-lighthouse.md`).
- **Otwarte:** komunikaty błędów wierszy pochodzą z API po angielsku (np. `fields.front: must not be empty`); podgląd nie pokazuje wszystkich błędów (pierwsze 20 i licznik).

**D-104: akceptacja fazy 8** (etap 8d; zakres ograniczony bez etapów produkcyjnych, decyzja właściciela z 2026-12-15).

- **Kryteria i dowody:**
  - repozytorium i CI na każdy push (D-101): na `main` (`f488fdd`) zielone `checks`, `test-db`, `audit`, `secrets`;
  - pełne CI i obrazy (D-102): na tym samym commicie zielone Playwright na stosie z compose (z nowym testem importu), próba odtworzenia kopii, 3 obrazy zbudowane i przeskanowane; obrazy `0.1.0` w GHCR z tagu;
  - UI importu (D-103): CSV, Anki, Markdown i kopia natywna przez interfejs, podgląd = zapis, test przeglądarkowy, a11y 100.
- **Czysty klon** (`f488fdd`): `install --frozen-lockfile`, `typecheck`, `lint`, `format:check`, `test` (notes 16, filters 31, scheduling 17, api 62, web 94 + typy API + i18n), `build` (bez zone.js, startowy JS 349 kB), `test:db` **280/280**.
- **Poza zakresem (czeka na decyzję o serwerze i domenie):** TLS i domena, wdrożenie, Alertmanager i odbiorcy, cron kopii i kopia poza serwerem, retencja logów.
- **Otwarte:** PR-y Dependabota do przeglądu, Trivy bez przypiętej wersji, test wydajności frontu tylko lokalnie, tylko Chrome, komunikaty błędów wierszy importu po angielsku.
