-- migrate:up

-- Row Level Security jako druga linia obrony (D-96). Kod i tak filtruje po user_id; polityki
-- sprawiają, że zapytanie bez tego warunku (błąd w kodzie) nie zobaczy ani nie zmieni cudzych
-- wierszy. API pracuje w roli memora_app (bez BYPASSRLS, nie jest właścicielem tabel), którą
-- przyjmuje na każdym połączeniu razem z app.user_id; zadania systemowe (Better Auth, retencja,
-- usuwanie konta) pracują w roli właściciela, który RLS omija.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'memora_app') THEN
    CREATE ROLE memora_app NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
-- Właściciel tabel (rola migracji i API) musi móc przyjąć rolę aplikacji (SET ROLE).
GRANT memora_app TO CURRENT_USER;

-- Bieżący użytkownik z ustawienia transakcji/sesji; brak albo pusty = NULL (żadnych wierszy).
CREATE FUNCTION app_user_id() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

GRANT USAGE ON SCHEMA public TO memora_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO memora_app;
-- Tokeny weryfikacji nie mają user_id (identyfikator = e-mail): wyłącznie Better Auth (rola właściciela).
REVOKE ALL ON auth_verifications FROM memora_app;
DO $$
BEGIN
  IF to_regclass('public.schema_migrations') IS NOT NULL THEN
    REVOKE ALL ON schema_migrations FROM memora_app;
  END IF;
END
$$;
-- Nowe tabele dostają uprawnienia same; RLS i politykę każdej nowej tabeli z user_id wymusza test.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO memora_app;

DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
      JOIN information_schema.tables x ON x.table_schema = c.table_schema AND x.table_name = c.table_name
     WHERE c.table_schema = 'public' AND c.column_name = 'user_id' AND x.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY user_isolation ON %I USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id())',
      t);
  END LOOP;
END
$$;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_isolation ON users USING (id = app_user_id()) WITH CHECK (id = app_user_id());

-- migrate:down

DO $$
DECLARE
  t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_policies WHERE schemaname = 'public' AND policyname = 'user_isolation'
  LOOP
    EXECUTE format('DROP POLICY user_isolation ON %I', t);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t);
  END LOOP;
END
$$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM memora_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM memora_app;
REVOKE USAGE ON SCHEMA public FROM memora_app;
DROP FUNCTION app_user_id();
-- Rola jest obiektem klastra (mogą jej używać inne bazy, np. testowe klony): zostaje.
