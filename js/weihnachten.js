// Weihnachtstheme: jedes Jahr von 15. bis 24. Dezember (Uhr des Geräts).
// Eigenständig – hängt sich nur an Klassen/IDs aus index.html bzw. turnier.html und an Ton.jubel, app.js und turnier.js wissen nichts davon.
// Zum Ansehen außerhalb der Zeit: index.html?weihnachten=1 (0 = aus).
const Weihnachten = {
  VON: 15,
  BIS: 24,

  aktiv(datum) {
    return datum.getMonth() === 11 && datum.getDate() >= this.VON && datum.getDate() <= this.BIS;
  },

  countdown(datum) {
    const rest = this.BIS - datum.getDate();
    if (datum.getMonth() !== 11 || rest < 0) return '🎄 Frohe Weihnachten! 🎄';
    if (rest === 0) return '🎄 Heute ist Heiliger Abend! 🎄';
    return `🎄 Noch ${rest}-mal schlafen bis Weihnachten`;
  },
};

if (typeof document !== 'undefined') {
  (() => {
    const wunsch = new URLSearchParams(location.search).get('weihnachten');
    const ruhig = window.matchMedia('(prefers-reduced-motion: reduce)');
    const zufall = (von, bis) => von + Math.random() * (bis - von);
    let teile = []; // alles, was das Theme in die Seite einfügt
    let schlittenUhr = null;

    function element(klasse, eltern, text = '') {
      const el = document.createElement('div');
      el.className = klasse;
      el.textContent = text;
      el.setAttribute('aria-hidden', 'true');
      eltern.appendChild(el);
      return el;
    }
    function ebene(klasse) {
      const el = element(klasse, document.body);
      teile.push(el);
      return el;
    }

    function schneeBauen() {
      const schnee = ebene('wn-schnee');
      for (let i = 0; i < 40; i++) {
        const f = element('wn-flocke', schnee, i % 3 ? '●' : '❄');
        const dauer = zufall(9, 20);
        f.style.left = `${zufall(0, 100)}%`;
        f.style.top = `${zufall(0, 100)}%`; // nur sichtbar, wenn Bewegung abgeschaltet ist
        f.style.fontSize = `${i % 3 ? zufall(6, 14) : zufall(16, 32)}px`;
        f.style.opacity = zufall(0.6, 1);
        f.style.setProperty('--weg', `${zufall(-60, 60)}px`);
        f.style.animationDuration = `${dauer}s`;
        f.style.animationDelay = `${-zufall(0, dauer)}s`; // sofort überall Schnee, nicht erst oben
      }
    }

    function schlittenFliegt() {
      if (ruhig.matches || document.hidden) return;
      const s = ebene('wn-schlitten');
      s.textContent = '🦌🦌🛷🎅';
      s.addEventListener('animationend', () => { s.remove(); teile = teile.filter((t) => t !== s); });
    }

    function geschenkeRegen() {
      if (ruhig.matches) return;
      const regen = ebene('wn-regen');
      const bilder = ['🎁', '🍪', '🔔', '🎄', '🍬', '⛄'];
      for (let i = 0; i < 26; i++) {
        const g = element('wn-geschenk', regen, bilder[i % bilder.length]);
        g.style.left = `${zufall(0, 94)}%`;
        g.style.animationDuration = `${zufall(2.2, 3.8)}s`;
        g.style.animationDelay = `${zufall(0, 1.2)}s`;
      }
      setTimeout(() => { regen.remove(); teile = teile.filter((t) => t !== regen); }, 5200);
    }

    // „Jingle Bells“ (Refrain-Anfang) statt der normalen Jubel-Töne
    const normalerJubel = Ton.jubel;
    function weihnachtsJubel() {
      const [c, d, e, g] = [523, 587, 659, 784];
      [[e, 0], [e, 1], [e, 2], [e, 4], [e, 5], [e, 6], [e, 8], [g, 9], [c, 10], [d, 11.5], [e, 12]]
        .forEach(([f, t]) => this.note(f, t * 0.17, 0.28, 'triangle', 0.25));
      geschenkeRegen();
    }

    function countdownSetzen() {
      document.querySelectorAll('.wn-countdown').forEach((el) => { el.textContent = Weihnachten.countdown(new Date()); });
    }

    function einschalten() {
      document.body.classList.add('weihnachten');
      schneeBauen();
      const kette = ebene('wn-kette');
      for (let i = 0; i < 14; i++) element('wn-licht', kette);
      const boden = ebene('wn-boden');
      element('wn-baum', boden, '🎄');
      element('wn-mann', boden, '⛄');
      document.querySelectorAll('#benutzer .titel, #start > .kopf').forEach((nach) => {
        const p = document.createElement('p');
        p.className = 'wn-countdown';
        nach.after(p);
        teile.push(p);
      });
      Ton.jubel = weihnachtsJubel;
      schlittenUhr = setInterval(schlittenFliegt, 45000);
      setTimeout(() => { if (schlittenUhr) schlittenFliegt(); }, 2500);
    }

    function ausschalten() {
      document.body.classList.remove('weihnachten');
      teile.forEach((t) => t.remove());
      teile = [];
      clearInterval(schlittenUhr);
      schlittenUhr = null;
      Ton.jubel = normalerJubel;
    }

    // Die App bleibt am Tablet oft tagelang offen: Datum immer wieder prüfen.
    function pruefen() {
      const soll = wunsch === '1' || (wunsch !== '0' && Weihnachten.aktiv(new Date()));
      const ist = document.body.classList.contains('weihnachten');
      if (soll && !ist) einschalten();
      if (!soll && ist) ausschalten();
      countdownSetzen();
    }
    pruefen();
    setInterval(pruefen, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pruefen(); });
  })();
}

if (typeof module !== 'undefined') module.exports = Weihnachten;
