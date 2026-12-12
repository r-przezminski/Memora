# Dostępność: wyniki akceptacji fazy 4 (2026-12-12)

Generowane przez `pnpm --filter @memora/web e2e` (`e2e/a11y.spec.ts`): Lighthouse 13 (kategoria accessibility, desktop, Google Chrome 158) na zalogowanej sesji i axe-core dla widoków otwieranych interakcją oraz ciemnego motywu. Próg akceptacji: 90.

| Ekran               | Ścieżka                                | Wynik | Niezaliczone audyty |
| ------------------- | -------------------------------------- | ----- | ------------------- |
| Logowanie           | `/auth/login`                          | 100   | –                   |
| Rejestracja         | `/auth/register`                       | 100   | –                   |
| Start               | `/`                                    | 100   | –                   |
| Biblioteka – zasoby | `/library`                             | 100   | –                   |
| Biblioteka – karty  | `/library?tab=cards`                   | 100   | –                   |
| Edycja notatki      | `/library/notes/new`                   | 100   | –                   |
| Edycja dokumentu    | `/library/resources/new?type=document` | 100   | –                   |
| Tagi                | `/library/tags`                        | 100   | –                   |
| Ustawienia          | `/settings`                            | 100   | –                   |

axe-core (filtr zaawansowany, dialog, ciemny motyw: biblioteka, karty, ustawienia, notatka): brak poważnych naruszeń
