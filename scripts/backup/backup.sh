#!/usr/bin/env bash
# Kopia zapasowa Memora (D-94): baza PostgreSQL (pg_dump, format custom) i bucket S3 (mc mirror).
#
# Zmienne (ze środowiska albo z ENV_FILE, domyślnie ./.env): DATABASE_URL, S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKET (jak w aplikacji),
#   BACKUP_DIR (domyślnie ./backups), BACKUP_KEEP_DAYS (30, zgodnie z retencją usuniętych danych,
#   D-92), BACKUP_PASSPHRASE (szyfrowanie gpg AES-256; w produkcji wymagane: kopie zawierają dane
#   osobowe), BACKUP_METRICS_FILE (plik .prom dla node_exportera), PG_IMAGE (postgres:17), MC_IMAGE (chainguard/minio-client:latest).
# Narzędzia uruchamiane z obrazów Docker (ta sama wersja pg_dump co serwer), sieć hosta.
#
# Kolejność: najpierw baza, potem pliki. Pliki są wtedy nadzbiorem tego, na co wskazuje baza
# (nadmiarowe obiekty usunie retencja z D-92). Katalog kopii powstaje jako *.partial i dopiero
# na końcu dostaje nazwę docelową, więc niedokończona kopia nigdy nie wygląda na gotową.
set -euo pipefail
umask 077
export LC_NUMERIC=C
# shellcheck source=env.sh
. "$(dirname "$0")/env.sh"
load_env "${ENV_FILE:-.env}"

: "${DATABASE_URL:?}" "${S3_ACCESS_KEY:?}" "${S3_SECRET_KEY:?}"
S3_ENDPOINT="${S3_ENDPOINT:-http://localhost:9000}"
S3_BUCKET="${S3_BUCKET:-memora-files}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"
PG_IMAGE="${PG_IMAGE:-postgres:17}"
MC_IMAGE="${MC_IMAGE:-chainguard/minio-client:latest}"
if [[ "${NODE_ENV:-}" == production && -z "${BACKUP_PASSPHRASE:-}" ]]; then
  echo "BACKUP_PASSPHRASE is required in production (backups contain personal data)" >&2
  exit 1
fi

# Sekrety wyłącznie w zmiennych środowiskowych (nie w argumentach procesów, widocznych w `ps`):
# libpq dostaje zmienne PG* (pg_env), mc adres z danymi logowania w MC_HOST_<alias>.
mc_host() { local u="$1"; echo "${u%%://*}://$S3_ACCESS_KEY:$S3_SECRET_KEY@${u#*://}"; }

pg_env "$DATABASE_URL"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"
final="$(cd "$BACKUP_DIR" && pwd)/memora-$stamp"
work="$final.partial"
mkdir -m 700 "$work"
trap 'rm -rf "$work"' ERR
started=$(date +%s)

# 1. Baza: pg_dump w formacie custom (kompresja, równoległe i wybiórcze odtwarzanie). Z uprawnieniami:
#    rola memora_app i polityki RLS (D-96) muszą wrócić razem z danymi; rolę tworzy migracja 012.
docker run --rm --network host "${PG_DOCKER_ENV[@]}" "$PG_IMAGE" \
  pg_dump --format=custom --no-owner >"$work/db.dump"

# Metryki do weryfikacji po odtworzeniu: wersje migracji i liczba wierszy każdej tabeli.
docker run --rm --network host "${PG_DOCKER_ENV[@]}" "$PG_IMAGE" psql -Atqc "
  SELECT json_build_object(
    'migrations', (SELECT json_agg(version ORDER BY version) FROM schema_migrations),
    'tables', (SELECT json_object_agg(t.relname, (xpath('/row/n/text()',
        query_to_xml(format('SELECT count(*) AS n FROM %I', t.relname), false, true, '')))[1]::text::bigint)
       FROM pg_stat_user_tables t WHERE t.schemaname = 'public'))" >"$work/db-stats.json"

# 2. Pliki: lustro bucketu (prywatne obiekty, bez metadanych dostępu).
mkdir -m 700 "$work/files"
MC_HOST_src="$(mc_host "$S3_ENDPOINT")" docker run --rm --network host \
  --user "$(id -u):$(id -g)" -e HOME=/tmp -e MC_HOST_src \
  -v "$work/files:/out" "$MC_IMAGE" mirror --quiet "src/$S3_BUCKET" /out >/dev/null
objects=$(find "$work/files" -type f | wc -l)
tar -C "$work" -cf "$work/files.tar" files
rm -rf "$work/files"

# 3. Szyfrowanie (opcjonalne lokalnie, wymagane w produkcji): gpg symetryczny AES-256 z MDC.
if [[ -n "${BACKUP_PASSPHRASE:-}" ]]; then
  for f in db.dump files.tar; do
    gpg --batch --yes --quiet --symmetric --cipher-algo AES256 --pinentry-mode loopback \
      --passphrase-fd 3 --output "$work/$f.gpg" "$work/$f" 3<<<"$BACKUP_PASSPHRASE"
    rm -f "$work/$f"
  done
fi

# 4. Manifest i sumy kontrolne, potem atomowa zmiana nazwy.
(cd "$work" && sha256sum -- *.dump* *.tar* db-stats.json >SHA256SUMS)
cat >"$work/manifest.json" <<JSON
{
  "format": 1,
  "createdAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "bucket": "$S3_BUCKET",
  "objects": $objects,
  "encrypted": $([[ -n "${BACKUP_PASSPHRASE:-}" ]] && echo true || echo false),
  "seconds": $(($(date +%s) - started))
}
JSON
mv "$work" "$final"
trap - ERR
echo "$final"

# Metryka dla textfile collectora node_exportera (D-95): alert przy braku świeżej kopii.
if [[ -n "${BACKUP_METRICS_FILE:-}" ]]; then
  {
    echo '# HELP memora_backup_last_success_timestamp_seconds Unix time of the last finished backup'
    echo '# TYPE memora_backup_last_success_timestamp_seconds gauge'
    echo "memora_backup_last_success_timestamp_seconds $(date +%s)"
  } >"$BACKUP_METRICS_FILE.tmp"
  chmod 644 "$BACKUP_METRICS_FILE.tmp"
  mv "$BACKUP_METRICS_FILE.tmp" "$BACKUP_METRICS_FILE"
fi

# 5. Retencja kopii: starsze niż BACKUP_KEEP_DAYS dni (także porzucone *.partial).
find "$(dirname "$final")" -maxdepth 1 -type d -name 'memora-*' -mtime "+$BACKUP_KEEP_DAYS" \
  -exec rm -rf {} + 2>/dev/null || true
