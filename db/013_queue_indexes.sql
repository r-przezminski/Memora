-- migrate:up

-- Indeksy z pomiarów na ok. 1 mln kart użytkownika (D-97, docs/perf/phase7.md).

-- Kolejka nauki: osobno karty w nauce i do powtórki. Wspólny indeks (state <> 'new') zmuszał
-- zapytanie o karty w nauce do odrzucenia ok. 95 tys. wierszy powtórek (paczka 103 ms), a indeks
-- terminów (cards_due_idx) – zapytanie o powtórki do odrzucenia ok. 280 tys. kart nowych (73 ms).
CREATE INDEX cards_learning_due_idx ON cards (user_id, due, id)
  WHERE deleted_at IS NULL AND suspended_at IS NULL AND state IN ('learning', 'relearning');
CREATE INDEX cards_review_due_idx ON cards (user_id, due, id)
  WHERE deleted_at IS NULL AND suspended_at IS NULL AND state = 'review';

-- Widok „trudne karty” (sort po pomyłkach): bez indeksu sortowanie ok. 270 tys. wierszy na dysku.
CREATE INDEX cards_lapses_idx ON cards (user_id, lapses DESC, due, id) WHERE deleted_at IS NULL;

-- migrate:down

DROP INDEX cards_lapses_idx;
DROP INDEX cards_review_due_idx;
DROP INDEX cards_learning_due_idx;
