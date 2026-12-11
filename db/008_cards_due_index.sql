-- migrate:up

-- P2 (docs/perf/phase0.md): listy kart sortowane po terminie bez zawężającego filtra.
-- cards_review_queue_idx jest częściowy (bez nowych i zawieszonych), więc bez tego indeksu
-- Postgres sortował wszystkie karty użytkownika (32–55 ms przy 100 tys.; z indeksem 0,1 ms).
-- id na końcu: tiebreak paginacji keyset korzysta z tego samego indeksu.
-- Uwaga produkcyjna: na dużej tabeli tworzyć CONCURRENTLY (osobna migracja z transaction:false).
CREATE INDEX cards_due_idx ON cards (user_id, due, id) WHERE deleted_at IS NULL;

-- migrate:down

DROP INDEX cards_due_idx;
