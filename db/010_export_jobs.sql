-- migrate:up

-- Zadania eksportu (D-63). Wynik to plik w S3 (files.storage_key z prefiksem user_id), pobierany
-- wyłącznie przez krótkotrwały presigned URL. Opcjonalny filtr kart (AST) zawęża eksport CSV/TSV/MD.
CREATE TABLE export_jobs (
  user_id      uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  format       text        NOT NULL,
  status       text        NOT NULL DEFAULT 'queued',
  filter       jsonb,
  file_id      uuid,
  report       jsonb,
  error        text,
  finished_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT export_jobs_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT export_jobs_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT export_jobs_file_fkey FOREIGN KEY (user_id, file_id) REFERENCES files (user_id, id),
  CONSTRAINT export_jobs_format_valid CHECK (format IN ('native_json', 'csv', 'tsv', 'markdown', 'anki_text')),
  CONSTRAINT export_jobs_status_valid CHECK (status IN ('queued', 'running', 'done', 'failed')),
  CONSTRAINT export_jobs_filter_type CHECK (filter IS NULL OR jsonb_typeof(filter) = 'object'),
  CONSTRAINT export_jobs_report_type CHECK (report IS NULL OR jsonb_typeof(report) = 'object'),
  CONSTRAINT export_jobs_native_unfiltered CHECK (format <> 'native_json' OR filter IS NULL),
  CONSTRAINT export_jobs_finished_consistent CHECK ((finished_at IS NOT NULL) = (status IN ('done', 'failed'))),
  CONSTRAINT export_jobs_done_has_file CHECK (status <> 'done' OR file_id IS NOT NULL)
);

CREATE INDEX export_jobs_recent_idx ON export_jobs (user_id, created_at DESC);

CREATE TRIGGER export_jobs_immutable_keys
  BEFORE UPDATE OF user_id, id ON export_jobs
  FOR EACH ROW EXECUTE FUNCTION trg_immutable_keys();

CREATE TRIGGER export_jobs_set_updated_at
  BEFORE UPDATE ON export_jobs
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- migrate:down

DROP TABLE export_jobs;
