# Kopie zapasowe i odtwarzanie (D-94)

## Co obejmuje kopia

| Składnik   | Kopia                                                        | Uwagi                                                                                                                                    |
| ---------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL | `pg_dump --format=custom` (cała baza, z `schema_migrations`) | spójna migawka jednej transakcji                                                                                                         |
| S3 / MinIO | lustro bucketu (`mc mirror`)                                 | robione **po** bazie, więc obejmuje wszystkie pliki, na które baza wskazuje                                                              |
| Redis      | **brak**                                                     | kolejki, limity i harmonogram odtwarzają się same; przerwane importy, eksporty i przetwarzanie zasobów odtworzenie oznacza jako nieudane |
| Mailpit    | brak                                                         | tylko środowisko deweloperskie                                                                                                           |

Każda kopia to katalog `memora-<czas UTC>` z plikami `db.dump(.gpg)`, `files.tar(.gpg)`, `db-stats.json` (liczba wierszy tabel i wersje migracji, bez treści), `manifest.json` i `SHA256SUMS`. Katalog powstaje jako `*.partial` i dostaje nazwę docelową dopiero po zakończeniu.

## Polecenia

```bash
corepack pnpm backup                              # kopia środowiska z .env do ./backups
corepack pnpm backup:restore backups/memora-…     # odtworzenie do PUSTEJ bazy i PUSTEGO bucketu
corepack pnpm backup:drill                        # próba: kopia → odtworzenie obok → porównanie → API → sprzątanie
```

Zmienne: te same co aplikacji (`DATABASE_URL`, `S3_*`) oraz `BACKUP_DIR` (domyślnie `./backups`), `BACKUP_KEEP_DAYS` (30), `BACKUP_PASSPHRASE`, `ENV_FILE` (domyślnie `./.env`). Narzędzia (`pg_dump` w wersji serwera i `mc`) działają z obrazów Docker; na hoście potrzebne są `docker`, `gpg`, `node`, `bc`.

## Zasady

- **Szyfrowanie:** kopie zawierają dane osobowe. Przy `BACKUP_PASSPHRASE` pliki są szyfrowane `gpg` (AES-256, z kontrolą integralności MDC). W produkcji (`NODE_ENV=production`) brak frazy kończy kopię błędem. Frazę trzymamy poza serwerem z kopiami.
- **Sekrety poza argumentami procesów:** hasło bazy trafia do `pg_dump` przez zmienne libpq (`PGPASSWORD` …), dane S3 przez `MC_HOST_*`. Nie ma ich w `ps`.
- **Retencja:** kopie starsze niż `BACKUP_KEEP_DAYS` (30 dni, jak retencja usuniętych danych z D-92) są usuwane przy każdej kopii. Usunięte konto znika więc ze wszystkich kopii najpóźniej po 30 dniach.
- **Harmonogram:** kopia raz na dobę, **nie** w trakcie retencji (03:30 UTC, D-92), np. o 02:00 UTC. RPO = 24 h.
- **Kopia poza serwerem:** katalog kopii synchronizować do innej lokalizacji (inny dostawca albo region). Do ustalenia przy wdrożeniu (7i).

## Odtworzenie

1. Zatrzymać API i worker (albo skierować je na nową bazę i bucket).
2. Utworzyć pustą bazę (`CREATE DATABASE …`, rola z prawem tworzenia rozszerzeń `pg_trgm`) i pusty bucket. Na nowym klastrze najpierw rola RLS (D-96): `CREATE ROLE memora_app NOLOGIN NOBYPASSRLS; GRANT memora_app TO <właściciel>;` (kopia zawiera uprawnienia, nie role).
3. `corepack pnpm backup:restore <katalog>` z `DATABASE_URL` i `S3_BUCKET` celu (`BACKUP_PASSPHRASE` dla kopii szyfrowanych). Skrypt:
   - sprawdza sumy SHA-256 (uszkodzona kopia → przerwanie);
   - odmawia pracy na niepustej bazie albo niepustym buckecie (nigdy nie nadpisuje danych);
   - odtwarza bazę w jednej transakcji, przerywając przy pierwszym błędzie;
   - sprawdza liczbę wierszy każdej tabeli, wersje migracji i liczbę obiektów względem kopii;
   - kończy błędem zadania importu, eksportu i przetwarzania zasobów przerwane przez odtworzenie.
4. **Ponowne usunięcie kont** usuniętych po czasie kopii (RODO): identyfikatory z logów (`Account deleted`, D-91) usunąć poleceniem `DELETE FROM users WHERE id = …`. Pliki takich kont usunie retencja (obiekty kont, których nie ma, po 24 h, D-92).
5. Uruchomić API i worker; `GET /api/health` = 200.

## Próba odtworzenia

`corepack pnpm backup:drill` (środowisko bez ruchu, konto `SMOKE_EMAIL` w źródle):

- robi zaszyfrowaną kopię (losowa fraza) i odtwarza ją do świeżej bazy i bucketu obok źródła;
- porównuje skrót md5 wszystkich wierszy każdej tabeli oraz klucz, rozmiar i ETag każdego obiektu;
- uruchamia API na odtworzonych danych, loguje konto smoke i porównuje liczbę jego kart ze źródłem;
- usuwa bazę, bucket i kopię próby.

Wynik na środowisku deweloperskim (2026-12-13): kopia 0,9 s (136 kB, 11 obiektów), odtworzenie 1,8 s, start API 1,1 s; 21 tabel i 11 obiektów identycznych; logowanie 200, 9 kart jak w źródle. Przypadki odmowy (sprawdzone ręcznie): zła fraza → błąd odszyfrowania, uszkodzony plik → niezgodna suma, niepusta baza → odmowa przed jakąkolwiek zmianą.

Próbę powtarzać po każdej zmianie schematu i co najmniej raz na kwartał na kopii produkcyjnej (w środowisku odizolowanym).
