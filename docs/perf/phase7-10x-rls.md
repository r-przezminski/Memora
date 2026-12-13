# Faza 7f: narzut RLS (plik generowany)

Wygenerowano: 2026-12-13T22:49:57.256Z przez `pnpm test:perf`. Ten sam seed co `phase0-results.md`; analiza w D-96.

- mediana z 5 przebiegów po rozgrzaniu; „z RLS” = instancja Kysely w kontekście użytkownika (rola memora_app, app.user_id, jedno dodatkowe zapytanie przy pobraniu połączenia z puli)

| Scenariusz | Bez RLS | Z RLS | Różnica |
|---|---:|---:|---:|
| getStudyCounts (bez filtra) | 84.8 ms | 87.5 ms | +2.7 ms |
| getStudyBatch 30 kart (bez filtra) | 7.7 ms | 8.0 ms | +0.3 ms |
| getStudyBatch 30 kart, filtr: folder z podfolderami | 28.6 ms | 28.3 ms | -0.4 ms |
| listCards: folder + tagi (hasAny) + tekst, strona 1 (50) | 24.6 ms | 134.4 ms | +109.8 ms |
| listCards: folder + tagi + tekst, strona 2 (kursor) | 23.8 ms | 132.7 ms | +108.9 ms |
| listCards: tagi hasAll (2 tagi) | 4.9 ms | 4.7 ms | -0.2 ms |
| listCards: relacja source (typ diagram) | 2.9 ms | 3.5 ms | +0.6 ms |
| listCards: sam tekst, słowo rzadkie | 1.5 ms | 46.8 ms | +45.3 ms |
| listCards: bez filtra, sort due asc | 1.2 ms | 1.4 ms | +0.3 ms |
| listCards: lapses >= 5, sort lapses desc + due | 1.5 ms | 1.6 ms | +0.1 ms |
| countByFilter: folder + tagi + tekst (cap 1000) | 23.1 ms | 137.8 ms | +114.6 ms |
| countByFilter: wszystkie karty (cap 1000 → 1000+) | 1.8 ms | 1.7 ms | -0.0 ms |
| countByFilter: tagi hasAll | 4.1 ms | 4.0 ms | -0.1 ms |
| listResources: tekst (tytuł/treść/wyciągi) | 36.1 ms | 32.3 ms | -3.7 ms |
| listResources: hasDueCards | 2.1 ms | 2.7 ms | +0.6 ms |
| listResources: diagramy bez fiszek (cards noneMatch) | 7.6 ms | 8.2 ms | +0.6 ms |
| listResources: sort cardCount desc | 1079.0 ms | 1247.5 ms | +168.4 ms |
