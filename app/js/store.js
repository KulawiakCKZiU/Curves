// Zapis gry: w Electronie plik save.json w katalogu użytkownika, w przeglądarce localStorage.
// Struktura jest celowo prosta, żeby kiedyś dało się ją wysłać do Steam Cloud.
window.Store = (() => {
  const KEY = 'sciezki-save';
  const fresh = () => ({
    version: 2,
    progress: { bezier: {}, boolean: {} },   // bezier: {idZadania: najlepszyWynik}, boolean: {idZadania: true}
    last: { bezier: {}, boolean: {} },        // ostatnio otwarte zadanie w każdej kategorii: {easy: 'kolo', ...}
    settings: { fullscreen: false, sound: true },
  });

  let data = fresh();
  let timer = null;

  function merge(src) {
    const d = fresh();
    if (!src || typeof src !== 'object') return d;
    Object.assign(d.progress.bezier, src.progress && src.progress.bezier);
    Object.assign(d.progress.boolean, src.progress && src.progress.boolean);
    for (const m of ['bezier', 'boolean']) if (src.last && typeof src.last[m] === 'object') Object.assign(d.last[m], src.last[m]);
    Object.assign(d.settings, src.settings);
    if (!(src.version >= 2)) d.legacy = true;   // klucze postępu to jeszcze numery poziomów
    return d;
  }

  // przeniesienie postępu ze starych stron (bezier.html / boolean.html)
  function migrateOld(d) {
    try {
      const b = JSON.parse(localStorage.getItem('bezier-progress') || '{}');
      for (const k in b) if (b[k] && d.progress.bezier[k] == null) d.progress.bezier[k] = 85;
      const o = JSON.parse(localStorage.getItem('boolean-progress') || '{}');
      for (const k in o) if (o[k]) d.progress.boolean[k] = true;
    } catch (e) {}
  }

  async function init() {
    let raw = null;
    try {
      if (window.api) raw = await window.api.loadSave();
      else raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch (e) { raw = null; }
    data = merge(raw);
    if (!raw) { migrateOld(data); data.legacy = true; }
    return data;
  }

  // zamiana numerów poziomów (wersja 1) na stałe identyfikatory zadań
  function upgrade(levelsByMode) {
    if (!data.legacy) return;
    for (const m in levelsByMode) {
      const old = data.progress[m], neu = {};
      for (const k in old) {
        const L = /^\d+$/.test(k) ? levelsByMode[m][+k] : null;
        if (L) neu[L.id] = old[k]; else if (!/^\d+$/.test(k)) neu[k] = old[k];
      }
      data.progress[m] = neu;
    }
    delete data.legacy;
    data.version = 2;
    save(true);
  }

  function save(now) {
    clearTimeout(timer);
    const write = () => {
      try {
        if (window.api) window.api.writeSave(data);
        else localStorage.setItem(KEY, JSON.stringify(data));
      } catch (e) { console.error('Nie udało się zapisać gry', e); }
    };
    if (now) write(); else timer = setTimeout(write, 250);
  }

  function resetProgress() {
    data.progress = { bezier: {}, boolean: {} };
    data.last = { bezier: {}, boolean: {} };
    save(true);
  }

  window.addEventListener('beforeunload', () => { if (timer) save(true); });

  return { init, upgrade, save, resetProgress, get data() { return data; } };
})();
