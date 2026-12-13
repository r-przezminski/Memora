# Wczytanie pliku .env bez interpretacji przez powłokę (wartości jak `Memora <no-reply@…>`):
# tylko linie KLUCZ=wartość, bez eval; zmienne już ustawione w środowisku mają pierwszeństwo.
load_env() {
  local file="$1" key value
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^([A-Z][A-Z0-9_]*)=(.*)$ ]] || continue
    key="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    [[ -n "${!key+x}" ]] || export "$key=$value"
  done <"$file"
}

# DATABASE_URL → zmienne libpq (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE, PGSSLMODE), żeby
# hasło nie trafiło do argumentów procesów. Zwraca listę opcji `-e` dla `docker run`.
pg_env() {
  local url="$1" re='^postgres(ql)?://([^:@/]+)(:([^@]*))?@([^:/?]+)(:([0-9]+))?/([^?]+)(\?(.*))?$'
  [[ "$url" =~ $re ]] || { echo "unsupported DATABASE_URL" >&2; return 1; }
  export PGUSER="${BASH_REMATCH[2]}" PGPASSWORD="${BASH_REMATCH[4]}" PGHOST="${BASH_REMATCH[5]}"
  export PGPORT="${BASH_REMATCH[7]:-5432}" PGDATABASE="${BASH_REMATCH[8]}"
  local query="${BASH_REMATCH[10]}"
  if [[ "$query" =~ (^|&)sslmode=([a-z-]+) ]]; then export PGSSLMODE="${BASH_REMATCH[2]}"; fi
  PG_DOCKER_ENV=(-e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE)
  [[ -n "${PGSSLMODE:-}" ]] && PG_DOCKER_ENV+=(-e PGSSLMODE)
  return 0
}
