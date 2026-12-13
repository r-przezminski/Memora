# Faza 0d: wyniki pomiarów (plik generowany)

Wygenerowano: 2026-12-13T22:46:55.366Z przez `pnpm test:perf`. Nie edytować ręcznie; analiza jest w `phase0.md`.

- seed użytkownika główny: 20.9 s
- seed użytkownika drugi (tło): 13.2 s
- wolumen (użytkownik główny): {"folders":310,"tags":100,"resources":3000,"extracts":613,"notes":30000,"cards":101184,"review_logs":197361,"cards_all_users":202373,"review_logs_all_users":394308}
- serwer: PostgreSQL 17.12 (Debian 17.12-1.pgdg13+1); shared_buffers=128MB, work_mem=4MB, random_page_cost=4
- czas wywołania: mediana z 5 przebiegów po rozgrzaniu (pełne wywołanie funkcji aplikacji, z narzutem sterownika); czas zapytania: „Execution Time” z EXPLAIN ANALYZE ostatniego przebiegu
- ⚠️ = zapytanie ≥ 100 ms

| Scenariusz | Wywołanie (mediana) | Zapytanie | Execution | Planning | Bufory |
|---|---:|---|---:|---:|---|
| getStudyCounts (bez filtra) | 18.8 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.1 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.4 ms | 0.1 ms | shared hit=41 |
|  |  | #3 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.1 ms | 0.2 ms | shared hit=35 |
|  |  | #4 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.5 ms | 0.2 ms | shared hit=475 |
|  |  | #5 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 16.4 ms | 0.2 ms | shared hit=5239 |
| getStudyBatch 30 kart (bez filtra) | 5.3 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.0 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.4 ms | 0.1 ms | shared hit=41 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.1 ms | 0.2 ms | shared hit=147 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.2 ms | 0.2 ms | shared hit=154 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.0 ms | 0.2 ms | shared hit=10 |
| getStudyBatch 30 kart, filtr: folder z podfolderami | 16.5 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.0 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 0.4 ms | 0.1 ms | shared hit=41 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 9.1 ms | 0.3 ms | shared hit=13723 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 1.7 ms | 0.4 ms | shared hit=1534 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.6 ms | 0.3 ms | shared hit=41 |
| listCards: folder + tagi (hasAny) + tekst, strona 1 (50) | 6.8 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 7.0 ms | 1.2 ms | shared hit=5466 |
| listCards: folder + tagi + tekst, strona 2 (kursor) | 6.1 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 3.4 ms | 0.7 ms | shared hit=5466 |
| listCards: tagi hasAll (2 tagi) | 2.1 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.6 ms | 0.3 ms | shared hit=457 |
| listCards: relacja source (typ diagram) | 2.5 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.8 ms | 0.4 ms | shared hit=827 |
| listCards: sam tekst, słowo rzadkie | 2.1 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 1.2 ms | 0.2 ms | shared hit=452 |
| listCards: bez filtra, sort due asc | 1.8 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.2 ms | 0.2 ms | shared hit=119 |
| listCards: lapses >= 5, sort lapses desc + due | 1.3 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.2 ms | 0.1 ms | shared hit=259 |
| countByFilter: folder + tagi + tekst (cap 1000) | 5.0 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 3.4 ms | 0.7 ms | shared hit=5466 |
| countByFilter: wszystkie karty (cap 1000 → 1000+) | 1.5 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.8 ms | 0.1 ms | shared hit=1129 |
| countByFilter: tagi hasAll | 1.8 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.5 ms | 0.3 ms | shared hit=465 |
| listResources: tekst (tytuł/treść/wyciągi) | 7.6 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 5.8 ms | 0.4 ms | shared hit=480 |
| listResources: hasDueCards | 2.5 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 0.9 ms | 0.4 ms | shared hit=1131 |
| listResources: diagramy bez fiszek (cards noneMatch) | 2.8 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 1.8 ms | 0.3 ms | shared hit=3177 |
| listResources: sort cardCount desc | 66.1 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 69.6 ms | 0.4 ms | shared hit=54878 |
| answerCard (transakcja: blokada, log, rodzeństwo, update) | 4.6 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.3 ms | – ms |  |
|  |  | #2 `begin…` | 0.1 ms | – ms |  |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.3 ms | – ms |  |
|  |  | #4 `select "card_id", "affects_schedule" from "review_logs" where "user_id…` | 0.1 ms | – ms |  |
|  |  | #5 `update "cards" set "buried_until" = $1 where "user_id" = $2 and "note_…` | 0.6 ms | – ms |  |
|  |  | #6 `insert into "review_logs" ("user_id", "id", "card_id", "rating", "revi…` | 0.4 ms | – ms |  |
|  |  | #7 `update "cards" set "state" = $1, "due" = $2, "stability" = $3, "diffic…` | 0.3 ms | – ms |  |
|  |  | #8 `commit…` | 1.6 ms | – ms |  |

## Eksperymenty (warianty porównawcze na bazie tymczasowej)

| Wariant | Execution | Bufory |
|---|---:|---|
| tekst „xylofon” – rola właściciela (bez RLS) | 1.2 ms | shared hit=452 |
| tekst „xylofon” – rola memora_app (RLS) | 8.9 ms | shared hit=1796 |
| tekst „rybosom” (częste) – rola właściciela (bez RLS) | 1.3 ms | shared hit=456 |
| tekst „rybosom” (częste) – rola memora_app (RLS) | 41.2 ms | shared hit=40319 |
| hasAll – A: poprzednia postać (skorelowane count(*) = N), do porównania | 148.1 ms ⚠️ | shared hit=310843 |
| hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) – wprowadzona (P1) | 0.9 ms | shared hit=457 |
| hasAll – C: osobny EXISTS na każdy tag | 0.7 ms | shared hit=650 |
