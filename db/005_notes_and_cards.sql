-- migrate:up

-- ---------------------------------------------------------------------------
-- Notatki: treść fiszek, folder i tagi (niezmiennik 8: organizacja żyje na notatce),
-- powiązanie ze źródłem (zasób + kotwica).
-- ---------------------------------------------------------------------------

CREATE TABLE notes (
  user_id             uuid        NOT NULL,
  id                  uuid        NOT NULL DEFAULT gen_random_uuid(),
  folder_id           uuid,
  template            text        NOT NULL,
  fields              jsonb       NOT NULL,
  source_resource_id  uuid,
  source_anchor       jsonb,
  -- Kiedy w sesji nauki pokazać link do źródła (domyślnie dopiero po odsłonięciu odpowiedzi).
  source_reveal       text        NOT NULL DEFAULT 'after_answer',
  external_id         text,
  dedupe_key          text,
  search_text         text        NOT NULL DEFAULT '',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  CONSTRAINT notes_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT notes_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT notes_folder_fkey FOREIGN KEY (user_id, folder_id) REFERENCES folders (user_id, id),
  -- Twarde usunięcie zasobu zeruje tylko source_resource_id (user_id zostaje); od PG 15.
  CONSTRAINT notes_source_resource_fkey FOREIGN KEY (user_id, source_resource_id)
    REFERENCES resources (user_id, id) ON DELETE SET NULL (source_resource_id),
  CONSTRAINT notes_template_valid CHECK (template IN ('basic', 'basic_reverse', 'cloze')),
  CONSTRAINT notes_fields_type CHECK (jsonb_typeof(fields) = 'object'),
  CONSTRAINT notes_fields_size CHECK (pg_column_size(fields) <= 1000000),
  CONSTRAINT notes_source_anchor_requires_source CHECK (
    source_anchor IS NULL OR (source_resource_id IS NOT NULL AND jsonb_typeof(source_anchor) = 'object')
  ),
  CONSTRAINT notes_source_reveal_valid CHECK (source_reveal IN ('after_answer', 'always')),
  CONSTRAINT notes_external_id_length CHECK (external_id IS NULL OR length(external_id) BETWEEN 1 AND 255),
  CONSTRAINT notes_dedupe_key_length CHECK (dedupe_key IS NULL OR length(dedupe_key) BETWEEN 1 AND 255)
);

-- Idempotentny import: external_id unikalny także wśród usuniętych notatek.
CREATE UNIQUE INDEX notes_external_id_uq ON notes (user_id, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX notes_dedupe_key_idx ON notes (user_id, dedupe_key) WHERE deleted_at IS NULL AND dedupe_key IS NOT NULL;
CREATE INDEX notes_folder_idx ON notes (user_id, folder_id) WHERE deleted_at IS NULL;
CREATE INDEX notes_source_resource_idx ON notes (user_id, source_resource_id) WHERE source_resource_id IS NOT NULL;
CREATE INDEX notes_search_idx ON notes USING gin (user_id, search_text gin_trgm_ops);

-- BEFORE: wyczyszczenie kotwicy, gdy źródło zostało odpięte od istniejącej notatki
-- (także przez ON DELETE SET NULL), oraz search_text z wartości pól (bez znaczników cloze).
-- Kotwica bez źródła podana wprost nadal jest odrzucana przez CHECK.
CREATE FUNCTION trg_notes_before_write() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.source_resource_id IS NULL AND OLD.source_resource_id IS NOT NULL THEN
    NEW.source_anchor := NULL;
  END IF;

  IF TG_OP = 'INSERT' OR NEW.fields IS DISTINCT FROM OLD.fields
     OR NEW.search_text IS DISTINCT FROM OLD.search_text THEN
    NEW.search_text := f_norm(coalesce((
      SELECT string_agg(
        regexp_replace(regexp_replace(e.value, '\{\{c[0-9]+::', '', 'g'), '\}\}', '', 'g'),
        ' ' ORDER BY e.key
      )
      FROM jsonb_each_text(NEW.fields) AS e
    ), ''));
  END IF;

  RETURN NEW;
END
$$;

CREATE TRIGGER notes_before_write
  BEFORE INSERT OR UPDATE ON notes
  FOR EACH ROW EXECUTE FUNCTION trg_notes_before_write();

CREATE TRIGGER notes_immutable_keys
  BEFORE UPDATE OF user_id, id ON notes
  FOR EACH ROW EXECUTE FUNCTION trg_immutable_keys();

CREATE TRIGGER notes_set_updated_at
  BEFORE UPDATE ON notes
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TABLE note_tags (
  user_id     uuid        NOT NULL,
  note_id     uuid        NOT NULL,
  tag_id      uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT note_tags_pkey PRIMARY KEY (user_id, note_id, tag_id),
  CONSTRAINT note_tags_note_fkey FOREIGN KEY (user_id, note_id)
    REFERENCES notes (user_id, id) ON DELETE CASCADE,
  CONSTRAINT note_tags_tag_fkey FOREIGN KEY (user_id, tag_id)
    REFERENCES tags (user_id, id) ON DELETE CASCADE
);

CREATE INDEX note_tags_reverse_idx ON note_tags (user_id, tag_id, note_id);

-- Soft delete tagu usuwa jego powiązania w tej samej transakcji.
CREATE FUNCTION trg_tags_soft_delete_links() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM note_tags WHERE user_id = NEW.user_id AND tag_id = NEW.id;
  DELETE FROM resource_tags WHERE user_id = NEW.user_id AND tag_id = NEW.id;
  RETURN NULL;
END
$$;

CREATE TRIGGER tags_soft_delete_links
  AFTER UPDATE OF deleted_at ON tags
  FOR EACH ROW
  WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION trg_tags_soft_delete_links();

-- ---------------------------------------------------------------------------
-- Karty: generowane z notatki przez aplikację; stan FSRS w tej samej tabeli.
-- ---------------------------------------------------------------------------

CREATE TABLE cards (
  user_id         uuid             NOT NULL,
  id              uuid             NOT NULL DEFAULT gen_random_uuid(),
  note_id         uuid             NOT NULL,
  ord             smallint         NOT NULL,
  state           text             NOT NULL DEFAULT 'new',
  due             timestamptz      NOT NULL DEFAULT now(),
  stability       double precision NOT NULL DEFAULT 0,
  difficulty      double precision NOT NULL DEFAULT 0,
  scheduled_days  integer          NOT NULL DEFAULT 0,
  learning_steps  integer          NOT NULL DEFAULT 0,
  reps            integer          NOT NULL DEFAULT 0,
  lapses          integer          NOT NULL DEFAULT 0,
  last_review_at  timestamptz,
  suspended_at    timestamptz,
  buried_until    timestamptz,
  created_at      timestamptz      NOT NULL DEFAULT now(),
  updated_at      timestamptz      NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  CONSTRAINT cards_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT cards_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT cards_note_fkey FOREIGN KEY (user_id, note_id) REFERENCES notes (user_id, id) ON DELETE CASCADE,
  -- Unikalne także wśród usuniętych: ponowne pojawienie się luki przywraca kartę ze stanem.
  CONSTRAINT cards_note_ord_uq UNIQUE (user_id, note_id, ord),
  CONSTRAINT cards_ord_range CHECK (ord BETWEEN 0 AND 999),
  CONSTRAINT cards_state_valid CHECK (state IN ('new', 'learning', 'review', 'relearning')),
  CONSTRAINT cards_stability_nonnegative CHECK (stability >= 0),
  CONSTRAINT cards_difficulty_range CHECK (difficulty BETWEEN 0 AND 10),
  CONSTRAINT cards_counters_nonnegative CHECK (
    scheduled_days >= 0 AND learning_steps >= 0 AND reps >= 0 AND lapses >= 0
  ),
  CONSTRAINT cards_new_has_no_history CHECK (state <> 'new' OR last_review_at IS NULL)
);

-- Kolejka powtórek (nauka + powtórki).
CREATE INDEX cards_review_queue_idx ON cards (user_id, due)
  WHERE deleted_at IS NULL AND suspended_at IS NULL AND state <> 'new';
-- Nowe karty w kolejności dodania (UUIDv7 notatki ≈ czas), potem ord.
CREATE INDEX cards_new_queue_idx ON cards (user_id, note_id, ord)
  WHERE state = 'new' AND deleted_at IS NULL AND suspended_at IS NULL;
CREATE INDEX cards_created_idx ON cards (user_id, created_at, id) WHERE deleted_at IS NULL;

CREATE TRIGGER cards_immutable_keys
  BEFORE UPDATE OF user_id, id ON cards
  FOR EACH ROW EXECUTE FUNCTION trg_immutable_keys();

CREATE TRIGGER cards_set_updated_at
  BEFORE UPDATE ON cards
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- Soft delete notatki przechodzi na karty; przywrócenie tylko kart usuniętych tą samą operacją.
CREATE FUNCTION trg_notes_soft_delete_cascade() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    UPDATE cards SET deleted_at = NEW.deleted_at
    WHERE user_id = NEW.user_id AND note_id = NEW.id AND deleted_at IS NULL;
  ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    UPDATE cards SET deleted_at = NULL
    WHERE user_id = NEW.user_id AND note_id = NEW.id AND deleted_at = OLD.deleted_at;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER notes_soft_delete_cascade
  AFTER UPDATE OF deleted_at ON notes
  FOR EACH ROW
  WHEN (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
  EXECUTE FUNCTION trg_notes_soft_delete_cascade();

-- migrate:down

DROP TRIGGER tags_soft_delete_links ON tags;
DROP TABLE cards;
DROP TABLE note_tags;
DROP TABLE notes;
DROP FUNCTION trg_notes_soft_delete_cascade();
DROP FUNCTION trg_tags_soft_delete_links();
DROP FUNCTION trg_notes_before_write();
