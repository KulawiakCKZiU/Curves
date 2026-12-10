// Tryb „Pióro Béziera”: odrysowywanie kształtów narzędziem pióro.
window.Games = window.Games || {};
window.Games.bezier = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const PASS = 85;            // próg zaliczenia (%)
  const SNAP_ANCHOR = 14;     // przyciąganie punktów do kropek
  const SNAP_HANDLE = 7;      // delikatne przyciąganie końców uchwytów

  // ile pomocy dostaje gracz na danym poziomie trudności
  //  line    – dokładna linia wzorca      anchors – wszystkie punkty (false = tylko startowy)
  //  handles – uchwyty widoczne stale     snap    – przyciąganie punktów i uchwytów
  const ASSIST = {
    tutorial: { line: true,  anchors: true,  handles: true,  snap: true },
    easy:     { line: false, anchors: true,  handles: false, snap: true },
    medium:   { line: false, anchors: true,  handles: false, snap: false },
    hard:     { line: false, anchors: false, handles: false, snap: false },
  };
  const DIFF_DESC = {
    tutorial: 'Widzisz dokładną ścieżkę, punkty i uchwyty. Punkty same przyciągają się na miejsce.',
    easy:     'Widzisz kształt i punkty, ale nie dokładną linię. Punkty i uchwyty lekko się przyciągają.',
    medium:   'Widzisz kształt i punkty. Bez przyciągania — stawiasz punkty sam.',
    hard:     'Widzisz tylko kształt i punkt startowy. Gdzie postawić resztę punktów, musisz wymyślić sam.',
  };

  // ---------- definicje poziomów ----------
  // Węzeł: pozycja + uchwyty względne (in/out). Narożnik = uchwyty zerowe.
  const N = (x, y, ix = 0, iy = 0, ox = 0, oy = 0) => ({ x, y, in: { x: ix, y: iy }, out: { x: ox, y: oy } });
  const S = (x, y, hx, hy) => N(x, y, -hx, -hy, hx, hy); // gładki, symetryczny (out = h)
  const P = pts => pts.map(([x, y]) => N(x, y));          // wielokąt z samych narożników

  // gładka ścieżka przez punkty (uchwyty liczone jak w krzywej Catmulla-Roma); corners = indeksy ostrych punktów
  function smooth(pts, { closed = true, corners = [], t = 1 } = {}) {
    const n = pts.length;
    return pts.map(([x, y], i) => {
      if (corners.includes(i)) return N(x, y);
      let p = pts[(i - 1 + n) % n], q = pts[(i + 1) % n];
      if (!closed && i === 0) p = pts[0];
      if (!closed && i === n - 1) q = pts[n - 1];
      return S(x, y, Math.round((q[0] - p[0]) / 6 * t), Math.round((q[1] - p[1]) / 6 * t));
    });
  }
  // łuk-„garb” między dwoma punktami złamanymi, wybrzuszony na zewnątrz (w lewo od kierunku P→Q)
  function bump(Pn, Qn, k = 0.62) {
    const dx = Qn.x - Pn.x, dy = Qn.y - Pn.y, len = Math.hypot(dx, dy);
    const nx = dy / len, ny = -dx / len, h = len * k;
    Pn.out = { x: Math.round(nx * h), y: Math.round(ny * h) };
    Qn.in  = { x: Math.round(nx * h), y: Math.round(ny * h) };
  }
  function star() {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 85 : 205;
      pts.push([Math.round(400 + r * Math.cos(a)), Math.round(285 + r * Math.sin(a))]);
    }
    return P(pts);
  }
  function spiral() {
    const cx = 400, cy = 275, n = [];
    for (let i = 0; i < 7; i++) {
      const r = 210 * Math.pow(0.72, i), t = i * Math.PI / 2, L = 0.5 * r;
      n.push(S(Math.round(cx + r * Math.cos(t)), Math.round(cy + r * Math.sin(t)),
               Math.round(-Math.sin(t) * L), Math.round(Math.cos(t) * L)));
    }
    return n;
  }
  function cloud() {
    const D = N(610, 380), A = N(190, 380), C1 = N(250, 255), C2 = N(380, 175), C3 = N(530, 215);
    bump(A, C1); bump(C1, C2); bump(C2, C3); bump(C3, D);
    return [D, A, C1, C2, C3];
  }
  function umbrella() {
    const L = N(190, 320, 0, 0, 0, -105), T = S(400, 130, 116, 0), R = N(610, 320, 0, -105, 0, 0);
    const M1 = N(470, 320), M2 = N(330, 320);
    bump(R, M1, -0.45); bump(M1, M2, -0.45); bump(M2, L, -0.45);
    return [L, T, R, M1, M2];
  }
  const bubble = () => [
    S(240,110,22,0), S(560,110,22,0), S(600,150,0,22), S(600,320,0,22), S(560,360,-22,0),
    N(380,360), N(290,445), N(320,360),
    S(240,360,-22,0), S(200,320,0,-22), S(200,150,0,-22)];

  // wielokąt foremny / gwiazda: n wierzchołków, promienie na przemian z listy rs
  // punkty na okręgu (współrzędne), używane przez ring() i smooth()
  function ringPts(cx, cy, n, rs, start = -90) {
    return Array.from({ length: n }, (_, i) => {
      const a = (start + i * 360 / n) * Math.PI / 180, r = rs[i % rs.length];
      return [Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))];
    });
  }
  // łuki między kolejnymi punktami złamanymi: k > 0 – wybrzuszenie na zewnątrz, k < 0 – wklęśnięcie
  function arcs(pts, k, closed = true) {
    const ns = P(pts);
    for (let i = 0; i < ns.length - (closed ? 0 : 1); i++) bump(ns[i], ns[(i + 1) % ns.length], k);
    return ns;
  }
  // wklęsłe łuki: uchwyty z obu końców celują w środek (cx, cy) — ostre czubki bez pętelek
  function concave(pts, cx, cy, f = 0.45) {
    const ns = P(pts);
    ns.forEach((n, i) => {
      const q = ns[(i + 1) % ns.length];
      n.out = { x: Math.round((cx - n.x) * f), y: Math.round((cy - n.y) * f) };
      q.in = { x: Math.round((cx - q.x) * f), y: Math.round((cy - q.y) * f) };
    });
    return ns;
  }
  // muszla: ostra podstawa i falisty brzeg z łuków
  function shell() {
    const top = [];
    for (let i = 0; i < 5; i++) {
      const a = (-155 + i * 32.5) * Math.PI / 180;
      top.push(N(Math.round(400 + 290 * Math.cos(a)), Math.round(450 + 290 * Math.sin(a))));
    }
    for (let i = 0; i < 4; i++) bump(top[i], top[i + 1], 0.45);
    return [N(400, 450), ...top];
  }

  function ring(cx, cy, n, rs, start = -90) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (start + i * 360 / n) * Math.PI / 180, r = rs[i % rs.length];
      pts.push([Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))]);
    }
    return P(pts);
  }
  // girlanda: łuki wybrzuszone w górę między punktami złamanymi
  function garland() {
    const ns = [120, 260, 400, 540, 680].map(x => N(x, 330));
    for (let i = 0; i < ns.length - 1; i++) bump(ns[i], ns[i + 1]);
    return ns;
  }
  // kwiat: płatki-łuki między punktami złamanymi na małym okręgu
  function flower() {
    const ns = [];
    for (let i = 0; i < 6; i++) {
      const a = (-90 + i * 60) * Math.PI / 180;
      ns.push(N(Math.round(400 + 70 * Math.cos(a)), Math.round(270 + 70 * Math.sin(a))));
    }
    for (let i = 0; i < 6; i++) bump(ns[i], ns[(i + 1) % 6], 2.3);
    return ns;
  }

  const ALL = [
    // --- proste odcinki ---
    { name: 'Schody', closed: false,
      desc: 'Na rozgrzewkę same proste odcinki. Klikaj kolejno w ponumerowane kropki — bez przeciągania.',
      nodes: [N(160,430), N(160,330), N(300,330), N(300,230), N(440,230), N(440,130), N(620,130)] },
    { name: 'Strzałka', closed: true,
      desc: 'Kształt zamknięty z prostych odcinków. Na koniec kliknij ponownie w punkt startowy, żeby zamknąć ścieżkę.',
      nodes: [N(170,230), N(420,230), N(420,140), N(630,270), N(420,400), N(420,310), N(170,310)] },
    { name: 'Domek', closed: true,
      desc: 'Pięć narożników: ściany i dach. Pamiętaj o zamknięciu ścieżki.',
      nodes: P([[250,430],[250,260],[400,120],[550,260],[550,430]]) },
    { name: 'Korona', closed: true,
      desc: 'Zygzak zębów korony i prosta podstawa — same kliknięcia.',
      nodes: P([[200,410],[200,190],[300,300],[400,140],[500,300],[600,190],[600,410]]) },
    { name: 'Gwiazda', closed: true,
      desc: 'Dziesięć narożników na przemian: ramię i wcięcie.',
      nodes: star() },
    { name: 'Błyskawica', closed: true,
      desc: 'Ostre kąty w różnych kierunkach. Klikaj dokładnie w kropki.',
      nodes: P([[430,80],[260,300],[380,300],[330,470],[540,230],[415,230],[480,80]]) },
    // --- pierwsze krzywe ---
    { name: 'Tęcza', closed: false,
      desc: 'Pierwsza krzywa. W punkcie 1 przeciągnij w górę, w punkcie 2 — w prawo, w punkcie 3 — w dół.',
      nodes: [N(180,390, 0,0, 0,-127), S(400,160, 122,0), N(620,390, 0,-127, 0,127)] },
    { name: 'Uśmiech', closed: false,
      desc: 'Odwrócona tęcza. W punkcie 1 przeciągnij w dół, w punkcie 2 w prawo, w punkcie 3 w górę.',
      nodes: [N(220,210, 0,0, 0,130), S(400,400, 125,0), N(580,210, 0,130, 0,-130)] },
    { name: 'Fala', closed: false,
      desc: 'Gładkie punkty na grzbietach i w dolinach fali. Za każdym razem przeciągaj poziomo w prawo.',
      nodes: [S(120,340,70,0), S(260,190,70,0), S(400,340,70,0), S(540,190,70,0), S(680,340,70,0)] },
    { name: 'Koło', closed: true,
      desc: 'Cztery gładkie punkty. Uchwyty zawsze prostopadłe do promienia, długość ok. 0,55 promienia.',
      nodes: [S(400,100,94,0), S(570,270,0,94), S(400,440,-94,0), S(230,270,0,-94)] },
    { name: 'Jajko', closed: true,
      desc: 'Jak koło, ale u góry uchwyty są krótsze — dlatego jajko się zwęża.',
      nodes: [S(400,95,72,0), S(545,300,0,105), S(400,455,-95,0), S(255,300,0,-105)] },
    { name: 'Kropla', closed: true,
      desc: 'Ostry wierzchołek to zwykły klik, dół kropli to trzy gładkie punkty. Zamknij ścieżkę kliknięciem w wierzchołek.',
      nodes: [N(400,80), S(500,320,0,58), S(400,425,-58,0), S(300,320,0,-58)] },
    // --- narożniki i krzywe razem ---
    { name: 'Tarcza', closed: true,
      desc: 'Górna krawędź prosta, boki wypukłe, na dole ostry czubek. Ostre punkty to kliknięcia, gładkie — przeciągnięcia.',
      nodes: smooth([[260,130],[540,130],[555,280],[400,445],[245,280]], { corners: [0, 1, 3] }) },
    { name: 'Dzwon', closed: true,
      desc: 'Dwa narożniki przy podstawie, reszta gładka. Podstawa to prosty odcinek.',
      nodes: smooth([[220,415],[290,335],[315,205],[400,135],[485,205],[510,335],[580,415]], { corners: [0, 6] }) },
    { name: 'Dymek', closed: true,
      desc: 'Zaokrąglone rogi to krótkie uchwyty skierowane wzdłuż boków. Ogonek to trzy ostre punkty.',
      nodes: bubble() },
    { name: 'Liść', closed: true,
      desc: 'Dwa ostre końce i dwa gładkie boki. Uchwyty boków biegną równolegle do osi liścia.',
      nodes: [N(200,400), S(353,203,104,-60), N(600,170), S(447,367,-104,60)] },
    { name: 'Fasolka', closed: true,
      desc: 'Kształt bez narożników, z wklęśnięciem po jednej stronie.',
      nodes: smooth([[250,210],[350,140],[475,165],[565,255],[545,365],[430,405],[375,325],[295,335],[225,300]]) },
    { name: 'Litera S', closed: false,
      desc: 'Otwarta, płynna linia. Kieruj przeciągnięcie zgodnie z biegiem litery.',
      nodes: smooth([[530,150],[420,100],[300,140],[300,230],[420,280],[515,345],[480,435],[360,455],[260,405]], { closed: false }) },
    { name: 'Pętla', closed: false,
      desc: 'Linia przecina samą siebie. Punkty kolejno, zgodnie z numerami.',
      nodes: smooth([[130,410],[330,370],[480,240],[410,120],[300,190],[350,330],[520,410],[690,380]], { closed: false }) },
    { name: 'Gruszka', closed: true,
      desc: 'Dziesięć gładkich punktów. Zwróć uwagę na wcięcie w talii gruszki.',
      nodes: smooth([[400,105],[445,165],[465,250],[545,330],[515,435],[400,460],[285,435],[255,330],[335,250],[355,165]]) },
    { name: 'Ryba', closed: true,
      desc: 'Gładki tułów i ostry ogon. Narożniki ogona to zwykłe kliknięcia.',
      nodes: [S(200,280,0,-70), S(370,170,90,0), N(540,265), N(640,180), N(640,360), N(540,295), S(370,390,-90,0)] },
    { name: 'Kot', closed: true,
      desc: 'Ostre uszy i okrągła głowa. Pierwsze cztery punkty to narożniki.',
      nodes: smooth([[280,135],[345,215],[455,215],[520,135],[545,285],[490,400],[400,435],[310,400],[255,285]], { corners: [0, 1, 2, 3] }) },
    { name: 'Płomień', closed: true,
      desc: 'Ostry czubek, a dalej falujące, gładkie krawędzie.',
      nodes: smooth([[420,80],[490,190],[530,310],[480,420],[390,450],[300,410],[280,310],[330,235],[370,290],[390,200]], { corners: [0] }) },
    { name: 'Spirala', closed: false,
      desc: 'Co ćwierć obrotu jeden gładki punkt. Uchwyty są styczne do spirali i z każdym krokiem krótsze.',
      nodes: spiral() },
    // --- punkty złamane (Alt) ---
    { name: 'Oko', closed: true,
      desc: 'Tylko dwa punkty, oba złamane. Zamykając ścieżkę, przeciągnij z wciśniętym Alt, by ustawić dolny łuk.',
      nodes: [N(200,270, 100,70, 100,-70), N(600,270, -100,-70, -100,70)] },
    { name: 'Księżyc', closed: true,
      desc: 'Rogi księżyca to punkty złamane. Przeciągnij, by ustawić uchwyt wchodzący, potem przytrzymaj Alt i obróć uchwyt wychodzący.',
      nodes: [S(230,270,0,100), N(420,450, -100,0, -50,0), S(330,270,0,-60), N(420,90, -50,0, -100,0)] },
    { name: 'Żagiel', closed: true,
      desc: 'Dwa boki proste, jeden wybrzuszony. Na szczycie: Alt od początku przeciągania (tylko uchwyt wychodzący). Na dole: przeciągnij, a potem z Alt wróć do punktu.',
      nodes: [N(250,410), N(400,90, 0,0, 130,90), N(580,410, 30,-120, 0,0)] },
    { name: 'Jabłko', closed: true,
      desc: 'Wcięcie u góry to punkt złamany: oba uchwyty idą w górę, w przeciwne strony.',
      nodes: [S(400,445,-110,0), S(215,280,0,-95), S(310,140,55,0), N(400,175, -45,-35, 45,-35), S(490,140,55,0), S(585,280,0,95)] },
    { name: 'Chmurka', closed: true,
      desc: 'Każdy łuk zaczyna się w punkcie złamanym. Zacznij od prawego dolnego rogu, a przy zamykaniu ścieżki przeciągnij z wciśniętym Alt.',
      nodes: cloud() },
    { name: 'Parasol', closed: true,
      desc: 'Czasza to gładki łuk, a dolną krawędź tworzą trzy fale między punktami złamanymi. Na koniec zamknij z Alt.',
      nodes: umbrella() },

    // ===== nowe zadania =====
    // --- samouczek ---
    { name: 'Trójkąt', closed: true,
      desc: 'Najprostszy kształt zamknięty: trzy kliknięcia, a na koniec klik w pierwszy punkt — ścieżka się zamknie.',
      nodes: P([[400,110],[610,430],[190,430]]) },
    { name: 'Litera U', closed: false,
      desc: 'Proste boki i łuk na dole. Punkt 1 – klik, punkt 2 – przeciągnij w dół, punkt 3 – przeciągnij w górę, punkt 4 – klik.',
      nodes: [N(280,130), S(280,300,0,160), S(520,300,0,-160), N(520,130)] },
    { name: 'Kapsuła', closed: true,
      desc: 'Cztery gładkie punkty. Przeciągaj zawsze w kierunku rysowania: u góry w prawo, na dole w lewo. Na końcu przeciągnij w prawo na punkcie 1.',
      nodes: [S(280,180,120,0), S(520,180,120,0), S(520,360,-120,0), S(280,360,-120,0)] },
    // --- łatwe ---
    { name: 'Romb', closed: true,
      desc: 'Cztery narożniki ustawione na rogach rombu.',
      nodes: P([[400,90],[580,270],[400,450],[220,270]]) },
    { name: 'Plus', closed: true,
      desc: 'Dwanaście narożników. Idź równo dookoła krzyża, nie pomijając żadnego rogu.',
      nodes: P([[350,110],[450,110],[450,220],[560,220],[560,320],[450,320],[450,430],[350,430],[350,320],[240,320],[240,220],[350,220]]) },
    { name: 'Sześciokąt', closed: true,
      desc: 'Sześć równych boków, jak plaster miodu.',
      nodes: ring(400, 275, 6, [180]) },
    { name: 'Gwiazdka', closed: true,
      desc: 'Sześć ramion: dwanaście narożników na przemian daleko i blisko środka.',
      nodes: ring(400, 275, 12, [195, 100]) },
    { name: 'Żaglówka', closed: true,
      desc: 'Kadłub, maszt i żagiel jednym obrysem. Wąski maszt to dwa punkty tuż obok siebie.',
      nodes: P([[180,300],[390,300],[390,100],[590,280],[410,280],[410,300],[620,300],[530,420],[270,420]]) },
    { name: 'Choinka', closed: true,
      desc: 'Trzy piętra gałęzi i pień. Piętnaście kliknięć — sprawdzian dokładności.',
      nodes: P([[400,70],[520,200],[460,200],[570,320],[500,320],[610,430],[430,430],[430,480],[370,480],[370,430],[190,430],[300,320],[230,320],[340,200],[280,200]]) },
    { name: 'Litera C', closed: false,
      desc: 'Otwarty łuk. Punkt 1 – przeciągnij w lewo, punkt 2 – w dół, punkt 3 – w prawo.',
      nodes: [N(420,100, 0,0, -94,0), S(250,270,0,94), N(420,440, -94,0, 0,0)] },
    { name: 'Owal', closed: true,
      desc: 'Jak koło, tylko spłaszczone: uchwyty u góry i u dołu są dłuższe niż po bokach.',
      nodes: [S(400,140,122,0), S(620,270,0,72), S(400,400,-122,0), S(180,270,0,-72)] },
    // --- średnie ---
    { name: 'Grzyb', closed: true,
      desc: 'Kapelusz to jeden gładki punkt na szczycie między dwoma narożnikami. Nóżka – same kliknięcia.',
      nodes: [N(190,270), S(400,110,140,0), N(610,270), N(470,270), N(490,430), N(310,430), N(330,270)] },
    { name: 'Litera D', closed: true,
      desc: 'Prosty grzbiet i łuk. Gładkie punkty mają uchwyty poziome — przedłużenie prostych odcinków.',
      nodes: [N(260,110), S(380,110,120,0), S(380,430,-120,0), N(260,430)] },
    { name: 'Żarówka', closed: true,
      desc: 'Bańka z trzech gładkich punktów, gwint z czterech narożników. Zacznij od szczytu bańki.',
      nodes: [S(400,100,66,0), S(520,220,0,66), N(450,340), N(450,430), N(350,430), N(350,340), S(280,220,0,-66)] },
    { name: 'Butelka', closed: true,
      desc: 'Szyjka i dno to narożniki, a łagodne ramiona butelki – dwa gładkie punkty z pionowymi uchwytami.',
      nodes: [N(370,80), N(430,80), N(430,170), S(520,270,0,60), N(520,440), N(280,440), S(280,270,0,-60), N(370,170)] },
    { name: 'Cyfra 2', closed: false,
      desc: 'Łuk u góry, ukośna kreska i podstawa. Dwa ostatnie punkty to zwykłe kliknięcia.',
      nodes: [N(270,195, 0,0, 15,-75), S(400,110,90,0), S(525,205,0,80), N(270,430), N(540,430)] },
    { name: 'Tulipan', closed: true,
      desc: 'Pięć ostrych punktów płatków u góry, a pod nimi gładki kielich.',
      nodes: smooth([[280,140],[340,215],[400,125],[460,215],[520,140],[545,300],[400,440],[255,300]], { corners: [0, 1, 2, 3, 4] }) },
    { name: 'Cebula', closed: true,
      desc: 'Ostry czubek i pękaty, gładki brzuch.',
      nodes: smooth([[400,80],[455,180],[555,290],[510,400],[400,440],[290,400],[245,290],[345,180]], { corners: [0] }) },
    { name: 'Gitara', closed: true,
      desc: 'Dwanaście gładkich punktów. Uważaj na wcięcie w talii pudła.',
      nodes: smooth([[400,90],[480,120],[500,200],[465,260],[530,330],[520,430],[400,465],[280,430],[270,330],[335,260],[300,200],[320,120]]) },
    { name: 'Nieskończoność', closed: true,
      desc: 'Leżąca ósemka. Przez środek przechodzisz dwa razy — za każdym razem przeciągnij w innym kierunku.',
      nodes: [S(150,270,0,-55), S(260,175,70,0), S(400,270,70,70), S(540,365,70,0), S(650,270,0,-55), S(540,175,-70,0), S(400,270,-70,70), S(260,365,-70,0)] },
    // --- trudne ---
    { name: 'Mewa', closed: false,
      desc: 'Dwa skrzydła i ostry załom. W środku: przeciągnij w dół i w prawo, potem z Alt obróć uchwyt w górę i w prawo.',
      nodes: [N(150,290, 0,0, 70,-110), N(400,300, -90,-110, 90,-110), N(650,290, -70,-110, 0,0)] },
    { name: 'Girlanda', closed: false,
      desc: 'Cztery łuki. W każdym środkowym punkcie oba uchwyty idą w górę: przeciągnij w dół, a potem z Alt w górę.',
      nodes: garland() },
    { name: 'Łódka', closed: true,
      desc: 'Prosty pokład i wygięte dno. Drugi punkt: Alt od początku przeciągania. Zamykając: Alt i przeciągnij w lewo w górę.',
      nodes: [N(170,300, 80,130, 0,0), N(630,300, 0,0, -80,130)] },
    { name: 'Herb', closed: true,
      desc: 'Proste boki tarczy schodzą łukami do ostrego czubka. Czubek to punkt złamany: przeciągnij w lewo w dół, potem z Alt w lewo w górę.',
      nodes: [N(250,110), N(550,110), S(550,280,0,90), N(400,460, 90,-40, -90,-40), S(250,280,0,-90)] },
    { name: 'Serce', closed: true,
      desc: 'Wcięcie u góry jest złamane: zacznij od niego, przeciągając w górę i w prawo. Zamykając ścieżkę, przeciągnij z Alt w dół i w prawo.',
      nodes: [N(400,175, -35,-70, 35,-70), S(495,105,65,0), S(600,230,0,85), N(400,455), S(200,230,0,-85), S(305,105,65,0)] },
    { name: 'Róg', closed: true,
      desc: 'Wszystkie trzy punkty złamane. Punkt 1: Alt od początku. Czubek: przeciągnij, potem Alt. Punkt 3: przeciągnij w dół, potem z Alt wróć do punktu.',
      nodes: [N(300,420, 0,0, 20,-160), N(560,100, -150,70, -40,150), N(470,420, 0,-130, 0,0)] },
    { name: 'Cyfra 3', closed: false,
      desc: 'Dwa brzuszki połączone ostrym punktem w środku: przeciągnij w lewo, a potem z Alt w prawo.',
      nodes: [N(285,165, 0,0, 45,-55), S(400,105,85,0), S(515,190,0,60), N(400,268, 80,0, 80,0), S(530,360,0,75), S(400,450,-95,0), N(275,400, 45,35, 0,0)] },
    { name: 'Kwiat', closed: true,
      desc: 'Sześć płatków między punktami złamanymi — w każdym punkcie przeciągnij, a potem z Alt obróć uchwyt. Zamknij z Alt.',
      nodes: flower() },

    // ===== kolejne zadania =====
    // --- łatwe ---
    { name: 'Trapez', closed: true,
      desc: 'Cztery narożniki: krótsza krawędź u góry, dłuższa u dołu.',
      nodes: P([[290,140],[510,140],[620,420],[180,420]]) },
    { name: 'Równoległobok', closed: true,
      desc: 'Przekrzywiony prostokąt. Przeciwległe boki są równoległe.',
      nodes: P([[300,150],[620,150],[500,400],[180,400]]) },
    { name: 'Pięciokąt', closed: true,
      desc: 'Pięć równych boków.',
      nodes: ring(400, 285, 5, [190]) },
    { name: 'Ośmiokąt', closed: true,
      desc: 'Osiem narożników, jak znak STOP.',
      nodes: ring(400, 270, 8, [185], -112.5) },
    { name: 'Klepsydra', closed: true,
      desc: 'Dwa trójkąty stykające się wierzchołkami. Talia to dwa punkty blisko siebie.',
      nodes: P([[260,100],[540,100],[420,270],[540,440],[260,440],[380,270]]) },
    { name: 'Strzałka w górę', closed: true,
      desc: 'Grot i trzon strzałki — siedem narożników.',
      nodes: P([[400,80],[600,280],[480,280],[480,450],[320,450],[320,280],[200,280]]) },
    { name: 'Litera M', closed: true,
      desc: 'Dwanaście narożników. Prowadź ścieżkę równo po obrysie litery.',
      nodes: P([[200,440],[200,110],[290,110],[400,260],[510,110],[600,110],[600,440],[520,440],[520,250],[400,400],[280,250],[280,440]]) },
    { name: 'Litera Z', closed: true,
      desc: 'Dziesięć narożników. Ukośna belka łączy górną i dolną poprzeczkę.',
      nodes: P([[220,110],[580,110],[580,180],[330,370],[580,370],[580,440],[220,440],[220,370],[470,180],[220,180]]) },
    { name: 'Gwiazda ośmioramienna', closed: true,
      desc: 'Szesnaście narożników na przemian: ramię i wcięcie.',
      nodes: ring(400, 275, 16, [200, 110]) },
    { name: 'Cytryna', closed: true,
      desc: 'Dwa ostre końce i dwa gładkie boki z poziomymi uchwytami.',
      nodes: [N(180,270), S(400,150,130,0), N(620,270), S(400,390,-130,0)] },
    { name: 'Igloo', closed: true,
      desc: 'Trzy punkty: dwa narożniki przy ziemi i gładki szczyt kopuły.',
      nodes: [N(200,400), S(400,150,140,0), N(600,400)] },
    // --- średnie ---
    { name: 'Litera P', closed: true,
      desc: 'Prosty grzbiet i zaokrąglony brzuszek. Uchwyty punktów brzuszka przedłużają proste odcinki.',
      nodes: [N(260,440), N(260,110), S(380,110,50,0), S(470,205,0,60), S(380,300,-50,0), N(330,300), N(330,440)] },
    { name: 'Kapsel', closed: true,
      desc: 'Dwadzieścia cztery ząbki dookoła — sprawdzian cierpliwości i dokładności.',
      nodes: ring(400, 270, 24, [185, 160]) },
    { name: 'Obłok', closed: true,
      desc: 'Same gładkie punkty. Puszysty kształt bez żadnego ostrego rogu.',
      nodes: smooth([[250,320],[230,250],[300,190],[380,180],[440,140],[530,170],[570,240],[600,310],[540,360],[400,365]]) },
    { name: 'Banan', closed: true,
      desc: 'Dwa ostre końce i dwa gładkie, wygięte boki.',
      nodes: smooth([[170,190],[260,330],[420,400],[600,330],[640,250],[560,280],[410,320],[280,270]], { corners: [0, 4] }) },
    { name: 'Ząb', closed: true,
      desc: 'Gładka korona i dwa korzenie zakończone ostrymi punktami.',
      nodes: smooth([[270,140],[400,115],[530,140],[555,250],[505,440],[450,330],[400,315],[350,330],[295,440],[245,250]], { corners: [4, 8] }) },
    { name: 'Wazon', closed: true,
      desc: 'Wylot i dno to narożniki, brzuch wazonu jest gładki.',
      nodes: smooth([[340,90],[460,90],[440,170],[540,300],[480,440],[320,440],[260,300],[360,170]], { corners: [0, 1, 4, 5] }) },
    { name: 'Melonik', closed: true,
      desc: 'Proste rondo z narożników i zaokrąglona główka z trzech gładkich punktów.',
      nodes: [N(170,380), N(630,380), N(520,340), S(510,230,-10,-60), S(400,130,-85,0), S(290,230,-10,60), N(280,340)] },
    { name: 'Rozgwiazda', closed: true,
      desc: 'Zaokrąglone ramiona to gładkie punkty, wcięcia między nimi — narożniki.',
      nodes: smooth(ringPts(400, 280, 10, [200, 85]), { corners: [1, 3, 5, 7, 9], t: 1.4 }) },
    { name: 'Żołądź', closed: true,
      desc: 'Kapelusik z dwoma ostrymi brzegami i gładki orzeszek z ostrym czubkiem. Zacznij od szczytu kapelusika.',
      nodes: smooth([[400,140],[530,180],[560,250],[480,270],[495,360],[400,460],[305,360],[320,270],[240,250],[270,180]], { corners: [2, 3, 5, 7, 8] }) },
    { name: 'Ósemka', closed: true,
      desc: 'Stojąca ósemka. Przez środek przechodzisz dwa razy — za każdym razem w innym kierunku.',
      nodes: [S(400,82,41,0), S(471,165,0,53), S(400,270,-53,53), S(329,375,0,53), S(400,458,41,0), S(471,375,0,-53), S(400,270,-53,-53), S(329,165,0,-53)] },
    // --- trudne ---
    { name: 'Łuk gotycki', closed: true,
      desc: 'Okno ze spiczastym łukiem. Szczyt to punkt złamany: przeciągnij w prawo w górę, potem z Alt w prawo w dół.',
      nodes: [N(280,440), S(280,250,0,-90), N(400,90, -60,80, 60,80), S(520,250,0,90), N(520,440)] },
    { name: 'Rogal', closed: true,
      desc: 'Dwa punkty złamane i dwa łuki: zewnętrzny wyższy, wewnętrzny niższy. Zamykając ścieżkę, przeciągnij z Alt.',
      nodes: [N(220,300, 60,-110, 40,-200), N(580,300, -40,-200, -60,-110)] },
    { name: 'Gwiazda czteroramienna', closed: true,
      desc: 'Cztery ostre ramiona połączone wklęsłymi łukami. Każdy wierzchołek jest złamany.',
      nodes: concave([[400,80],[590,270],[400,460],[210,270]], 400, 270, 0.5) },
    { name: 'Gwiazda wklęsła', closed: true,
      desc: 'Pięć ramion z wklęsłymi łukami między nimi. W każdym wierzchołku: przeciągnij, potem Alt.',
      nodes: concave(ringPts(400, 285, 5, [200]), 400, 285, 0.35) },
    { name: 'Ostrokrzew', closed: true,
      desc: 'Kolczasty liść: osiem ostrych punktów i wklęsłe łuki między nimi.',
      nodes: concave([[400,80],[490,160],[540,270],[500,370],[400,460],[300,370],[260,270],[310,160]], 400, 270, 0.2) },
    { name: 'Liść dębu', closed: true,
      desc: 'Dziesięć zaokrąglonych klap. Łuki wybrzuszają się na zewnątrz między punktami złamanymi.',
      nodes: arcs([[400,70],[470,130],[500,210],[520,290],[480,370],[400,430],[320,370],[280,290],[300,210],[330,130]], 0.45) },
    { name: 'Muszla', closed: true,
      desc: 'Ostra podstawa i falisty brzeg z czterech łuków. Pierwszy punkt brzegu: Alt od początku; ostatni: przeciągnij, potem z Alt wróć do punktu.',
      nodes: shell() },
    { name: 'Płetwa', closed: true,
      desc: 'Wypukła krawędź przednia i wklęsła tylna spotykają się w ostrym czubku. Wszystkie trzy punkty są złamane.',
      nodes: [N(220,420, 0,0, 80,-180), N(520,110, -160,60, -20,130), N(600,420, -50,-80, 0,0)] },
    { name: 'Element puzzli', closed: true,
      desc: 'Kwadrat z okrągłym wypustem. Punkty u nasady wypustu są złamane: jeden ma tylko uchwyt wychodzący, drugi tylko wchodzący.',
      nodes: [N(250,180), N(355,180, 0,0, -45,-70), S(400,95,45,0), N(445,180, 45,-70, 0,0), N(550,180), N(550,420), N(250,420)] },
    { name: 'Koniczyna', closed: true,
      desc: 'Cztery szerokie listki między punktami złamanymi. Zamknij ścieżkę z Alt.',
      nodes: arcs(ringPts(400, 270, 4, [60], -45), 1.6) },
  ];

  // podział zadań na poziomy trudności (kolejność w grupie = kolejność w grze)
  const GROUPS = {
    tutorial: ['schody', 'trojkat', 'strzalka', 'domek', 'tecza', 'usmiech', 'litera-u', 'fala', 'kapsula'],
    // łatwe: same narożniki albo proste, gładkie łuki
    easy:     ['romb', 'trapez', 'rownoleglobok', 'pieciokat', 'szesciokat', 'osmiokat', 'korona', 'klepsydra',
               'strzalka-w-gore', 'plus', 'gwiazda', 'zaglowka', 'blyskawica', 'litera-z', 'gwiazdka', 'litera-m', 'choinka',
               'gwiazda-osmioramienna', 'kapsel', 'igloo', 'litera-c', 'kolo', 'owal', 'jajko', 'cytryna', 'kropla', 'lisc',
               'litera-d', 'tarcza', 'grzyb'],
    // średnie: wiele gładkich punktów, mieszanka z narożnikami, pętle
    medium:   ['litera-p', 'dzwon', 'zarowka', 'butelka', 'melonik', 'ryba', 'tulipan', 'wazon', 'cyfra-2', 'dymek',
               'cebula', 'kot', 'banan', 'fasolka', 'oblok', 'zab', 'rozgwiazda', 'zoladz', 'plomien', 'litera-s', 'gruszka',
               'gitara', 'nieskonczonosc', 'osemka', 'petla'],
    // trudne: punkty złamane (Alt), spirala
    hard:     ['oko', 'lodka', 'rogal', 'ksiezyc', 'zagiel', 'mewa', 'rog', 'pletwa', 'girlanda', 'luk-gotycki', 'herb',
               'element-puzzli', 'serce', 'jablko', 'cyfra-3', 'gwiazda-czteroramienna', 'gwiazda-wklesla', 'chmurka',
               'parasol', 'koniczyna', 'kwiat', 'spirala', 'ostrokrzew', 'muszla', 'lisc-debu'],
  };
  Diff.assign('bezier', ALL, GROUPS);

  const TEMPLATE = `
  <div class="game mode-bezier fade-in">
    <header>
      <button class="back" data-act="menu">← Wybór trudności</button>
      <h1>Pióro Béziera <span class="diff-tag" id="diffName"></span></h1>
      <nav class="levels" id="levels"></nav>
    </header>
    <main>
      <div class="info">
        <div><h2 id="lvlName"></h2><p id="lvlDesc"></p></div>
        <div class="score"><b id="scoreVal">—</b><span id="scoreSub">dokładność</span></div>
      </div>
      <div class="stage">
        <svg id="board" viewBox="0 0 800 540" xmlns="http://www.w3.org/2000/svg">
          <g id="gTarget"></g><g id="gHint"></g><g id="gGuides"></g><g id="gUser"></g><g id="gHandles"></g>
          <g id="sampler" visibility="hidden"></g>
        </svg>
        <div class="win" id="win">
          <span id="winText">Brawo!</span>
          <button class="btn" id="winStay">Popraw</button>
          <button class="btn primary" id="winNext">Następny poziom <kbd>Enter</kbd></button>
        </div>
      </div>
      <div class="toolbar">
        <button class="btn" id="bUndo">Cofnij<kbd>Ctrl+Z</kbd></button>
        <button class="btn" id="bRedo">Ponów<kbd>Ctrl+Y</kbd></button>
        <button class="btn" id="bReset">Od nowa<kbd>R</kbd></button>
        <button class="btn" id="bHint">Podpowiedź<kbd>H</kbd></button>
        <button class="btn" id="bFinish">Zakończ ścieżkę<kbd>Enter</kbd></button>
        <span class="msg" id="msg"></span>
      </div>
      <p class="help">
        <span><b>Klik</b> – punkt narożny</span> ·
        <span><b>Klik + przeciągnij</b> – punkt gładki</span> ·
        <span><b>Alt</b> w trakcie przeciągania – złamany uchwyt</span> ·
        <span><b>Shift</b> – uchwyt co 45°</span> ·
        <span><b>Klik w 1. punkt</b> – zamknięcie ścieżki</span> ·
        <span>Po zakończeniu <b>przeciągaj punkty i uchwyty</b></span>
      </p>
    </main>
  </div>`;

  // ---------- montowanie trybu ----------
  function mount(root, ctx) {
    root.innerHTML = TEMPLATE;
    const $ = id => root.querySelector('#' + id);
    const svg = $('board');
    const gTarget = $('gTarget'), gHint = $('gHint'), gGuides = $('gGuides'), gUser = $('gUser'), gHandles = $('gHandles'), sampler = $('sampler');
    const progress = Store.data.progress.bezier;
    const LEVELS = Diff.filter(ALL, ctx.diff);
    $('diffName').textContent = Diff.byKey[ctx.diff].name;
    const A = ASSIST[ctx.diff] || ASSIST.easy;

    let lvl = 0, level;
    let nodes = [], closed = false, finished = false;
    let drag = null;           // {type:'new'|'close'|'anchor'|'in'|'out', node}
    let hover = null;          // pozycja kursora (podgląd)
    let showHint = false, lastScore = null;
    let undoStack = [], redoStack = [];

    // ---------- pomocnicze ----------
    function el(tag, attrs, parent) {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      if (parent) parent.appendChild(e);
      return e;
    }
    const isZero = v => Math.abs(v.x) < 0.01 && Math.abs(v.y) < 0.01;
    function seg(a, b) {
      if (isZero(a.out) && isZero(b.in)) return `L${b.x} ${b.y}`;
      return `C${a.x + a.out.x} ${a.y + a.out.y} ${b.x + b.in.x} ${b.y + b.in.y} ${b.x} ${b.y}`;
    }
    function pathD(ns, isClosed) {
      if (!ns.length) return '';
      let d = `M${ns[0].x} ${ns[0].y}`;
      for (let i = 1; i < ns.length; i++) d += seg(ns[i - 1], ns[i]);
      if (isClosed && ns.length > 1) d += seg(ns[ns.length - 1], ns[0]) + 'Z';
      return d;
    }
    function clonePts(ns) { return ns.map(n => ({ x: n.x, y: n.y, in: { ...n.in }, out: { ...n.out }, smooth: n.smooth })); }
    function pt(e) {
      const m = svg.getScreenCTM().inverse();
      return { x: m.a * e.clientX + m.c * e.clientY + m.e, y: m.b * e.clientX + m.d * e.clientY + m.f };
    }
    function unit() { return 1 / svg.getScreenCTM().a; }
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const passed = L => (progress[L.id] || 0) >= PASS;

    function snapAnchor(p) {
      if (!A.snap) return { x: Math.round(p.x), y: Math.round(p.y) };
      let best = null, bd = SNAP_ANCHOR * Math.max(1, unit());
      for (const t of level.nodes) { const d = dist(p, t); if (d < bd) { bd = d; best = t; } }
      return best ? { x: best.x, y: best.y } : { x: Math.round(p.x), y: Math.round(p.y) };
    }
    // przyciąganie końca uchwytu do uchwytów wzorca zaczepionych w tym samym punkcie
    function snapHandle(anchor, p) {
      if (!A.snap) return p;
      const t = level.nodes.find(n => n.x === anchor.x && n.y === anchor.y);
      if (!t) return p;
      const cands = [t.out, t.in, { x: -t.in.x, y: -t.in.y }, { x: -t.out.x, y: -t.out.y }];
      for (const c of cands) {
        if (isZero(c)) continue;
        const q = { x: anchor.x + c.x, y: anchor.y + c.y };
        if (dist(p, q) < SNAP_HANDLE * Math.max(1, unit())) return q;
      }
      return p;
    }
    // Shift: kierunek uchwytu co 45°
    function constrain(anchor, p, e) {
      if (!e.shiftKey) return snapHandle(anchor, p);
      const dx = p.x - anchor.x, dy = p.y - anchor.y, L = Math.hypot(dx, dy);
      const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      return { x: anchor.x + Math.round(Math.cos(a) * L), y: anchor.y + Math.round(Math.sin(a) * L) };
    }

    // ---------- rysowanie ----------
    function drawStatic() {
      gTarget.innerHTML = gGuides.innerHTML = '';
      el('path', { d: pathD(level.nodes, level.closed), fill: level.closed ? '#f7f4ec' : 'none',
        stroke: 'var(--guide)', 'stroke-width': 12, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, gTarget);
      // samouczek: dokładna linia wzorca
      if (A.line) el('path', { d: pathD(level.nodes, level.closed), fill: 'none', stroke: '#b9b0a0',
        'stroke-width': 1.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, gTarget);
      // samouczek: uchwyty wzorca widoczne cały czas
      if (A.handles) drawHandles(gGuides, '#c4bba9', false);
      drawAnchors(gGuides, A.anchors);
      drawHint();
    }
    // punkty wzorca: wszystkie z numerami albo tylko startowy
    function drawAnchors(g, all, color) {
      level.nodes.forEach((n, i) => {
        if (i > 0 && !all) return;
        el('circle', { cx: n.x, cy: n.y, r: i === 0 ? 7 : 5, fill: i === 0 ? 'var(--accent)' : (color || 'var(--dot)'), opacity: i === 0 ? .35 : 1 }, g);
        if (!all) return;
        const t = el('text', { x: n.x + 10, y: n.y - 10, 'font-size': 12, 'font-family': 'system-ui', fill: color || '#a39a87', 'font-weight': 600 }, g);
        t.textContent = i + 1;
      });
    }
    // uchwyty wzorca (stale w samouczku albo jako podpowiedź)
    function drawHandles(g, color, dashed) {
      const ns = level.nodes, last = ns.length - 1;
      ns.forEach((n, i) => {
        const hs = [];
        if (!(i === 0 && !level.closed)) hs.push(n.in);
        if (!(i === last && !level.closed)) hs.push(n.out);
        hs.forEach(h => {
          if (isZero(h)) return;
          el('line', { x1: n.x, y1: n.y, x2: n.x + h.x, y2: n.y + h.y, stroke: color, 'stroke-width': 1.5, ...(dashed ? { 'stroke-dasharray': '3 3' } : {}) }, g);
          el('circle', { cx: n.x + h.x, cy: n.y + h.y, r: 4.5, fill: '#fff', stroke: color, 'stroke-width': 1.5 }, g);
        });
      });
    }

    function drawHint() {
      gHint.innerHTML = '';
      if (!showHint || A.handles) return;
      // na trudnym podpowiedź odsłania też ukryte punkty
      if (!A.anchors) drawAnchors(gHint, true, 'var(--hint)');
      drawHandles(gHint, 'var(--hint)', true);
    }

    function render() {
      gUser.innerHTML = gHandles.innerHTML = '';
      if (!nodes.length) return;
      el('path', { d: pathD(nodes, closed), fill: closed ? 'rgba(47,109,246,.07)' : 'none', stroke: 'var(--accent)',
        'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, gUser);

      // podgląd kolejnego odcinka
      if (!finished && hover && !drag) {
        const last = nodes[nodes.length - 1];
        const near = nodes.length > 1 && dist(hover, nodes[0]) < 10 * Math.max(1, unit());
        const tgt = near ? nodes[0] : snapAnchor(hover);
        const ghost = { x: tgt.x, y: tgt.y, in: near ? nodes[0].in : { x: 0, y: 0 }, out: { x: 0, y: 0 } };
        el('path', { d: `M${last.x} ${last.y}` + seg(last, ghost), fill: 'none', stroke: 'var(--accent)',
          'stroke-width': 1.5, 'stroke-dasharray': '5 5', opacity: .6 }, gUser);
      }

      nodes.forEach((n, i) => {
        const active = finished || i === nodes.length - 1 || (drag && drag.node === n);
        if (active) {
          const hs = [];
          if (!(i === 0 && !closed && !(drag && drag.type === 'close'))) hs.push(n.in);
          if (!(i === nodes.length - 1 && finished && !closed)) hs.push(n.out);
          hs.forEach(h => {
            if (isZero(h)) return;
            el('line', { x1: n.x, y1: n.y, x2: n.x + h.x, y2: n.y + h.y, stroke: '#7ea2fb', 'stroke-width': 1.2 }, gHandles);
            el('circle', { cx: n.x + h.x, cy: n.y + h.y, r: 4.5, fill: 'var(--accent)', stroke: '#fff', 'stroke-width': 1.5 }, gHandles);
          });
        }
        const s = i === 0 && !finished ? 9 : 7;
        el('rect', { x: n.x - s / 2, y: n.y - s / 2, width: s, height: s, fill: '#fff', stroke: 'var(--accent)', 'stroke-width': 1.8 }, gHandles);
      });
    }

    // ---------- ocena ----------
    function sample(d, n) {
      const p = el('path', { d }, sampler);
      const L = p.getTotalLength(), pts = [];
      for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(L * i / n); pts.push([q.x, q.y]); }
      p.remove();
      return pts;
    }
    function meanDist(A, B) {
      let s = 0;
      for (const a of A) {
        let m = Infinity;
        for (const b of B) { const dx = a[0] - b[0], dy = a[1] - b[1], q = dx * dx + dy * dy; if (q < m) m = q; }
        s += Math.sqrt(m);
      }
      return s / A.length;
    }
    let targetSamples = null;
    function score() {
      if (nodes.length < 2) return 0;
      const T = targetSamples || (targetSamples = sample(pathD(level.nodes, level.closed), 250));
      const U = sample(pathD(nodes, closed), 700);
      const d = (meanDist(T, U) + meanDist(U, T)) / 2;
      let s = Math.max(0, Math.min(100, Math.round(100 - d * 4)));
      if (level.closed !== closed) s = Math.min(s, 60);
      return s;
    }

    function hideWin() { $('win').classList.remove('show'); }
    function evaluate() {
      lastScore = score();
      $('scoreVal').textContent = lastScore + '%';
      const msg = $('msg');
      if (lastScore >= PASS) {
        msg.className = 'msg ok'; msg.textContent = 'Zaliczone!';
        const wasPassed = passed(level);
        if (!progress[level.id] || lastScore > progress[level.id]) { progress[level.id] = lastScore; Store.save(); buildLevelNav(); }
        updateBest();
        $('winText').textContent = `Brawo! Dokładność ${lastScore}%`;
        $('winNext').innerHTML = ctx.nextLabel(lvl >= LEVELS.length - 1) + ' <kbd>Enter</kbd>';
        $('win').classList.add('show');
        if (!wasPassed) ctx.sfx('win');
      } else {
        msg.className = 'msg bad';
        msg.textContent = level.closed && !closed
          ? 'Ta ścieżka powinna być zamknięta — kliknij w pierwszy punkt.'
          : `Za mało (${PASS}% potrzeba). Popraw punkty i uchwyty albo zacznij od nowa.`;
        hideWin();
      }
    }
    function updateBest() {
      $('scoreSub').textContent = progress[level.id] ? `dokładność · rekord ${progress[level.id]}%` : 'dokładność';
    }

    function finish() {
      if (finished || nodes.length < 2) return;
      finished = true; svg.classList.add('edit');
      render(); evaluate();
    }

    // ---------- obsługa wskaźnika ----------
    function hitHandle(p) {
      const r = 9 * Math.max(1, unit());
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        for (const k of ['out', 'in']) {
          if (isZero(n[k])) continue;
          if (k === 'in' && i === 0 && !closed) continue;
          if (k === 'out' && i === nodes.length - 1 && !closed) continue;
          if (dist(p, { x: n.x + n[k].x, y: n.y + n[k].y }) < r) return { type: k, node: n };
        }
      }
      for (let i = nodes.length - 1; i >= 0; i--)
        if (dist(p, nodes[i]) < r) return { type: 'anchor', node: nodes[i] };
      return null;
    }

    const snap = () => ({ nodes: clonePts(nodes), closed, finished });
    const pushUndo = () => { undoStack.push(snap()); redoStack = []; };
    function restore(s) {
      nodes = s.nodes; closed = s.closed; finished = s.finished; drag = null;
      svg.classList.toggle('edit', finished);
      if (finished) evaluate(); else { $('scoreVal').textContent = '—'; $('msg').textContent = ''; hideWin(); }
      render();
    }

    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      try { svg.setPointerCapture(e.pointerId); } catch (err) {}
      const p = pt(e);
      hideWin();

      if (finished) {
        const h = hitHandle(p);
        if (h) { pushUndo(); drag = { ...h, start: p }; }
        return;
      }
      pushUndo();
      if (nodes.length > 1 && dist(p, nodes[0]) < 10 * Math.max(1, unit())) {
        drag = { type: 'close', node: nodes[0], moved: false };
      } else {
        const a = snapAnchor(p);
        const n = { x: a.x, y: a.y, in: { x: 0, y: 0 }, out: { x: 0, y: 0 }, smooth: false };
        nodes.push(n);
        drag = { type: 'new', node: n };
      }
      render();
    });

    svg.addEventListener('pointermove', e => {
      const p = pt(e);
      hover = p;
      if (!drag) { if (!finished) render(); updateCursor(p); return; }
      const n = drag.node;
      if (drag.type === 'new' || drag.type === 'close') {
        const q = constrain(n, p, e);
        let d = { x: q.x - n.x, y: q.y - n.y };
        if (Math.hypot(d.x, d.y) < 3) d = { x: 0, y: 0 };
        if (drag.type === 'new') {
          n.out = d;
          if (!e.altKey) { n.in = { x: -d.x, y: -d.y }; n.smooth = !isZero(d); }
          else n.smooth = false;
        } else {
          drag.moved = true;
          n.in = { x: -d.x, y: -d.y };
          if (!e.altKey) { n.out = { ...d }; n.smooth = true; } else n.smooth = false;
        }
      } else if (drag.type === 'anchor') {
        const a = snapAnchor(p); n.x = a.x; n.y = a.y;
      } else {
        const q = constrain(n, p, e);
        const h = { x: q.x - n.x, y: q.y - n.y };
        n[drag.type] = h;
        const other = drag.type === 'in' ? 'out' : 'in';
        if (e.altKey) n.smooth = false;
        else if (n.smooth && !isZero(n[other])) {
          const L = Math.hypot(n[other].x, n[other].y), hl = Math.hypot(h.x, h.y) || 1;
          n[other] = { x: -h.x / hl * L, y: -h.y / hl * L };
        }
      }
      render();
    });

    function endDrag() {
      if (!drag) return;
      const t = drag.type; drag = null;
      if (t === 'close') { closed = true; finish(); return; }
      if (finished) { render(); evaluate(); return; }
      if (!level.closed && nodes.length >= level.nodes.length) { finish(); return; }
      render();
    }
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('lostpointercapture', endDrag);
    svg.addEventListener('pointerleave', () => { hover = null; if (!drag) render(); });

    function updateCursor(p) {
      if (!finished) { svg.style.cursor = nodes.length > 1 && dist(p, nodes[0]) < 10 * Math.max(1, unit()) ? 'pointer' : 'crosshair'; return; }
      const h = hitHandle(p);
      svg.style.cursor = h ? (h.type === 'anchor' ? 'move' : 'grab') : 'default';
    }

    // ---------- akcje ----------
    function undo() {
      if (drag) return;
      const s = undoStack.pop(); if (!s) return;
      redoStack.push(snap()); restore(s);
    }
    function redo() {
      if (drag) return;
      const s = redoStack.pop(); if (!s) return;
      undoStack.push(snap()); restore(s);
    }
    function reset() {
      nodes = []; closed = false; finished = false; undoStack = []; redoStack = []; drag = null; lastScore = null;
      svg.classList.remove('edit');
      $('scoreVal').textContent = '—'; $('msg').textContent = ''; $('msg').className = 'msg';
      hideWin();
      render();
    }
    function toggleHint() { showHint = !showHint; $('bHint').classList.toggle('on', showHint); drawHint(); }
    function next() { if (lvl < LEVELS.length - 1) loadLevel(lvl + 1); else ctx.next(); }

    function loadLevel(i) {
      lvl = Math.max(0, Math.min(LEVELS.length - 1, i));
      level = LEVELS[lvl];
      targetSamples = null;
      Store.data.last.bezier[ctx.diff] = level.id; Store.save();
      $('lvlName').innerHTML = `${level.name}<small>zadanie ${lvl + 1} z ${LEVELS.length}</small>`;
      $('lvlDesc').textContent = level.desc;
      $('bFinish').style.display = level.closed ? 'none' : '';
      updateBest();
      buildLevelNav();
      drawStatic();
      reset();
    }
    function buildLevelNav() {
      const nav = $('levels'); nav.innerHTML = '';
      LEVELS.forEach((L, i) => {
        const b = document.createElement('button');
        b.textContent = i + 1;
        b.title = L.name + (progress[L.id] ? ` — rekord ${progress[L.id]}%` : '');
        if (passed(L)) b.classList.add('done');
        if (i === lvl) b.classList.add('current');
        b.onclick = () => loadLevel(i);
        nav.appendChild(b);
      });
    }

    $('bUndo').onclick = undo;
    $('bRedo').onclick = redo;
    $('bReset').onclick = reset;
    $('bHint').onclick = toggleHint;
    $('bFinish').onclick = finish;
    if (A.handles) $('bHint').style.display = 'none';   // w samouczku wszystko i tak widać
    $('winStay').onclick = hideWin;
    $('winNext').onclick = next;
    root.querySelector('[data-act=menu]').onclick = ctx.exit;

    function onKey(e) {
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (e.key === 'Alt') { e.preventDefault(); return; }
      if (mod && !e.altKey) {
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
        return;
      }
      if (e.altKey) return;
      if (k === 'backspace' || k === 'delete') { e.preventDefault(); undo(); }
      else if (k === 'enter') { e.preventDefault(); if ($('win').classList.contains('show')) next(); else finish(); }
      else if (k === 'escape') { if (!finished && nodes.length >= 2) finish(); else if ($('win').classList.contains('show')) hideWin(); }
      else if (k === 'r') { if (!e.repeat) reset(); }
      else if (k === 'h') { if (!e.repeat && !A.handles) toggleHint(); }
      else if (k === 'arrowright' || k === 'pagedown') { if (!e.repeat) loadLevel(lvl + 1); }
      else if (k === 'arrowleft' || k === 'pageup') { if (!e.repeat) loadLevel(lvl - 1); }
    }
    function onKeyUp(e) { if (e.key === 'Alt') e.preventDefault(); }

    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);

    loadLevel(Math.max(0, LEVELS.findIndex(L => L.id === Store.data.last.bezier[ctx.diff])));

    return {
      unmount() {
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKeyUp);
      },
    };
  }

  return { id: 'bezier', diffDesc: DIFF_DESC, title: 'Pióro Béziera', levels: ALL, mount,
    isSolved: L => (Store.data.progress.bezier[L.id] || 0) >= PASS };
})();
