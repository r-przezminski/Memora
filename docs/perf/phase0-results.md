# Faza 0d: wyniki pomiarów (plik generowany)

Wygenerowano: 2026-12-11T18:23:23.819Z przez `pnpm test:perf`. Nie edytować ręcznie; analiza jest w `phase0.md`.

- seed użytkownika główny: 12.2 s
- seed użytkownika drugi (tło): 11.9 s
- wolumen (użytkownik główny): {"folders":310,"tags":100,"resources":3000,"extracts":613,"notes":30000,"cards":102320,"review_logs":199869,"cards_all_users":203638,"review_logs_all_users":397476}
- serwer: PostgreSQL 17.12 (Debian 17.12-1.pgdg13+1); shared_buffers=128MB, work_mem=4MB, random_page_cost=4
- czas wywołania: mediana z 5 przebiegów po rozgrzaniu (pełne wywołanie funkcji aplikacji, z narzutem sterownika); czas zapytania: „Execution Time” z EXPLAIN ANALYZE ostatniego przebiegu
- ⚠️ = zapytanie ≥ 100 ms

| Scenariusz | Wywołanie (mediana) | Zapytanie | Execution | Planning | Bufory |
|---|---:|---|---:|---:|---|
| getStudyCounts (bez filtra) | 18.3 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.1 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.4 ms | 0.1 ms | shared hit=42 |
|  |  | #3 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.1 ms | 0.2 ms | shared hit=22 |
|  |  | #4 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.5 ms | 0.2 ms | shared hit=447 |
|  |  | #5 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 18.6 ms | 0.2 ms | shared hit=5552 |
| getStudyBatch 30 kart (bez filtra) | 14.5 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.0 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.4 ms | 0.1 ms | shared hit=42 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 4.2 ms | 0.2 ms | shared hit=11075 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 5.2 ms | 0.2 ms | shared hit=3662 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.1 ms | 0.1 ms | shared hit=24 |
| getStudyBatch 30 kart, filtr: folder z podfolderami | 15.6 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.0 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.4 ms | 0.1 ms | shared hit=42 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 8.2 ms | 0.5 ms | shared hit=13726 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 2.0 ms | 0.3 ms | shared hit=2104 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.4 ms | 0.3 ms | shared hit=33 |
| listCards: folder + tagi (hasAny) + tekst, strona 1 (50) | 5.9 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 3.5 ms | 0.6 ms | shared hit=5474 |
| listCards: folder + tagi + tekst, strona 2 (kursor) | 5.8 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 3.3 ms | 0.9 ms | shared hit=5474 |
| listCards: tagi hasAll (2 tagi) | 1.5 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.5 ms | 0.3 ms | shared hit=465 |
| listCards: relacja source (typ diagram) | 2.9 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 1.8 ms | 0.3 ms | shared hit=2458 |
| listCards: sam tekst, słowo rzadkie | 2.1 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 1.1 ms | 0.2 ms | shared hit=452 |
| listCards: bez filtra, sort due asc | 1.5 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.2 ms | 0.2 ms | shared hit=99 |
| listCards: lapses >= 5, sort lapses desc + due | 38.4 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 35.4 ms | 0.3 ms | shared hit=4324 |
| countByFilter: folder + tagi + tekst (cap 1000) | 4.2 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 2.8 ms | 0.6 ms | shared hit=5474 |
| countByFilter: wszystkie karty (cap 1000 → 1000+) | 1.4 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.7 ms | 0.1 ms | shared hit=1077 |
| countByFilter: tagi hasAll | 1.5 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.5 ms | 0.3 ms | shared hit=469 |
| listResources: tekst (tytuł/treść/wyciągi) | 6.9 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 5.6 ms | 0.4 ms | shared hit=222 |
| listResources: hasDueCards | 1.9 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 0.5 ms | 0.2 ms | shared hit=1032 |
| listResources: diagramy bez fiszek (cards noneMatch) | 2.3 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 1.3 ms | 0.2 ms | shared hit=3140 |
| listResources: sort cardCount desc | 49.1 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 48.3 ms | 0.3 ms | shared hit=54621 |
| answerCard (transakcja: blokada, log, rodzeństwo, update) | 4.0 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.2 ms | – ms |  |
|  |  | #2 `begin…` | 0.1 ms | – ms |  |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.3 ms | – ms |  |
|  |  | #4 `select "card_id", "affects_schedule" from "review_logs" where "user_id…` | 0.1 ms | – ms |  |
|  |  | #5 `update "cards" set "buried_until" = $1 where "user_id" = $2 and "note_…` | 0.4 ms | – ms |  |
|  |  | #6 `insert into "review_logs" ("user_id", "id", "card_id", "rating", "revi…` | 0.3 ms | – ms |  |
|  |  | #7 `update "cards" set "state" = $1, "due" = $2, "stability" = $3, "diffic…` | 0.3 ms | – ms |  |
|  |  | #8 `commit…` | 1.1 ms | – ms |  |

## Eksperymenty (warianty porównawcze na bazie tymczasowej)

| Wariant | Execution | Bufory |
|---|---:|---|
| hasAll – A: poprzednia postać (skorelowane count(*) = N), do porównania | 134.8 ms ⚠️ | shared hit=310763 |
| hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) – wprowadzona (P1) | 0.6 ms | shared hit=465 |
| hasAll – C: osobny EXISTS na każdy tag | 0.4 ms | shared hit=643 |
