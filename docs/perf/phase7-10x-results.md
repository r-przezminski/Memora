# Faza 7g (skala ×10): wyniki pomiarów (plik generowany)

Wygenerowano: 2026-12-13T22:49:57.257Z przez `pnpm test:perf:1m`. Nie edytować ręcznie; analiza jest w `phase7.md`.

- seed użytkownika główny: 136.6 s
- seed użytkownika drugi (tło): 12.4 s
- wolumen (użytkownik główny): {"folders":310,"tags":100,"resources":30000,"extracts":6096,"notes":300000,"cards":1020809,"review_logs":1994811,"cards_all_users":1122243,"review_logs_all_users":2192520}
- serwer: PostgreSQL 17.12 (Debian 17.12-1.pgdg13+1); shared_buffers=128MB, work_mem=4MB, random_page_cost=4
- czas wywołania: mediana z 5 przebiegów po rozgrzaniu (pełne wywołanie funkcji aplikacji, z narzutem sterownika); czas zapytania: „Execution Time” z EXPLAIN ANALYZE ostatniego przebiegu
- ⚠️ = zapytanie ≥ 100 ms

| Scenariusz | Wywołanie (mediana) | Zapytanie | Execution | Planning | Bufory |
|---|---:|---|---:|---:|---|
| getStudyCounts (bez filtra) | 84.8 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.1 ms | shared read=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 3.3 ms | 0.1 ms | shared hit=2 read=189 |
|  |  | #3 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.2 ms | 0.2 ms | shared hit=36 read=2 |
|  |  | #4 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 0.8 ms | 0.2 ms | shared hit=408 read=59 |
|  |  | #5 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 85.5 ms | 0.3 ms | shared hit=181 read=37176 |
| getStudyBatch 30 kart (bez filtra) | 7.7 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.0 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 3.0 ms | 0.1 ms | shared hit=191 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.2 ms | 0.2 ms | shared hit=152 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.2 ms | 0.2 ms | shared hit=153 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.1 ms | 0.2 ms | shared hit=36 |
| getStudyBatch 30 kart, filtr: folder z podfolderami | 28.6 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.0 ms | 0.0 ms | shared hit=2 |
|  |  | #2 `select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", c…` | 2.7 ms | 0.1 ms | shared hit=191 |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 19.7 ms | 0.4 ms | shared hit=2685 read=34 |
|  |  | #4 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 1.8 ms | 0.4 ms | shared hit=1278 |
|  |  | #5 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"…` | 0.6 ms | 0.4 ms | shared hit=37 |
| listCards: folder + tagi (hasAny) + tekst, strona 1 (50) | 24.6 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 23.4 ms | 0.8 ms | shared hit=27547 |
| listCards: folder + tagi + tekst, strona 2 (kursor) | 23.8 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 20.9 ms | 0.7 ms | shared hit=27547 |
| listCards: tagi hasAll (2 tagi) | 4.9 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 2.9 ms | 0.3 ms | shared hit=502 |
| listCards: relacja source (typ diagram) | 2.9 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 1.8 ms | 0.3 ms | shared hit=2055 |
| listCards: sam tekst, słowo rzadkie | 1.5 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.7 ms | 0.2 ms | shared hit=235 |
| listCards: bez filtra, sort due asc | 1.2 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.2 ms | 0.1 ms | shared hit=109 |
| listCards: lapses >= 5, sort lapses desc + due | 1.5 ms | #1 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.2 ms | 0.1 ms | shared hit=258 |
| countByFilter: folder + tagi + tekst (cap 1000) | 23.1 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 21.6 ms | 0.7 ms | shared hit=27547 |
| countByFilter: wszystkie karty (cap 1000 → 1000+) | 1.8 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 1.0 ms | 0.1 ms | shared hit=1130 read=39 |
| countByFilter: tagi hasAll | 4.1 ms | #1 `select count(*)::int as "n" from (select 1 as "one" from "cards" as "c…` | 3.6 ms | 0.3 ms | shared hit=664 |
| listResources: tekst (tytuł/treść/wyciągi) | 36.1 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 34.0 ms | 0.4 ms | shared hit=1542 |
| listResources: hasDueCards | 2.1 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 0.7 ms | 0.3 ms | shared hit=1291 |
| listResources: diagramy bez fiszek (cards noneMatch) | 7.6 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 5.8 ms | 0.3 ms | shared hit=9383 |
| listResources: sort cardCount desc | 1079.0 ms | #1 `select "r"."id", "r"."type", "r"."title", "r"."description", "r"."fold…` | 1182.5 ms ⚠️ | 0.4 ms | shared hit=359757 read=193623 written=2548 |
| answerCard (transakcja: blokada, log, rodzeństwo, update) | 8.5 ms | #1 `select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_da…` | 0.2 ms | – ms |  |
|  |  | #2 `begin…` | 0.0 ms | – ms |  |
|  |  | #3 `select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"…` | 0.3 ms | – ms |  |
|  |  | #4 `select "card_id", "affects_schedule" from "review_logs" where "user_id…` | 0.2 ms | – ms |  |
|  |  | #5 `update "cards" set "buried_until" = $1 where "user_id" = $2 and "note_…` | 2.8 ms | – ms |  |
|  |  | #6 `insert into "review_logs" ("user_id", "id", "card_id", "rating", "revi…` | 0.5 ms | – ms |  |
|  |  | #7 `update "cards" set "state" = $1, "due" = $2, "stability" = $3, "diffic…` | 0.3 ms | – ms |  |
|  |  | #8 `commit…` | 1.5 ms | – ms |  |

## Eksperymenty (warianty porównawcze na bazie tymczasowej)

| Wariant | Execution | Bufory |
|---|---:|---|
| tekst „xylofon” – rola właściciela (bez RLS) | 0.7 ms | shared hit=235 |
| tekst „xylofon” – rola memora_app (RLS) | 44.9 ms | shared hit=4884 read=14430 |
| tekst „rybosom” (częste) – rola właściciela (bez RLS) | 0.7 ms | shared hit=239 |
| tekst „rybosom” (częste) – rola memora_app (RLS) | 243.8 ms ⚠️ | shared hit=349532 read=52189 written=716 |
| hasAll – A: poprzednia postać (skorelowane count(*) = N), do porównania | 862.4 ms ⚠️ | shared hit=1331891 read=23042 |
| hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) – wprowadzona (P1) | 3.2 ms | shared hit=502 |
| hasAll – C: osobny EXISTS na każdy tag | 1.6 ms | shared hit=503 |
