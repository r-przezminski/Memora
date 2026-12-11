-- migrate:up

-- Rozszerzenia: trigramy (wyszukiwanie LIKE '%…%'), unaccent (normalizacja), btree_gin
-- (kolumna user_id w indeksie GIN razem z trigramami).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS btree_gin;

-- unaccent() nie jest IMMUTABLE (zależy od search_path i słownika), więc opakowujemy je
-- z jawnie wskazanym słownikiem. Dzięki temu funkcji można używać w indeksach i kolumnach.
CREATE FUNCTION f_unaccent(input text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN public.unaccent('public.unaccent'::regdictionary, input);

-- Jedyna funkcja normalizacji tekstu do wyszukiwania (niezmiennik 10): bez diakrytyków,
-- małe litery, białe znaki zwinięte do pojedynczej spacji. Tej samej funkcji używa
-- kompilator filtrów dla frazy zapytania.
CREATE FUNCTION f_norm(input text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN btrim(regexp_replace(lower(public.f_unaccent(input)), '\s+', ' ', 'g'));

-- Wspólny trigger: updated_at ustawiane przy każdej faktycznej zmianie wiersza.
CREATE FUNCTION trg_set_updated_at() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW IS DISTINCT FROM OLD THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END
$$;

-- Wspólny trigger: user_id i id są niezmienne (przeniesienie wiersza do innego użytkownika
-- lub podmiana klucza to zawsze błąd).
CREATE FUNCTION trg_immutable_keys() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'user_id and id are immutable on %', TG_TABLE_NAME
      USING ERRCODE = 'check_violation', CONSTRAINT = TG_TABLE_NAME || '_immutable_keys';
  END IF;
  RETURN NEW;
END
$$;

-- migrate:down

DROP FUNCTION trg_immutable_keys();
DROP FUNCTION trg_set_updated_at();
DROP FUNCTION f_norm(text);
DROP FUNCTION f_unaccent(text);
DROP EXTENSION btree_gin;
DROP EXTENSION unaccent;
DROP EXTENSION pg_trgm;
