# Faza 0d: wydajność zapytań (analiza)

Stan na 2026-12-11, **po wprowadzeniu P1 i P2** (zgoda właściciela, 2026-12-11). Surowe wyniki są w [phase0-results.md](phase0-results.md), a pełne plany `EXPLAIN (ANALYZE, BUFFERS)` w [phase0-plans.md](phase0-plans.md). Oba pliki generuje `pnpm test:perf`.

## Metoda

- **Baza:** PostgreSQL 17.12 w kontenerze (Testcontainers), domyślna konfiguracja (`shared_buffers=128MB`, `work_mem=4MB`, `random_page_cost=4`), po `ANALYZE`.
- **Maszyna:** laptop, Intel i7-1165G7 (8 wątków), 14 GB RAM, NVMe.
- **Dane:** deterministyczny generator SQL (`apps/api/test/perf/seed.ts`), 2 użytkowników. Każdy ma 310 folderów (drzewo 10/50/250), 100 tagów, 3 000 zasobów (613 z wyciągiem tekstu), 30 000 notatek, ok. 102 tys. kart i ok. 200 tys. logów powtórek. Łącznie w bazie jest ok. 205 tys. kart i 400 tys. logów, więc drugi użytkownik sprawdza, czy indeksy z `user_id` na początku działają przy wielu kontach.
- **Zapytania:** mierzone są te generowane przez prawdziwy kod (`StudyService`, `listCards`, `listResources`, `countByFilter`). Logger Kysely przechwytuje SQL i parametry, a potem każde zapytanie przechodzi przez `EXPLAIN (ANALYZE, BUFFERS)` z tymi samymi parametrami.
- **Czas wywołania:** mediana z 5 przebiegów po rozgrzaniu.

**Ograniczenia pomiaru:**

- ciepły cache (wszystkie odczyty to `shared hit`), więc zimny start będzie wolniejszy;
- brak obciążenia współbieżnego;
- rozkłady danych syntetyczne i równomierne (realne tagi i słowa mają rozkłady skośne);
- jedna maszyna.

## Wyniki w skrócie

| Obszar                                                                          |      Najwolniejsze zapytanie | Ocena                                        |
| ------------------------------------------------------------------------------- | ---------------------------: | -------------------------------------------- |
| Kolejka nauki (`getStudyCounts`, `getStudyBatch`, z filtrem folderu i bez)      | 16 ms (licznik kart w nauce) | OK                                           |
| Lista z filtrem folder + tagi (hasAny) + tekst, strona 1 i 2                    |                         3 ms | OK, kursor nie spowalnia kolejnych stron     |
| **Lista / licznik z `tags hasAll`**                                             |    **144–152 ms ⚠️ / 83 ms** | **jedyne zapytanie ≥ 100 ms**                |
| Relacja `source`, tekst (karty, zasoby z wyciągami), `hasDueCards`, `noneMatch` |                       ≤ 5 ms | OK                                           |
| Lista kart bez filtra, sort `due`                                               |                        55 ms | do poprawy przy większym wolumenie           |
| Sort `lapses desc, due`                                                         |                        35 ms | OK na razie                                  |
| Zasoby sortowane po `cardCount`                                                 |                     50–54 ms | OK na razie, rośnie liniowo z liczbą zasobów |
| `countByFilter` z capem (wszystkie karty)                                       |                         1 ms | OK, cap działa (LIMIT 1001)                  |
| `answerCard` (cała transakcja)                                                  |                       3,8 ms | OK                                           |

Wyszukiwanie tekstu korzysta z indeksów trigramowych. Fraza trafia jako parametr, ale `f_norm` jest `IMMUTABLE`, więc w planie dla konkretnej wartości wzorzec jest stałą i indeks GIN działa (rzadkie słowo: 1 ms).

## Zapytania ≥ 100 ms i poprawki

Po P1 i P2 żadne zapytanie aplikacji nie przekracza 100 ms.

### P1. `tags hasAll`: 144 ms → 0,5 ms (WPROWADZONE, D-36)

**Przyczyna:** obecna postać ze specyfikacji, skorelowane `(SELECT count(*) … WHERE note_id = n.id AND tag_id = ANY(…)) = N`, liczy podzapytanie dla każdej notatki użytkownika (30 tys. wywołań, 310 tys. buforów). Przy sortowaniu po `created_at` planner przechodzi wszystkie karty indeksem i dopiero dla nich sprawdza warunek.

**Eksperyment** (ta sama baza, ten sam wynik):

| Wariant                                                                                                                                                   |     Czas |  Bufory |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------: | ------: |
| A: obecny, skorelowany `count(*) = N`                                                                                                                     | 143,8 ms | 310 886 |
| B: `(n.user_id, n.id) IN (SELECT t.user_id, t.note_id FROM note_tags t WHERE t.user_id = $u AND t.tag_id = ANY($tags) GROUP BY 1, 2 HAVING count(*) = N)` |   0,7 ms |     468 |
| C: osobny `EXISTS` na każdy tag                                                                                                                           |   0,4 ms |     654 |

**Wprowadzony wariant B** (`compile.ts`, test izolacji w `filters.spec.ts`). Po zmianie, na prawdziwym kodzie: lista 152 → 0,5 ms, licznik 83 → 0,5 ms. Zachowuje semantykę ze specyfikacji (`count(*) = N`), a jego koszt nie zależy od liczby tagów w filtrze; C przy liście 500 tagów dałby 500 klauzul `EXISTS`. Izolację zapewnia krotka `(user_id, note_id)` (podzapytanie filtrowane po `user_id`, a dopasowanie obejmuje `user_id` wiersza zewnętrznego). To zmiana w kompilatorze, nie w modelu danych.

### P2. Indeks `cards (user_id, due, id) WHERE deleted_at IS NULL`: 55 ms → 0,2 ms (WPROWADZONE, D-37)

**Przyczyna:** lista kart sortowana po `due` bez zawężającego filtra (np. widok „wszystkie karty wg terminu”) nie ma indeksu. Indeks kolejki `cards_review_queue_idx` jest częściowy (bez nowych i zawieszonych), więc Postgres sortuje wszystkie ok. 100 tys. kart użytkownika (top-N heapsort; w eksperymencie z zapisem na dysk tymczasowy).

**Eksperyment:** z tymczasowym indeksem `(user_id, due, id) WHERE deleted_at IS NULL` czas spada z 32,2 ms do 0,1 ms (125 buforów). Paginacja kursorem dalej korzysta z indeksu, bo tiebreak `id` jest w indeksie.

**Wprowadzone:** migracja `008_cards_due_index.sql` (zastosowana na dev i zamrożona). Lista kart sortowana po `due`: 55 → 0,2 ms. Koszt: dodatkowy indeks na najczęściej aktualizowanej tabeli (każda odpowiedź zmienia `due`, ok. 3 MB na 100 tys. kart).

### P3. Licznik kart w nauce: 16 ms (niski priorytet, opcjonalnie)

Karty `learning`/`relearning` są wybierane z indeksu kolejki, w którym są też wszystkie zaległe powtórki (w danych testowych 13 tys. wierszy, z czego 9,6 tys. odrzucone filtrem). Częściowy indeks `cards (user_id, due) WHERE state IN ('learning','relearning') AND deleted_at IS NULL AND suspended_at IS NULL` usunąłby ten koszt. Przy 16 ms nie ma potrzeby; wrócić, jeśli użytkownicy będą mieli duże zaległości.

### P4. Do obserwacji (bez zmian teraz)

- **Sort zasobów po `cardCount`:** 50 ms dla 3 000 zasobów. Rośnie liniowo z liczbą zasobów, bo licznik jest wyliczany dla każdego. Gdyby był potrzebny przy dużych bibliotekach: zdenormalizowana kolumna albo widok zmaterializowany (zmiana modelu).
- **Sort `lapses desc`:** 35 ms (brak indeksu). Do ponownego pomiaru w fazie 7 przy 1 mln kart.
- **Seed generuje ok. 3,7 tys. zaległych kart w nauce** (5% kart w stanie learning lub relearning z terminem w przeszłości), więcej niż typowo. Wyniki kolejki są więc raczej pesymistyczne.

## Czego nie zmierzono

- Zimnego cache'u i obciążenia równoległego (wielu użytkowników naraz).
- Wolumenu 1 mln kart (plan: faza 7).
- Filtrów z wieloma zagnieżdżonymi relacjami przy dużej liczbie zasobów.
- Importu i eksportu (faza 2).
