# Ścieżki – notatki dla autora

## Wydanie nowej wersji

Na komputerze, na którym zmieniałeś kod:

```powershell
npm version patch
git push --follow-tags
```

`npm version patch` podnosi wersję (1.0.0 → 1.0.1) i tworzy znacznik `v1.0.1`.
Po wypchnięciu znacznika GitHub (zakładka **Actions**) w kilka minut buduje instalator
i publikuje go w **Releases**. Od tej chwili programy w pracowni same się zaktualizują.
Większe zmiany: `npm version minor` (1.1.0) lub `npm version major` (2.0.0).

## Praca na dwóch komputerach

Pierwszy raz na nowym komputerze (potrzebny [Git](https://git-scm.com) i [Node.js 22 LTS](https://nodejs.org)):

```powershell
git clone https://github.com/KulawiakCKZiU/Curves.git
cd Curves
npm install
npm start
```

Przed pracą pobierz zmiany z drugiego komputera: `git pull`.
Po pracy wyślij swoje: `git add -A`, `git commit -m "opis zmian"`, `git push`.

- `npm start` uruchamia program z kodu (bez aktualizacji).
- `npm run dev` dodatkowo włącza F12 (narzędzia deweloperskie) i Ctrl+R (przeładowanie).
- `npm run dist` buduje instalator lokalnie do folderu `dist\` (bez publikowania).

## Struktura

| Plik | Co robi |
|---|---|
| `main.js` | proces główny: okno, zapis gry, pełny ekran, automatyczne aktualizacje |
| `preload.js` | bezpieczny most `window.api` dla strony |
| `app/index.html` | jedna strona aplikacji |
| `app/js/app.js` | menu, wybór trudności, ustawienia, pasek aktualizacji |
| `app/js/bezier.js` | tryb „Pióro Béziera” (zadania, pomoce na poziomach: `ASSIST`) |
| `app/js/boolean.js` | tryb „Łączenie kształtów” (zadania, pomoce na poziomach: `ASSIST`) |
| `app/js/common.js` | poziomy trudności |
| `app/js/store.js` | zapis gry (w przeglądarce: localStorage) |
| `.github/workflows/release.yml` | budowanie i publikowanie instalatora po wypchnięciu znacznika `v…` |

Pliki `index.html`, `bezier.html`, `boolean.html` w katalogu głównym to pierwsze, przeglądarkowe wersje ćwiczeń.

## Uwagi techniczne

- Na Node 26 skrypt instalacyjny Electrona nie rozpakowuje programu.
  Najprościej używać Node 22 LTS. Obejście: rozpakować
  `%LOCALAPPDATA%\electron\Cache\…\electron-v33*-win32-x64.zip` do `node_modules\electron\dist`
  i utworzyć `node_modules\electron\path.txt` z treścią `electron.exe`.
- Lokalny `npm run dist` może zgłosić błąd „Cannot create symbolic link” przy `winCodeSign`.
  Pomaga włączenie Trybu dewelopera w Windows albo rozpakowanie archiwum z
  `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\` do `winCodeSign-2.6.0` z pominięciem folderu `darwin`.
  Na GitHubie ten problem nie występuje.
