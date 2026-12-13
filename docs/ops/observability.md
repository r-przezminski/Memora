# Obserwowalność (D-95)

## Logi

JSON (pino) na standardowym wyjściu. Każde żądanie API ma `requestId` (nagłówek `x-request-id`), a po uwierzytelnieniu także `userId`. Trasy `/api/auth/*` mają własny wpis `auth request` z metodą, **szablonem** trasy (np. `/api/auth/reset-password/{token}`), statusem i czasem: bez query i bez tokenów. Redakcja: `authorization`, `cookie`, `set-cookie`. Adresów e-mail i treści użytkownika nie logujemy.

Retencja logów należy do platformy (7i): zalecane 30 dni, jak kopie i usunięte dane (D-92, D-94). Logi zawierają `userId` (pseudonim) i adresy IP w wpisach Better Auth.

## Metryki

Prometheus na osobnym porcie każdego procesu: `METRICS_PORT` (brak = wyłączone), `METRICS_HOST` (domyślnie `127.0.0.1`). Ścieżka `GET /metrics`; nigdy pod publicznym `/api`.

| Metryka                                                              | Proces      | Etykiety                                                           |
| -------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------ |
| `memora_http_requests_total`, `memora_http_request_duration_seconds` | API         | `method`, `route` (szablon albo `unmatched`), `status`             |
| `memora_filter_query_duration_seconds`                               | API         | `target` (card, resource), `kind` (list, count)                    |
| `memora_rate_limited_total`                                          | API         | `bucket` (auth, account, api, answers)                             |
| `memora_dependency_up`                                               | API         | `dependency` (database, redis), sprawdzane przy odczycie           |
| `memora_jobs_total`, `memora_job_duration_seconds`                   | worker      | `queue`, `result` (completed, failed, delayed)                     |
| `memora_queue_jobs`                                                  | worker      | `queue`, `state`                                                   |
| `memora_retention_last_success_timestamp_seconds`                    | worker      | znacznik w Redisie (przeżywa restart)                              |
| `memora_retention_deleted_total`                                     | worker      | `kind`                                                             |
| `memora_backup_last_success_timestamp_seconds`                       | `backup.sh` | plik `BACKUP_METRICS_FILE` dla textfile collectora `node_exporter` |
| `memora_process_*`, `memora_nodejs_*`                                | oba         | domyślne metryki procesu Node                                      |

## Alerty

`ops/prometheus/alerts.yml`: API lub worker niedostępny, zależność niedostępna, ponad 2% błędów 5xx, p95 odpowiedzi > 1 s, p95 filtrów > 0,5 s, zaległość kolejki > 100, nieudane zadania, retencja albo kopia starsza niż 26 h, wiele odrzuconych logowań, opóźnienie pętli zdarzeń. Test `apps/api/test/unit/alerts.spec.ts` pilnuje, żeby reguły używały tylko metryk wystawianych przez kod. Konfiguracja Prometheusa i Alertmanagera (odbiorcy) przy wdrożeniu (7i).
