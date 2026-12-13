# Dostępność: wyniki akceptacji fazy 6 (2026-12-13)

Generowane przez `pnpm --filter @memora/web e2e` (`e2e/a11y.spec.ts`): Lighthouse 13 (kategoria accessibility, desktop, Google Chrome) na zalogowanej sesji i axe-core dla widoków otwieranych interakcją (filtr zaawansowany, dialog, sesja nauki z panelem źródła) oraz ciemnego motywu, w tym lista i edytor diagramów z wyrenderowanym diagramem Mermaid. Build produkcyjny. Próg akceptacji: 90.

| Ekran               | Ścieżka                                          | Wynik | Niezaliczone audyty |
| ------------------- | ------------------------------------------------ | ----- | ------------------- |
| Logowanie           | `/auth/login`                                    | 100   | –                   |
| Rejestracja         | `/auth/register`                                 | 100   | –                   |
| Start               | `/`                                              | 100   | –                   |
| Biblioteka – zasoby | `/library`                                       | 100   | –                   |
| Biblioteka – karty  | `/library?tab=cards`                             | 100   | –                   |
| Edycja notatki      | `/library/notes/new`                             | 100   | –                   |
| Edycja dokumentu    | `/library/resources/new?type=document`           | 100   | –                   |
| Tagi                | `/library/tags`                                  | 100   | –                   |
| Ustawienia          | `/settings`                                      | 100   | –                   |
| Nauka               | `/study`                                         | 100   | –                   |
| Diagramy            | `/diagrams`                                      | 100   | –                   |
| Edytor diagramu     | `/diagrams/01a2701c-eb3e-759f-948f-8f0154a50b50` | 100   | –                   |
| Sesja nauki         | `/study/session?source=all`                      | 100   | –                   |

axe-core (filtr zaawansowany, dialog, sesja nauki z panelem źródła, ciemny motyw: biblioteka, karty, ustawienia, notatka, nauka, sesja, diagramy, edytor diagramu): brak poważnych naruszeń
