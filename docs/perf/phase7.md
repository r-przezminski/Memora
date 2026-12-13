# Faza 7g: wydajność na 100 tys. i 1 mln kart (analiza)

Dane generowane: `phase7-10x-results.md` i `phase7-10x-plans.md` (`pnpm test:perf:1m`), porównanie RLS: `phase7-rls.md` (100 tys.) i `phase7-10x-rls.md` (1 mln). Seed ×10: użytkownik główny ma 300 tys. notatek, ok. 1,02 mln kart, ok. 2 mln logów powtórek, 30 tys. zasobów; drugi użytkownik (tło) ok. 100 tys. kart. PostgreSQL 17, domyślna konfiguracja (`shared_buffers` 128 MB, `work_mem` 4 MB), laptop.

## Zmiany po pierwszym pomiarze (migracja 013)

| Scenariusz (1 mln kart)                       |  Przed |          Po | Przyczyna i poprawka                                                                                                                                                                                                         |
| --------------------------------------------- | -----: | ----------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getStudyBatch` 30 kart                       | 181 ms |        8 ms | indeks `state <> 'new'` wymuszał odrzucenie ok. 95 tys. powtórek przy zapytaniu o karty w nauce, a `cards_due_idx` ok. 280 tys. nowych przy powtórkach → indeksy częściowe `cards_learning_due_idx` i `cards_review_due_idx` |
| `getStudyBatch` z folderem                    |  78 ms |       28 ms | jw.                                                                                                                                                                                                                          |
| `listCards`: `lapses >= 5`, sort po pomyłkach | 207 ms |      1,5 ms | sortowanie 270 tys. wierszy na dysku → `cards_lapses_idx (user_id, lapses DESC, due, id)`                                                                                                                                    |
| `answerCard`                                  | 5,7 ms | ok. 8–10 ms | koszt trzech nowych indeksów na `cards` (akceptowalny)                                                                                                                                                                       |

## Stan końcowy na 1 mln kart (z RLS)

- W budżecie 100 ms: paczka nauki (8 ms), listy bez tekstu (1–5 ms), relacje, `hasAll`, liczniki z limitem, zasoby z tekstem (32 ms), „diagramy bez fiszek” (8 ms), odpowiedź (8–10 ms).
- `getStudyCounts` 85–88 ms: liczy wszystkie karty w nauce (seed ma ich ok. 40 tys., realnie dziesiątki), łącząc z notatkami dla wykluczenia usuniętych. Przy realnych danych to milisekundy.
- **Sort zasobów po liczbie kart: 1,1–1,25 s.** Liczba kart jest skorelowanym podzapytaniem dla każdego z 30 tys. zasobów (ok. 23 µs na zasób). Przy 3 tys. zasobów: 66–69 ms. Poprawka wymaga licznika utrzymywanego wyzwalaczem (`resources.card_count`) albo zapytania z agregacją; odłożona (30 tys. zasobów jednego użytkownika to skrajność).
- **Tekst pod RLS** (osobna sekcja niżej): rzadkie słowo 47 ms, folder + tagi + tekst 134 ms (bez RLS 25 ms), licznik 138 ms.

## Wyszukiwanie tekstowe a RLS (korekta D-96)

PostgreSQL pod polityką RLS nie może użyć indeksu dla warunku z funkcją, która nie jest `LEAKPROOF`; `LIKE` (`textlike`) nie jest. Indeks trigramowy GIN na `search_text` działa więc tylko w roli właściciela:

| 1 mln kart                                                 | Właściciel (bez RLS) | `memora_app` (RLS) |
| ---------------------------------------------------------- | -------------------: | -----------------: |
| tekst, słowo rzadkie („xylofon”)                           |               0,7 ms |              45 ms |
| tekst, słowo częste („rybosom”), sort po dacie, 51 wierszy |               0,7 ms |             244 ms |
| `listCards`: folder + tagi + tekst                         |                25 ms |             134 ms |

Pomiar narzutu z 7f był zafałszowany: zwykła instancja Kysely w `test:perf` dostawała połączenia z ustawioną wcześniej rolą `memora_app` (ustawienie sesji), więc obie strony szły pod RLS. Harness ustawia teraz rolę jawnie przy każdym połączeniu i przy `EXPLAIN`. Na 100 tys. kart różnica to +3–8 ms; na 1 mln jest istotna.

Sprawdzone warianty:

1. **Funkcja `SECURITY DEFINER`** zwracająca identyfikatory pasujących notatek użytkownika (w roli właściciela, z indeksem, ze strażnikiem `app_user_id()`): rzadkie słowo 49 → 1,6 ms, ale musi wyliczyć wszystkie trafienia, więc częste słowo z innymi filtrami 137 → 447 ms, a tekst w zasobach 32 → 116 ms. Odrzucona (cofnięta).
2. **`ALTER FUNCTION textlike LEAKPROOF`**: wymaga superużytkownika i zmienia funkcję wbudowaną dla całego klastra; odrzucona.
3. **Zapytania z warunkiem tekstowym w roli właściciela** (bez RLS, tylko z warunkami `user_id` kompilatora, niezmiennik 1 i macierz izolacji): czasy jak bez RLS. Wymaga decyzji: druga linia obrony nie obejmowałaby tych zapytań.
4. **Zostawić jak jest** (wybrane, 2026-12-14): w budżecie do ok. 300 tys. kart na użytkownika; powyżej filtr tekstowy łączony z innymi przekracza 100 ms. Sygnał do zmiany: p95 filtrów na produkcji > 100 ms (D-95).
5. **Zewnętrzna wyszukiwarka** (niżej).

## Meilisearch / Typesense

- **Za:** wyszukiwanie z tolerancją literówek, ranking trafności, podświetlanie, stały czas niezależny od RLS w PostgreSQL.
- **Przeciw:**
  - dodatkowa usługa (wdrożenie, kopie, monitoring), synchronizacja indeksu (outbox w transakcji i worker, opóźnienie widoczności);
  - izolacja w drugim systemie (filtr `user_id` albo klucze per najemca; RLS tam nie działa);
  - RODO: usunięcie konta i retencja także w indeksie wyszukiwarki;
  - filtry Memory łączą tekst z folderami, tagami, stanem FSRS i relacjami w jednym zapytaniu SQL; zewnętrzny indeks daje zbiór identyfikatorów, a łączenie go z resztą filtra ma ten sam problem co wariant 1 (częste słowa → duże zbiory).
- **Rekomendacja:** na tę skalę zostajemy przy PostgreSQL (pg_trgm). Rozważyć wyszukiwarkę, gdy pojawi się potrzeba tolerancji literówek i rankingu albo gdy p95 wyszukiwania na produkcji przekroczy 300 ms (metryka `memora_filter_query_duration_seconds`, D-95).

## Obciążenie współbieżne API (`scripts/load/api-load.mjs`)

Jeden proces API (Node 24) na laptopie, dane deweloperskie, limity podniesione, użytkownicy w pętli: liczniki → zapytanie kart z licznikiem → paczka → odpowiedź → foldery.

|          Użytkownicy | Żądania/s | p95 (zakres po trasach) | Błędy |
| -------------------: | --------: | ----------------------- | ----: |
|                   20 |       514 | 36–64 ms                |     0 |
|                   50 |       513 | 85–167 ms               |     0 |
| 50, pula 30 połączeń |       499 | 86–177 ms               |     0 |

Nasycenie przy ok. 510 żądaniach/s: wątek Node 100% CPU, PostgreSQL ok. 10–20%; większa pula nic nie zmienia. Skalowanie: więcej instancji API (bezstanowe: sesje w bazie, limity w Redisie), etap 7i. Przy realnym tempie nauki (ok. 0,3 żądania/s na aktywnego użytkownika) jeden proces obsługuje ok. 1–1,5 tys. jednocześnie uczących się.

## Front (Lighthouse, kategoria wydajności)

`e2e/performance.spec.ts`, build produkcyjny przez `ng serve` (bez kompresji: tę doda serwer w obrazie, 7i), desktop i mobile z symulowanym dławieniem. Progi: desktop ≥ 90, mobile ≥ 70, CLS ≤ 0,1, TBT ≤ 200/600 ms.

| Ekran         | Desktop |  Mobile |    CLS mobile |
| ------------- | ------: | ------: | ------------: |
| Logowanie     |     100 |   98–99 |         0,019 |
| Start         |     100 |   96–97 |         0,020 |
| Biblioteka    |      94 | 87 → 92 | 0,140 → 0,063 |
| Nauka (start) |     100 | 86 → 95 | 0,184 → 0,076 |
| Diagramy      |     100 |   95–96 |         0,002 |

Poprawione przesunięcia układu: drzewo folderów nad listą na wąskim ekranie ma stałą wysokość z przewijaniem; karta „Na dziś” rezerwuje miejsce na liczniki (od początku z „–”), pasek wczytywania jest nałożony.
