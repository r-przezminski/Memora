# Faza 0d: wyniki pomiarów (plik generowany)

Wygenerowano: 2026-12-13T21:17:03.589Z przez `pnpm test:perf`. Nie edytować ręcznie; analiza jest w `phase0.md`.

- seed użytkownika główny: 12.7 s
- seed użytkownika drugi (tło): 12.8 s
- wolumen (użytkownik główny): {"folders":310,"tags":100,"resources":3000,"extracts":613,"notes":30000,"cards":102052,"review_logs":199062,"cards_all_users":203355,"review_logs_all_users":397176}
- serwer: PostgreSQL 17.12 (Debian 17.12-1.pgdg13+1); shared_buffers=128MB, work_mem=4MB, random_page_cost=4
- czas wywołania: mediana z 5 przebiegów po rozgrzaniu (pełne wywołanie funkcji aplikacji, z narzutem sterownika); czas zapytania: „Execution Time” z EXPLAIN ANALYZE ostatniego przebiegu
- ⚠️ = zapytanie ≥ 100 ms

| Scenariusz | Wywołanie (mediana) | Zapytanie | Execution | Planning | Bufory |
|---|---:|---|---:|---:|---|
| getStudyCounts (bez filtra) | 20.0 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.1 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.3 ms | 0.1 ms | shared hit=41 |
|  |  | #3 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.1 ms | 0.2 ms | shared hit=39 |
|  |  | #4 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.5 ms | 0.2 ms | shared hit=484 |
|  |  | #5 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 17.4 ms | 0.2 ms | shared hit=5548 |
| getStudyBatch 30 kart (bez filtra) | 21.9 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.1 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.5 ms | 0.1 ms | shared hit=41 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 5.2 ms | 0.2 ms | shared hit=11374 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 5.6 ms | 0.2 ms | shared hit=3641 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.1 ms | 0.2 ms | shared hit=61 |
| getStudyBatch 30 kart, filtr: folder z podfolderami | 16.4 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.1 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.5 ms | 0.1 ms | shared hit=41 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 9.6 ms | 0.4 ms | shared hit=13719 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 1.6 ms | 0.4 ms | shared hit=1482 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.6 ms | 0.3 ms | shared hit=42 |
| listCards: folder + tagi (hasAny) + tekst, strona 1 (50) | 11.1 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 9.3 ms | 0.6 ms | shared hit=15088 |
| listCards: folder + tagi + tekst, strona 2 (kursor) | 8.8 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 6.8 ms | 0.7 ms | shared hit=11051 |
| listCards: tagi hasAll (2 tagi) | 1.9 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.5 ms | 0.3 ms | shared hit=439 |
| listCards: relacja source (typ diagram) | 2.9 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 1.6 ms | 0.4 ms | shared hit=2436 |
| listCards: sam tekst, słowo rzadkie | 10.4 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 8.6 ms | 0.2 ms | shared hit=1796 |
| listCards: bez filtra, sort due asc | 1.1 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.1 ms | 0.2 ms | shared hit=211 |
| listCards: lapses >= 5, sort lapses desc + due | 44.7 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 44.5 ms | 0.2 ms | shared hit=4319 |
| countByFilter: folder + tagi + tekst (cap 1000) | 11.2 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 9.9 ms | 0.7 ms | shared hit=15088 |
| countByFilter: wszystkie karty (cap 1000 → 1000+) | 0.9 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.5 ms | 0.1 ms | shared hit=63 |
| countByFilter: tagi hasAll | 1.4 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.6 ms | 0.3 ms | shared hit=467 |
| listResources: tekst (tytuł/treść/wyciągi) | 5.9 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 4.0 ms | 0.5 ms | shared hit=485 |
| listResources: hasDueCards | 2.3 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 1.0 ms | 0.4 ms | shared hit=1177 |
| listResources: diagramy bez fiszek (cards noneMatch) | 3.5 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 1.9 ms | 0.4 ms | shared hit=3175 |
| listResources: sort cardCount desc | 84.7 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 83.4 ms | 0.8 ms | shared hit=54817 |
| answerCard (transakcja: blokada, log, rodzeństwo, update) | 4.7 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.3 ms | – ms |  |
|  |  | #2 `begin…` | 0.1 ms | – ms |  |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.3 ms | – ms |  |
|  |  | #4 `select "card_id", "affects_schedule" from "review_logs" where "user_id…` | 0.2 ms | – ms |  |
|  |  | #5 `update "cards" set "buried_until" = $1 where "user_id" = $2 and "note_…` | 0.9 ms | – ms |  |
|  |  | #6 `insert into "review_logs" ("user_id", "id", "card_id", "rating", "revi…` | 0.5 ms | – ms |  |
|  |  | #7 `update "cards" set "state" = $1, "due" = $2, "stability" = $3, "diffic…` | 0.5 ms | – ms |  |
|  |  | #8 `commit…` | 3.2 ms | – ms |  |

## Eksperymenty (warianty porównawcze na bazie tymczasowej)

| Wariant | Execution | Bufory |
|---|---:|---|
| hasAll – A: poprzednia postać (skorelowane count(*) = N), do porównania | 138.9 ms ⚠️ | shared hit=192532 |
| hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) – wprowadzona (P1) | 0.8 ms | shared hit=439 |
| hasAll – C: osobny EXISTS na każdy tag | 0.5 ms | shared hit=625 |
