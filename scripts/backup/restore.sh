#!/usr/bin/env bash
# Odtworzenie kopii Memora (D-94) do PUSTEJ bazy i PUSTEGO bucketu.
#   scripts/backup/restore.sh <katalog kopii>
# Zmienne docelowe: DATABASE_URL, S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKET
# (ze środowiska albo ENV_FILE), BACKUP_PASSPHRASE dla kopii szyfrowanych.
#
# Kroki: sumy kontrolne → odszyfrowanie → pg_restore (--exit-on-error, jedna transakcja) →
# pliki do bucketu → zgodność liczby wierszy i wersji migracji z kopią → zadania przerwane
# przez odtworzenie (kolejki w Redisie nie są kopiowane) oznaczone jako nieudane.
# Odmawia pracy na bazie z tabelami albo niepustym buckecie: odtworzenie nigdy nie nadpisuje danych.
set -euo pipefail
umask 077
export LC_NUMERIC=C
# shellcheck source=env.sh
. "$(dirname "$0")/env.sh"
load_env "${ENV_FILE:-.env}"

src="${1:?usage: restore.sh <backup dir>}"
: "${DATABASE_URL:?}" "${S3_ACCESS_KEY:?}" "${S3_SECRET_KEY:?}"
S3_ENDPOINT="${S3_ENDPOINT:-http://localhost:9000}"
S3_BUCKET="${S3_BUCKET:-memora-files}"
PG_IMAGE="${PG_IMAGE:-postgres:17}"
MC_IMAGE="${MC_IMAGE:-chainguard/minio-client:latest}"
mc_host() { local u="$1"; echo "${u%%://*}://$S3_ACCESS_KEY:$S3_SECRET_KEY@${u#*://}"; }
pg_env "$DATABASE_URL"
psql_() { docker run --rm -i --network host "${PG_DOCKER_ENV[@]}" "$PG_IMAGE" psql -v ON_ERROR_STOP=1 -Atq "$@"; }
mc_() {
  MC_HOST_dst="$(mc_host "$S3_ENDPOINT")" docker run --rm --network host \
    --user "$(id -u):$(id -g)" -e HOME=/tmp -e MC_HOST_dst "$@"
}
started=$(date +%s)

[[ -f "$src/manifest.json" && -f "$src/SHA256SUMS" ]] || { echo "not a complete backup: $src" >&2; exit 1; }
(cd "$src" && sha256sum --quiet --check SHA256SUMS)

# Cel musi być pusty.
tables=$(psql_ -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")
[[ "$tables" == 0 ]] || { echo "target database is not empty ($tables tables)" >&2; exit 1; }
if [[ -n "$(mc_ "$MC_IMAGE" ls --recursive "dst/$S3_BUCKET" 2>/dev/null | head -1)" ]]; then
  echo "target bucket $S3_BUCKET is not empty" >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
for f in db.dump files.tar; do
  if [[ -f "$src/$f.gpg" ]]; then
    : "${BACKUP_PASSPHRASE:?encrypted backup: set BACKUP_PASSPHRASE}"
    gpg --batch --quiet --decrypt --pinentry-mode loopback --passphrase-fd 3 \
      --output "$work/$f" "$src/$f.gpg" 3<<<"$BACKUP_PASSPHRASE"
  else
    cp "$src/$f" "$work/$f"
  fi
done

# Baza: jedna transakcja, przerwanie przy pierwszym błędzie.
docker run --rm -i --network host "${PG_DOCKER_ENV[@]}" "$PG_IMAGE" \
  pg_restore --no-owner --no-privileges --exit-on-error --single-transaction \
  --dbname="$PGDATABASE" <"$work/db.dump"

# Pliki.
tar -C "$work" -xf "$work/files.tar"
mc_ -v "$work/files:/in:ro" "$MC_IMAGE" mb --ignore-existing "dst/$S3_BUCKET" >/dev/null
mc_ -v "$work/files:/in:ro" "$MC_IMAGE" mirror --quiet /in "dst/$S3_BUCKET" >/dev/null
objects=$(find "$work/files" -type f | wc -l)

# Zgodność z kopią: migracje i liczba wierszy każdej tabeli.
stats=$(psql_ -c "
  SELECT json_build_object(
    'migrations', (SELECT json_agg(version ORDER BY version) FROM schema_migrations),
    'tables', (SELECT json_object_agg(t.relname, (xpath('/row/n/text()',
        query_to_xml(format('SELECT count(*) AS n FROM %I', t.relname), false, true, '')))[1]::text::bigint)
       FROM pg_stat_user_tables t WHERE t.schemaname = 'public'))")
node -e '
  const [a, b] = [JSON.parse(process.argv[1]), JSON.parse(process.argv[2])];
  const norm = (s) => ({ migrations: s.migrations, tables: Object.fromEntries(Object.entries(s.tables).sort()) });
  if (JSON.stringify(norm(a)) !== JSON.stringify(norm(b))) { console.error("row counts differ from the backup"); process.exit(1); }
' "$(cat "$src/db-stats.json")" "$stats"
expected=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).objects)' "$src/manifest.json")
[[ "$objects" == "$expected" ]] || { echo "object count $objects != $expected" >&2; exit 1; }

# Zadania w toku w chwili kopii: ich zadania w Redisie nie istnieją, więc kończymy je błędem
# (użytkownik widzi przyczynę i może powtórzyć import albo eksport).
psql_ <<'SQL'
UPDATE export_jobs SET status = 'failed', error = 'interrupted by a restore from backup',
       finished_at = now() WHERE status IN ('queued', 'running');
UPDATE import_jobs SET status = 'failed', error = 'interrupted by a restore from backup',
       finished_at = now() WHERE status IN ('parsing', 'confirmed', 'importing');
UPDATE resources SET processing_status = 'failed',
       processing_error = 'interrupted by a restore from backup'
 WHERE processing_status IN ('pending', 'processing');
SQL

echo "restored $(basename "$src"): $objects objects, $(($(date +%s) - started)) s"
