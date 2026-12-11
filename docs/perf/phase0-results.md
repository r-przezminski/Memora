# Faza 0d: wyniki pomiarów (plik generowany)

Wygenerowano: 2026-12-11T17:34:28.609Z przez `pnpm test:perf`. Nie edytować ręcznie; analiza jest w `phase0.md`.

- seed użytkownika główny: 11.8 s
- seed użytkownika drugi (tło): 11.8 s
- wolumen (użytkownik główny): {"folders":310,"tags":100,"resources":3000,"extracts":613,"notes":30000,"cards":102325,"review_logs":199596,"cards_all_users":204846,"review_logs_all_users":399780}
- serwer: PostgreSQL 17.12 (Debian 17.12-1.pgdg13+1); shared_buffers=128MB, work_mem=4MB, random_page_cost=4
- czas wywołania: mediana z 5 przebiegów po rozgrzaniu (pełne wywołanie funkcji aplikacji, z narzutem sterownika); czas zapytania: „Execution Time” z EXPLAIN ANALYZE ostatniego przebiegu
- ⚠️ = zapytanie ≥ 100 ms

| Scenariusz | Wywołanie (mediana) | Zapytanie | Execution | Planning | Bufory |
|---|---:|---|---:|---:|---|
| getStudyCounts (bez filtra) | 18.6 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.1 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.3 ms | 0.1 ms | shared hit=40 |
|  |  | #3 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.1 ms | 0.2 ms | shared hit=43 |
|  |  | #4 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.4 ms | 0.1 ms | shared hit=465 |
|  |  | #5 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 16.2 ms | 0.1 ms | shared hit=5554 |
| getStudyBatch 30 kart (bez filtra) | 9.6 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.0 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.3 ms | 0.1 ms | shared hit=40 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 4.2 ms | 0.2 ms | shared hit=11125 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.1 ms | 0.2 ms | shared hit=158 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.1 ms | 0.1 ms | shared hit=45 |
| getStudyBatch 30 kart, filtr: folder z podfolderami | 15.2 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.0 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.4 ms | 0.1 ms | shared hit=40 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 10.8 ms | 0.3 ms | shared hit=13715 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 1.9 ms | 0.3 ms | shared hit=1479 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.5 ms | 0.3 ms | shared hit=41 |
| listCards: folder + tagi (hasAny) + tekst, strona 1 (50) | 6.0 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 3.3 ms | 0.6 ms | shared hit=5506 |
| listCards: folder + tagi + tekst, strona 2 (kursor) | 5.2 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 2.9 ms | 0.6 ms | shared hit=5506 |
| listCards: tagi hasAll (2 tagi) | 128.5 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 152.0 ms ⚠️ | 0.2 ms | shared hit=310872 |
| listCards: relacja source (typ diagram) | 2.4 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 1.3 ms | 0.3 ms | shared hit=1617 |
| listCards: sam tekst, słowo rzadkie | 1.9 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 1.0 ms | 0.2 ms | shared hit=452 |
| listCards: bez filtra, sort due asc | 55.3 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 55.2 ms | 0.2 ms | shared hit=7735 |
| listCards: lapses >= 5, sort lapses desc + due | 37.6 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 35.4 ms | 0.2 ms | shared hit=4348 |
| countByFilter: folder + tagi + tekst (cap 1000) | 4.1 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 2.7 ms | 0.6 ms | shared hit=5506 |
| countByFilter: wszystkie karty (cap 1000 → 1000+) | 1.4 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.8 ms | 0.1 ms | shared hit=1089 |
| countByFilter: tagi hasAll | 78.0 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 82.7 ms | 0.2 ms | shared hit=182719 |
| listResources: tekst (tytuł/treść/wyciągi) | 6.4 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 5.0 ms | 0.3 ms | shared hit=222 |
| listResources: hasDueCards | 1.9 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 0.5 ms | 0.2 ms | shared hit=1034 |
| listResources: diagramy bez fiszek (cards noneMatch) | 2.7 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 1.4 ms | 0.2 ms | shared hit=3140 |
| listResources: sort cardCount desc | 47.1 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 53.8 ms | 0.3 ms | shared hit=54664 |
| answerCard (transakcja: blokada, log, rodzeństwo, update) | 3.8 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.2 ms | – ms |  |
|  |  | #2 `begin…` | 0.1 ms | – ms |  |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.3 ms | – ms |  |
|  |  | #4 `select "card_id", "affects_schedule" from "review_logs" where "user_id…` | 0.1 ms | – ms |  |
|  |  | #5 `update "cards" set "buried_until" = $1 where "user_id" = $2 and "note_…` | 0.3 ms | – ms |  |
|  |  | #6 `insert into "review_logs" ("user_id", "id", "card_id", "rating", "revi…` | 0.3 ms | – ms |  |
|  |  | #7 `update "cards" set "state" = $1, "due" = $2, "stability" = $3, "diffic…` | 0.3 ms | – ms |  |
|  |  | #8 `commit…` | 1.0 ms | – ms |  |

## Eksperymenty (baza tymczasowa, zmiany NIE są wprowadzone do modelu)

| Wariant | Execution | Bufory |
|---|---:|---|
| hasAll – A: obecna postać (skorelowane count(*) = N) | 143.8 ms ⚠️ | shared hit=310886 |
| hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) | 0.7 ms | shared hit=468 |
| hasAll – C: osobny EXISTS na każdy tag | 0.4 ms | shared hit=654 |
| sort due – bez dodatkowego indeksu | 32.2 ms | shared hit=4244, temp read=354 written=461 |
| sort due – z indeksem (user_id, due, id) WHERE deleted_at IS NULL | 0.1 ms | shared hit=125 |
