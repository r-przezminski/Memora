-- migrate:up

-- Better Auth (D-38) używa NASZEJ tabeli users jako modelu użytkownika (mapowanie pól w
-- apps/api/src/identity/auth.ts). Dochodzą kolumny, których wymaga biblioteka.
ALTER TABLE users
  ADD COLUMN email_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN image text,
  ADD CONSTRAINT users_image_length CHECK (image IS NULL OR length(image) <= 2048);

-- Sesje: PK (user_id, id) zgodnie z niezmiennikiem 1; dodatkowo unikalne id i token, bo biblioteka
-- wyszukuje sesję po tokenie, a aktualizuje i usuwa po samym id.
CREATE TABLE auth_sessions (
  user_id     uuid        NOT NULL,
  id          uuid        NOT NULL,
  token       text        NOT NULL,
  expires_at  timestamptz NOT NULL,
  ip_address  text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_sessions_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT auth_sessions_id_uq UNIQUE (id),
  CONSTRAINT auth_sessions_token_uq UNIQUE (token),
  CONSTRAINT auth_sessions_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT auth_sessions_user_agent_length CHECK (user_agent IS NULL OR length(user_agent) <= 1024)
);

CREATE INDEX auth_sessions_expires_idx ON auth_sessions (expires_at);

-- Konta logowania (hasło albo dostawca zewnętrzny); hash hasła w kolumnie password.
CREATE TABLE auth_accounts (
  user_id                   uuid        NOT NULL,
  id                        uuid        NOT NULL,
  account_id                text        NOT NULL,
  provider_id               text        NOT NULL,
  access_token              text,
  refresh_token             text,
  id_token                  text,
  access_token_expires_at   timestamptz,
  refresh_token_expires_at  timestamptz,
  scope                     text,
  password                  text,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_accounts_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT auth_accounts_id_uq UNIQUE (id),
  CONSTRAINT auth_accounts_provider_uq UNIQUE (provider_id, account_id),
  CONSTRAINT auth_accounts_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Tokeny weryfikacji (reset hasła itp.). Nie należą do użytkownika (identyfikator to np. e-mail
-- przed założeniem sesji), więc PK to samo id – świadomy wyjątek od niezmiennika 1 (D-47).
CREATE TABLE auth_verifications (
  id          uuid        NOT NULL,
  identifier  text        NOT NULL,
  value       text        NOT NULL,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_verifications_pkey PRIMARY KEY (id)
);

CREATE INDEX auth_verifications_identifier_idx ON auth_verifications (identifier);
CREATE INDEX auth_verifications_expires_idx ON auth_verifications (expires_at);

CREATE TRIGGER auth_sessions_set_updated_at
  BEFORE UPDATE ON auth_sessions
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER auth_accounts_set_updated_at
  BEFORE UPDATE ON auth_accounts
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER auth_verifications_set_updated_at
  BEFORE UPDATE ON auth_verifications
  FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- migrate:down

DROP TABLE auth_verifications;
DROP TABLE auth_accounts;
DROP TABLE auth_sessions;
ALTER TABLE users DROP CONSTRAINT users_image_length, DROP COLUMN image, DROP COLUMN email_verified;
