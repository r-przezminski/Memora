# Faza 7f: narzut RLS (plik generowany)

Wygenerowano: 2026-12-13T22:46:55.366Z przez `pnpm test:perf`. Ten sam seed co `phase0-results.md`; analiza w D-96.

- mediana z 5 przebiegów po rozgrzaniu; „z RLS” = instancja Kysely w kontekście użytkownika (rola memora_app, app.user_id, jedno dodatkowe zapytanie przy pobraniu połączenia z puli)

| Scenariusz | Bez RLS | Z RLS | Różnica |
|---|---:|---:|---:|
| getStudyCounts (bez filtra) | 18.8 ms | 18.1 ms | -0.7 ms |
| getStudyBatch 30 kart (bez filtra) | 5.3 ms | 5.0 ms | -0.3 ms |
| getStudyBatch 30 kart, filtr: folder z podfolderami | 16.5 ms | 16.5 ms | -0.0 ms |
| listCards: folder + tagi (hasAny) + tekst, strona 1 (50) | 6.8 ms | 12.1 ms | +5.3 ms |
| listCards: folder + tagi + tekst, strona 2 (kursor) | 6.1 ms | 9.3 ms | +3.2 ms |
| listCards: tagi hasAll (2 tagi) | 2.1 ms | 2.0 ms | -0.2 ms |
| listCards: relacja source (typ diagram) | 2.5 ms | 2.4 ms | -0.1 ms |
| listCards: sam tekst, słowo rzadkie | 2.1 ms | 10.0 ms | +7.9 ms |
| listCards: bez filtra, sort due asc | 1.8 ms | 1.2 ms | -0.5 ms |
| listCards: lapses >= 5, sort lapses desc + due | 1.3 ms | 1.6 ms | +0.3 ms |
| countByFilter: folder + tagi + tekst (cap 1000) | 5.0 ms | 10.2 ms | +5.2 ms |
| countByFilter: wszystkie karty (cap 1000 → 1000+) | 1.5 ms | 1.3 ms | -0.2 ms |
| countByFilter: tagi hasAll | 1.8 ms | 1.6 ms | -0.2 ms |
| listResources: tekst (tytuł/treść/wyciągi) | 7.6 ms | 5.2 ms | -2.4 ms |
| listResources: hasDueCards | 2.5 ms | 2.7 ms | +0.3 ms |
| listResources: diagramy bez fiszek (cards noneMatch) | 2.8 ms | 3.0 ms | +0.2 ms |
| listResources: sort cardCount desc | 66.1 ms | 69.4 ms | +3.3 ms |
