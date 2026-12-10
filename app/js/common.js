// Wspólne dla obu trybów: poziomy trudności i identyfikatory zadań.
window.Diff = (() => {
  const LIST = [
    { key: 'tutorial', name: 'Samouczek', desc: 'Krok po kroku: podstawy narzędzia na prostych przykładach.' },
    { key: 'easy',     name: 'Łatwe',     desc: 'Proste kształty, żeby nabrać wprawy.' },
    { key: 'medium',   name: 'Średnie',   desc: 'Więcej punktów i łączenie kilku technik.' },
    { key: 'hard',     name: 'Trudne',    desc: 'Złożone kształty dla wprawionych.' },
  ];
  const byKey = Object.fromEntries(LIST.map((d, i) => [d.key, { ...d, index: i }]));

  // stały identyfikator zadania z nazwy: „Tarcza strzelnicza” → „tarcza-strzelnicza”
  const PL = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
  const slug = s => s.toLowerCase().replace(/[ąćęłńóśźż]/g, c => PL[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // nadaje zadaniom id i kategorię; groups = { tutorial: [id...], easy: [...], ... }
  function assign(mode, levels, groups) {
    levels.forEach(l => { l.id = l.id || slug(l.name); });
    const byId = Object.fromEntries(levels.map(l => [l.id, l]));
    for (const d of LIST) (groups[d.key] || []).forEach((id, order) => {
      const l = byId[id];
      if (!l) { console.warn(`[${mode}] brak zadania „${id}”`); return; }
      l.diff = d.key; l.order = order;
    });
    levels.filter(l => !l.diff).forEach(l => console.warn(`[${mode}] zadanie „${l.id}” bez poziomu trudności`));
  }
  const filter = (levels, diff) => levels.filter(l => l.diff === diff).sort((a, b) => a.order - b.order);

  return { LIST, byKey, slug, assign, filter };
})();
