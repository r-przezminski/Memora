# Dostępność: wyniki akceptacji fazy 5 (2026-12-13)

Generowane przez `pnpm --filter @memora/web e2e` (`e2e/a11y.spec.ts`): Lighthouse 13 (kategoria accessibility, desktop, Google Chrome) na zalogowanej sesji i axe-core dla widoków otwieranych interakcją (filtr zaawansowany, dialog, sesja nauki po odsłonięciu odpowiedzi z otwartym panelem źródła) oraz ciemnego motywu. Interfejs na Spartan UI (D-83). Próg akceptacji: 90.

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
| Nauka               | `/study`                               | 100   | –                   |
| Sesja nauki         | `/study/session?source=all`            | 100   | –                   |

axe-core (filtr zaawansowany, dialog, sesja nauki z panelem źródła, ciemny motyw: biblioteka, karty, ustawienia, notatka, nauka, sesja): brak poważnych naruszeń
Poprawione po pierwszym pomiarze: skróty klawiszowe (`kbd`) na przyciskach sesji miały kontrast 2,05:1 (szary tekst na tle przycisku); teraz mają kolor etykiety przycisku i ramkę (Sesja nauki: 96 → 100).
