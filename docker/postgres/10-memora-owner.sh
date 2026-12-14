#!/bin/bash
# Inicjalizacja bazy produkcyjnej (D-99): właściciel tabel bez superużytkownika (D-96: RLS nie
# może opierać się na roli, która omija wszystko). CREATEROLE jest potrzebne migracji 012
# (rola memora_app); rozszerzenia pg_trgm, unaccent i btree_gin są „trusted” i może je utworzyć
# właściciel bazy. Uruchamiane raz, przy pustym wolumenie danych.
set -euo pipefail
: "${MEMORA_DB_USER:?}" "${MEMORA_DB_PASSWORD:?}" "${MEMORA_DB_NAME:?}"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v owner="$MEMORA_DB_USER" -v password="$MEMORA_DB_PASSWORD" -v db="$MEMORA_DB_NAME" <<'SQL'
CREATE ROLE :"owner" LOGIN NOSUPERUSER NOCREATEDB CREATEROLE NOBYPASSRLS PASSWORD :'password';
CREATE DATABASE :"db" OWNER :"owner";
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
SQL
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$MEMORA_DB_NAME" \
  -v owner="$MEMORA_DB_USER" <<'SQL'
ALTER SCHEMA public OWNER TO :"owner";
SQL
