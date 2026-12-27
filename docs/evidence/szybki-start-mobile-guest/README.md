# Szybki start mobile / Gość — raport QA (Etap I)

Gałąź: `codex/mobile-quick-start-guest`. Bazowy commit Codex: `cd1ec232`. Main w chwili testu: `674d370e`.
Zakres: `maintenance-site/szybki-start/` i jego bramki. Inne moduły, silniki gier i infrastruktura nie były zmieniane.
Testy: Playwright 1.66, Chromium oraz WebKit 27.2. Strona była serwowana lokalnie z produkcyjnymi nagłówkami (CSP z Cloudflare). Przyciski prowadziły do prawdziwych, produkcyjnych modułów. Odpowiedzi serwerów nie były mockowane.

## 1. Wynik w skrócie

| Obszar | Wynik |
|---|---|
| Przyciski Szybkiego startu (27 celów × 8 ekranów × 2 silniki) | Wszystkie przyciski otwierają właściwy moduł z poprawną treścią. Jedyny wyjątek to część wejść do stołów online (`graj.gracz.pl`): przy niektórych otwarciach backend zwraca 403. To błąd produkcyjnego backendu, opisany w punkcie 6. |
| Zakryte przyciski, przepełnienie poziome, cele dotyku < 44 px | 0 / 32 konfiguracje (640 sprawdzonych elementów) |
| CLS strony | 0 we wszystkich konfiguracjach |
| Błędy JS / 404 / 500 na stronie | 0 po poprawkach |
| Reklama 336×280 (`?podglad=1`) | Responsywna (proporcja 1,2, mieści się przy 320 px). Nie zakrywa żadnego przycisku. 0 żądań do AdSense. |
| Strona główna (regresja main vs gałąź) | 0 zmienionych pikseli w 10 konfiguracjach. Jedyna zmiana w DOM to `href` linku „Szybki start”. |

## 2. Wyniki przycisków

Kolumna „OK” liczy konfiguracje: 6 rozmiarów mobilnych i 2 desktopowe, w Chromium i WebKit, razem 16. Czas oznacza medianę od tapnięcia do widocznej treści modułu (nagłówek, plansza albo formularz). Nie jest to sam kod HTTP 200.

| Przycisk | Docelowy URL | OK | Mediana / max [ms] | Sprawdzona treść |
|---|---|---|---|---|
| Logo | `/` | 16/16 | 304 / 1106 | strona główna |
| Powiadomienia | `gracz-next-mobile-panel.onrender.com/panel-gracza/#powiadomienia` | 16/16* | 795 / 1733 | nagłówek „Powiadomienia” |
| Profil Gościa | `gracz-contact-api.onrender.com/konto/?widok=login` | 16/16* | 608 / 3719 | „Zaloguj się do gracz.pl” |
| Turnieje | `…/panel-gracza/#turnieje` | 16/16 | 294 / 672 | „Turnieje i rankingi” |
| Stoły (górne menu) | `graj.gracz.pl/panel-gracza/#stoly` | 15/16 | 843 / 1728 | „… — stoły” + lista (403, pkt 6) |
| Utwórz stół | `graj.gracz.pl/nowy-stol/` | 16/16 | 297 / 402 | formularz „Utwórz nowy stół” |
| Szachy — Z botem | `…/gry/szachy/lokalnie/?quick=1&bot=N1&mode=bot` | 16/16 | 472 / 827 | plansza |
| Warcaby — Z botem | `…/gry/warcaby/boty/?quick=1&bot=N1` | 16/16 | 319 / 835 | plansza |
| Gomoku — Z botem | `…/gry/gomoku/boty/?quick=1&bot=N1` | 16/16 | 458 / 1002 | plansza |
| Szachy — Z graczem | `graj.gracz.pl/panel-gracza/?game=szachy#stoly` | 13/16 | 377 / 890 | „Szachy — stoły” (403, pkt 6) |
| Warcaby — Z graczem | `graj.gracz.pl/panel-gracza/?game=warcaby#stoly` | 12/16 | 474 / 725 | „Warcaby — stoły” (403, pkt 6) |
| Gomoku — Z graczem | `graj.gracz.pl/panel-gracza/?game=gomoku#stoly` | 13/16 | 511 / 1595 | „Gomoku — stoły” (403, pkt 6) |
| Start (dolne menu) | `/` | 16/16 | 281 / 765 | strona główna |
| Stoły (dolne menu) | `graj.gracz.pl/panel-gracza/#stoly` | 10/16 | 614 / 2480 | lista stołów (403, pkt 6) |
| Partie | `…/panel-gracza/#partie` | 16/16* | 273 / 1369 | „Trwające gry” / „Moje partie” |
| Znajomi | `…/panel-gracza/#znajomi` | 16/16* | 297 / 2242 | „Znajdź gracza” / „Znajomi” |
| Poradnik → Wszystkie poradniki | `/poradniki/` | 16/16 | 422 / 1021 | lista poradników |
| Więcej → Poradniki / Newsletter / Kontakt / O GRACZ.PL | `/poradniki/`, `/newsletter/`, `/kontakt/`, `/o-gracz-pl/` | 16/16 każdy | 120–422 | nagłówki stron |
| Wybierz grę → 3 gry × Z botem | jak wyżej | 16/16 każdy | 298–361 | plansza |
| Wybierz grę → 3 gry × Z graczem | jak wyżej | 11–13/16 | 387–520 | poczekalnia (403, pkt 6) |

\* Na desktopie panel pokazuje inny nagłówek (np. „Moje partie” zamiast „Trwające gry”). Te cele sprawdzono osobno kryteriami desktopowymi: 16/16 (`desktop-targets.json`).

Pozostałe elementy:

- Okna „Wybierz grę”, „Więcej” i „Poradnik” otwierają się w 35–143 ms. Zamykają się klawiszem Escape i kliknięciem w tło: 5/5 w każdej konfiguracji.
- Powrót przyciskiem Wstecz działa ze wszystkich modułów (27/27 na mobile).
- Formularz „Utwórz stół” wybiera grę i przeciwnika. Wariant „Z botem” otwiera planszę z zegarem w 318 ms (Chromium) i 411 ms (WebKit). Wariant „Inny gracz online” otwiera poczekalnię wybranej gry w 253 ms i 372 ms.

## 3. Znalezione i naprawione błędy

| # | Błąd w wersji Codex `cd1ec232` | Skutek | Poprawka |
|---|---|---|---|
| 1 | Brak meta CSP na nowej stronie | Bramka `check-security-headers` w CI nie przechodzi | Meta CSP: tylko własne skrypty i style, `form-action 'none'`. Strona dopisana do listy self-only, więc bramka jest teraz ostrzejsza. |
| 2 | Brak `title`, `description`, `canonical`, `robots` i ikon | Bramka SEO nie przechodzi. Przeglądarka pobiera `/favicon.ico`, który na produkcji zwraca 404. | Uzupełnione nagłówki. Strona ma `noindex,follow` i jest wyłączona z indeksu wyszukiwarki. |
| 3 | Brak obsługi przeglądarek bez deklaratywnego Shadow DOM | Biała strona i błąd JS (zrzut 14) | 8-liniowy fallback w `start.mjs` (zrzut 15) |
| 4 | Nieaktualny `global-mobile.js` (stara wersja `search-index.js`) | `build-global-mobile --check` nie przechodzi | Plik wygenerowany ponownie |
| 5 | Nie zaktualizowany test `home-r2` („Four mobile homepage actions”) | Test oczekiwał starego arkusza | Test sprawdza nową stronę `/szybki-start/` i 6 przycisków gier |
| 6 | `global-mobile.cjs` wymagał wspólnej stopki na nowej stronie | 6 przypadków nie przechodziło | Strona ma własny układ aplikacji i jest wyłączona z tego testu. Test dedykowany sprawdza 6 szerokości: logo, 5 zakładek w widoku, brak przewijania poziomego, brak zakrycia gier. |
| 7 | Podbita wersja `direct-home.js?v=…-quick-r1` bez aktualizacji bramki `check-home-premium-css-compact` | Job „SEO + deterministic CSS” w CI nie przechodził (wykryte na PR #981) | Bramka wymaga nowego ciągu wersji. Asercja poza tym bez zmian. |
| 8 | Commit z `[skip ci]` | Błędy 1–7 nie zostały wychwycone | Ten PR uruchamia CI |

Wygląd strony nie został zmieniony.

## 4. Wydajność

- Wejście na Szybki start (lokalnie, bez dławienia sieci): FCP 38–84 ms, CLS 0, 3 pliki (HTML, `page.css`, `start.mjs` + katalog botów). Strona nie ładuje żadnej dodatkowej biblioteki.
- Gra z botem: 1 tapnięcie z Szybkiego startu do planszy. W samej grze jest ekran „Zagraj z …” wymagający jeszcze jednego tapnięcia. To moduł gier, poza zakresem etapu.
- Gra z graczem: 1 tapnięcie do poczekalni właściwej gry.

## 5. Testy repozytorium (bezpłatne, lokalne)

- `check-maintenance-seo`, `check-security-headers` (24 pliki), `build-global-mobile --check`: OK.
- Playwright consent, Chromium, pełny zestaw: 108/109 PASS. Jedyny FAIL to „Sticky mobile header”, przypadek `/szukaj/` przy 360 px (nakładka logowania wyszukiwarki nie zniknęła w 12 s). Strona `/szukaj/` nie jest zmieniana w tym PR. Dwa kolejne uruchomienia `global-mobile.cjs chromium` dały 120/120 PASS, więc jest to niestabilność testu (pkt 6a).
- Playwright consent, WebKit, podzbiór (Sticky mobile header, quick start, Four mobile homepage actions): 14/15 PASS. Jedyny FAIL to problem środowiskowy (pkt 6a). Po jego obejściu `global-mobile.cjs webkit` daje 120/120 PASS.
- `global-mobile.cjs`: 20 tras, 120 przypadków, 0 błędów (Chromium ×2, WebKit ×1).

## 6a. Problemy środowiskowe testów (nie są błędami aplikacji)

- Lokalny host WSL nie ma bibliotek systemowych WebKit (np. `libevent-2.1.so.7`). Testy WebKit uruchamiano przez lokalny wrapper bibliotek. Podproces `global-mobile.cjs` uruchamia standardowy WebKit bez wrappera, dlatego w zbiorczym przebiegu kończy się kodem 127. Uruchomiony bezpośrednio z wrapperem przechodzi 120/120.
- `/szukaj/` przy 360 px w Chromium: jednorazowy timeout nakładki logowania, niepowtarzalny w 2 kolejnych przebiegach.
- W WebKit komunikat CSP „Refused to apply a stylesheet” pojawia się tylko podczas robienia zrzutu przez Playwright (opis w pkt 6.3).

## 6. Ograniczenia i blokery (poza zakresem tej gałęzi)

1. **Przerywane 403 z `graj.gracz.pl/api/guest/*`.** W curl 4 z 20 szybkich zapytań i 2 z 60 zapytań co 1 s zwróciło 403 zamiast 401/200. Lobby pokazuje wtedy komunikat „Nie udało się utworzyć sesji gościa” albo „Stoły online są obecnie niedostępne”.
   - Hipoteza: brama sprawdza adres klienta na liście `GRACZ_GUEST_RENDER_PEERS`. Część adresów krawędzi Render nie jest na tej liście.
   - Naprawa wymaga zmiany konfiguracji Render, a mandat jej zabrania. Decyzja należy do Ownera.
2. **Lista stołów nie odświeża się sama na produkcji.** Przez 30 s bez akcji nie było żadnego zapytania i nowy stół się nie pojawił (zrzut 18). Pojawił się dopiero po „Odśwież” (231 ms). Poprawka jest w osobnym PR w `gracz-next`.
3. W WebKit komunikat CSP „Refused to apply a stylesheet” pojawia się tylko w momencie robienia zrzutu przez Playwright. Jest to artefakt narzędzia: występuje także na pustej stronie testowej i nie występuje bez zrzutu.
4. Reklamy nie są aktywowane, a mechanizm zgód nie był zmieniany.

## 7. Zrzuty (zanonimizowane: tylko piksele, bez metadanych, bez cookies)

01–08 Szybki start: 320×568, 360×800, 390×844 (Chromium i WebKit), 412×915, 430×932, 900×430, 1366×768.
09–11 okna Wybierz grę, Więcej, Poradnik. 12–13 podgląd reklamy 336×280. 14–15 przeglądarka bez DSD przed i po poprawce.
16 formularz Utwórz stół: gra z botem. 17 wariant „Inny gracz online”: poczekalnia Warcaby w trakcie ładowania listy. 18 produkcyjna poczekalnia bez auto-odświeżania. 19–20 strona główna bez zmian.

## 8. Konflikty z otwartymi PR

- **#976** (MOBILE-TURBO-GLOBAL-01, draft): sam względem main łączy się czysto. Z tą gałęzią koliduje wyłącznie w parametrach wersji cache (`?v=…`) w `index.html` i `direct-home.js` oraz w generowanym `assets/global-mobile.js`. Rozwiązanie: połączyć oba znaczniki wersji i uruchomić `node scripts/build-global-mobile.mjs`. Logika obu zmian się nie wyklucza.
- **#972** (four compact home actions): ma konflikt z obecnym main (`global-mobile.js`, `newsletter/index.html`) niezależnie od tej gałęzi i jest 50 commitów za main. Z tą gałęzią dzieli tylko `global-mobile.js` (generowany) i `tests/consent/global-mobile.cjs`.
