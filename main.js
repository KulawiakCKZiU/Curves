// Proces główny Electrona: okno, zapis gry na dysku, pełny ekran.
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const DEV = process.argv.includes('--dev') || !app.isPackaged;
const SAVE_FILE = () => path.join(app.getPath('userData'), 'save.json');

// Brak menu aplikacji = Alt nie otwiera paska menu, a Ctrl+R / Ctrl+W / Ctrl+± nic nie robią.
Menu.setApplicationMenu(null);

let win;

function readSave() {
  try { return JSON.parse(fs.readFileSync(SAVE_FILE(), 'utf8')); }
  catch (e) { return null; }
}

function writeSave(data) {
  // zapis atomowy: najpierw plik tymczasowy, potem podmiana
  const file = SAVE_FILE(), tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function createWindow() {
  const save = readSave();
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#f5f3ee',
    title: 'Ścieżki',
    show: false,
    fullscreen: !!(save && save.settings && save.settings.fullscreen),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'app', 'index.html'));

  // brak powiększania strony (pinch / Ctrl+kółko)
  win.webContents.on('did-finish-load', () => {
    win.webContents.setVisualZoomLevelLimits(1, 1);
    win.webContents.setZoomFactor(1);
  });
  win.webContents.on('zoom-changed', () => win.webContents.setZoomFactor(1));

  // narzędzia deweloperskie tylko w trybie deweloperskim
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const k = input.key.toLowerCase();
    if (DEV && ((input.control && input.shift && k === 'i') || k === 'f12')) {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
    if (DEV && input.control && k === 'r') { win.webContents.reload(); event.preventDefault(); }
  });

  // linki zewnętrzne nie otwierają nowych okien
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());

  win.on('enter-full-screen', () => win.webContents.send('fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen', false));
}

ipcMain.handle('save:load', () => readSave());
ipcMain.handle('save:write', (_e, data) => { writeSave(data); return true; });
ipcMain.handle('window:fullscreen', (_e, on) => {
  if (!win) return false;
  win.setFullScreen(typeof on === 'boolean' ? on : !win.isFullScreen());
  return win.isFullScreen();
});
ipcMain.handle('app:quit', () => app.quit());
ipcMain.handle('app:version', () => app.getVersion());

// ---------- automatyczne aktualizacje (GitHub Releases) ----------
// Działa tylko w zainstalowanej wersji. Nowa wersja pobiera się w tle i instaluje
// przy zamknięciu programu (albo od razu, gdy uczeń kliknie „Uruchom ponownie”).
// Instalacja jest w profilu użytkownika, więc nie wymaga hasła administratora.
let updater = null, updateReady = null;
function setupUpdates() {
  if (!app.isPackaged) return;
  try { updater = require('electron-updater').autoUpdater; } catch (e) { return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.logger = null;
  const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
  updater.on('update-available', info => send('update', { state: 'downloading', version: info.version }));
  updater.on('update-downloaded', info => { updateReady = info.version; send('update', { state: 'ready', version: info.version }); });
  updater.on('error', () => {});   // brak internetu w pracowni nie może przeszkadzać w grze
  const check = () => updater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 30 * 60 * 1000);
}
ipcMain.handle('update:status', () => (updateReady ? { state: 'ready', version: updateReady } : null));
ipcMain.handle('update:install', () => {
  if (updater && updateReady) setImmediate(() => updater.quitAndInstall(true, true));
  return !!updateReady;
});

app.whenReady().then(() => { createWindow(); setupUpdates(); });
app.on('window-all-closed', () => app.quit());
