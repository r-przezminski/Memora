-- migrate:up

-- ---------------------------------------------------------------------------
-- Zapisane filtry: AST w JSON z wersją; pełną walidację robi parseFilter w aplikacji,
-- baza pilnuje tylko spójności target/wersji z treścią definicji.
-- ---------------------------------------------------------------------------

CREATE TABLE saved_filters (
  user_id     uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  target      text        NOT NULL,
  name        text        NOT NULL,
  version     smallint    NOT NULL DEFAULT 1,
  definition  jsonb       NOT NULL,
  position    integer     NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT saved_filters_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT saved_filters_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT saved_filters_target_valid CHECK (target IN ('resource', 'card')),
  CONSTRAINT saved_filters_name_length CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 200),
  CONSTRAINT saved_filters_version_positive CHECK (version >= 1),
  CONSTRAINT saved_filters_definition_consistent CHECK (
    jsonb_typeof(definition) = 'object'
    AND definition -> 'target' = to_jsonb(target)
    AND definition -> 'v' = to_jsonb(version)
  ),
  CONSTRAINT saved_filters_definition_size CHECK (pg_column_size(definition) <= 100000)
);

CREATE UNIQUE INDEX saved_filters_name_uq
  ON saved_filters (user_id, target, lower(name)) WHERE deleted_at IS NULL;

CREATE TRIGGER saved_filters_immutable_keys
  BEFORE UPDATE OF user_id, id ON saved_filters
  FOR EACH ROW EXECUTE FUNCTION trg_immutable_keys();

CREATE TRIGGER saved_filters_set_updated_at
  BEFORE UPDATE ON saved_filters
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Zadania importu (maszyna stanów; przejścia pilnuje aplikacja w fazie 2).
-- ---------------------------------------------------------------------------

CREATE TABLE import_jobs (
  user_id          uuid        NOT NULL,
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  format           text        NOT NULL,
  status           text        NOT NULL DEFAULT 'uploaded',
  file_id          uuid,
  options          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  report           jsonb,
  error            text,
  idempotency_key  text        NOT NULL,
  finished_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT import_jobs_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT import_jobs_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT import_jobs_file_fkey FOREIGN KEY (user_id, file_id) REFERENCES files (user_id, id),
  CONSTRAINT import_jobs_format_valid CHECK (
    format IN ('csv', 'tsv', 'anki_text', 'markdown', 'native_json')
  ),
  CONSTRAINT import_jobs_status_valid CHECK (status IN (
    'uploaded', 'parsing', 'preview_ready', 'confirmed', 'importing', 'done', 'failed', 'cancelled'
  )),
  CONSTRAINT import_jobs_options_type CHECK (jsonb_typeof(options) = 'object'),
  CONSTRAINT import_jobs_report_type CHECK (report IS NULL OR jsonb_typeof(report) = 'object'),
  CONSTRAINT import_jobs_idempotency_key_length CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  CONSTRAINT import_jobs_finished_consistent CHECK (
    (finished_at IS NOT NULL) = (status IN ('done', 'failed', 'cancelled'))
  )
);

CREATE UNIQUE INDEX import_jobs_idempotency_uq ON import_jobs (user_id, idempotency_key);
CREATE INDEX import_jobs_active_idx ON import_jobs (user_id, created_at DESC)
  WHERE status NOT IN ('done', 'failed', 'cancelled');

CREATE TRIGGER import_jobs_immutable_keys
  BEFORE UPDATE OF user_id, id ON import_jobs
  FOR EACH ROW EXECUTE FUNCTION trg_immutable_keys();

CREATE TRIGGER import_jobs_set_updated_at
  BEFORE UPDATE ON import_jobs
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- migrate:down

DROP TABLE import_jobs;
DROP TABLE saved_filters;
