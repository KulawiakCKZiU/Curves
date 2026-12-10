# Ścieżki

Ćwiczenia z grafiki wektorowej: **Pióro Béziera** i **Łączenie kształtów**,
każdy tryb z poziomami Samouczek / Łatwe / Średnie / Trudne.

## Instalacja w pracowni

1. Wejdź na stronę [najnowszego wydania](https://github.com/KulawiakCKZiU/Curves/releases/latest)
   i pobierz plik `Sciezki-Setup-….exe`.
2. Uruchom go. Program instaluje się od razu, bez pytań i **bez hasła administratora**
   (do `%LOCALAPPDATA%\Programs\Ścieżki`), tworzy skrót na pulpicie i w menu Start.
3. Gotowe. Postęp ucznia zapisuje się w `%APPDATA%\Ścieżki\save.json`.

Program jest instalowany **dla zalogowanego użytkownika**. Jeśli uczniowie logują się
na różne konta, instalator trzeba uruchomić raz na każdym koncie
(na przykład z udziału sieciowego lub pendrive’a).

### Okno „System Windows ochronił ten komputer”

Instalator nie jest podpisany certyfikatem, więc przy **pierwszej** instalacji pobranego pliku
SmartScreen może pokazać to okno. Kliknij **Więcej informacji → Uruchom mimo to**
(nie wymaga to administratora). Można też wcześniej kliknąć plik prawym przyciskiem →
**Właściwości → Odblokuj**.

Aktualizacje program pobiera sam, więc to okno już się przy nich nie pojawia.
Jeśli w szkole zasady grupy blokują nieznane programy (AppLocker, „tylko aplikacje ze Sklepu”),
administrator musi raz dopuścić instalator. Ostrzeżenie znika na stałe tylko po podpisaniu
programu certyfikatem do podpisywania kodu (np. Certum Open Source Code Signing).

## Aktualizacje

- Program sprawdza nową wersję przy starcie i co 30 minut.
- Nowa wersja pobiera się w tle. W rogu okna pojawia się pasek „Nowa wersja … jest gotowa”.
  - **Uruchom ponownie** instaluje ją od razu.
  - W przeciwnym razie instaluje się po zamknięciu programu.
- Bez internetu program działa normalnie, a aktualizacja poczeka.
- Postęp uczniów zostaje po aktualizacji.
- Numer wersji widać w **Ustawienia → Program**.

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
