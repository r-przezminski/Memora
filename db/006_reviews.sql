-- migrate:up

-- ---------------------------------------------------------------------------
-- Log odpowiedzi: tylko dopisujemy (niezmiennik 4). Cofnięcie = wpis w review_voids.
-- id nadaje klient (UUIDv7) i służy do idempotencji, dlatego bez wartości domyślnej.
-- ---------------------------------------------------------------------------

CREATE TABLE review_logs (
  user_id                uuid             NOT NULL,
  id                     uuid             NOT NULL,
  card_id                uuid             NOT NULL,
  rating                 smallint         NOT NULL,
  reviewed_at            timestamptz      NOT NULL,
  received_at            timestamptz      NOT NULL DEFAULT now(),
  duration_ms            integer,
  mode                   text             NOT NULL,
  affects_schedule       boolean          NOT NULL,
  -- Pełna migawka stanu karty "przed" (do cofania i optymalizatora FSRS).
  state_before           text             NOT NULL,
  due_before             timestamptz      NOT NULL,
  stability_before       double precision NOT NULL,
  difficulty_before      double precision NOT NULL,
  scheduled_days_before  integer          NOT NULL,
  learning_steps_before  integer          NOT NULL,
  reps_before            integer          NOT NULL,
  lapses_before          integer          NOT NULL,
  last_review_before     timestamptz,
  -- Rodzeństwo odłożone przez tę odpowiedź i ustawiony termin (do cofnięcia odłożenia).
  buried_siblings        uuid[]           NOT NULL DEFAULT '{}',
  buried_until_set       timestamptz,
  CONSTRAINT review_logs_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT review_logs_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT review_logs_card_fkey FOREIGN KEY (user_id, card_id)
    REFERENCES cards (user_id, id) ON DELETE CASCADE,
  CONSTRAINT review_logs_rating_range CHECK (rating BETWEEN 1 AND 4),
  CONSTRAINT review_logs_duration_range CHECK (duration_ms IS NULL OR duration_ms BETWEEN 0 AND 86400000),
  CONSTRAINT review_logs_mode_valid CHECK (mode IN ('scheduled', 'cram')),
  CONSTRAINT review_logs_cram_no_schedule CHECK (mode = 'scheduled' OR NOT affects_schedule),
  CONSTRAINT review_logs_state_before_valid CHECK (
    state_before IN ('new', 'learning', 'review', 'relearning')
  ),
  CONSTRAINT review_logs_bury_consistent CHECK (
    (cardinality(buried_siblings) = 0) = (buried_until_set IS NULL)
  )
);

CREATE INDEX review_logs_card_latest_idx
  ON review_logs (user_id, card_id, reviewed_at DESC, id DESC)
  WHERE affects_schedule;
-- Liczniki "zrobione dziś" (okno dnia logicznego).
CREATE INDEX review_logs_day_idx
  ON review_logs (user_id, reviewed_at) INCLUDE (state_before, id)
  WHERE affects_schedule;

CREATE FUNCTION trg_review_logs_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'review_logs is append-only; void a log via review_voids instead'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'review_logs_append_only';
END
$$;

CREATE TRIGGER review_logs_append_only
  BEFORE UPDATE ON review_logs
  FOR EACH ROW EXECUTE FUNCTION trg_review_logs_append_only();

-- Unieważnienia cofniętych odpowiedzi. Każdy licznik, statystyka i optymalizator
-- musi pomijać logi obecne w tej tabeli.
CREATE TABLE review_voids (
  user_id    uuid        NOT NULL,
  log_id     uuid        NOT NULL,
  voided_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT review_voids_pkey PRIMARY KEY (user_id, log_id),
  CONSTRAINT review_voids_log_fkey FOREIGN KEY (user_id, log_id)
    REFERENCES review_logs (user_id, id) ON DELETE CASCADE
);

-- migrate:down

DROP TABLE review_voids;
DROP TABLE review_logs;
DROP FUNCTION trg_review_logs_append_only();
