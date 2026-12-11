-- migrate:up

-- ---------------------------------------------------------------------------
-- Pliki w S3/MinIO. Klucz zawsze z prefiksem user_id (izolacja także w magazynie).
-- ---------------------------------------------------------------------------

CREATE TABLE files (
  user_id        uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  storage_key    text        NOT NULL,
  original_name  text        NOT NULL,
  mime           text        NOT NULL,
  size_bytes     bigint      NOT NULL,
  sha256         text,
  status         text        NOT NULL DEFAULT 'pending',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  CONSTRAINT files_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT files_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT files_storage_key_uq UNIQUE (storage_key),
  CONSTRAINT files_storage_key_prefix CHECK (starts_with(storage_key, user_id::text || '/')),
  CONSTRAINT files_original_name_length CHECK (length(original_name) BETWEEN 1 AND 255),
  CONSTRAINT files_mime_format CHECK (mime ~ '^[a-z0-9][a-z0-9!#$&^_.+-]*/[a-z0-9][a-z0-9!#$&^_.+-]*$'),
  CONSTRAINT files_size_nonnegative CHECK (size_bytes >= 0),
  CONSTRAINT files_sha256_format CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT files_status_valid CHECK (status IN ('pending', 'ready', 'failed')),
  CONSTRAINT files_ready_has_sha256 CHECK (status <> 'ready' OR sha256 IS NOT NULL)
);

CREATE INDEX files_sha256_idx ON files (user_id, sha256) WHERE deleted_at IS NULL AND sha256 IS NOT NULL;

CREATE TRIGGER files_immutable_keys
  BEFORE UPDATE OF user_id, id ON files
  FOR EACH ROW EXECUTE FUNCTION trg_immutable_keys();

CREATE TRIGGER files_set_updated_at
  BEFORE UPDATE ON files
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Zasoby biblioteki.
-- ---------------------------------------------------------------------------

CREATE TABLE resources (
  user_id            uuid        NOT NULL,
  id                 uuid        NOT NULL DEFAULT gen_random_uuid(),
  type               text        NOT NULL,
  folder_id          uuid,
  title              text        NOT NULL,
  description        text,
  url                text,
  url_normalized     text,
  -- Host bez "www." (pole filtra "domain"). Wyliczany z url; regex pomija schemat i userinfo,
  -- a dla IPv6 zwraca adres w nawiasach.
  url_host           text GENERATED ALWAYS AS (
    regexp_replace(
      lower(substring(url FROM '^[A-Za-z][A-Za-z0-9+.-]*://(?:[^/?#@]*@)?(\[[^]/?#]+\]|[^/?#:]+)')),
      '^www\.', ''
    )
  ) STORED,
  -- Treść dokumentu (Markdown) albo źródło diagramu (Mermaid). Dla pozostałych typów puste.
  body_md            text        NOT NULL DEFAULT '',
  file_id            uuid,
  metadata           jsonb       NOT NULL DEFAULT '{}'::jsonb,
  processing_status  text        NOT NULL DEFAULT 'none',
  processing_error   text,
  search_text        text        NOT NULL DEFAULT '',
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz,
  CONSTRAINT resources_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT resources_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT resources_folder_fkey FOREIGN KEY (user_id, folder_id) REFERENCES folders (user_id, id),
  CONSTRAINT resources_file_fkey FOREIGN KEY (user_id, file_id) REFERENCES files (user_id, id),
  CONSTRAINT resources_type_valid CHECK (type IN ('document', 'file', 'link', 'video', 'diagram')),
  CONSTRAINT resources_title_length CHECK (length(btrim(title)) BETWEEN 1 AND 500),
  CONSTRAINT resources_description_length CHECK (description IS NULL OR length(description) <= 10000),
  CONSTRAINT resources_url_format CHECK (url IS NULL OR (length(url) <= 2048 AND url ~* '^https?://')),
  CONSTRAINT resources_url_required CHECK (type NOT IN ('link', 'video') OR url IS NOT NULL),
  CONSTRAINT resources_file_required CHECK (type <> 'file' OR file_id IS NOT NULL),
  -- Pusty dokument/diagram jest dozwolony jako szkic (decyzja D-05).
  CONSTRAINT resources_body_length CHECK (length(body_md) <= 2000000),
  CONSTRAINT resources_metadata_type CHECK (jsonb_typeof(metadata) = 'object'),
  CONSTRAINT resources_processing_status_valid CHECK (
    processing_status IN ('none', 'pending', 'processing', 'done', 'failed')
  ),
  CONSTRAINT resources_processing_error_only_failed CHECK (
    processing_error IS NULL OR processing_status = 'failed'
  )
);

CREATE INDEX resources_folder_idx ON resources (user_id, folder_id) WHERE deleted_at IS NULL;
CREATE INDEX resources_type_idx ON resources (user_id, type) WHERE deleted_at IS NULL;
CREATE INDEX resources_url_host_idx ON resources (user_id, url_host) WHERE deleted_at IS NULL AND url_host IS NOT NULL;
CREATE INDEX resources_url_normalized_idx ON resources (user_id, url_normalized) WHERE deleted_at IS NULL AND url_normalized IS NOT NULL;
CREATE INDEX resources_created_idx ON resources (user_id, created_at, id) WHERE deleted_at IS NULL;
CREATE INDEX resources_updated_idx ON resources (user_id, updated_at, id) WHERE deleted_at IS NULL;
CREATE INDEX resources_search_idx ON resources USING gin (user_id, search_text gin_trgm_ops);

-- search_text: tytuł, opis, URL i pierwsze 20 000 znaków treści (limit kosztu indeksu trigramowego).
CREATE FUNCTION trg_resources_search_text() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_text := f_norm(concat_ws(' ',
    NEW.title,
    NEW.description,
    NEW.url,
    left(NEW.body_md, 20000)
  ));
  RETURN NEW;
END
$$;

CREATE TRIGGER resources_search_text
  BEFORE INSERT OR UPDATE OF title, description, url, body_md, search_text ON resources
  FOR EACH ROW EXECUTE FUNCTION trg_resources_search_text();

CREATE TRIGGER resources_immutable_keys
  BEFORE UPDATE OF user_id, id ON resources
  FOR EACH ROW EXECUTE FUNCTION trg_immutable_keys();

CREATE TRIGGER resources_set_updated_at
  BEFORE UPDATE ON resources
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Tekst wyciągnięty z plików (osobno, bo duży).
-- ---------------------------------------------------------------------------

CREATE TABLE resource_extracts (
  user_id       uuid        NOT NULL,
  resource_id   uuid        NOT NULL,
  content       text        NOT NULL,
  search_text   text        NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT resource_extracts_pkey PRIMARY KEY (user_id, resource_id),
  CONSTRAINT resource_extracts_resource_fkey FOREIGN KEY (user_id, resource_id)
    REFERENCES resources (user_id, id) ON DELETE CASCADE,
  CONSTRAINT resource_extracts_content_length CHECK (length(content) <= 20000000)
);

CREATE INDEX resource_extracts_search_idx ON resource_extracts USING gin (user_id, search_text gin_trgm_ops);

-- Indeksujemy pierwsze 100 000 znaków wyciągu (decyzja D-07, do rewizji w fazie 3/7).
CREATE FUNCTION trg_resource_extracts_search_text() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_text := f_norm(left(NEW.content, 100000));
  RETURN NEW;
END
$$;

CREATE TRIGGER resource_extracts_search_text
  BEFORE INSERT OR UPDATE OF content, search_text ON resource_extracts
  FOR EACH ROW EXECUTE FUNCTION trg_resource_extracts_search_text();

CREATE TRIGGER resource_extracts_set_updated_at
  BEFORE UPDATE ON resource_extracts
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Tagi zasobów.
-- ---------------------------------------------------------------------------

CREATE TABLE resource_tags (
  user_id      uuid        NOT NULL,
  resource_id  uuid        NOT NULL,
  tag_id       uuid        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT resource_tags_pkey PRIMARY KEY (user_id, resource_id, tag_id),
  CONSTRAINT resource_tags_resource_fkey FOREIGN KEY (user_id, resource_id)
    REFERENCES resources (user_id, id) ON DELETE CASCADE,
  CONSTRAINT resource_tags_tag_fkey FOREIGN KEY (user_id, tag_id)
    REFERENCES tags (user_id, id) ON DELETE CASCADE
);

CREATE INDEX resource_tags_reverse_idx ON resource_tags (user_id, tag_id, resource_id);

-- migrate:down

DROP TABLE resource_tags;
DROP TABLE resource_extracts;
DROP TABLE resources;
DROP TABLE files;
DROP FUNCTION trg_resource_extracts_search_text();
DROP FUNCTION trg_resources_search_text();
