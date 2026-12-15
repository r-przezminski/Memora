#!/usr/bin/env bash
# Próba odtworzenia (D-94): kopia środowiska z ENV_FILE (domyślnie ./.env) → odtworzenie do
# świeżej bazy i bucketu obok → porównanie treści → API na odtworzonych danych → sprzątanie.
#   scripts/backup/drill.sh
# Źródło tylko czytane. Porównanie zakłada brak zapisów w trakcie próby (środowisko bez ruchu).
# Wymaga zbudowanego API (apps/api/dist) i konta SMOKE_EMAIL/SMOKE_PASSWORD w źródle.
set -euo pipefail
umask 077
export LC_NUMERIC=C
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=env.sh
. "$here/env.sh"
load_env "${ENV_FILE:-.env}"
: "${DATABASE_URL:?}" "${SMOKE_EMAIL:?}" "${SMOKE_PASSWORD:?}"
S3_BUCKET="${S3_BUCKET:-memora-files}"
S3_ENDPOINT="${S3_ENDPOINT:-http://localhost:9000}"
PG_IMAGE="${PG_IMAGE:-postgres:17}"
MC_IMAGE="${MC_IMAGE:-chainguard/minio-client:latest}"
DRILL_PORT="${DRILL_PORT:-3199}"
WEB_ORIGIN="${WEB_URL:-http://localhost:4200}"
[[ -f apps/api/dist/main.js ]] || { echo "build the API first (pnpm --filter @memora/api build)" >&2; exit 1; }

stamp="$(date -u +%Y%m%d%H%M%S)"
drill_db="memora_drill_$stamp"
drill_bucket="memora-drill-$stamp"
src_url="$DATABASE_URL"
dst_url="$(echo "$src_url" | sed -E "s#/[^/?]+(\?|$)#/$drill_db\1#")"
backups="$(mktemp -d)"
passphrase="$(openssl rand -hex 24)"
api_pid=""
mc_host() { local u="$1"; echo "${u%%://*}://$S3_ACCESS_KEY:$S3_SECRET_KEY@${u#*://}"; }
psql_at() { pg_env "$1"; docker run --rm -i --network host "${PG_DOCKER_ENV[@]}" "$PG_IMAGE" psql -v ON_ERROR_STOP=1 -Atq "${@:2}"; }
mc_() { MC_HOST_s3="$(mc_host "$S3_ENDPOINT")" docker run --rm --network host -e HOME=/tmp -e MC_HOST_s3 "$MC_IMAGE" "$@"; }

cleanup() {
  [[ -n "$api_pid" ]] && kill "$api_pid" 2>/dev/null || true
  psql_at "$src_url" -c "DROP DATABASE IF EXISTS $drill_db WITH (FORCE)" >/dev/null 2>&1 || true
  mc_ rb --force "s3/$drill_bucket" >/dev/null 2>&1 || true
  rm -rf "$backups"
}
trap cleanup EXIT
t() { date +%s.%N; }
since() { printf '%.1f' "$(echo "$(t) - $1" | bc)"; }

echo "== kopia"
t0=$(t)
dir="$(BACKUP_DIR="$backups" BACKUP_PASSPHRASE="$passphrase" "$here/backup.sh" | tail -1)"
backup_s=$(since "$t0")
echo "kopia: ${backup_s} s, $(du -sh "$dir" | cut -f1), obiekty: $(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).objects)' "$dir/manifest.json")"

echo "== odtworzenie do $drill_db / $drill_bucket"
psql_at "$src_url" -c "CREATE DATABASE $drill_db" >/dev/null
t0=$(t)
DATABASE_URL="$dst_url" S3_BUCKET="$drill_bucket" BACKUP_PASSPHRASE="$passphrase" \
  RESTORE_SKIP_INTERRUPTED=1 "$here/restore.sh" "$dir"
restore_s=$(since "$t0")

echo "== porównanie treści"
# Skrót md5 wszystkich wierszy każdej tabeli (kolejność po tekście wiersza): identyczny = te same dane.
digest_sql="SELECT string_agg(format('%s %s', t.relname, (xpath('/row/d/text()', query_to_xml(
  format('SELECT md5(coalesce(string_agg(x::text, E''\\n'' ORDER BY x::text), '''')) AS d FROM %I x', t.relname),
  false, true, '')))[1]::text), E'\n' ORDER BY t.relname) FROM pg_stat_user_tables t WHERE t.schemaname = 'public'"
src_digest="$(psql_at "$src_url" -c "$digest_sql")"
dst_digest="$(psql_at "$dst_url" -c "$digest_sql")"
if [[ "$src_digest" != "$dst_digest" ]]; then
  diff <(echo "$src_digest") <(echo "$dst_digest") >&2 || true
  echo "database content differs" >&2
  exit 1
fi
echo "baza: $(echo "$dst_digest" | wc -l) tabel identycznych (md5 wszystkich wierszy)"
list() { mc_ ls --recursive --json "s3/$1" | node -e '
  const lines = require("fs").readFileSync(0, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
  console.log(lines.map((o) => `${o.key} ${o.size} ${o.etag}`).sort().join("\n"));'; }
src_list="$(list "$S3_BUCKET")"
dst_list="$(list "$drill_bucket")"
[[ "$src_list" == "$dst_list" ]] || { diff <(echo "$src_list") <(echo "$dst_list") >&2; echo "objects differ" >&2; exit 1; }
echo "pliki: $(echo "$src_list" | grep -c . || true) obiektów identycznych (klucz, rozmiar, ETag)"

# Krok odtworzenia pominięty wyżej: oznacza dokładnie to, co w źródle było w toku.
expected=$(psql_at "$src_url" -c "SELECT (SELECT count(*) FROM export_jobs WHERE status IN ('queued', 'running'))
  || ' ' || (SELECT count(*) FROM import_jobs WHERE status IN ('parsing', 'confirmed', 'importing'))
  || ' ' || (SELECT count(*) FROM resources WHERE processing_status IN ('pending', 'processing'))")
marked=$(psql_at "$dst_url" <"$here/mark-interrupted.sql" | tail -1)
echo "przerwane zadania (eksporty importy zasoby): oznaczone $marked, w źródle w toku $expected"
[[ "$marked" == "$expected" ]] || { echo "interrupted jobs mismatch" >&2; exit 1; }

echo "== API na odtworzonych danych"
t0=$(t)
DATABASE_URL="$dst_url" S3_BUCKET="$drill_bucket" PORT="$DRILL_PORT" RUN_WORKERS=false \
  LOG_LEVEL=warn RATE_LIMIT_PREFIX="drill$stamp" node apps/api/dist/main.js >"$backups/api.log" 2>&1 &
api_pid=$!
for _ in $(seq 1 60); do
  curl -sf "http://localhost:$DRILL_PORT/api/health" >/dev/null && break
  sleep 0.5
done
curl -sf "http://localhost:$DRILL_PORT/api/health" >/dev/null || { cat "$backups/api.log" >&2; exit 1; }
start_s=$(since "$t0")
jar="$backups/cookies"
body="$(node -e 'console.log(JSON.stringify({ email: process.argv[1], password: process.argv[2] }))' "$SMOKE_EMAIL" "$SMOKE_PASSWORD")"
code=$(curl -s -o /dev/null -w '%{http_code}' -c "$jar" -H 'content-type: application/json' \
  -H "origin: $WEB_ORIGIN" --data-binary @- "http://localhost:$DRILL_PORT/api/auth/sign-in/email" <<<"$body")
[[ "$code" == 200 ]] || { echo "sign-in on the restored data: HTTP $code" >&2; exit 1; }
cards_api=$(curl -sf -b "$jar" -H 'content-type: application/json' -H "origin: $WEB_ORIGIN" \
  -d '{"limit":1,"withCount":true}' "http://localhost:$DRILL_PORT/api/v1/cards/query" |
  node -e 'console.log(JSON.parse(require("fs").readFileSync(0, "utf8")).count.count)')
cards_db=$(psql_at "$src_url" -c "SELECT count(*) FROM cards c JOIN users u ON u.id = c.user_id WHERE u.email = '$SMOKE_EMAIL' AND c.deleted_at IS NULL")
echo "API: start ${start_s} s, logowanie konta smoke 200, karty przez API: $cards_api (w źródle: $cards_db)"
[[ "$cards_api" == "$cards_db" ]] || { echo "card count differs" >&2; exit 1; }

echo "== wynik: kopia ${backup_s} s, odtworzenie ${restore_s} s, start API ${start_s} s; sprzątanie"
