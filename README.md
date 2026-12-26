# WireCraft – biblioteka online (KiCad)

Szablon repozytorium, z którego WireCraft pobiera symbole i footprinty KiCad **pojedynczo, na żądanie**:
aplikacja ściąga raz indeks (≈ 0,5 MB po kompresji, potem z pamięci podręcznej) i tylko pliki elementów, które
dodajesz. Pliki są w pamięci podręcznej przeglądarki, więc drugi raz nie są pobierane.

## Uruchomienie (raz, ok. 5 minut)

1. Utwórz na GitHubie **publiczne** repozytorium, np. `wirecraft-library` (prywatne nie zadziała – przeglądarka
   pobiera pliki bez logowania).
2. Skopiuj do niego zawartość tego katalogu (`build.mjs`, `README-data.md`, `.github/workflows/build.yml`).
3. W repozytorium: **Settings → Actions → General → Workflow permissions → Read and write permissions** → Save.
4. **Actions → Biblioteka KiCad dla WireCraft → Run workflow** (gałąź KiCad, domyślnie `9.0`). Pierwsza budowa
   trwa kilka minut i tworzy gałąź `data`.
5. W WireCraft: **Biblioteki KiCad… → Online** wpisz adres
   `https://raw.githubusercontent.com/<twój-login>/wirecraft-library/data/` i kliknij „Połącz”.

Potem akcja sama odświeża dane co tydzień (tylko gdy w bibliotekach KiCad coś się zmieniło).

## Co jest w gałęzi `data`

| Ścieżka | Zawartość |
|---|---|
| `index/libraries.json` | lista bibliotek, data budowy, wersje źródeł (aplikacja sprawdza ją przy każdym otwarciu) |
| `index/symbols.json` | nazwy, opisy, oznaczenia, pola Footprint i liczby pinów wszystkich symboli |
| `index/footprints.json` | nazwy, tagi i liczby padów wszystkich footprintów |
| `symbols/<Lib>.kicad_symdir/<Nazwa>.kicad_sym` | pliki KiCad bez zmian |
| `footprints/<Lib>.pretty/<Nazwa>.kicad_mod` | pliki KiCad bez zmian |

Budowa lokalna (np. do sprawdzenia): `node build.mjs --symbols ścieżka/kicad-symbols --footprints ścieżka/kicad-footprints --out dist`.

## Licencja

Skrypt i akcja – na licencji WireCraft. Dane w gałęzi `data` – licencja bibliotek KiCad (CC-BY-SA 4.0 z wyjątkiem
dla projektów), patrz `LICENSE-KiCad-libraries.md` w tej gałęzi.
