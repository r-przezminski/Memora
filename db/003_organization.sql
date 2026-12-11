-- migrate:up

-- ---------------------------------------------------------------------------
-- Foldery (drzewo) + tabela domknięcia utrzymywana triggerami.
-- ---------------------------------------------------------------------------

CREATE TABLE folders (
  user_id     uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  parent_id   uuid,
  name        text        NOT NULL,
  position    integer     NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT folders_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT folders_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT folders_parent_fkey FOREIGN KEY (user_id, parent_id) REFERENCES folders (user_id, id),
  CONSTRAINT folders_name_length CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 200),
  CONSTRAINT folders_not_own_parent CHECK (parent_id IS DISTINCT FROM id)
);

-- Unikalna nazwa w obrębie rodzica (NULL = korzeń, NULLS NOT DISTINCT od PG 15).
CREATE UNIQUE INDEX folders_sibling_name_uq
  ON folders (user_id, parent_id, lower(name)) NULLS NOT DISTINCT
  WHERE deleted_at IS NULL;

CREATE INDEX folders_parent_idx ON folders (user_id, parent_id, position) WHERE deleted_at IS NULL;

-- Domknięcie obejmuje też foldery usunięte miękko: struktura drzewa się nie zmienia,
-- a zapytania same filtrują po folders.deleted_at, gdy trzeba.
CREATE TABLE folder_closure (
  user_id        uuid    NOT NULL,
  ancestor_id    uuid    NOT NULL,
  descendant_id  uuid    NOT NULL,
  depth          integer NOT NULL,
  CONSTRAINT folder_closure_pkey PRIMARY KEY (user_id, ancestor_id, descendant_id),
  CONSTRAINT folder_closure_ancestor_fkey FOREIGN KEY (user_id, ancestor_id)
    REFERENCES folders (user_id, id) ON DELETE CASCADE,
  CONSTRAINT folder_closure_descendant_fkey FOREIGN KEY (user_id, descendant_id)
    REFERENCES folders (user_id, id) ON DELETE CASCADE,
  CONSTRAINT folder_closure_depth_valid CHECK (
    depth >= 0 AND ((depth = 0) = (ancestor_id = descendant_id))
  )
);

CREATE INDEX folder_closure_descendant_idx ON folder_closure (user_id, descendant_id, ancestor_id);

-- Zmiany struktury drzewa jednego użytkownika serializujemy blokadą doradczą, żeby dwa
-- równoległe przeniesienia nie utworzyły cyklu ani niespójnego domknięcia.
CREATE FUNCTION f_lock_folder_tree(p_user_id uuid) RETURNS void
  LANGUAGE sql VOLATILE
  RETURN pg_advisory_xact_lock(hashtextextended('memora.folder_tree:' || p_user_id::text, 0));

-- BEFORE INSERT/UPDATE: blokada, kontrola cyklu i żywego rodzica.
CREATE FUNCTION trg_folders_before_write() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
    PERFORM f_lock_folder_tree(NEW.user_id);

    IF TG_OP = 'UPDATE' AND NEW.parent_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM folder_closure
      WHERE user_id = NEW.user_id AND ancestor_id = NEW.id AND descendant_id = NEW.parent_id
    ) THEN
      RAISE EXCEPTION 'cannot move folder % into its own descendant %', NEW.id, NEW.parent_id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'folders_no_cycle';
    END IF;
  END IF;

  -- Żywy folder musi mieć żywego rodzica. Sprawdzamy tylko przy bezpośredniej operacji
  -- (pg_trigger_depth() = 1); kaskadowe przywracanie poddrzewa przetwarza wiersze
  -- w nieokreślonej kolejności i jest poprawne z konstrukcji.
  IF pg_trigger_depth() = 1
     AND NEW.deleted_at IS NULL
     AND NEW.parent_id IS NOT NULL
     AND (TG_OP = 'INSERT'
          OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
          OR OLD.deleted_at IS NOT NULL)
     AND EXISTS (
       SELECT 1 FROM folders
       WHERE user_id = NEW.user_id AND id = NEW.parent_id AND deleted_at IS NOT NULL
     ) THEN
    -- Brak rodzica (np. cudzy folder) zgłasza klucz obcy folders_parent_fkey, nie ten trigger.
    RAISE EXCEPTION 'parent folder % is deleted', NEW.parent_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'folders_parent_alive';
  END IF;

  RETURN NEW;
END
$$;

CREATE TRIGGER folders_before_write
  BEFORE INSERT OR UPDATE ON folders
  FOR EACH ROW EXECUTE FUNCTION trg_folders_before_write();

-- AFTER INSERT: wiersz własny (depth 0) + wszyscy przodkowie rodzica.
CREATE FUNCTION trg_folders_closure_insert() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO folder_closure (user_id, ancestor_id, descendant_id, depth)
  SELECT NEW.user_id, NEW.id, NEW.id, 0
  UNION ALL
  SELECT c.user_id, c.ancestor_id, NEW.id, c.depth + 1
  FROM folder_closure c
  WHERE c.user_id = NEW.user_id AND c.descendant_id = NEW.parent_id;
  RETURN NULL;
END
$$;

CREATE TRIGGER folders_closure_insert
  AFTER INSERT ON folders
  FOR EACH ROW EXECUTE FUNCTION trg_folders_closure_insert();

-- AFTER UPDATE OF parent_id: przeniesienie całego poddrzewa.
CREATE FUNCTION trg_folders_closure_move() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  -- 1. Odetnij poddrzewo od dotychczasowych przodków (zostają relacje wewnątrz poddrzewa).
  DELETE FROM folder_closure c
  USING folder_closure sub
  WHERE sub.user_id = NEW.user_id
    AND sub.ancestor_id = NEW.id
    AND c.user_id = NEW.user_id
    AND c.descendant_id = sub.descendant_id
    AND NOT EXISTS (
      SELECT 1 FROM folder_closure inner_sub
      WHERE inner_sub.user_id = NEW.user_id
        AND inner_sub.ancestor_id = NEW.id
        AND inner_sub.descendant_id = c.ancestor_id
    );

  -- 2. Podepnij poddrzewo pod nowego rodzica i wszystkich jego przodków.
  IF NEW.parent_id IS NOT NULL THEN
    INSERT INTO folder_closure (user_id, ancestor_id, descendant_id, depth)
    SELECT NEW.user_id, sup.ancestor_id, sub.descendant_id, sup.depth + sub.depth + 1
    FROM folder_closure sup
    JOIN folder_closure sub ON sub.user_id = NEW.user_id AND sub.ancestor_id = NEW.id
    WHERE sup.user_id = NEW.user_id AND sup.descendant_id = NEW.parent_id;
  END IF;

  RETURN NULL;
END
$$;

CREATE TRIGGER folders_closure_move
  AFTER UPDATE OF parent_id ON folders
  FOR EACH ROW
  WHEN (NEW.parent_id IS DISTINCT FROM OLD.parent_id)
  EXECUTE FUNCTION trg_folders_closure_move();

-- AFTER UPDATE OF deleted_at: kaskadowy soft delete poddrzewa i przywracanie tylko tych
-- folderów, które usunęła ta sama operacja (identyczny deleted_at).
CREATE FUNCTION trg_folders_soft_delete_cascade() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NULL; -- wiersze potomne zmienione przez tę kaskadę nie kaskadują ponownie
  END IF;

  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    UPDATE folders f
    SET deleted_at = NEW.deleted_at
    FROM folder_closure c
    WHERE c.user_id = NEW.user_id
      AND c.ancestor_id = NEW.id
      AND c.depth > 0
      AND f.user_id = NEW.user_id
      AND f.id = c.descendant_id
      AND f.deleted_at IS NULL;
  ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    UPDATE folders f
    SET deleted_at = NULL
    FROM folder_closure c
    WHERE c.user_id = NEW.user_id
      AND c.ancestor_id = NEW.id
      AND c.depth > 0
      AND f.user_id = NEW.user_id
      AND f.id = c.descendant_id
      AND f.deleted_at = OLD.deleted_at;
  END IF;

  RETURN NULL;
END
$$;

CREATE TRIGGER folders_soft_delete_cascade
  AFTER UPDATE OF deleted_at ON folders
  FOR EACH ROW
  WHEN (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
  EXECUTE FUNCTION trg_folders_soft_delete_cascade();

CREATE TRIGGER folders_immutable_keys
  BEFORE UPDATE OF user_id, id ON folders
  FOR EACH ROW EXECUTE FUNCTION trg_immutable_keys();

CREATE TRIGGER folders_set_updated_at
  BEFORE UPDATE ON folders
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Tagi. Usunięcie powiązań przy soft delete tagu: trigger w 005 (po utworzeniu tabel łączących).
-- ---------------------------------------------------------------------------

CREATE TABLE tags (
  user_id     uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  color       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT tags_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT tags_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT tags_name_length CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 100),
  CONSTRAINT tags_color_format CHECK (color IS NULL OR color ~ '^#[0-9a-fA-F]{6}$')
);

CREATE UNIQUE INDEX tags_name_lower_uq ON tags (user_id, lower(name)) WHERE deleted_at IS NULL;

CREATE TRIGGER tags_immutable_keys
  BEFORE UPDATE OF user_id, id ON tags
  FOR EACH ROW EXECUTE FUNCTION trg_immutable_keys();

CREATE TRIGGER tags_set_updated_at
  BEFORE UPDATE ON tags
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- migrate:down

DROP TABLE tags;
DROP TABLE folder_closure;
DROP TABLE folders;
DROP FUNCTION trg_folders_soft_delete_cascade();
DROP FUNCTION trg_folders_closure_move();
DROP FUNCTION trg_folders_closure_insert();
DROP FUNCTION trg_folders_before_write();
DROP FUNCTION f_lock_folder_tree(uuid);
