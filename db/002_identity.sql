-- migrate:up

-- Użytkownicy aplikacji. Tabele biblioteki auth (sesje, konta, tokeny) dojdą osobno w fazie 1.
-- Konto usuwamy twardo (RODO), więc users nie ma deleted_at; dane użytkownika znikają kaskadowo.
CREATE TABLE users (
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  email           text        NOT NULL,
  display_name    text,
  timezone        text        NOT NULL DEFAULT 'UTC',
  day_start_hour  smallint    NOT NULL DEFAULT 4,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_pkey PRIMARY KEY (id),
  CONSTRAINT users_email_format CHECK (
    email = btrim(email) AND length(email) BETWEEN 3 AND 320 AND position('@' IN email) > 1
  ),
  CONSTRAINT users_display_name_length CHECK (display_name IS NULL OR length(display_name) <= 200),
  CONSTRAINT users_day_start_hour_range CHECK (day_start_hour BETWEEN 0 AND 23)
);

CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));

-- Strefa musi być poprawną nazwą IANA. CHECK nie może sięgać do katalogu stref,
-- więc walidujemy triggerem (aplikacja waliduje też wcześniej, z czytelnym komunikatem).
CREATE FUNCTION trg_users_validate_timezone() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
    RAISE EXCEPTION 'invalid IANA time zone: %', NEW.timezone
      USING ERRCODE = 'check_violation', CONSTRAINT = 'users_timezone_valid';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER users_validate_timezone
  BEFORE INSERT OR UPDATE OF timezone ON users
  FOR EACH ROW EXECUTE FUNCTION trg_users_validate_timezone();

CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE FUNCTION trg_users_immutable_id() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'users.id is immutable'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'users_immutable_keys';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER users_immutable_id
  BEFORE UPDATE OF id ON users
  FOR EACH ROW EXECUTE FUNCTION trg_users_immutable_id();

-- Ustawienia nauki. Jeden wiersz na użytkownika, tworzony automatycznie.
CREATE TABLE user_settings (
  user_id            uuid             NOT NULL,
  new_per_day        integer          NOT NULL DEFAULT 20,
  reviews_per_day    integer          NOT NULL DEFAULT 200,
  desired_retention  double precision NOT NULL DEFAULT 0.9,
  fsrs_params        jsonb,
  preferences        jsonb            NOT NULL DEFAULT '{}'::jsonb,
  created_at         timestamptz      NOT NULL DEFAULT now(),
  updated_at         timestamptz      NOT NULL DEFAULT now(),
  CONSTRAINT user_settings_pkey PRIMARY KEY (user_id),
  CONSTRAINT user_settings_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT user_settings_new_per_day_range CHECK (new_per_day BETWEEN 0 AND 9999),
  CONSTRAINT user_settings_reviews_per_day_range CHECK (reviews_per_day BETWEEN 0 AND 99999),
  CONSTRAINT user_settings_retention_range CHECK (desired_retention BETWEEN 0.70 AND 0.99),
  CONSTRAINT user_settings_fsrs_params_type CHECK (
    fsrs_params IS NULL OR jsonb_typeof(fsrs_params) IN ('object', 'array')
  ),
  -- Szczegółową strukturę preferences (preferences.study.*) waliduje aplikacja (zod).
  CONSTRAINT user_settings_preferences_type CHECK (jsonb_typeof(preferences) = 'object')
);

CREATE TRIGGER user_settings_set_updated_at
  BEFORE UPDATE ON user_settings
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE FUNCTION trg_users_create_settings() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO user_settings (user_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NULL;
END
$$;

CREATE TRIGGER users_create_settings
  AFTER INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION trg_users_create_settings();

-- migrate:down

DROP TABLE user_settings;
DROP TABLE users;
DROP FUNCTION trg_users_create_settings();
DROP FUNCTION trg_users_immutable_id();
DROP FUNCTION trg_users_validate_timezone();
