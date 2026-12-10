// Szkielet aplikacji: menu główne, ustawienia, przełączanie trybów, globalne skróty.
(() => {
  const screen = document.getElementById('screen');
  const isApp = !!window.api;
  let current = null;   // { unmount } aktywnego ekranu gry
  let screenKeys = null; // obsługa klawiszy ekranu menu/ustawień

  // ---------- dźwięki (WebAudio, bez plików) ----------
  let actx = null;
  function sfx(kind) {
    if (!Store.data.settings.sound) return;
    try {
      actx = actx || new AudioContext();
      const t = actx.currentTime;
      const notes = kind === 'win' ? [523.25, 659.25, 783.99, 1046.5] : [880];
      notes.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const s = t + i * 0.09, len = kind === 'win' ? 0.35 : 0.06;
        g.gain.setValueAtTime(0, s);
        g.gain.linearRampToValueAtTime(kind === 'win' ? 0.12 : 0.05, s + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, s + len);
        o.connect(g).connect(actx.destination);
        o.start(s); o.stop(s + len + 0.02);
      });
    } catch (e) {}
  }

  // ---------- komunikaty ----------
  let toastTimer = 0;
  function toast(text) {
    const t = document.getElementById('toast');
    t.textContent = text; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }
  function confirmBox(title, text, okLabel) {
    return new Promise(resolve => {
      const bg = document.createElement('div');
      bg.className = 'modal-bg';
      bg.innerHTML = `<div class="modal"><h3></h3><p></p><div class="acts">
        <button class="btn" data-r="0">Anuluj</button><button class="btn danger" data-r="1"></button></div></div>`;
      bg.querySelector('h3').textContent = title;
      bg.querySelector('p').textContent = text;
      bg.querySelector('[data-r="1"]').textContent = okLabel;
      const done = v => { window.removeEventListener('keydown', key, true); bg.remove(); resolve(v); };
      const key = e => { e.stopPropagation(); if (e.key === 'Escape') done(false); if (e.key === 'Enter') done(true); };
      bg.addEventListener('click', e => { if (e.target === bg) done(false); const r = e.target.closest('[data-r]'); if (r) done(r.dataset.r === '1'); });
      window.addEventListener('keydown', key, true);
      document.body.appendChild(bg);
    });
  }

  // ---------- przełączanie ekranów ----------
  function clear() {
    if (current) { current.unmount(); current = null; }
    if (screenKeys) { window.removeEventListener('keydown', screenKeys); screenKeys = null; }
    screen.innerHTML = '';
  }
  function onScreenKeys(fn) { screenKeys = fn; window.addEventListener('keydown', fn); }

  // ---------- postęp ----------
  function stats(id, diff) {
    const g = Games[id], ls = diff ? Diff.filter(g.levels, diff) : g.levels;
    const n = ls.filter(g.isSolved).length;
    return { n, total: ls.length, pct: ls.length ? Math.round(n / ls.length * 100) : 0 };
  }
  const bar = (st, extra = '') => `<div class="bar"><i style="width:${st.pct}%"></i></div>
    <div class="count"><span>${st.n} / ${st.total} zadań</span><span>${extra}</span></div>`;

  function startGame(id, diff) {
    clear();
    const d = Diff.byKey[diff], nextD = Diff.LIST[d.index + 1];
    current = Games[id].mount(screen, {
      diff, sfx,
      exit: () => showDifficulty(id),
      // po ostatnim zadaniu kategorii: przejście do kolejnej albo powrót do wyboru
      nextLabel: isLast => !isLast ? 'Następne zadanie' : nextD ? `Dalej: ${nextD.name} →` : 'Wróć do wyboru',
      next: () => nextD ? startGame(id, nextD.key) : showDifficulty(id),
    });
  }

  const DIFF_ICON = {
    tutorial: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 6h7a2 2 0 0 1 2 2v11a2 2 0 0 0-2-2H4zM20 6h-5a2 2 0 0 0-2 2v11a2 2 0 0 1 2-2h5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    easy: '<i></i>', medium: '<i></i><i></i>', hard: '<i></i><i></i><i></i>',
  };

  function showDifficulty(id) {
    clear();
    const g = Games[id];
    // polecana kategoria: pierwsza, która nie jest jeszcze ukończona
    const rec = (Diff.LIST.find(d => { const st = stats(id, d.key); return st.n < st.total; }) || {}).key;
    const cards = Diff.LIST.map((d, i) => {
      const st = stats(id, d.key);
      return `<button class="mode diff diff-${d.key}${st.n === st.total && st.total ? ' complete' : ''}" data-diff="${d.key}">
        <div class="diff-head"><span class="diff-icon">${DIFF_ICON[d.key]}</span>${d.key === rec ? '<span class="badge">Polecane</span>' : ''}
          ${st.n === st.total && st.total ? '<span class="badge ok">Ukończone</span>' : ''}</div>
        <h2>${d.name}</h2><p>${(g.diffDesc && g.diffDesc[d.key]) || d.desc}</p>
        ${bar(st, `<kbd>${i + 1}</kbd>`)}
      </button>`;
    }).join('');
    screen.innerHTML = `
      <div class="menu fade-in"><div class="wrap wide">
        <button class="btn" data-act="back" style="margin-bottom:18px">← Menu</button>
        <div class="logo">${ICONS[id]}<h1>${g.title}</h1></div>
        <p class="sub">Wybierz poziom trudności</p>
        <div class="modes four">${cards}</div>
      </div></div>`;
    screen.querySelectorAll('[data-diff]').forEach(b => b.onclick = () => startGame(id, b.dataset.diff));
    screen.querySelector('[data-act=back]').onclick = showMenu;
    onScreenKeys(e => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      const m = /^(Digit|Numpad)([1-4])$/.exec(e.code);
      if (m) startGame(id, Diff.LIST[+m[2] - 1].key);
      else if (e.key === 'Escape' || e.key === 'Backspace') showMenu();
    });
  }

  const ICONS = {
    bezier: '<svg width="72" height="44" viewBox="0 0 64 40"><path d="M6 32C6 8 58 8 58 32" fill="none" stroke="#2f6df6" stroke-width="2.5"/><line x1="6" y1="32" x2="6" y2="10" stroke="#7ea2fb"/><line x1="58" y1="32" x2="58" y2="10" stroke="#7ea2fb"/><circle cx="6" cy="10" r="3" fill="#2f6df6"/><circle cx="58" cy="10" r="3" fill="#2f6df6"/><rect x="3" y="29" width="6" height="6" fill="#fff" stroke="#2f6df6" stroke-width="1.5"/><rect x="55" y="29" width="6" height="6" fill="#fff" stroke="#2f6df6" stroke-width="1.5"/></svg>',
    boolean: '<svg width="72" height="44" viewBox="0 0 64 40"><path d="M10 20a12 12 0 1 0 24 0a12 12 0 1 0 -24 0M24 20a12 12 0 1 0 24 0a12 12 0 1 0 -24 0" fill="#2f6df6" fill-rule="evenodd"/></svg>',
  };
  const DESC = {
    bezier: 'Odrysuj kształty narzędziem pióro: punkty, uchwyty i krzywe.',
    boolean: 'Suma, odejmowanie, część wspólna i wykluczanie — zbuduj kształt z prostych figur.',
  };

  function showMenu() {
    clear();
    const modes = ['bezier', 'boolean'].map((id, i) => {
      const g = Games[id];
      return `<button class="mode" data-mode="${id}">
        ${ICONS[id]}<h2>${g.title}</h2><p>${DESC[id]}</p>
        ${bar(stats(id), `<kbd>${i + 1}</kbd>`)}
      </button>`;
    }).join('');
    screen.innerHTML = `
      <div class="menu fade-in"><div class="wrap">
        <div class="logo"><h1>Ścieżki</h1></div>
        <p class="sub">Ćwiczenia z grafiki wektorowej</p>
        <div class="modes">${modes}</div>
        <div class="menu-actions">
          <button class="btn" data-act="settings">Ustawienia</button>
          ${isApp ? '<button class="btn" data-act="quit">Wyjdź</button>' : ''}
        </div>
      </div></div>`;
    screen.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => showDifficulty(b.dataset.mode));
    screen.querySelector('[data-act=settings]').onclick = showSettings;
    const q = screen.querySelector('[data-act=quit]'); if (q) q.onclick = () => window.api.quit();
    onScreenKeys(e => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      const d = /^(Digit|Numpad)([12])$/.exec(e.code);
      if (d) showDifficulty(d[2] === '1' ? 'bezier' : 'boolean');
      else if (e.key.toLowerCase() === 's') showSettings();
    });
  }

  function showSettings() {
    clear();
    const s = Store.data.settings;
    const sw = (key, on) => `<button class="switch ${on ? 'on' : ''}" data-set="${key}" role="switch" aria-checked="${on}"></button>`;
    screen.innerHTML = `
      <div class="settings fade-in"><div class="wrap">
        <button class="btn" data-act="back" style="margin-bottom:18px">← Menu</button>
        <h1>Ustawienia</h1>
        <section>
          <h3>Ogólne</h3>
          ${isApp ? `<div class="setrow"><span>Pełny ekran<small>Także klawisz F11</small></span>${sw('fullscreen', s.fullscreen)}</div>` : ''}
          <div class="setrow"><span>Dźwięki<small>Krótki sygnał po ukończeniu poziomu</small></span>${sw('sound', s.sound)}</div>
        </section>
        <section>
          <h3>Sterowanie — pióro</h3>
          <dl class="keys">
            <dt>Klik</dt><dd>punkt narożny</dd>
            <dt>Klik + przeciągnij</dt><dd>punkt gładki z uchwytami</dd>
            <dt><kbd>Alt</kbd> podczas przeciągania</dt><dd>złamany uchwyt (niezależne strony)</dd>
            <dt><kbd>Shift</kbd> podczas przeciągania</dt><dd>uchwyt co 45°</dd>
            <dt><kbd>Enter</kbd> / <kbd>Esc</kbd></dt><dd>zakończ otwartą ścieżkę; Enter po wygranej = następny poziom</dd>
            <dt><kbd>Backspace</kbd></dt><dd>cofnij ostatni krok</dd>
            <dt><kbd>H</kbd></dt><dd>podpowiedź (uchwyty wzorca)</dd>
          </dl>
        </section>
        <section>
          <h3>Sterowanie — łączenie kształtów</h3>
          <dl class="keys">
            <dt><kbd>Shift</kbd>/<kbd>Ctrl</kbd> + klik, ramka</dt><dd>zaznaczanie wielu kształtów</dd>
            <dt><kbd>Ctrl+A</kbd> / <kbd>Ctrl+D</kbd> / <kbd>Esc</kbd></dt><dd>zaznacz wszystko / odznacz</dd>
            <dt><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd></dt><dd>suma, odejmij przód, część wspólna, wyklucz</dd>
            <dt>Strzałki</dt><dd>przesuń zaznaczenie o 1 (z <kbd>Shift</kbd> o 10)</dd>
            <dt><kbd>G</kbd> / <kbd>H</kbd></dt><dd>kontur celu / podpowiedź</dd>
          </dl>
        </section>
        <section>
          <h3>Wspólne</h3>
          <dl class="keys">
            <dt><kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd></dt><dd>cofnij / ponów (także <kbd>Ctrl+Shift+Z</kbd>)</dd>
            <dt><kbd>R</kbd></dt><dd>zacznij zadanie od nowa</dd>
            <dt><kbd>PgUp</kbd> / <kbd>PgDn</kbd></dt><dd>poprzednie / następne zadanie</dd>
            ${isApp ? '<dt><kbd>F11</kbd></dt><dd>pełny ekran</dd>' : ''}
          </dl>
        </section>
        ${isApp ? `<section>
          <h3>Program</h3>
          <div class="setrow"><span>Wersja <b id="appVersion">…</b><small>Nowe wersje pobierają się same i instalują po zamknięciu programu</small></span></div>
        </section>` : ''}
        <section>
          <h3>Postęp</h3>
          <div class="setrow"><span>Wyczyść postęp<small>Usuwa zaliczone zadania i rekordy w obu trybach</small></span>
            <button class="btn danger" data-act="wipe">Wyczyść…</button></div>
        </section>
      </div></div>`;
    screen.querySelector('[data-act=back]').onclick = showMenu;
    if (isApp && window.api.version) window.api.version().then(v => { const e = document.getElementById('appVersion'); if (e) e.textContent = v; });
    screen.querySelectorAll('[data-set]').forEach(b => b.onclick = async () => {
      const key = b.dataset.set;
      if (key === 'fullscreen') { s.fullscreen = await window.api.setFullscreen(!s.fullscreen); }
      else s[key] = !s[key];
      Store.save();
      b.classList.toggle('on', s[key]); b.setAttribute('aria-checked', s[key]);
      if (key === 'sound' && s.sound) sfx('click');
    });
    screen.querySelector('[data-act=wipe]').onclick = async () => {
      if (await confirmBox('Wyczyścić postęp?', 'Wszystkie zaliczone zadania i rekordy zostaną usunięte. Tego nie da się cofnąć.', 'Wyczyść')) {
        Store.resetProgress(); toast('Postęp wyczyszczony');
      }
    };
    onScreenKeys(e => { if (e.key === 'Escape') showMenu(); });
  }

  // ---------- globalne ----------
  // przyciski nie przejmują fokusu klawiatury — Enter/spacja nie „klikają” ich przypadkiem
  document.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  document.addEventListener('contextmenu', e => e.preventDefault());
  // brak przeciągania obrazków/tekstu i powiększania kółkiem
  document.addEventListener('dragstart', e => e.preventDefault());
  window.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  window.addEventListener('keydown', async e => {
    if (e.key === 'F11' && isApp) {
      e.preventDefault();
      Store.data.settings.fullscreen = await window.api.setFullscreen();
      Store.save();
    }
    // spacja nigdy nie przewija ani nie aktywuje elementów
    if (e.key === ' ' && e.target === document.body) e.preventDefault();
  });
  // ---------- aktualizacje ----------
  // pasek w rogu: nowa wersja pobrana → instaluje się po zamknięciu albo od razu na kliknięcie
  function showUpdate(info) {
    if (!info || info.state !== 'ready') return;
    let bar = document.getElementById('updateBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'updateBar'; bar.className = 'update-bar';
      document.body.appendChild(bar);
    }
    bar.innerHTML = `<span>Nowa wersja <b>${info.version}</b> jest gotowa.<small>Zainstaluje się po zamknięciu programu.</small></span>
      <button class="btn primary" data-act="update-now">Uruchom ponownie</button><button class="btn" data-act="update-later">Później</button>`;
    bar.querySelector('[data-act=update-now]').onclick = () => { Store.save(true); window.api.installUpdate(); };
    bar.querySelector('[data-act=update-later]').onclick = () => bar.remove();
  }
  if (isApp && window.api.onUpdate) {
    window.api.onUpdate(showUpdate);
    window.api.updateStatus().then(showUpdate);
  }

  if (isApp) window.api.onFullscreen(on => {
    Store.data.settings.fullscreen = on; Store.save();
    const b = document.querySelector('[data-set=fullscreen]');
    if (b) { b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }
  });

  Store.init().then(() => {
    Store.upgrade({ bezier: Games.bezier.levels, boolean: Games.boolean.levels });
    showMenu();
  });
})();
