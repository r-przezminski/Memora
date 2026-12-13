# Faza 7f: narzut RLS (plik generowany)

Wygenerowano: 2026-12-13T21:17:03.589Z przez `pnpm test:perf`. Ten sam seed co `phase0-results.md`; analiza w D-96.

- mediana z 5 przebiegów po rozgrzaniu; „z RLS” = instancja Kysely w kontekście użytkownika (rola memora_app, app.user_id, jedno dodatkowe zapytanie przy pobraniu połączenia z puli)

| Scenariusz | Bez RLS | Z RLS | Różnica |
|---|---:|---:|---:|
| getStudyCounts (bez filtra) | 20.0 ms | 21.1 ms | +1.0 ms |
| getStudyBatch 30 kart (bez filtra) | 21.9 ms | 17.1 ms | -4.8 ms |
| getStudyBatch 30 kart, filtr: folder z podfolderami | 16.4 ms | 16.4 ms | -0.0 ms |
| listCards: folder + tagi (hasAny) + tekst, strona 1 (50) | 11.1 ms | 11.2 ms | +0.1 ms |
| listCards: folder + tagi + tekst, strona 2 (kursor) | 8.8 ms | 8.9 ms | +0.1 ms |
| listCards: tagi hasAll (2 tagi) | 1.9 ms | 1.9 ms | +0.0 ms |
| listCards: relacja source (typ diagram) | 2.9 ms | 3.3 ms | +0.4 ms |
| listCards: sam tekst, słowo rzadkie | 10.4 ms | 10.1 ms | -0.3 ms |
| listCards: bez filtra, sort due asc | 1.1 ms | 1.5 ms | +0.3 ms |
| listCards: lapses >= 5, sort lapses desc + due | 44.7 ms | 47.0 ms | +2.4 ms |
| countByFilter: folder + tagi + tekst (cap 1000) | 11.2 ms | 11.0 ms | -0.3 ms |
| countByFilter: wszystkie karty (cap 1000 → 1000+) | 0.9 ms | 0.9 ms | +0.0 ms |
| countByFilter: tagi hasAll | 1.4 ms | 2.1 ms | +0.6 ms |
| listResources: tekst (tytuł/treść/wyciągi) | 5.9 ms | 5.8 ms | -0.1 ms |
| listResources: hasDueCards | 2.3 ms | 2.8 ms | +0.5 ms |
| listResources: diagramy bez fiszek (cards noneMatch) | 3.5 ms | 3.3 ms | -0.2 ms |
| listResources: sort cardCount desc | 84.7 ms | 72.4 ms | -12.3 ms |
