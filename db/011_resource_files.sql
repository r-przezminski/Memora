-- migrate:up

-- Faza 3a (D-71): plik należy do najwyżej jednego zasobu, także usuniętego (zasób można
-- przywrócić). Duplikaty treści wykrywa istniejący indeks files_sha256_idx (migracja 004).
CREATE UNIQUE INDEX resources_file_uq ON resources (user_id, file_id) WHERE file_id IS NOT NULL;

-- migrate:down

DROP INDEX resources_file_uq;
