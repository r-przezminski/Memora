-- Zadania w toku w chwili kopii (D-94, D-100): ich zadania w Redisie nie istnieją, więc kończymy
-- je błędem (użytkownik widzi przyczynę i może powtórzyć import, eksport albo przetwarzanie).
-- Wykonywane przez restore.sh po odtworzeniu; drill.sh wykonuje je osobno, po porównaniu treści.
-- Ostatnia linia wyniku: liczba oznaczonych wierszy (eksporty, importy, zasoby).
WITH e AS (
  UPDATE export_jobs SET status = 'failed', error = 'interrupted by a restore from backup',
         finished_at = now()
   WHERE status IN ('queued', 'running') RETURNING 1
), i AS (
  UPDATE import_jobs SET status = 'failed', error = 'interrupted by a restore from backup',
         finished_at = now()
   WHERE status IN ('parsing', 'confirmed', 'importing') RETURNING 1
), r AS (
  UPDATE resources SET processing_status = 'failed',
         processing_error = 'interrupted by a restore from backup'
   WHERE processing_status IN ('pending', 'processing') RETURNING 1
)
SELECT (SELECT count(*) FROM e) || ' ' || (SELECT count(*) FROM i) || ' ' || (SELECT count(*) FROM r);
