// Tryb „Łączenie kształtów”: suma, odejmowanie, część wspólna, wykluczanie.
window.Games = window.Games || {};
window.Games.boolean = (() => {
  // Plansza: po lewej obszar projektu (kontur celu), po prawej półka z elementami.
  // Kształty poziomów są opisane w układzie 800×500 (środek x=400) i przesuwane o OX do lewej strefy.
  const W = 1160, H = 500, ZONE = 600, OX = -100;
  const COLORS = ['#5b8def', '#f2a93b', '#4cc38a', '#e5649a', '#8f6ff0', '#3cbfd0', '#f07a4a', '#9bbb3b'];
  const MATCH = 0.985;   // wymagane pokrycie z celem (IoU)
  const SNAP = 14;       // przyciąganie do miejsca docelowego (px planszy)
  const NUDGE = 1, NUDGE_BIG = 10;
  // bez przyciągania: różnice bliżej niż TOL od krawędzi celu są wybaczane,
  // a reszta różnic (w jednostkach²) nie może przekroczyć ERR_MAX — brak dziurki czy paska nadal oblewa
  const TOL = 2.5, ERR_MAX = 60;

  // ile pomocy dostaje gracz na danym poziomie trudności
  //  ghost  – sylwetka celu na planszy      pieces – kontury miejsc każdego elementu
  //  steps  – kroki widoczne stale          snap   – zasięg przyciągania (0 = brak)
  //  align  – kształt można zbudować w dowolnym miejscu projektu
  //  loose  – ocena z tolerancją TOL zamiast ścisłego pokrycia MATCH
  const ASSIST = {
    tutorial: { ghost: true,  pieces: true,  steps: true,  snap: 30,   align: false, loose: false },
    easy:     { ghost: true,  pieces: false, steps: false, snap: SNAP, align: false, loose: false },
    medium:   { ghost: true,  pieces: false, steps: false, snap: 0,    align: false, loose: true },
    hard:     { ghost: false, pieces: false, steps: false, snap: 0,    align: true,  loose: true },
  };
  const DIFF_DESC = {
    tutorial: 'Widzisz miejsce każdego elementu i wszystkie kroki. Elementy same wskakują na miejsce.',
    easy:     'Widzisz kontur celu. Elementy przyciągają się, gdy są blisko swojego miejsca.',
    medium:   'Widzisz kontur celu, ale nic się nie przyciąga — ustaw elementy sam (strzałki przesuwają o 1).',
    hard:     'Tylko podgląd celu z boku. Zbuduj kształt w dowolnym miejscu projektu i sam wymyśl, jak to zrobić.',
  };

  // ---------- kształty (ścieżki SVG, po M tylko komendy względne) ----------
  const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  const rect = (x, y, w, h, r = 0) => r
    ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`
    : `M${x} ${y}h${w}v${h}h${-w}Z`;
  const poly = (...p) => `M${p[0][0]} ${p[0][1]}` + p.slice(1).map((q, i) => `l${q[0] - p[i][0]} ${q[1] - p[i][1]}`).join('') + 'Z';

  // drzewa celu: liczby = indeksy kształtów
  const U = (...c) => ({ op: 'union', c }), M = (...c) => ({ op: 'minus', c }),
        I = (...c) => ({ op: 'intersect', c }), X = (...c) => ({ op: 'exclude', c });

  // gwiazda o n ramionach: promień zewnętrzny R, wewnętrzny r
  const star = (cx, cy, n, R, r) => poly(...Array.from({ length: 2 * n }, (_, i) => {
    const a = (-90 + i * 180 / n) * Math.PI / 180, q = i % 2 ? r : R;
    return [Math.round(cx + q * Math.cos(a)), Math.round(cy + q * Math.sin(a))];
  }));

  // promień słońca: trójkąt od okręgu r0 do czubka na r1
  const ray = (cx, cy, deg, r0, r1, half = 11) => {
    const p = (a, r) => [Math.round(cx + r * Math.cos(a * Math.PI / 180)), Math.round(cy + r * Math.sin(a * Math.PI / 180))];
    return poly(p(deg - half, r0), p(deg, r1), p(deg + half, r0));
  };

  const petals = [];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 - Math.PI / 2; petals.push(circle(Math.round(400 + 95 * Math.cos(a)), Math.round(250 + 95 * Math.sin(a)), 68)); }

  // fixed = kształty, które leżą już na miejscu i nie dają się przesuwać
  const ALL = [
    { name: 'Pigułka',
      desc: 'Przeciągnij oba koła na końce prostokąta, a potem połącz wszystko w jeden kształt.',
      shapes: [rect(250, 190, 300, 120), circle(250, 250, 60), circle(550, 250, 60)], fixed: [0],
      target: U(0, 1, 2),
      hint: ['Ustaw koła na konturze', 'Ctrl+A (zaznacz wszystko)', 'Suma'] },
    { name: 'Rogalik',
      desc: 'Ustaw mniejsze koło tak, żeby wycięło z dużego kształt rogalika. Górny kształt działa jak foremka.',
      shapes: [circle(370, 260, 160), circle(450, 205, 140)], fixed: [0],
      target: M(0, 1),
      hint: ['Ustaw małe koło tak, by jego krawędź pokryła wewnętrzny łuk konturu', 'Zaznacz oba', 'Odejmij przód'] },
    { name: 'Soczewka',
      desc: 'Zsuń koła tak, aby ich wspólna część miała kształt soczewki z konturu.',
      shapes: [circle(320, 250, 150), circle(480, 250, 150)], fixed: [0],
      target: I(0, 1),
      hint: ['Ustaw drugie koło (lewy łuk konturu to jego krawędź)', 'Zaznacz oba', 'Część wspólna'] },
    { name: 'Ramka',
      desc: 'Skrzyżuj paski. Tam, gdzie się nakładają, ma powstać dziura.',
      shapes: [rect(180, 200, 440, 100), rect(350, 80, 100, 340)], fixed: [0],
      target: X(0, 1),
      hint: ['Ustaw pionowy pasek na konturze', 'Zaznacz oba', 'Wyklucz'] },
    { name: 'Bałwan',
      desc: 'Ułóż trzy kule jedna na drugiej i połącz je w jeden kształt.',
      shapes: [circle(400, 385, 85), circle(400, 245, 65), circle(400, 140, 45)], fixed: [],
      target: U(0, 1, 2),
      hint: ['Ustaw kule na konturze', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Most',
      desc: 'Wytnij dwa łuki z płyty mostu. Koła mogą wystawać poza płytę — to nic nie szkodzi.',
      shapes: [rect(200, 220, 400, 180), circle(300, 400, 70), circle(500, 400, 70)], fixed: [],
      target: M(0, 1, 2),
      hint: ['Ustaw płytę i oba koła (środki na dolnej krawędzi)', 'Zaznacz wszystko', 'Odejmij przód'] },
    { name: 'Kropla',
      desc: 'Koło i trójkąt nad nim zlewają się w kroplę.',
      shapes: [circle(400, 300, 100), poly([315, 255], [485, 255], [400, 110])], fixed: [],
      target: U(0, 1),
      hint: ['Ustaw koło i trójkąt', 'Zaznacz oba', 'Suma'] },
    { name: 'Gwiazdka',
      desc: 'Dwa trójkąty: jeden ostrzem w górę, drugi w dół. Część wspólna ma zniknąć.',
      shapes: [poly([400, 150], [515, 350], [285, 350]), poly([400, 390], [285, 190], [515, 190])], fixed: [],
      target: X(0, 1),
      hint: ['Ustaw oba trójkąty', 'Zaznacz oba', 'Wyklucz'] },
    { name: 'Wieża',
      desc: 'Najpierw ustaw mur na konturze, potem rozmieść na nim blanki, okno i drzwi i wytnij je wszystkie jednym ruchem.',
      shapes: [rect(290, 130, 220, 310), rect(320, 130, 40, 45), rect(380, 130, 40, 45), rect(440, 130, 40, 45),
               circle(400, 255, 20), circle(400, 375, 35), rect(365, 375, 70, 65)], fixed: [],
      target: M(0, 1, 2, 3, 4, 5, 6),
      hint: ['Ustaw mur i wszystkie wycięcia w konturze', 'Zaznacz wszystko (mur leży najniżej)', 'Odejmij przód'] },
    { name: 'Tarcza strzelnicza',
      desc: 'Cztery koła o wspólnym środku. Wykluczanie zostawia co drugi pierścień.',
      shapes: [circle(400, 250, 132), circle(400, 250, 99), circle(400, 250, 66), circle(400, 250, 33)], fixed: [],
      target: X(0, 1, 2, 3),
      hint: ['Ustaw koła współśrodkowo', 'Zaznacz wszystko', 'Wyklucz'] },
    { name: 'Ser',
      desc: 'Klin sera z dziurami. Najpierw rozmieść dziury, potem wytnij je wszystkie naraz.',
      shapes: [poly([200, 400], [600, 400], [600, 220]), circle(480, 340, 25), circle(540, 300, 18), circle(560, 370, 15), circle(360, 370, 20)], fixed: [],
      target: M(0, 1, 2, 3, 4),
      hint: ['Ustaw klin i dziury', 'Zaznacz wszystko', 'Odejmij przód'] },
    { name: 'Okno',
      desc: 'Rama okna powstaje z prostokąta, z którego wycinasz cztery szyby.',
      shapes: [rect(250, 130, 300, 280), rect(270, 150, 120, 115), rect(410, 150, 120, 115), rect(270, 285, 120, 105), rect(410, 285, 120, 105)], fixed: [],
      target: M(0, 1, 2, 3, 4),
      hint: ['Ustaw ramę i szyby', 'Zaznacz wszystko', 'Odejmij przód'] },
    { name: 'Chmurka',
      desc: 'Trzy kłęby i zaokrąglona podstawa tworzą jedną chmurę.',
      shapes: [circle(320, 260, 70), circle(410, 220, 90), circle(500, 265, 65), rect(250, 260, 320, 90, 45)], fixed: [],
      target: U(0, 1, 2, 3),
      hint: ['Ustaw kłęby i podstawę', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Lody',
      desc: 'Wafel, gałka i wisienka na czubku.',
      shapes: [poly([310, 250], [490, 250], [400, 450]), circle(400, 215, 95), circle(400, 108, 22)], fixed: [],
      target: U(0, 1, 2),
      hint: ['Ustaw wafel, gałkę i wisienkę', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Kwiatek',
      desc: 'Ułóż sześć płatków i środek kwiatka. Płatki zlewają się w jeden kształt, a środek ma zostać pusty.',
      shapes: [...petals, circle(400, 250, 48)], fixed: [],
      target: M(U(0, 1, 2, 3, 4, 5), 6),
      hint: ['Ustaw płatki na konturze (każdy pasuje w dowolne miejsce) i środek w dziurze', 'Zaznacz płatki (bez środka) → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Dom',
      desc: 'Najpierw połącz ściany z dachem, dopiero potem wytnij drzwi i okna.',
      shapes: [rect(280, 250, 240, 190), poly([250, 255], [400, 130], [550, 255]), rect(375, 350, 50, 90), rect(305, 290, 45, 45), rect(450, 290, 45, 45)], fixed: [],
      target: M(U(0, 1), 2, 3, 4),
      hint: ['Ustaw wszystkie elementy', 'Ściany + dach → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Kotek',
      desc: 'Głowa i dwa uszy to jeden kształt, a oczy to dziury.',
      shapes: [circle(400, 280, 130), poly([290, 230], [300, 110], [380, 170]), poly([510, 230], [500, 110], [420, 170]), circle(355, 270, 16), circle(445, 270, 16)], fixed: [],
      target: M(U(0, 1, 2), 3, 4),
      hint: ['Ustaw głowę, uszy i oczy', 'Głowa + uszy → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Prezent',
      desc: 'Pudełko z pokrywką przecinają dwie wstążki — w gotowym kształcie są szczelinami.',
      shapes: [rect(280, 250, 240, 180), rect(260, 210, 280, 50), rect(390, 210, 20, 220), rect(280, 330, 240, 16)], fixed: [],
      target: M(U(0, 1), 2, 3),
      hint: ['Ustaw pudełko, pokrywkę i wstążki', 'Pudełko + pokrywka → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Żarówka',
      desc: 'Bańka i trzonek to jeden kształt. Paski na trzonku to szczeliny — mogą wystawać poza trzonek.',
      shapes: [circle(400, 220, 110), rect(355, 300, 90, 90), rect(350, 340, 100, 10), rect(350, 365, 100, 10)], fixed: [],
      target: M(U(0, 1), 2, 3),
      hint: ['Ustaw bańkę, trzonek i paski', 'Bańka + trzonek → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Klucz',
      desc: 'Uchwyt klucza to pierścień. Wytnij go najpierw, a dopiero potem dołącz trzon i ząbki.',
      shapes: [circle(280, 250, 70), circle(280, 250, 30), rect(340, 235, 230, 30), rect(500, 265, 20, 40), rect(540, 265, 20, 40)], fixed: [],
      target: U(M(0, 1), 2, 3, 4),
      hint: ['Ustaw wszystkie elementy', 'Duże + małe koło → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Kubek',
      desc: 'Ucho kubka to pierścień przyklejony do boku naczynia.',
      shapes: [rect(300, 180, 170, 230, 20), circle(510, 295, 70), circle(510, 295, 38)], fixed: [],
      target: U(0, M(1, 2)),
      hint: ['Ustaw kubek i oba koła ucha', 'Duże + małe koło → Odejmij przód', 'Kubek + ucho → Suma'] },
    { name: 'Puzzel',
      desc: 'Kwadrat z dwoma wypustkami i jednym wcięciem. Wszystkie koła są takie same.',
      shapes: [rect(300, 180, 200, 200), circle(520, 280, 35), circle(400, 400, 35), circle(400, 180, 35)], fixed: [],
      target: M(U(0, 1, 2), 3),
      hint: ['Ustaw kwadrat i trzy koła', 'Kwadrat + dwie wypustki → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Samochód',
      desc: 'Karoseria, kabina i koła to jeden kształt, a szyby to wycięcia w kabinie.',
      shapes: [rect(220, 270, 360, 90, 20), rect(300, 195, 190, 85, 20), circle(300, 365, 40), circle(500, 365, 40), rect(320, 212, 70, 50), rect(405, 212, 65, 50)], fixed: [],
      target: M(U(0, 1, 2, 3), 4, 5),
      hint: ['Ustaw wszystkie elementy', 'Karoseria + kabina + koła → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Buźka',
      desc: 'Oczy i usta to dziury. Usta to połowa koła — przytnij je prostokątem z przerywanego obrysu.',
      shapes: [circle(400, 250, 160), circle(345, 200, 22), circle(455, 200, 22), circle(400, 265, 80), rect(300, 265, 200, 85)], fixed: [], helpers: [4],
      target: M(0, 1, 2, I(3, 4)),
      hint: ['Ustaw twarz, oczy, koło ust i prostokąt na obrysie', 'Koło ust + prostokąt → Część wspólna', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Grzybek',
      desc: 'Kapelusz to połowa koła, a kropki to dziury. Prostokąt-nóż połóż na przerywanym obrysie. Kolejność kroków ma znaczenie.',
      shapes: [rect(362, 250, 76, 170, 20), circle(400, 280, 140), rect(240, 125, 320, 155), circle(340, 215, 22), circle(450, 190, 26)], fixed: [], helpers: [2],
      target: M(U(0, I(1, 2)), 3, 4),
      hint: ['Ustaw nóżkę, duże koło (łuk konturu), prostokąt na przerywanym obrysie i kropki', 'Koło + prostokąt → Część wspólna', 'Nóżka + półkole → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Rybka',
      desc: 'Tułów rybki to wspólna część dwóch kół. Potem dołącz ogon i wytnij oko.',
      shapes: [circle(380, 320, 120), circle(380, 180, 120), poly([470, 250], [560, 195], [560, 305]), circle(325, 240, 11)], fixed: [],
      target: M(U(I(0, 1), 2), 3),
      hint: ['Ustaw oba koła, ogon i oko', 'Dwa koła → Część wspólna', 'Tułów + ogon → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Oko',
      desc: 'Kształt oka to część wspólna dwóch kół. Tęczówka to pierścień wycięty z oka — źrenica zostaje.',
      shapes: [circle(400, 320, 120), circle(400, 180, 120), circle(400, 250, 45), circle(400, 250, 22)], fixed: [],
      target: M(I(0, 1), M(2, 3)),
      hint: ['Ustaw wszystkie koła', 'Dwa duże koła → Część wspólna', 'Tęczówka + źrenica → Odejmij przód', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Rakieta',
      desc: 'Kadłub to część wspólna dwóch kół, do niego dochodzą stateczniki, a na końcu wycinasz okienko.',
      shapes: [circle(340, 260, 120), circle(460, 260, 120), poly([352, 290], [310, 400], [380, 350]), poly([448, 290], [490, 400], [420, 350]), circle(400, 225, 22)], fixed: [],
      target: M(U(I(0, 1), 2, 3), 4),
      hint: ['Ustaw koła, stateczniki i okienko', 'Dwa koła → Część wspólna', 'Kadłub + stateczniki → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Parasol',
      desc: 'Czasza to połowa koła (przytnij ją prostokątem z obrysu) z trzema falami wyciętymi od dołu. Rączkę dołączasz na końcu.',
      shapes: [circle(400, 290, 140), rect(250, 140, 300, 150), circle(330, 290, 36), circle(400, 290, 36), circle(470, 290, 36), rect(393, 260, 14, 150, 7)], fixed: [], helpers: [1],
      target: U(M(I(0, 1), 2, 3, 4), 5),
      hint: ['Ustaw koło, prostokąt na obrysie, trzy małe koła i rączkę', 'Koło + prostokąt → Część wspólna', 'Czasza + małe koła → Odejmij przód', 'Czasza + rączka → Suma'] },
    { name: 'Kłódka',
      desc: 'Pałąk to pierścień przycięty od dołu prostokątem-nożem (połóż go na przerywanym obrysie), a dziurka od klucza przebija całą kłódkę.',
      shapes: [rect(290, 260, 220, 160, 22), circle(400, 260, 95), circle(400, 260, 58), rect(285, 140, 230, 120),
               circle(400, 318, 20), poly([390, 322], [410, 322], [417, 385], [383, 385])], fixed: [], helpers: [3],
      target: M(U(0, I(M(1, 2), 3)), 4, 5),
      hint: ['Ustaw korpus, oba koła współśrodkowo na pałąku, nóż na przerywanym obrysie i dziurkę od klucza', 'Duże + małe koło → Odejmij przód', 'Pierścień + nóż → Część wspólna', 'Korpus + pałąk → Suma', 'Zaznacz wszystko → Odejmij przód'] },

    // ===== nowe zadania =====
    // --- samouczek ---
    { name: 'Pierścień',
      desc: 'Połóż małe koło dokładnie na środku dużego i wytnij je. Kształt leżący wyżej zawsze wycina dziurę w niższym.',
      shapes: [circle(400, 250, 150), circle(400, 250, 90)], fixed: [0],
      target: M(0, 1),
      hint: ['Ustaw małe koło na środku', 'Zaznacz oba (Ctrl+A)', 'Odejmij przód'] },
    { name: 'Ćwiartka',
      desc: 'Część wspólna zostawia tylko to, co leży pod oboma kształtami. Kwadrat wyznacza, która ćwiartka koła zostanie.',
      shapes: [circle(300, 250, 190), rect(300, 60, 190, 190)], fixed: [0],
      target: I(0, 1),
      hint: ['Ustaw kwadrat na konturze ćwiartki', 'Zaznacz oba', 'Część wspólna'] },
    { name: 'Dwa kwadraty',
      desc: 'Wykluczanie zostawia wszystko poza miejscem, w którym kształty się nakładają.',
      shapes: [rect(250, 130, 200, 200), rect(350, 230, 200, 200)], fixed: [0],
      target: X(0, 1),
      hint: ['Ustaw drugi kwadrat na konturze', 'Zaznacz oba', 'Wyklucz'] },
    { name: 'Oczko',
      desc: 'Pierwsze zadanie w dwóch krokach: najpierw zrób pierścień, potem dołącz do niego kropkę na środku.',
      shapes: [circle(400, 250, 150), circle(400, 250, 100), circle(400, 250, 45)], fixed: [0],
      target: U(M(0, 1), 2),
      hint: ['Ustaw średnie koło, a potem kropkę na środku', 'Zaznacz duże i średnie koło (Shift + klik) → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    // --- łatwe ---
    { name: 'Gąsienica',
      desc: 'Cztery jednakowe segmenty i większa głowa. Segmenty pasują w każde miejsce tułowia.',
      shapes: [circle(180, 265, 55), circle(280, 245, 55), circle(380, 265, 55), circle(480, 245, 55), circle(590, 225, 70)], fixed: [],
      target: U(0, 1, 2, 3, 4),
      hint: ['Ustaw segmenty i głowę', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Strzałka',
      desc: 'Prostokątny trzon i trójkątny grot.',
      shapes: [rect(180, 210, 280, 80), poly([440, 130], [640, 250], [440, 370])], fixed: [],
      target: U(0, 1),
      hint: ['Ustaw trzon i grot', 'Zaznacz oba', 'Suma'] },
    { name: 'Litera T',
      desc: 'Daszek i nóżka litery T.',
      shapes: [rect(220, 110, 360, 80), rect(355, 185, 90, 275)], fixed: [],
      target: U(0, 1),
      hint: ['Ustaw oba prostokąty', 'Zaznacz oba', 'Suma'] },
    { name: 'Plus',
      desc: 'Dwa skrzyżowane prostokąty. Tym razem środek ma zostać pełny.',
      shapes: [rect(230, 190, 340, 120), rect(340, 80, 120, 340)], fixed: [],
      target: U(0, 1),
      hint: ['Ustaw oba prostokąty', 'Zaznacz oba', 'Suma (nie Wyklucz!)'] },
    { name: 'Chatka',
      desc: 'Ściany, dach i komin w jednym kształcie.',
      shapes: [rect(270, 250, 260, 190), poly([240, 255], [400, 120], [560, 255]), rect(470, 140, 40, 90)], fixed: [],
      target: U(0, 1, 2),
      hint: ['Ustaw ściany, dach i komin', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Kapelusz',
      desc: 'Zaokrąglona główka kapelusza i szerokie rondo.',
      shapes: [rect(330, 150, 140, 200, 20), rect(220, 330, 360, 40, 20)], fixed: [],
      target: U(0, 1),
      hint: ['Ustaw główkę i rondo', 'Zaznacz oba', 'Suma'] },
    { name: 'Serce',
      desc: 'Dwa koła i trójkąt skierowany ostrzem w dół.',
      shapes: [circle(335, 205, 80), circle(465, 205, 80), poly([262, 240], [538, 240], [400, 430])], fixed: [],
      target: U(0, 1, 2),
      hint: ['Ustaw koła i trójkąt', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Guzik',
      desc: 'Cztery dziurki w guziku. Małe koła pasują w każdą z nich.',
      shapes: [circle(400, 250, 150), circle(365, 215, 20), circle(435, 215, 20), circle(365, 285, 20), circle(435, 285, 20)], fixed: [],
      target: M(0, 1, 2, 3, 4),
      hint: ['Ustaw guzik i cztery dziurki', 'Zaznacz wszystko', 'Odejmij przód'] },
    { name: 'Grzebień',
      desc: 'Wytnij siedem szczelin między zębami. Szczeliny mogą wystawać poza grzebień.',
      shapes: [rect(190, 150, 420, 190), ...[225, 275, 325, 375, 425, 475, 525].map(x => rect(x, 250, 22, 110))], fixed: [],
      target: M(0, 1, 2, 3, 4, 5, 6, 7),
      hint: ['Ustaw grzbiet i wszystkie szczeliny', 'Zaznacz wszystko', 'Odejmij przód'] },
    { name: 'Odznaka',
      desc: 'Gwiazda wycięta w kole. Wystarczy jedna operacja — ale która?',
      shapes: [circle(400, 250, 130), star(400, 255, 5, 110, 45)], fixed: [],
      target: X(0, 1),
      hint: ['Ustaw koło i gwiazdę', 'Zaznacz oba', 'Wyklucz albo Odejmij przód'] },
    { name: 'Wachlarz',
      desc: 'Wycinek koła: trójkąt wyznacza, jaka część koła zostanie.',
      shapes: [circle(400, 320, 140), poly([400, 320], [270, 160], [530, 160])], fixed: [],
      target: I(0, 1),
      hint: ['Ustaw koło i trójkąt (wierzchołek w środku koła)', 'Zaznacz oba', 'Część wspólna'] },
    // --- średnie ---
    { name: 'Noc',
      desc: 'Księżyc i gwiazdka. Najpierw wytnij księżyc, potem dołącz gwiazdkę.',
      shapes: [circle(370, 250, 130), circle(430, 215, 110), star(540, 350, 5, 38, 16)], fixed: [],
      target: U(M(0, 1), 2),
      hint: ['Ustaw oba koła i gwiazdkę', 'Duże + mniejsze koło → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Pierścionek',
      desc: 'Obrączka z kamieniem. Kolejność ma znaczenie: wytnij dziurę, zanim dołączysz kamień.',
      shapes: [circle(400, 290, 130), circle(400, 290, 95), poly([400, 110], [450, 160], [400, 205], [350, 160])], fixed: [],
      target: U(M(0, 1), 2),
      hint: ['Ustaw oba koła i kamień', 'Duże + małe koło → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Litera A',
      desc: 'Duży trójkąt, z którego wycinasz trójkątne oczko i trapez między nóżkami.',
      shapes: [poly([400, 100], [610, 440], [190, 440]), poly([400, 250], [445, 330], [355, 330]), poly([330, 380], [470, 380], [512, 450], [288, 450])], fixed: [],
      target: M(0, 1, 2),
      hint: ['Ustaw trójkąt, oczko i wycięcie u dołu', 'Zaznacz wszystko', 'Odejmij przód'] },
    { name: 'Miś',
      desc: 'Głowa z uszami to jeden kształt, a oczy są dziurami.',
      shapes: [circle(400, 270, 130), circle(295, 160, 50), circle(505, 160, 50), circle(350, 250, 16), circle(450, 250, 16)], fixed: [],
      target: M(U(0, 1, 2), 3, 4),
      hint: ['Ustaw głowę, uszy i oczy', 'Głowa + uszy → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Budzik',
      desc: 'Tarcza z dwoma dzwonkami. Środek tarczy ma być pusty.',
      shapes: [circle(400, 280, 130), circle(300, 160, 45), circle(500, 160, 45), circle(400, 280, 100)], fixed: [],
      target: M(U(0, 1, 2), 3),
      hint: ['Ustaw tarczę, dzwonki i środek', 'Tarcza + dzwonki → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Zegar',
      desc: 'Obręcz zegara, a w środku wskazówki. Wskazówki nie dotykają obręczy — to nic, nadal są częścią kształtu.',
      shapes: [circle(400, 250, 130), circle(400, 250, 105), rect(394, 160, 12, 95), rect(395, 244, 75, 12), circle(400, 250, 14)], fixed: [],
      target: U(M(0, 1), 2, 3, 4),
      hint: ['Ustaw oba koła, wskazówki i środek', 'Duże + mniejsze koło → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Statek',
      desc: 'Kadłub, nadbudówka i komin, a w nadbudówce dwa okrągłe okienka.',
      shapes: [poly([180, 330], [620, 330], [540, 420], [260, 420]), rect(300, 230, 200, 105), rect(430, 150, 40, 85), circle(350, 280, 18), circle(450, 280, 18)], fixed: [],
      target: M(U(0, 1, 2), 3, 4),
      hint: ['Ustaw wszystkie elementy', 'Kadłub + nadbudówka + komin → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Duszek',
      desc: 'Głowa i ciało duszka to jeden kształt. Trzy koła wycinają falisty dół, dwa mniejsze — oczy.',
      shapes: [circle(400, 210, 120), rect(280, 210, 240, 200), circle(320, 410, 40), circle(400, 410, 40), circle(480, 410, 40), circle(355, 200, 20), circle(445, 200, 20)], fixed: [],
      target: M(U(0, 1), 2, 3, 4, 5, 6),
      hint: ['Ustaw wszystkie elementy', 'Koło + prostokąt → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Zębatka',
      desc: 'Koło i cztery belki tworzą zęby. Na koniec wytnij otwór na oś.',
      shapes: [circle(400, 250, 90), rect(380, 130, 40, 240), rect(280, 230, 240, 40),
               poly([329, 349], [301, 321], [471, 151], [499, 179]), poly([471, 349], [499, 321], [329, 151], [301, 179]), circle(400, 250, 35)], fixed: [],
      target: M(U(0, 1, 2, 3, 4), 5),
      hint: ['Ustaw koło, cztery belki i otwór', 'Koło + belki → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    // --- trudne ---
    { name: 'Trzy obręcze',
      desc: 'Trzy splecione pierścienie. Każdy pierścień wytnij osobno, dopiero potem połącz je w całość.',
      shapes: [circle(290, 210, 80), circle(400, 290, 80), circle(510, 210, 80), circle(290, 210, 62), circle(400, 290, 62), circle(510, 210, 62)], fixed: [],
      target: U(M(0, 3), M(1, 4), M(2, 5)),
      hint: ['Ustaw duże i małe koła współśrodkowo', 'Każda para duże + małe → Odejmij przód (trzy razy)', 'Zaznacz wszystko → Suma'] },
    { name: 'Jabłko',
      desc: 'Owoc z dwóch kół z ugryzieniem, liść jako część wspólna dwóch kół i ogonek.',
      shapes: [circle(350, 295, 120), circle(450, 295, 120), circle(590, 240, 55), circle(420, 140, 40), circle(450, 100, 40), rect(392, 110, 16, 80)], fixed: [],
      target: U(M(U(0, 1), 2), I(3, 4), 5),
      hint: ['Ustaw owoc, ugryzienie, oba koła liścia i ogonek', 'Dwa duże koła → Suma', 'Owoc + ugryzienie → Odejmij przód', 'Dwa koła liścia → Część wspólna', 'Zaznacz wszystko → Suma'] },
    { name: 'Ptaszek',
      desc: 'Tułów, głowa i dziób to jeden kształt, oko jest dziurą, a skrzydło powstaje przez wykluczenie.',
      shapes: [circle(380, 300, 110), circle(485, 190, 60), poly([535, 175], [610, 195], [535, 215]), circle(500, 180, 10), circle(300, 280, 70)], fixed: [],
      target: X(M(U(0, 1, 2), 3), 4),
      hint: ['Ustaw tułów, głowę, dziób, oko i skrzydło', 'Tułów + głowa + dziób → Suma', 'Ptaszek + oko → Odejmij przód', 'Zaznacz wszystko → Wyklucz'] },
    { name: 'Sowa',
      desc: 'Ciało z uszami, wielkie oczy jako dziury, a w nich źrenice.',
      shapes: [rect(290, 160, 220, 280, 100), poly([290, 230], [300, 110], [370, 175]), poly([510, 230], [500, 110], [430, 175]),
               circle(350, 250, 45), circle(450, 250, 45), circle(350, 255, 18), circle(450, 255, 18)], fixed: [],
      target: U(M(U(0, 1, 2), 3, 4), 5, 6),
      hint: ['Ustaw ciało, uszy, oczy i źrenice', 'Ciało + uszy → Suma', 'Sowa + oczy → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Bałwanek z kapeluszem',
      desc: 'Trzy kule z dziurkami-guzikami i kapelusz z dwóch prostokątów.',
      shapes: [circle(400, 390, 85), circle(400, 255, 65), circle(400, 150, 48), circle(400, 235, 9), circle(400, 270, 9), circle(400, 380, 9),
               rect(335, 100, 130, 14), rect(365, 40, 70, 65)], fixed: [],
      target: U(M(U(0, 1, 2), 3, 4, 5), 6, 7),
      hint: ['Ustaw kule, guziki i kapelusz', 'Trzy kule → Suma', 'Bałwanek + guziki → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Litera B',
      desc: 'Grzbiet litery i dwa brzuszki. Brzuszki to połówki kół: przytnij je prostokątami z przerywanych obrysów.',
      shapes: [rect(270, 130, 90, 290), circle(360, 200, 70), rect(360, 130, 70, 140), circle(360, 345, 75), rect(360, 270, 75, 150),
               circle(360, 200, 28), circle(360, 345, 33)], fixed: [], helpers: [2, 4],
      target: M(U(0, I(1, 2), I(3, 4)), 5, 6),
      hint: ['Ustaw grzbiet, koła, prostokąty na obrysach i dziurki', 'Górne koło + prostokąt → Część wspólna', 'Dolne koło + prostokąt → Część wspólna', 'Grzbiet + brzuszki → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Zamek',
      desc: 'Mur z dwiema wieżami, blanki na wieżach i łukowa brama. Bramę zbuduj z prostokąta i koła, zanim ją wytniesz.',
      shapes: [rect(250, 250, 300, 190), rect(190, 180, 90, 260), rect(520, 180, 90, 260), rect(360, 350, 80, 95), circle(400, 350, 40),
               rect(212, 180, 20, 25), rect(248, 180, 20, 25), rect(532, 180, 20, 25), rect(568, 180, 20, 25)], fixed: [],
      target: M(U(0, 1, 2), U(3, 4), 5, 6, 7, 8),
      hint: ['Ustaw mur, wieże, części bramy i blanki', 'Mur + wieże → Suma', 'Prostokąt bramy + koło → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Yin i yang',
      desc: 'Połowa koła (przytnij je prostokątem z obrysu), dołączona górna kula, wycięta dolna, a na końcu dwie kropki.',
      shapes: [circle(400, 250, 150), rect(250, 100, 150, 300), circle(400, 175, 75), circle(400, 325, 75), circle(400, 175, 22), circle(400, 325, 22)], fixed: [], helpers: [1],
      target: U(M(U(I(0, 1), 2), 3, 4), 5),
      hint: ['Ustaw duże koło, prostokąt na obrysie, dwa średnie i dwa małe koła', 'Duże koło + prostokąt → Część wspólna', 'Półkole + górne średnie koło → Suma', 'Kształt + dolne średnie + górna kropka → Odejmij przód', 'Zaznacz wszystko → Suma'] },

    // ===== kolejne zadania =====
    // --- łatwe ---
    { name: 'Ołówek',
      desc: 'Gumka, korpus i zaostrzony grafit w jednym kształcie.',
      shapes: [rect(200, 210, 300, 80), poly([498, 210], [600, 250], [498, 290]), rect(165, 210, 50, 80, 15)], fixed: [],
      target: U(0, 1, 2),
      hint: ['Ustaw korpus, grafit i gumkę', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Młotek',
      desc: 'Obuch i trzonek.',
      shapes: [rect(260, 130, 200, 70, 10), rect(345, 190, 30, 270, 10)], fixed: [],
      target: U(0, 1),
      hint: ['Ustaw obuch i trzonek', 'Zaznacz oba', 'Suma'] },
    { name: 'Lizak',
      desc: 'Okrągły cukierek na patyku.',
      shapes: [circle(400, 190, 110), rect(390, 290, 20, 180)], fixed: [],
      target: U(0, 1),
      hint: ['Ustaw cukierek i patyk', 'Zaznacz oba', 'Suma'] },
    { name: 'Drzewo',
      desc: 'Trzy kule korony i pień. Mniejsze kule pasują po obu stronach.',
      shapes: [circle(400, 170, 90), circle(330, 240, 75), circle(470, 240, 75), rect(380, 280, 40, 170)], fixed: [],
      target: U(0, 1, 2, 3),
      hint: ['Ustaw koronę i pień', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Litera L',
      desc: 'Pionowa i pozioma belka.',
      shapes: [rect(260, 110, 90, 330), rect(260, 350, 280, 90)], fixed: [],
      target: U(0, 1),
      hint: ['Ustaw obie belki', 'Zaznacz oba', 'Suma'] },
    { name: 'Litera H',
      desc: 'Dwie jednakowe nóżki i poprzeczka między nimi.',
      shapes: [rect(240, 110, 90, 330), rect(470, 110, 90, 330), rect(320, 240, 160, 70)], fixed: [],
      target: U(0, 1, 2),
      hint: ['Ustaw nóżki i poprzeczkę', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Krata',
      desc: 'Dwie belki pionowe i dwie poziome. Wszystkie skrzyżowania mają być pełne.',
      shapes: [rect(320, 110, 50, 330), rect(430, 110, 50, 330), rect(220, 200, 360, 50), rect(220, 300, 360, 50)], fixed: [],
      target: U(0, 1, 2, 3),
      hint: ['Ustaw wszystkie belki', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Kaktus',
      desc: 'Pień i dwa ramiona, każde z dwóch zaokrąglonych prostokątów.',
      shapes: [rect(360, 140, 80, 300, 40), rect(270, 230, 100, 40, 20), rect(270, 170, 40, 100, 20), rect(430, 270, 100, 40, 20), rect(490, 210, 40, 100, 20)], fixed: [],
      target: U(0, 1, 2, 3, 4),
      hint: ['Ustaw pień i ramiona', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Słońce',
      desc: 'Tarcza i osiem promieni. Każdy promień pasuje w dowolne miejsce o tym samym kierunku.',
      shapes: [circle(400, 250, 90), ...[0, 45, 90, 135, 180, 225, 270, 315].map(a => ray(400, 250, a, 80, 175))], fixed: [],
      target: U(0, 1, 2, 3, 4, 5, 6, 7, 8),
      hint: ['Ustaw tarczę i promienie', 'Zaznacz wszystko', 'Suma'] },
    { name: 'Kostka',
      desc: 'Kostka do gry z pięcioma oczkami.',
      shapes: [rect(270, 120, 260, 260, 30), circle(330, 180, 22), circle(470, 180, 22), circle(400, 250, 22), circle(330, 320, 22), circle(470, 320, 22)], fixed: [],
      target: M(0, 1, 2, 3, 4, 5),
      hint: ['Ustaw kostkę i oczka', 'Zaznacz wszystko', 'Odejmij przód'] },
    { name: 'Iluminator',
      desc: 'Okrągłe okno z krzyżem ramy. Cztery szyby wycinasz jednym ruchem.',
      shapes: [circle(400, 250, 150), rect(305, 155, 85, 85), rect(410, 155, 85, 85), rect(305, 260, 85, 85), rect(410, 260, 85, 85)], fixed: [],
      target: M(0, 1, 2, 3, 4),
      hint: ['Ustaw koło i cztery szyby', 'Zaznacz wszystko', 'Odejmij przód'] },
    // --- średnie ---
    { name: 'Torba',
      desc: 'Korpus torby i ucho w kształcie pierścienia.',
      shapes: [rect(260, 200, 280, 230, 20), circle(400, 200, 90), circle(400, 200, 60)], fixed: [],
      target: U(0, M(1, 2)),
      hint: ['Ustaw korpus i oba koła ucha', 'Duże + małe koło → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Robot',
      desc: 'Głowa z anteną, a w niej oczy i usta jako otwory.',
      shapes: [rect(280, 170, 240, 200, 30), rect(392, 100, 16, 80), circle(400, 95, 20), rect(325, 220, 50, 50, 10), rect(425, 220, 50, 50, 10), rect(340, 310, 120, 20, 10)], fixed: [],
      target: M(U(0, 1, 2), 3, 4, 5),
      hint: ['Ustaw głowę, antenę, oczy i usta', 'Głowa + antena + kulka → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Telewizor',
      desc: 'Obudowa z pustym ekranem i dwie nóżki.',
      shapes: [rect(230, 150, 340, 240, 30), rect(260, 180, 280, 180, 20), rect(280, 385, 30, 45), rect(490, 385, 30, 45)], fixed: [],
      target: U(M(0, 1), 2, 3),
      hint: ['Ustaw obudowę, ekran i nóżki', 'Obudowa + ekran → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Ślimak',
      desc: 'Muszla to pierścień z kropką w środku, do tego ciało i czułek.',
      shapes: [circle(360, 250, 120), circle(360, 250, 75), circle(360, 250, 35), rect(240, 330, 380, 60, 30), rect(575, 270, 12, 70, 6)], fixed: [],
      target: U(M(0, 1), 2, 3, 4),
      hint: ['Ustaw koła muszli, ciało i czułek', 'Duże + średnie koło → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Lupa',
      desc: 'Oprawka szkła to pierścień, rączka jest ukośna.',
      shapes: [circle(360, 220, 120), circle(360, 220, 90), poly([435, 315], [455, 295], [575, 415], [555, 435])], fixed: [],
      target: U(M(0, 1), 2),
      hint: ['Ustaw oba koła i rączkę', 'Duże + małe koło → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Słuchawki',
      desc: 'Pałąk to górna połowa pierścienia — dolną część usuwa prostokąt z przerywanego obrysu. Potem dołącz nauszniki.',
      shapes: [circle(400, 290, 120), circle(400, 290, 96), rect(270, 290, 260, 140), rect(265, 270, 50, 110, 18), rect(485, 270, 50, 110, 18)], fixed: [], helpers: [2],
      target: U(M(0, 1, 2), 3, 4),
      hint: ['Ustaw oba koła, prostokąt na obrysie i nauszniki', 'Duże koło + małe koło + prostokąt → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Gitara',
      desc: 'Pudło z dwóch kół, gryf i główka. Otwór rezonansowy wycinasz na końcu.',
      shapes: [circle(280, 280, 110), circle(400, 280, 85), rect(460, 265, 180, 30), rect(620, 250, 50, 60, 10), circle(330, 280, 35)], fixed: [],
      target: M(U(0, 1, 2, 3), 4),
      hint: ['Ustaw pudło, gryf, główkę i otwór', 'Pudło + gryf + główka → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Kaczka',
      desc: 'Tułów, głowa, dziób i ogonek to jeden kształt, a oko jest dziurą.',
      shapes: [rect(230, 260, 300, 150, 75), circle(470, 200, 70), poly([525, 195], [600, 215], [525, 235]), poly([240, 310], [190, 230], [290, 285]), circle(485, 185, 11)], fixed: [],
      target: M(U(0, 1, 2, 3), 4),
      hint: ['Ustaw wszystkie elementy', 'Tułów + głowa + dziób + ogon → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Ciężarówka',
      desc: 'Skrzynia, kabina i koła, a w kabinie okno.',
      shapes: [rect(180, 180, 300, 170, 10), rect(470, 230, 140, 120, 20), circle(270, 360, 45), circle(530, 360, 45), rect(505, 250, 70, 50, 8)], fixed: [],
      target: M(U(0, 1, 2, 3), 4),
      hint: ['Ustaw wszystkie elementy', 'Skrzynia + kabina + koła → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Dzwon',
      desc: 'Górna połowa koła (przytnij ją prostokątem z obrysu), korpus, brzeg i serce dzwonu.',
      shapes: [circle(400, 240, 130), rect(270, 110, 260, 130), rect(270, 240, 260, 130), rect(230, 360, 340, 30, 15), circle(400, 410, 25)], fixed: [], helpers: [1],
      target: U(I(0, 1), 2, 3, 4),
      hint: ['Ustaw koło, prostokąt na obrysie, korpus, brzeg i serce', 'Koło + prostokąt z obrysu → Część wspólna', 'Zaznacz wszystko → Suma'] },
    { name: 'Słoń',
      desc: 'Głowa, wielkie uszy i trąba, a oczy to dziury.',
      shapes: [circle(400, 230, 95), circle(275, 200, 100), circle(525, 200, 100), rect(372, 270, 56, 180, 28), circle(368, 215, 13), circle(432, 215, 13)], fixed: [],
      target: M(U(0, 1, 2, 3), 4, 5),
      hint: ['Ustaw głowę, uszy, trąbę i oczy', 'Głowa + uszy + trąba → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Myszka',
      desc: 'Głowa i uszy, a w uszach okrągłe otwory. Na koniec wytnij oczy.',
      shapes: [circle(400, 290, 120), circle(290, 170, 70), circle(510, 170, 70), circle(290, 170, 40), circle(510, 170, 40), circle(360, 280, 14), circle(440, 280, 14)], fixed: [],
      target: M(U(0, 1, 2), 3, 4, 5, 6),
      hint: ['Ustaw głowę, uszy, otwory w uszach i oczy', 'Głowa + uszy → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    // --- trudne ---
    { name: 'Filiżanka',
      desc: 'Czarka to dolna połowa koła (prostokąt z obrysu), ucho to pierścień, do tego spodek.',
      shapes: [circle(380, 230, 140), rect(240, 230, 280, 140), circle(520, 280, 50), circle(520, 280, 30), rect(220, 365, 320, 20, 10)], fixed: [], helpers: [1],
      target: U(I(0, 1), M(2, 3), 4),
      hint: ['Ustaw koło, prostokąt na obrysie, koła ucha i spodek', 'Koło + prostokąt → Część wspólna', 'Koła ucha → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Kotwica',
      desc: 'Oczko u góry, trzon z poprzeczką i łuk na dole: pierścień przycięty prostokątem z obrysu, z grotami na końcach.',
      shapes: [circle(400, 120, 40), circle(400, 120, 22), rect(388, 150, 24, 240), rect(320, 180, 160, 22),
               circle(400, 300, 120), circle(400, 300, 98), rect(275, 300, 250, 130), poly([263, 308], [319, 308], [291, 262]), poly([481, 308], [537, 308], [509, 262])], fixed: [], helpers: [6],
      target: U(M(0, 1), 2, 3, I(M(4, 5), 6), 7, 8),
      hint: ['Ustaw wszystkie elementy (prostokąt na przerywanym obrysie)', 'Małe koła u góry → Odejmij przód', 'Duże koła → Odejmij przód', 'Duży pierścień + prostokąt → Część wspólna', 'Zaznacz wszystko → Suma'] },
    { name: 'Pszczoła',
      desc: 'Tułów to część wspólna dwóch kół. Wytnij w nim paski, potem dołącz skrzydełka i żądło.',
      shapes: [circle(400, 190, 130), circle(400, 330, 130), rect(360, 150, 30, 220), rect(430, 150, 30, 220), circle(360, 170, 50), circle(440, 170, 50), poly([505, 250], [555, 260], [505, 270])], fixed: [],
      target: U(M(I(0, 1), 2, 3), 4, 5, 6),
      hint: ['Ustaw oba duże koła, paski, skrzydła i żądło', 'Dwa duże koła → Część wspólna', 'Tułów + paski → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Zegarek',
      desc: 'Koperta z paskami i koronką, w środku pusta tarcza ze wskazówkami. Uważaj na kolejność!',
      shapes: [circle(400, 250, 110), circle(400, 250, 88), rect(340, 60, 120, 110, 15), rect(340, 330, 120, 110, 15), rect(505, 235, 25, 30, 5), rect(395, 180, 10, 75), rect(395, 245, 60, 10)], fixed: [],
      target: U(M(U(0, 2, 3, 4), 1), 5, 6),
      hint: ['Ustaw wszystkie elementy', 'Koperta + paski + koronka (bez tarczy) → Suma', 'Kształt + tarcza → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Ośmiornica',
      desc: 'Głowa i spódnica to jeden kształt, szczeliny dzielą macki, oczy są dziurami, a w nich źrenice.',
      shapes: [circle(400, 190, 120), rect(280, 190, 240, 170), rect(332, 280, 16, 90), rect(392, 280, 16, 90), rect(452, 280, 16, 90),
               circle(350, 190, 26), circle(450, 190, 26), circle(355, 195, 10), circle(455, 195, 10)], fixed: [],
      target: U(M(U(0, 1), 2, 3, 4, 5, 6), 7, 8),
      hint: ['Ustaw wszystkie elementy', 'Głowa + spódnica → Suma', 'Kształt + szczeliny + oczy → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'Koszykówka',
      desc: 'Piłka z liniami: proste to prostokąty, a boczne łuki to pierścienie, które musisz najpierw wyciąć.',
      shapes: [circle(400, 250, 115), rect(394, 135, 12, 230), rect(285, 244, 230, 12), circle(250, 250, 90), circle(550, 250, 90), circle(250, 250, 78), circle(550, 250, 78)], fixed: [],
      target: M(0, 1, 2, M(3, 5), M(4, 6)),
      hint: ['Ustaw piłkę, linie i koła łuków', 'Lewe duże + lewe małe koło → Odejmij przód', 'Prawe duże + prawe małe koło → Odejmij przód', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Aparat',
      desc: 'Korpus z wizjerem, otwór obiektywu z soczewką w środku i lampa błyskowa.',
      shapes: [rect(220, 180, 360, 230, 30), rect(300, 140, 110, 60, 10), circle(400, 295, 85), circle(400, 295, 55), rect(500, 205, 45, 25, 6)], fixed: [],
      target: U(M(U(0, 1), 2, 4), 3),
      hint: ['Ustaw wszystkie elementy', 'Korpus + wizjer → Suma', 'Kształt + duże koło + lampa → Odejmij przód', 'Zaznacz wszystko → Suma'] },
    { name: 'UFO',
      desc: 'Kopuła to górna połowa koła (prostokąt z obrysu), pod nią talerz z trzema okienkami.',
      shapes: [circle(400, 250, 100), rect(300, 150, 200, 100), rect(220, 240, 360, 70, 35), circle(330, 275, 14), circle(400, 275, 14), circle(470, 275, 14)], fixed: [], helpers: [1],
      target: M(U(I(0, 1), 2), 3, 4, 5),
      hint: ['Ustaw koło, prostokąt na obrysie, talerz i okienka', 'Koło + prostokąt → Część wspólna', 'Kopuła + talerz → Suma', 'Zaznacz wszystko → Odejmij przód'] },
    { name: 'Tęcza',
      desc: 'Cztery koła o wspólnym środku dają pasy, a prostokąt z obrysu zostawia tylko górną połowę.',
      shapes: [circle(400, 330, 130), circle(400, 330, 100), circle(400, 330, 70), circle(400, 330, 40), rect(270, 200, 260, 130)], fixed: [4], helpers: [4],
      target: I(X(0, 1, 2, 3), 4),
      hint: ['Ustaw koła współśrodkowo', 'Cztery koła → Wyklucz', 'Zaznacz wszystko → Część wspólna'] },
    { name: 'Pingwin',
      desc: 'Ciało ze skrzydełkami, biały brzuszek (część wspólna dwóch kół) i oczy — brzuszek i oczy wycinasz razem.',
      shapes: [rect(290, 120, 220, 320, 110), poly([295, 220], [240, 330], [300, 300]), poly([505, 220], [560, 330], [500, 300]),
               circle(330, 320, 110), circle(470, 320, 110), circle(365, 190, 12), circle(435, 190, 12)], fixed: [],
      target: M(U(0, 1, 2), I(3, 4), 5, 6),
      hint: ['Ustaw ciało, skrzydła, koła brzuszka i oczy', 'Koła brzuszka → Część wspólna', 'Ciało + skrzydła → Suma', 'Zaznacz wszystko → Odejmij przód'] },
  ];

  const GROUPS = {
    tutorial: ['pigulka', 'rogalik', 'pierscien', 'soczewka', 'cwiartka', 'ramka', 'dwa-kwadraty', 'oczko'],
    // łatwe: jedna operacja
    easy:     ['strzalka', 'litera-t', 'litera-l', 'plus', 'mlotek', 'lizak', 'kapelusz', 'kropla', 'litera-h', 'balwan',
               'chatka', 'olowek', 'serce', 'lody', 'drzewo', 'chmurka', 'krata', 'gasienica', 'kaktus', 'slonce',
               'most', 'litera-a', 'ser', 'guzik', 'okno', 'iluminator', 'kostka', 'wieza', 'grzebien',
               'wachlarz', 'gwiazdka', 'odznaka', 'tarcza-strzelnicza'],
    // średnie: dwie operacje
    medium:   ['noc', 'pierscionek', 'kubek', 'torba', 'lupa', 'telewizor', 'zegar', 'budzik', 'prezent', 'zarowka',
               'kwiatek', 'dom', 'mis', 'kotek', 'slon', 'myszka', 'robot', 'statek', 'ciezarowka', 'kaczka', 'slimak',
               'gitara', 'klucz', 'duszek', 'zebatka', 'puzzel', 'samochod', 'dzwon', 'sluchawki', 'buzka', 'tecza'],
    // trudne: trzy i więcej operacji, ważna kolejność
    hard:     ['oko', 'filizanka', 'rybka', 'grzybek', 'ufo', 'pingwin', 'koszykowka', 'zamek', 'sowa', 'aparat',
               'zegarek', 'rakieta', 'pszczola', 'ptaszek', 'balwanek-z-kapeluszem', 'parasol', 'osmiornica',
               'trzy-obrecze', 'jablko', 'litera-b', 'kotwica', 'klodka', 'yin-i-yang'],
  };
  Diff.assign('boolean', ALL, GROUPS);

  const OP_ICON = {
    union: '<path d="M6 17a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0M13 17a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0" fill="currentColor"/>',
    minus: '<defs><mask id="mm"><rect width="34" height="34" fill="#fff"/><circle cx="20.5" cy="17" r="7.5" fill="#000"/></mask></defs><circle cx="13.5" cy="17" r="7.5" fill="currentColor" mask="url(#mm)"/><circle cx="20.5" cy="17" r="7.5" fill="none" stroke="currentColor" stroke-dasharray="2 2"/>',
    intersect: '<defs><clipPath id="ci"><circle cx="13.5" cy="17" r="7.5"/></clipPath></defs><circle cx="13.5" cy="17" r="7.5" fill="none" stroke="currentColor" stroke-dasharray="2 2"/><circle cx="20.5" cy="17" r="7.5" fill="none" stroke="currentColor" stroke-dasharray="2 2"/><circle cx="20.5" cy="17" r="7.5" fill="currentColor" clip-path="url(#ci)"/>',
    exclude: '<path d="M6 17a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0M13 17a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0" fill="currentColor" fill-rule="evenodd"/>',
  };
  const opBtn = (op, label, key) => `<button class="op" data-op="${op}" title="${label} (${key})"><svg viewBox="0 0 34 34">${OP_ICON[op]}</svg>${label}<kbd>${key}</kbd></button>`;

  const TEMPLATE = `
  <div class="game mode-boolean fade-in">
    <header>
      <button class="back" data-act="menu">← Wybór trudności</button>
      <h1>Łączenie kształtów <span class="diff-tag" id="diffName"></span></h1>
      <nav class="levels" id="levels"></nav>
    </header>
    <main>
      <div class="info"><h2 id="lvlName"></h2><p id="lvlDesc"></p></div>
      <div class="layout">
        <div class="stage" id="stage">
          <canvas id="board"></canvas>
          <div class="win" id="win">
            <span id="winText">Brawo!</span>
            <button class="btn" id="winStay">Zostań</button>
            <button class="btn primary" id="winNext">Następny poziom <kbd>Enter</kbd></button>
          </div>
        </div>
        <aside>
          <div class="card"><h3>Cel</h3><canvas id="target"></canvas></div>
          <div class="card">
            <h3>Operacje</h3>
            <div class="ops">
              ${opBtn('union', 'Suma', '1')}${opBtn('minus', 'Odejmij przód', '2')}
              ${opBtn('intersect', 'Część wspólna', '3')}${opBtn('exclude', 'Wyklucz', '4')}
            </div>
            <p class="selnote">Kilka kształtów: klik z <b>Shift</b> lub <b>Ctrl</b>, albo zaznacz ramką.</p>
          </div>
          <div class="card">
            <div class="row"><button class="btn" id="bUndo">Cofnij</button><button class="btn" id="bRedo">Ponów</button></div>
            <div class="row"><button class="btn" id="bReset">Od nowa (R)</button></div>
            <div class="row"><button class="btn on" id="bGhost">Kontur (G)</button><button class="btn" id="bHint">Podpowiedź (H)</button></div>
          </div>
          <div class="card"><div class="status" id="status"></div><div class="hint" id="hint"></div></div>
          <div class="card tips">
            <b>Przeciągnij</b> elementy z prawej strony na kontur projektu po lewej — przy celu same „przyskoczą”.
            <b>Ctrl+A</b> zaznacza wszystko, <b>strzałki</b> przesuwają zaznaczenie (z Shift o 10).
            Wyżej leżą kształty dodane później; <b>Odejmij przód</b> wycina je z najniższego.
          </div>
        </aside>
      </div>
    </main>
  </div>`;

  function mount(root, ctx) {
    root.innerHTML = TEMPLATE;
    const $ = id => root.querySelector('#' + id);
    const stage = $('stage'), board = $('board'), bctx = board.getContext('2d');
    const tcv = $('target'), tctx = tcv.getContext('2d');
    const hit = document.createElement('canvas').getContext('2d');
    const progress = Store.data.progress.boolean;
    const LEVELS = Diff.filter(ALL, ctx.diff);
    $('diffName').textContent = Diff.byKey[ctx.diff].name;
    const A = ASSIST[ctx.diff] || ASSIST.easy;
    let R = 1;   // piksele urządzenia na 1 jednostkę planszy

    const newCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };

    function fit() {
      const aw = stage.clientWidth, ah = stage.clientHeight;
      if (!aw || !ah) return;
      const sc = Math.min(aw / W, ah / H);
      board.style.width = Math.floor(W * sc) + 'px';
      board.style.height = Math.floor(H * sc) + 'px';
      const dpr = window.devicePixelRatio || 1;
      const nr = Math.min(3, Math.max(0.5, Math.round(sc * dpr * 4) / 4));
      if (nr !== R || board.width !== Math.round(W * nr)) {
        R = nr; board.width = Math.round(W * R); board.height = Math.round(H * R);
        draw();
      }
      tcv.width = Math.round(tcv.clientWidth * dpr) || 200;
      tcv.height = Math.round(tcv.width * H / ZONE);
      drawTarget();
    }

    const COMP = { union: 'source-over', minus: 'destination-out', intersect: 'destination-in', exclude: 'xor' };

    // maska kształtu (czarna) w skali s; węzeł 'move' = przesunięcie
    function mask(node, s) {
      node.cache = node.cache || {};
      if (node.cache[s]) return node.cache[s];
      const c = newCanvas(Math.round(W * s), Math.round(H * s)), x = c.getContext('2d');
      if (node.path) {
        x.setTransform(s, 0, 0, s, 0, 0); x.fillStyle = '#000'; x.fill(node.path);
      } else if (node.op === 'move') {
        x.drawImage(mask(node.c[0], s), node.dx * s, node.dy * s);
      } else {
        x.drawImage(mask(node.c[0], s), 0, 0);
        x.globalCompositeOperation = COMP[node.op];
        for (let i = 1; i < node.c.length; i++) x.drawImage(mask(node.c[i], s), 0, 0);
      }
      return (node.cache[s] = c);
    }
    function tint(m, color) {
      const c = newCanvas(m.width, m.height), x = c.getContext('2d');
      x.drawImage(m, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
      return c;
    }
    function ring(m, color, w) {
      const c = newCanvas(m.width, m.height), x = c.getContext('2d');
      for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; x.drawImage(m, Math.cos(t) * w, Math.sin(t) * w); }
      x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = 'destination-out'; x.drawImage(m, 0, 0);
      return c;
    }
    // obwódki zaznaczenia/najechania liczone dopiero przy pierwszym użyciu
    function visuals(item) {
      if (!item.vis || item.vis.R !== R) {
        const m = mask(item.node, R);
        item.vis = { R, m, fill: tint(m, item.color), line: ring(m, '#1d2433', 1.2 * R) };
      }
      return item.vis;
    }
    function selRing(item) { const v = visuals(item); return v.sel || (v.sel = ring(v.m, '#2f6df6', 3 * R)); }
    function hovRing(item) { const v = visuals(item); return v.hov || (v.hov = ring(v.m, '#7ea2fb', 2 * R)); }

    let ghostVis = null;
    function targetVis() {
      if (ghostVis && ghostVis.R === R && ghostVis.node === targetNode) return ghostVis;
      const m = mask(targetNode, R);
      return (ghostVis = { R, node: targetNode, fill: tint(m, '#ebe6da'), line: ring(m, '#b5ad9b', 1.5 * R) });
    }

    // ---------- stan ----------
    let lvl = 0, level, targetNode, prims = [], items = [], selected = new Set(), hoverItem = null,
        undoStack = [], redoStack = [], ghost = true, showHint = false, solved = false, drag = null, marquee = null;
    let nextId = 1, raf = 0;

    function resolve(t) { return typeof t === 'number' ? prims[t] : { op: t.op, c: t.c.map(resolve) }; }
    const placed = it => (it.tx || it.ty) ? { op: 'move', dx: it.tx, dy: it.ty, c: [it.node] } : it.node;

    function hitNode(node, x, y) {
      if (node.path) return hit.isPointInPath(node.path, x, y);
      if (node.op === 'move') return hitNode(node.c[0], x - node.dx, y - node.dy);
      const r = node.c.map(c => hitNode(c, x, y));
      switch (node.op) {
        case 'union': return r.some(Boolean);
        case 'minus': return r[0] && !r.slice(1).some(Boolean);
        case 'intersect': return r.every(Boolean);
        case 'exclude': return r.filter(Boolean).length % 2 === 1;
      }
    }

    // rysowanie zbierane do jednej klatki (płynne przeciąganie)
    function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawNow(); }); }
    function drawNow() {
      if (!level) return;
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, board.width, board.height);
      bctx.setTransform(R, 0, 0, R, 0, 0);
      bctx.fillStyle = 'rgba(120,100,60,.045)'; bctx.fillRect(ZONE, 0, W - ZONE, H);
      bctx.strokeStyle = '#d9d2c3'; bctx.lineWidth = 1.5; bctx.setLineDash([6, 6]);
      bctx.beginPath(); bctx.moveTo(ZONE, 12); bctx.lineTo(ZONE, H - 12); bctx.stroke(); bctx.setLineDash([]);
      bctx.fillStyle = '#a39a87'; bctx.font = '600 13px system-ui, sans-serif';
      bctx.fillText('PROJEKT', 18, 26); bctx.fillText('ELEMENTY', ZONE + 18, 26);
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      if (A.ghost ? ghost : showHint) {
        const g = targetVis(); bctx.drawImage(g.fill, 0, 0); bctx.drawImage(g.line, 0, 0);
        bctx.setTransform(R, 0, 0, R, 0, 0);
        bctx.strokeStyle = '#a39a87'; bctx.lineWidth = 1.5; bctx.setLineDash([7, 5]);
        for (const i of level.helpers || []) bctx.stroke(prims[i].path);
        bctx.setLineDash([]); bctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      for (const it of items) {
        const v = visuals(it), ox = it.tx * R, oy = it.ty * R;
        bctx.globalAlpha = 0.78; bctx.drawImage(v.fill, ox, oy); bctx.globalAlpha = 1;
        bctx.drawImage(v.line, ox, oy);
      }
      // samouczek: kontur miejsca każdego ruchomego elementu, na wierzchu
      if (A.pieces && ghost && !solved) {
        bctx.setTransform(R, 0, 0, R, 0, 0);
        bctx.strokeStyle = '#6b6252'; bctx.lineWidth = 1.5; bctx.setLineDash([6, 5]);
        prims.forEach((p, i) => { if (!(level.fixed || []).includes(i)) bctx.stroke(p.path); });
        bctx.setLineDash([]); bctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      for (const it of items) {
        const ox = it.tx * R, oy = it.ty * R;
        if (selected.has(it.id)) bctx.drawImage(selRing(it), ox, oy);
        else if (hoverItem === it.id) bctx.drawImage(hovRing(it), ox, oy);
      }
      if (marquee) {
        const { x0, y0, x1, y1 } = marquee;
        bctx.setTransform(R, 0, 0, R, 0, 0);
        bctx.fillStyle = 'rgba(47,109,246,.08)'; bctx.strokeStyle = '#2f6df6'; bctx.lineWidth = 1; bctx.setLineDash([4, 3]);
        bctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
        bctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
        bctx.setLineDash([]); bctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      updateUI();
    }

    function drawTarget() {
      if (!targetNode) return;
      const m = mask(targetNode, 1);
      tctx.setTransform(1, 0, 0, 1, 0, 0);
      tctx.clearRect(0, 0, tcv.width, tcv.height);
      tctx.drawImage(tint(m, '#1d2433'), 0, 0, ZONE, H, 0, 0, tcv.width, tcv.height);
    }

    function updateUI() {
      const n = selected.size;
      root.querySelectorAll('.op').forEach(b => b.disabled = n < 2 || solved);
      if (solved) return;
      const st = $('status');
      st.className = 'status';
      if (items.length === 1) {
        st.className = 'status bad';
        st.textContent = 'Został jeden kształt, ale nie pasuje do celu. Cofnij (Ctrl+Z) i spróbuj inaczej.';
        // bez przyciągania pokazujemy, jak blisko jest gracz
        if (A.loose && lastMatch != null)
          st.textContent = lastMatch <= ERR_MAX * 60
            ? 'Blisko! Kształt odbiega od celu tylko trochę — cofnij (Ctrl+Z) i popraw ułożenie elementów strzałkami.'
            : 'Kształt wyraźnie różni się od celu. Cofnij (Ctrl+Z) i sprawdź operacje oraz ułożenie elementów.';
      } else {
        st.textContent = `Kształtów: ${items.length}, zaznaczonych: ${n}.` + (n < 2 ? ' Do operacji zaznacz co najmniej dwa — klikaj z wciśniętym Shift lub Ctrl.' : '');
      }
    }

    function iou(a, b) {
      const s = 0.5, A = mask(a, s), B = mask(b, s);
      const da = A.getContext('2d').getImageData(0, 0, A.width, A.height).data;
      const db = B.getContext('2d').getImageData(0, 0, B.width, B.height).data;
      let inter = 0, uni = 0;
      for (let i = 3; i < da.length; i += 4) { const p = da[i] > 127, q = db[i] > 127; if (p && q) inter++; if (p || q) uni++; }
      return uni ? inter / uni : 0;
    }

    // trudny: kształt może leżeć gdziekolwiek – przed porównaniem dosuwamy go środkiem ciężkości do celu
    function centroid(node) {
      const s = 0.5, m = mask(node, s), d = m.getContext('2d').getImageData(0, 0, m.width, m.height).data;
      let sx = 0, sy = 0, n = 0;
      for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++)
        if (d[(y * m.width + x) * 4 + 3] > 127) { sx += x; sy += y; n++; }
      return n ? { x: sx / n / s, y: sy / n / s } : null;
    }
    // strefy „daleko od celu”: na zewnątrz poszerzonego celu i wewnątrz zwężonego (liczone raz na poziom)
    let farCache = null;
    function dilateC(src, r) {
      const c = newCanvas(src.width, src.height), x = c.getContext('2d');
      x.drawImage(src, 0, 0);
      for (const q of [r / 2, r]) for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; x.drawImage(src, Math.cos(t) * q, Math.sin(t) * q); }
      return c;
    }
    function invertC(src) {
      const c = newCanvas(src.width, src.height), x = c.getContext('2d');
      x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-out'; x.drawImage(src, 0, 0);
      return c;
    }
    const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    function farZones() {
      if (farCache && farCache.node === targetNode) return farCache;
      const m = mask(targetNode, 1);
      return (farCache = { node: targetNode, w: m.width, h: m.height,
        outer: pixels(dilateC(m, TOL)), inner: pixels(dilateC(invertC(m), TOL)) });
    }
    // liczba jednostek² kształtu gracza, które odbiegają od celu bardziej niż TOL;
    // kształt gracza jest najpierw „domknięty”, żeby rysy 1–2 jednostki między elementami nie liczyły się jako dziury
    function farErrors(node) {
      const F = farZones(), d = pixels(invertC(dilateC(invertC(dilateC(mask(node, 1), 1.5)), 1.5)));
      let err = 0;
      for (let i = 3; i < d.length; i += 4) {
        const u = d[i] > 127;
        if (u ? F.outer[i] < 128 : F.inner[i] < 128) err++;
      }
      return err;
    }
    // wynik: dla ścisłej oceny IoU (0..1), dla luźnej – liczba błędnych jednostek² (mniej = lepiej)
    function matchScore(node) {
      if (!A.loose) return iou(node, targetNode);
      if (!A.align) return farErrors(node);
      const a = centroid(node), b = centroid(targetNode);
      if (!a || !b) return Infinity;
      const bx = Math.round(b.x - a.x), by = Math.round(b.y - a.y);
      let best = Infinity;
      for (const ox of [-1, 0, 1]) for (const oy of [-1, 0, 1])
        best = Math.min(best, farErrors({ op: 'move', dx: bx + ox, dy: by + oy, c: [node] }));
      return best;
    }
    const isMatch = sc => A.loose ? sc <= ERR_MAX : sc >= MATCH;

    const hideWin = () => $('win').classList.remove('show');
    let lastMatch = null;
    function check() {
      lastMatch = null;
      if (items.length !== 1 || solved) return;
      const sc = matchScore(placed(items[0]));
      lastMatch = sc;
      if (isMatch(sc)) {
        solved = true; selected.clear();
        $('status').className = 'status ok';
        $('status').textContent = 'Kształt zgadza się z celem!';
        const first = !progress[level.id];
        if (first) { progress[level.id] = true; Store.save(); buildNav(); }
        const isLast = lvl >= LEVELS.length - 1;
        $('winText').textContent = isLast ? 'Brawo! Ostatnie zadanie w tej kategorii.' : 'Brawo! Kształt gotowy.';
        $('winNext').innerHTML = ctx.nextLabel(isLast) + ' <kbd>Enter</kbd>';
        $('win').classList.add('show');
        if (first) ctx.sfx('win');
        draw();
      }
    }

    const snapshot = () => ({ items: items.map(i => ({ ...i })), selected: new Set(selected) });
    const pushUndo = s => { undoStack.push(s || snapshot()); redoStack = []; };

    function apply(op) {
      if (selected.size < 2 || solved) return;
      pushUndo();
      const sel = items.filter(it => selected.has(it.id));   // od dołu do góry
      const idx = items.indexOf(sel[0]);
      const res = { id: nextId++, node: { op, c: sel.map(placed) }, color: sel[0].color, tx: 0, ty: 0, fixed: false, slots: [[0, 0]] };
      items = items.filter(it => !selected.has(it.id));
      items.splice(idx, 0, res);
      selected = new Set([res.id]);
      ctx.sfx('click');
      draw(); check();
    }

    function restore(h) {
      items = h.items; selected = h.selected; solved = false; drag = null; marquee = null;
      hideWin();
      draw();
    }
    function undo() { const h = undoStack.pop(); if (!h) return; redoStack.push(snapshot()); restore(h); }
    function redo() { const h = redoStack.pop(); if (!h) return; undoStack.push(snapshot()); restore(h); check(); }

    // ---------- przeciąganie ----------
    function pos(e) {
      const r = board.getBoundingClientRect();
      return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
    }
    function itemAt(p) {
      for (let i = items.length - 1; i >= 0; i--) if (hitNode(placed(items[i]), p.x, p.y)) return items[i];
      return null;
    }
    function snap(it, tx, ty) {
      if (!A.snap) return [Math.round(tx), Math.round(ty)];
      let best = null, bd = A.snap;
      for (const [sx, sy] of it.slots) { const d = Math.hypot(tx - sx, ty - sy); if (d < bd) { bd = d; best = [sx, sy]; } }
      return best || [tx, ty];
    }
    // prostokąt ograniczający (w skali 0.25), liczony raz na kształt
    function bboxOf(it) {
      if (!it.bb) it.bb = bbox(it.node);
      return { x0: it.bb.x0 + it.tx, y0: it.bb.y0 + it.ty, x1: it.bb.x1 + it.tx, y1: it.bb.y1 + it.ty };
    }

    board.addEventListener('pointerdown', e => {
      if (solved || e.button !== 0) return;
      const p = pos(e), it = itemAt(p);
      const multi = e.shiftKey || e.ctrlKey || e.metaKey;
      try { board.setPointerCapture(e.pointerId); } catch (err) {}
      if (!it) {
        // ramka zaznaczenia od pustego miejsca
        marquee = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, add: multi, base: new Set(multi ? selected : []) };
        if (!multi) selected.clear();
        draw(); return;
      }
      if (multi) { selected.has(it.id) ? selected.delete(it.id) : selected.add(it.id); draw(); return; }
      const wasInGroup = selected.has(it.id) && selected.size > 1;
      if (!selected.has(it.id)) selected = new Set([it.id]);
      drag = { start: p, grab: it, wasInGroup, moved: false, snap: snapshot(),
        orig: new Map(items.filter(i => selected.has(i.id)).map(i => [i.id, [i.tx, i.ty]])) };
      draw();
    });

    board.addEventListener('pointermove', e => {
      const p = pos(e);
      if (marquee) {
        marquee.x1 = p.x; marquee.y1 = p.y;
        const x0 = Math.min(marquee.x0, p.x), x1 = Math.max(marquee.x0, p.x), y0 = Math.min(marquee.y0, p.y), y1 = Math.max(marquee.y0, p.y);
        selected = new Set(marquee.base);
        if (x1 - x0 > 3 || y1 - y0 > 3)
          for (const it of items) { const b = bboxOf(it); if (b.x0 < x1 && b.x1 > x0 && b.y0 < y1 && b.y1 > y0) selected.add(it.id); }
        draw(); return;
      }
      if (drag) {
        const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
        if (!drag.moved && Math.hypot(dx, dy) < 3) return;
        drag.moved = true;
        const g = drag.grab, go = drag.orig.get(g.id);
        let ddx = dx, ddy = dy;
        if (!g.fixed) { const [sx, sy] = snap(g, go[0] + dx, go[1] + dy); ddx = sx - go[0]; ddy = sy - go[1]; }
        for (const it of items) {
          if (!selected.has(it.id) || it.fixed) continue;
          const o = drag.orig.get(it.id);
          it.tx = o[0] + ddx; it.ty = o[1] + ddy;
        }
        board.style.cursor = 'grabbing';
        draw();
        return;
      }
      const it = itemAt(p);
      const id = it ? it.id : null;
      board.style.cursor = !it || solved ? 'default' : it.fixed ? 'pointer' : 'grab';
      if (id !== hoverItem) { hoverItem = id; draw(); }
    });

    function endDrag() {
      if (marquee) { marquee = null; draw(); return; }
      if (!drag) return;
      if (drag.moved) {
        for (const it of items) if (selected.has(it.id) && !it.fixed) { const [sx, sy] = snap(it, it.tx, it.ty); it.tx = sx; it.ty = sy; }
        pushUndo(drag.snap);
      } else if (drag.wasInGroup) {
        selected = new Set([drag.grab.id]);
      }
      drag = null; board.style.cursor = 'grab';
      draw(); check();
    }
    board.addEventListener('pointerup', endDrag);
    board.addEventListener('pointercancel', endDrag);
    board.addEventListener('lostpointercapture', endDrag);
    board.addEventListener('pointerleave', () => { if (!drag && !marquee && hoverItem !== null) { hoverItem = null; draw(); } });

    // przesuwanie zaznaczenia strzałkami
    let nudgeSnap = null, nudgeTimer = 0;
    function nudge(dx, dy) {
      const movable = items.filter(it => selected.has(it.id) && !it.fixed);
      if (!movable.length || solved) return false;
      if (!nudgeSnap) nudgeSnap = snapshot();
      for (const it of movable) { it.tx += dx; it.ty += dy; }
      clearTimeout(nudgeTimer);
      nudgeTimer = setTimeout(() => {
        for (const it of movable) { const [sx, sy] = snap(it, it.tx, it.ty); it.tx = sx; it.ty = sy; }
        pushUndo(nudgeSnap); nudgeSnap = null; draw(); check();
      }, 350);
      draw();
      return true;
    }

    // ---------- poziomy ----------
    function bbox(node) {
      const s = 0.25, m = mask(node, s), d = m.getContext('2d').getImageData(0, 0, m.width, m.height).data;
      let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
      for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++)
        if (d[(y * m.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return { x0: x0 / s, y0: y0 / s, x1: (x1 + 1) / s, y1: (y1 + 1) / s };
    }
    function layoutPieces(nodes) {
      const X0 = ZONE + 24, X1 = W - 24, Y0 = 30, Y1 = H - 10, gap = 22;
      const ps = nodes.map((node, i) => { const b = bbox(node); return { i, b, w: b.x1 - b.x0, h: b.y1 - b.y0 }; });
      for (let k = ps.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [ps[k], ps[j]] = [ps[j], ps[k]]; }
      ps.sort((a, b) => b.h - a.h);
      const rows = []; let row;
      for (const p of ps) {
        row = rows.find(r => r.w + gap + p.w <= X1 - X0);
        if (!row) { row = { ps: [], w: -gap, h: 0 }; rows.push(row); }
        row.ps.push(p); row.w += gap + p.w; row.h = Math.max(row.h, p.h);
      }
      const sumH = rows.reduce((a, r) => a + r.h, 0), avail = Y1 - Y0;
      const gy = rows.length > 1 ? Math.min(gap * 1.5, (avail - sumH) / (rows.length - 1)) : 0;
      let y = Y0 + Math.max(0, (avail - sumH - gy * (rows.length - 1)) / 2);
      const res = [];
      for (const r of rows) {
        let x = X0 + (X1 - X0 - r.w) / 2;
        for (const p of r.ps) { res[p.i] = [Math.round(x - p.b.x0), Math.round(y + (r.h - p.h) / 2 - p.b.y0)]; x += p.w + gap; }
        y += r.h + gy;
      }
      return res;
    }
    const sigOf = d => { const m = d.match(/^M(-?[\d.]+) (-?[\d.]+)(.*)$/s); return { x: +m[1], y: +m[2], sig: m[3] }; };

    function reset() {
      const shift = new DOMMatrix().translate(OX, 0);
      prims = level.shapes.map(d => { const p = new Path2D(); p.addPath(new Path2D(d), shift); return { path: p }; });
      targetNode = resolve(level.target);
      ghostVis = null;
      const sigs = level.shapes.map(sigOf);
      const fixed = new Set(level.fixed || []);
      const movable = prims.map((n, i) => i).filter(i => !fixed.has(i));
      const lay = layoutPieces(movable.map(i => prims[i]));
      items = prims.map((node, i) => {
        const slots = sigs.map((s, j) => s.sig === sigs[i].sig && !fixed.has(j) ? [s.x - sigs[i].x, s.y - sigs[i].y] : null).filter(Boolean);
        const [tx, ty] = fixed.has(i) ? [0, 0] : lay[movable.indexOf(i)];
        return { id: nextId++, node, color: COLORS[i % COLORS.length], tx, ty, fixed: fixed.has(i), slots: slots.length ? slots : [[0, 0]] };
      });
      selected = new Set(); undoStack = []; redoStack = []; solved = false; hoverItem = null; drag = null; marquee = null;
      hideWin();
      draw(); drawTarget();
    }

    function loadLevel(i) {
      lvl = Math.max(0, Math.min(LEVELS.length - 1, i));
      level = LEVELS[lvl];
      Store.data.last.boolean[ctx.diff] = level.id; Store.save();
      $('lvlName').innerHTML = `${level.name}<small>zadanie ${lvl + 1} z ${LEVELS.length}</small>`;
      $('lvlDesc').textContent = level.desc;
      $('hint').innerHTML = '<b>Kroki:</b><ol>' + level.hint.map(h => `<li>${h}</li>`).join('') + '</ol>'
        + (A.ghost ? '' : '<p>Kontur celu jest teraz widoczny na planszy.</p>');
      buildNav();
      reset();
    }
    function buildNav() {
      const nav = $('levels'); nav.innerHTML = '';
      LEVELS.forEach((L, i) => {
        const b = document.createElement('button');
        b.textContent = i + 1; b.title = L.name;
        if (progress[L.id]) b.classList.add('done');
        if (i === lvl) b.classList.add('current');
        b.onclick = () => loadLevel(i);
        nav.appendChild(b);
      });
    }
    const toggleGhost = () => { if (!A.ghost) return; ghost = !ghost; $('bGhost').classList.toggle('on', ghost); draw(); };
    const toggleHint = () => {
      if (A.steps) return;
      showHint = !showHint; $('bHint').classList.toggle('on', showHint); $('hint').classList.toggle('show', showHint); draw();
    };
    // samouczek: kroki widać zawsze; trudny: bez konturu celu (odsłania go dopiero podpowiedź)
    if (A.steps) { showHint = true; $('hint').classList.add('show'); $('bHint').style.display = 'none'; }
    if (!A.ghost) $('bGhost').style.display = 'none';
    if (!A.snap) root.querySelector('.tips').innerHTML = A.align
      ? '<b>Przeciągnij</b> elementy na lewą stronę i zbuduj z nich kształt z podglądu — w dowolnym miejscu. Nic się nie przyciąga: <b>strzałki</b> przesuwają zaznaczenie o 1 (z Shift o 10). Wyżej leżą kształty dodane później; <b>Odejmij przód</b> wycina je z najniższego.'
      : '<b>Przeciągnij</b> elementy na kontur projektu. Nic się nie przyciąga: dopasuj je dokładnie, <b>strzałki</b> przesuwają zaznaczenie o 1 (z Shift o 10). Wyżej leżą kształty dodane później; <b>Odejmij przód</b> wycina je z najniższego.';
    const next = () => { if (lvl < LEVELS.length - 1) loadLevel(lvl + 1); else ctx.next(); };

    root.querySelectorAll('.op').forEach(b => b.onclick = () => apply(b.dataset.op));
    $('bUndo').onclick = undo;
    $('bRedo').onclick = redo;
    $('bReset').onclick = reset;
    $('bGhost').onclick = toggleGhost;
    $('bHint').onclick = toggleHint;
    $('winStay').onclick = hideWin;
    $('winNext').onclick = next;
    root.querySelector('[data-act=menu]').onclick = ctx.exit;

    const ARROWS = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    function onKey(e) {
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey) {
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
        else if (k === 'a') { e.preventDefault(); if (!solved) { selected = new Set(items.map(i => i.id)); draw(); } }
        else if (k === 'd') { e.preventDefault(); selected.clear(); draw(); }
        return;
      }
      if (e.altKey) return;
      // klawisze cyfr działają też na klawiaturze numerycznej i niezależnie od układu
      const digit = /^(Digit|Numpad)([1-4])$/.exec(e.code);
      const ops = { '1': 'union', '2': 'minus', '3': 'intersect', '4': 'exclude' };
      if (digit) { if (!e.repeat) apply(ops[digit[2]]); return; }
      if (ARROWS[k]) {
        e.preventDefault();
        const [dx, dy] = ARROWS[k], st = e.shiftKey ? NUDGE_BIG : NUDGE;
        // bez zaznaczenia strzałki ←/→ zmieniają poziom
        if (!nudge(dx * st, dy * st) && dy === 0 && !e.repeat) loadLevel(lvl + dx);
        return;
      }
      if (k === 'enter') { if ($('win').classList.contains('show')) { e.preventDefault(); next(); } }
      else if (k === 'escape') { if ($('win').classList.contains('show')) hideWin(); else if (selected.size) { selected.clear(); draw(); } }
      else if (k === 'pagedown') { if (!e.repeat) loadLevel(lvl + 1); }
      else if (k === 'pageup') { if (!e.repeat) loadLevel(lvl - 1); }
      else if (k === 'g') { if (!e.repeat) toggleGhost(); }
      else if (k === 'h') { if (!e.repeat) toggleHint(); }
      else if (k === 'r') { if (!e.repeat) reset(); }
    }
    window.addEventListener('keydown', onKey);

    const ro = new ResizeObserver(fit);
    loadLevel(Math.max(0, LEVELS.findIndex(L => L.id === Store.data.last.boolean[ctx.diff])));
    ro.observe(stage);
    fit();

    // do testów: rozwiązuje bieżące zadanie tak, jak zrobiłby to gracz (ta sama kolejność warstw)
    function autoSolve(noise = 0, shift = [0, 0]) {
      const byPrim = new Map(items.map((it, i) => [i, it.id]));
      const j = () => Math.round((Math.random() * 2 - 1) * noise);
      // każdy kształt na swoim miejscu z definicji (+ opcjonalny błąd ręki i przesunięcie całości)
      for (const it of items) { if (it.fixed) continue; it.tx = shift[0] + j(); it.ty = shift[1] + j(); }
      const run = t => {
        if (typeof t === 'number') return byPrim.get(t);
        const ids = t.c.map(run);
        selected = new Set(ids); apply(t.op);
        return [...selected][0];
      };
      run(level.target); drawNow();
      return solved;
    }
    const api = {
      autoSolve, level: () => level, items: () => items, match: () => lastMatch,
      scoreTree: t => { const sc = matchScore(resolve(t)); return { sc, ok: isMatch(sc) }; },
      unmount() {
        window.removeEventListener('keydown', onKey);
        ro.disconnect();
        cancelAnimationFrame(raf);
        clearTimeout(nudgeTimer);
      },
    };
    window.Games.boolean._active = api;
    return api;
  }

  return { id: 'boolean', diffDesc: DIFF_DESC, title: 'Łączenie kształtów', levels: ALL, mount,
    isSolved: L => !!Store.data.progress.boolean[L.id] };
})();
