// Hauptlogik: Bildschirme, Einstellungen, Rechenrunden, Sterne, Spiele-Menü, Eltern-Bereich.
(() => {
  let d = null; // Daten des aktiven Spielers
  let e = null; // seine Eltern-Einstellungen
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  // ---------- Allgemein ----------
  function zeige(id) {
    imAnmelden = id === 'anmeldung';
    if (id === 'start') kontoTagZeigen();
    $$('.screen').forEach((s) => s.classList.toggle('aktiv', s.id === id));
    window.scrollTo(0, 0);
  }
  function sterneAnzeigen() { $$('.sterne-zahl').forEach((el) => { el.textContent = d.sterne; }); }
  function fmt(sek) {
    sek = Math.max(0, Math.floor(sek));
    return `${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, '0')}`;
  }
  const OP_NAME = { '+': '+', '-': '−', '*': '·', '/': ':' };
  const ART_NAME = { zehn: '10 Aufgaben', m1: '1 Minute', m5: '5 Minuten' }; // alte Verlaufseinträge
  const GRENZEN = { aufgaben: { min: 5, max: 50, schritt: 5 }, zeit: { min: 1, max: 10, schritt: 1 } };
  const istAufgaben = (s) => s.art === 'aufgaben';
  function laengeText(s) {
    return istAufgaben(s) ? `${s.anzahl} Aufgaben` : `${s.minuten} ${s.minuten === 1 ? 'Minute' : 'Minuten'}`;
  }
  // Rekorde gibt es nur bei festen Längen: 10/20 Aufgaben, 1/5 Minuten.
  function rekordArt(s) {
    if (istAufgaben(s)) return s.anzahl === 10 ? 'zehn' : s.anzahl === 20 ? 'a20' : null;
    return s.minuten === 1 ? 'm1' : s.minuten === 5 ? 'm5' : null;
  }

  let wakeLock = null;
  async function wachHalten(an) {
    try {
      if (an && 'wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
      if (!an && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (err) { wakeLock = null; }
  }

  // ---------- Startbildschirm ----------
  function chipsAnzeigen() {
    const s = d.settings;
    $$('.chips').forEach((ch) => {
      const feld = ch.dataset.feld;
      ch.querySelectorAll('button').forEach((b) => {
        const v = b.dataset.wert;
        const an = feld === 'ops' ? s.ops.includes(v) : String(s[feld]) === v;
        b.classList.toggle('an', an);
      });
    });
    laengeAnzeigen();
    rekordInfo();
    sprachHinweis();
  }

  function laengeAnzeigen() {
    const s = d.settings;
    const g = GRENZEN[s.art];
    const wert = istAufgaben(s) ? s.anzahl : s.minuten;
    $('#laenge').innerHTML = `${laengeText(s)}<small>${rekordArt(s) ? '🏆 mit Rekord' : 'Rekord nur bei ' + (istAufgaben(s) ? '10 und 20' : '1 und 5')}</small>`;
    $('#weniger').disabled = wert <= g.min;
    $('#mehr').disabled = wert >= g.max;
  }

  function laengeAendern(richtung) {
    const s = d.settings;
    const g = GRENZEN[s.art];
    const feld = istAufgaben(s) ? 'anzahl' : 'minuten';
    // auf das Raster einrasten, z. B. 5, 10, 15 …
    const neu = Math.round((s[feld] + richtung * g.schritt) / g.schritt) * g.schritt;
    s[feld] = Math.min(g.max, Math.max(g.min, neu));
    Ton.klick();
    Speicher.speichern();
    chipsAnzeigen();
  }
  $('#weniger').addEventListener('click', () => laengeAendern(-1));
  $('#mehr').addEventListener('click', () => laengeAendern(1));

  async function sprachHinweis() {
    const el = $('#sprach-hinweis');
    el.textContent = '';
    if (d.settings.modus !== 'sprache') return;
    if (!Sprache.kannHoeren) {
      el.textContent = '⚠️ Dieser Browser kann keine Sprache erkennen – bitte Chrome verwenden.';
      return;
    }
    const st = await Sprache.stimmenBereit();
    if (d.settings.modus === 'sprache' && !st && !Sprache.jonasMoeglich) {
      el.textContent = '⚠️ Keine deutsche Vorlese-Stimme gefunden. Android: Einstellungen → Sprachausgabe → Deutsch installieren.';
    }
  }

  $$('.chips').forEach((ch) => {
    ch.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      Ton.klick();
      const feld = ch.dataset.feld;
      let v = b.dataset.wert;
      if (feld === 'ops') {
        const l = d.settings.ops;
        if (l.includes(v)) { if (l.length > 1) l.splice(l.indexOf(v), 1); } else l.push(v);
      } else {
        if ('zahl' in ch.dataset) v = Number(v);
        if ('bool' in ch.dataset) v = v === 'true';
        d.settings[feld] = v;
      }
      Speicher.speichern();
      chipsAnzeigen();
    });
  });

  function schluessel(s, art) {
    const ein = s.einsetzen ? 'E' : '';
    const neg = s.negativ ? 'N' : '';
    return `${s.modus}|${art}|${Aufgaben.opsTeil(s.ops)}|${s.raum}|${ein}${neg}`;
  }
  // null = für diese Länge gibt es keinen Rekord
  function rekordSchluessel(s) {
    const art = rekordArt(s);
    return art ? schluessel(s, art) : null;
  }
  function rekordWert(wert, s) { return istAufgaben(s) ? fmt(wert) : `${wert} Punkte`; }
  function rekordText(r, s) {
    if (!r) return '';
    return istAufgaben(s) ? `🏆 Bestzeit: ${fmt(r.wert)}` : `🏆 Rekord: ${r.wert} Punkte`;
  }
  // Beste zuerst: bei Aufgaben die kleinste Zeit, bei Zeit die meisten Punkte.
  function bestenliste(s) {
    const key = rekordSchluessel(s);
    if (!key) return [];
    return Speicher.bestenliste(key).sort((a, b) => (istAufgaben(s) ? a.wert - b.wert : b.wert - a.wert) || a.datum - b.datum);
  }
  function rekordInfo() {
    const s = d.settings;
    const key = rekordSchluessel(s);
    let text = key ? rekordText(d.rekorde[key], s) : '';
    const erster = bestenliste(s)[0];
    if (erster && erster.benutzer.id !== Speicher.benutzer.aktiv && Speicher.benutzer.liste.length > 1) {
      text += `${text ? '  ·  ' : ''}👑 ${erster.benutzer.name}: ${rekordWert(erster.wert, s)}`;
    }
    $('#rekord-info').textContent = text;
  }

  // Eltern-Knopf: geschützt mit einer 4-stelligen PIN (für das ganze Gerät).
  // Beim ersten Mal wird sie festgelegt. Vergessen: eine Zahl in Worten eintippen – das lesen kleine Kinder noch nicht.
  const PIN = 'rechenheld-pin';
  let pinSchritt = null; // 'pruefen' | 'neu' | 'wiederholen' | 'vergessen'
  let pinNeu = '';
  let pinZahl = 0;
  const pinGespeichert = () => { try { return localStorage.getItem(PIN); } catch (err) { return null; } };
  function zahlInWorten(n) {
    const E = ['', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
    const ZEHNER = ['zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
    const Z = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
    const r = n % 100;
    const rest = r === 0 ? '' : r === 1 ? 'eins' : r < 10 ? E[r] : r < 20 ? ZEHNER[r - 10]
      : `${r % 10 ? `${E[r % 10]}und` : ''}${Z[Math.floor(r / 10)]}`;
    return `${E[Math.floor(n / 100)]}hundert${rest}`;
  }
  function pinZeigen(schritt, meldung = '') {
    pinSchritt = schritt;
    const ein = $('#pin-eingabe');
    ein.value = '';
    ein.type = schritt === 'vergessen' ? 'text' : 'password';
    if (schritt === 'vergessen') pinZahl = 100 + Math.floor(Math.random() * 900);
    $('#pin-frage').textContent = {
      pruefen: '🔒 Eltern-PIN eingeben',
      neu: '🔒 Neue Eltern-PIN (4 Ziffern) festlegen',
      wiederholen: '🔒 PIN zur Sicherheit wiederholen',
      vergessen: `Tippe diese Zahl in Ziffern: ${zahlInWorten(pinZahl)}`,
    }[schritt];
    ein.maxLength = schritt === 'vergessen' ? 3 : 4;
    $('#pin-meldung').textContent = meldung;
    $('#pin-vergessen').classList.toggle('versteckt', schritt !== 'pruefen');
    zeige('pin');
    ein.focus();
  }
  function pinOk() {
    const v = $('#pin-eingabe').value.trim();
    const falsch = (text) => { Ton.falsch(); pinZeigen(pinSchritt, text); };
    if (pinSchritt === 'vergessen') {
      if (Number(v) !== pinZahl) { falsch('❌ Stimmt nicht – hier ist eine neue Zahl.'); return; }
      pinZeigen('neu');
      return;
    }
    if (!/^\d{4}$/.test(v)) { falsch('Bitte genau 4 Ziffern.'); return; }
    if (pinSchritt === 'pruefen') {
      if (v !== pinGespeichert()) { falsch('❌ Falsche PIN'); return; }
      Ton.klick();
      elternOeffnen();
    } else if (pinSchritt === 'neu') {
      pinNeu = v;
      pinZeigen('wiederholen');
    } else if (v !== pinNeu) {
      falsch('❌ Die PINs sind verschieden – bitte nochmal.');
      pinSchritt = 'neu';
      $('#pin-frage').textContent = '🔒 Neue Eltern-PIN (4 Ziffern) festlegen';
    } else {
      try { localStorage.setItem(PIN, v); } catch (err) { /* privat/voll */ }
      Ton.klick();
      elternOeffnen();
    }
  }
  $('#eltern-knopf').addEventListener('click', () => {
    Ton.klick();
    if (istBgbb()) { elternOeffnen(); return; }
    pinZeigen(pinGespeichert() ? 'pruefen' : 'neu');
  });
  $('#pin-ok').addEventListener('click', pinOk);
  $('#pin-eingabe').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') pinOk(); });
  $('#pin-vergessen').addEventListener('click', () => pinZeigen('vergessen'));
  $('#pin-aendern').addEventListener('click', () => pinZeigen('neu'));

  $('#los').addEventListener('click', rundeStarten);
  $('#zu-spielen').addEventListener('click', spieleOeffnen);
  $('#konto-start').addEventListener('click', spieleOeffnen);
  $$('.zurueck-start').forEach((b) => b.addEventListener('click', () => { chipsAnzeigen(); zeige('start'); }));

  // ---------- Rechenrunde ----------
  let R = null;

  let laedt = false;

  async function rundeStarten() {
    if (laedt) return;
    Ton.init();
    const s = { ...d.settings, ops: [...d.settings.ops] };
    if (s.modus === 'sprache') {
      if (!Sprache.kannHoeren) {
        alert('Dieser Browser kann leider keine Sprache erkennen. Bitte Chrome verwenden – jetzt geht es mit Tippen weiter.');
        s.modus = 'schrift';
      }
    }
    // Sprechen: erst Sprachmodell laden und Mikrofon öffnen, dann startet die Uhr.
    let sprachFehler = null;
    if (s.modus === 'sprache') {
      R = null;
      laedt = true;
      $('#fortschritt').innerHTML = '';
      $('#uhr').textContent = '0:00';
      $('#aufgabe').textContent = '⏳';
      $('#zaehler').textContent = '';
      $('#tastatur').classList.add('versteckt');
      $('#sprach-knoepfe').classList.add('versteckt');
      $('#sprach-bereich').classList.remove('versteckt');
      mikroStatus('aus');
      $('#gehoert').textContent = 'Mikrofon wird vorbereitet …';
      zeige('runde');
      try {
        await Sprache.vorbereiten((p) => {
          $('#gehoert').textContent = p === 'entpacken'
            ? 'Sprachmodell wird vorbereitet …'
            : `Sprachmodell wird geladen … ${p} % (nur beim ersten Mal)`;
        });
      } catch (err) {
        sprachFehler = (err && err.name === 'NotAllowedError')
          ? 'Das Mikrofon ist nicht erlaubt.'
          : (err && err.message) || 'Spracherkennung geht nicht.';
      }
      const abgebrochen = !laedt;
      laedt = false;
      if (abgebrochen) { Sprache.ruhe(); return; }
    }

    R = {
      s,
      gen: Aufgaben.erzeuger(s),
      nr: 0,
      liste: [],
      richtig: 0,
      falsch: 0,
      eingabe: '',
      aktiv: true,
      zeit: 0,          // gemessene Zeit in ms (Aufgaben-Modus)
      vorlesen: 0,      // Vorlesezeit in ms, zählt nicht für die Sterne
      vorlesenSeit: null,
      laufSeit: null,
      start: performance.now(),
      dauer: istAufgaben(s) ? 0 : s.minuten * 60,
      punkte: istAufgaben(s) && s.anzahl <= 20, // Fortschritt als Punkte, sonst als Balken
      zuhoerer: null,
      tastatur: s.modus === 'schrift' || !!sprachFehler,
      hinweis: sprachFehler ? `${sprachFehler} Tippe die Antwort.` : '',
    };

    const sprache = s.modus === 'sprache';
    $('#tastatur').classList.toggle('versteckt', !R.tastatur);
    $('#tastatur').classList.toggle('mit-minus', Boolean(s.negativ));
    $('#minus-taste').classList.toggle('versteckt', !s.negativ);
    $('#minus-taste').classList.remove('an');
    $('#sprach-bereich').classList.toggle('versteckt', !sprache);
    $('#sprach-knoepfe').classList.toggle('versteckt', !sprache || R.tastatur);

    const fort = $('#fortschritt');
    fort.innerHTML = R.punkte
      ? Array.from({ length: s.anzahl }, () => '<span class="punkt"></span>').join('')
      : '<div class="balken"><div></div></div>';

    zeige('runde');
    wachHalten(true);
    if (!sprache) uhrLaeuft(true);
    naechste();
    R.tick = setInterval(tick, 200);
    tick();
  }

  function uhrLaeuft(an) {
    if (!R) return;
    const jetzt = performance.now();
    if (an && R.laufSeit === null) R.laufSeit = jetzt;
    if (!an && R.laufSeit !== null) { R.zeit += jetzt - R.laufSeit; R.laufSeit = null; }
  }
  function gemessen() { return R.zeit + (R.laufSeit !== null ? performance.now() - R.laufSeit : 0); }

  function tick() {
    if (!R || !R.aktiv) return;
    if (istAufgaben(R.s)) {
      $('#uhr').textContent = fmt(gemessen() / 1000);
    } else {
      const rest = R.dauer - (performance.now() - R.start) / 1000;
      $('#uhr').textContent = fmt(Math.ceil(rest));
      const balken = $('#fortschritt .balken');
      balken.firstElementChild.style.width = `${Math.max(0, rest / R.dauer) * 100}%`;
      balken.classList.toggle('knapp', rest <= 10);
      if (rest <= 0) rundeEnde();
    }
  }

  function naechste() {
    if (!R || !R.aktiv) return;
    if (istAufgaben(R.s) && R.nr >= R.s.anzahl) { rundeEnde(); return; }
    R.auf = R.gen();
    R.nr++;
    R.eingabe = '';
    aufgabeZeigen();
    if (istAufgaben(R.s)) {
      $$('#fortschritt .punkt').forEach((p, i) => p.classList.toggle('jetzt', i === R.nr - 1));
      const balken = $('#fortschritt .balken');
      if (balken) balken.firstElementChild.style.width = `${((R.nr - 1) / R.s.anzahl) * 100}%`;
      $('#zaehler').textContent = `Aufgabe ${R.nr} von ${R.s.anzahl}`;
    } else {
      $('#zaehler').textContent = `✅ ${R.richtig}   ❌ ${R.falsch}`;
    }
    if (R.s.modus === 'sprache') frageVorlesen();
  }

  function aufgabeEinpassen() {
    const el = $('#aufgabe');
    if (!el) return;
    el.style.fontSize = '';
    const verfuegbar = el.clientWidth;
    if (!verfuegbar) return;
    const aktuell = parseFloat(getComputedStyle(el).fontSize);
    if (el.scrollWidth > verfuegbar && aktuell > 20) {
      const neu = Math.max(20, Math.floor(aktuell * (verfuegbar / el.scrollWidth) * 0.96));
      el.style.fontSize = `${neu}px`;
    }
  }

  function eingabeZeigen() {
    const l = $('#luecke');
    if (l) l.textContent = R.eingabe.replace('-', '−');
    const m = $('#minus-taste');
    if (m) m.classList.toggle('an', R.eingabe.startsWith('-'));
    aufgabeEinpassen();
  }

  function aufgabeZeigen() {
    const luecke = `<span class="luecke" id="luecke">${R.eingabe.replace('-', '−')}</span>`;
    const m = $('#minus-taste');
    if (m) m.classList.toggle('an', R.eingabe.startsWith('-'));
    // Im Sprechmodus wird die Aufgabe nur vorgelesen, nicht angezeigt.
    if (R.s.modus === 'sprache') {
      $('#aufgabe').innerHTML = R.tastatur ? `👂 = ${luecke}` : '👂';
      aufgabeEinpassen();
      return;
    }
    const t = Aufgaben.teile(R.auf);
    const zahl = (n, klammer) => (n === null ? luecke : Aufgaben.zahlText(n, klammer));
    $('#aufgabe').innerHTML = `${zahl(t.a, false)} ${t.zeichen} ${zahl(t.b, true)} = ${zahl(t.c, false)}`;
    aufgabeEinpassen();
  }

  function vorzeichen() {
    if (!R || !R.aktiv || !R.tastatur || !R.s.negativ) return;
    R.eingabe = R.eingabe.startsWith('-') ? R.eingabe.slice(1) : `-${R.eingabe}`;
    eingabeZeigen();
  }

  function ziffer(z) {
    if (!R || !R.aktiv || !R.tastatur) return;
    const zielZiffern = String(Math.abs(R.auf.loesung));
    const neu = R.eingabe + z;
    R.eingabe = neu;
    eingabeZeigen();
    // Erst bewerten, wenn so viele Ziffern getippt sind, wie der Betrag der Lösung Stellen hat.
    if (neu.replace('-', '').length >= zielZiffern.length) {
      const wert = Number(neu) === 0 ? 0 : Number(neu);
      bewerte(wert === R.auf.loesung, wert);
    }
  }

  function zurueck() {
    if (!R || !R.aktiv || !R.tastatur || !R.eingabe) return;
    R.eingabe = R.eingabe.slice(0, -1);
    eingabeZeigen();
  }

  function bewerte(ok, gegeben) {
    if (!R || !R.aktiv) return;
    // gesprochen: zählt für den Sprech-Zuschlag der Zielzeit (nicht, wenn aufs Tippen ausgewichen wurde)
    R.liste.push({ auf: R.auf, gegeben, ok, gesprochen: R.s.modus === 'sprache' && !R.tastatur });
    if (ok) { R.richtig++; Ton.richtig(); } else { R.falsch++; Ton.falsch(); }
    blitz(ok);
    if (R.punkte) {
      const p = $$('#fortschritt .punkt')[R.nr - 1];
      if (p) p.classList.add(ok ? 'richtig' : 'falsch');
    }
    naechste();
  }

  let blitzTimer = null;
  function blitz(ok) {
    const b = $('#blitz');
    const k = $('#aufgabe-karte');
    b.className = 'blitz ' + (ok ? 'ok' : 'nok');
    k.classList.remove('ok', 'nok');
    k.classList.add(ok ? 'ok' : 'nok');
    clearTimeout(blitzTimer);
    requestAnimationFrame(() => { b.className = 'blitz'; });
    blitzTimer = setTimeout(() => k.classList.remove('ok', 'nok'), 250);
  }

  // --- Sprechmodus ---
  function mikroStatus(st) {
    const m = $('#mikro');
    m.classList.toggle('hoert', st === 'hoert');
    m.classList.toggle('spricht', st === 'spricht');
    m.textContent = st === 'spricht' ? '🔊' : '🎤';
  }

  function zuhoerenStoppen() {
    if (R && R.zuhoerer) { R.zuhoerer.stop(); R.zuhoerer = null; }
  }

  // Vorlesen zählt in keinem Modus für die Sterne (im Aufgaben-Modus steht zusätzlich die Uhr).
  // an = neues Vorlesen beginnt; ein noch offenes (z. B. bei „Nochmal") wird vorher abgeschlossen.
  function vorlesenZaehlen(runde, an) {
    const jetzt = performance.now();
    if (runde.vorlesenSeit !== null) runde.vorlesen += jetzt - runde.vorlesenSeit;
    runde.vorlesenSeit = an ? jetzt : null;
    return runde.vorlesenSeit;
  }

  async function frageVorlesen() {
    const auf = R.auf;
    const runde = R;
    const seit = vorlesenZaehlen(runde, true);
    // nur das eigene Vorlesen abschließen, nicht ein inzwischen neu begonnenes
    const vorbei = () => { if (runde.vorlesenSeit === seit) vorlesenZaehlen(runde, false); };
    zuhoerenStoppen();
    if (istAufgaben(R.s)) uhrLaeuft(false);
    mikroStatus('spricht');
    $('#gehoert').innerHTML = '&nbsp;';
    await new Promise((r) => setTimeout(r, 250)); // Ton ausklingen lassen
    if (!R || !R.aktiv || R.auf !== auf) { vorbei(); return; }
    await Sprache.vorlesen(Aufgaben.alsSatz(auf));
    vorbei();
    if (!R || !R.aktiv || R.auf !== auf) return;
    uhrLaeuft(true);
    if (R.tastatur) { mikroStatus('aus'); $('#gehoert').textContent = R.hinweis; return; } // Mikro ging nicht – vorlesen, aber tippen
    mikroStatus('hoert');
    R.zuhoerer = Sprache.zuhoeren({
      loesung: auf.loesung,
      onText: (t) => { $('#gehoert').textContent = t; },
      onStatus: (st, meldung) => {
        if (st === 'aus') {
          mikroStatus('aus');
          R.hinweis = `${meldung} Tippe die Antwort.`;
          $('#gehoert').textContent = R.hinweis;
          R.tastatur = true;
          $('#tastatur').classList.remove('versteckt');
          $('#sprach-knoepfe').classList.add('versteckt');
          aufgabeZeigen();
        }
      },
      onZahl: (zahl, ok) => {
        if (!R || R.auf !== auf) return;
        R.zuhoerer = null;
        if (istAufgaben(R.s)) uhrLaeuft(false);
        $('#gehoert').textContent = `${zahl}`;
        bewerte(ok, zahl);
      },
    });
  }

  $('#nochmal').addEventListener('click', () => { if (R && R.aktiv) frageVorlesen(); });
  $('#ueberspringen-sprache').addEventListener('click', () => {
    if (!R || !R.aktiv) return;
    zuhoerenStoppen();
    if (istAufgaben(R.s)) uhrLaeuft(false);
    bewerte(false, null);
  });

  // --- Tastatur ---
  $('#tastatur').addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    ev.preventDefault();
    if (b.id === 'ueberspringen') { if (R && R.aktiv) bewerte(false, null); return; }
    if (b.id === 'zurueck') { zurueck(); return; }
    if (b.id === 'minus-taste') { Ton.klick(); vorzeichen(); return; }
    ziffer(b.dataset.z);
  });
  document.addEventListener('keydown', (ev) => {
    if (!$('#runde').classList.contains('aktiv')) return;
    if (/^[0-9]$/.test(ev.key)) ziffer(ev.key);
    else if (ev.key === '-') { ev.preventDefault(); vorzeichen(); }
    else if (ev.key === 'Backspace') { ev.preventDefault(); zurueck(); }
  });
  window.addEventListener('resize', () => {
    if ($('#runde').classList.contains('aktiv')) aufgabeEinpassen();
  });

  $('#abbrechen').addEventListener('click', () => {
    if (laedt) { laedt = false; if (tdot) zeige('tdot-beitritt'); else { chipsAnzeigen(); zeige('start'); } return; }
    if (!R) return;
    if (!confirm(tdot ? 'Runde abbrechen?' : 'Runde abbrechen? Dann gibt es keine Sterne.')) return;
    rundeAufraeumen();
    if (tdot) { zeige('tdot-beitritt'); return; }
    chipsAnzeigen();
    zeige('start');
  });

  function rundeAufraeumen() {
    if (!R) return;
    R.aktiv = false;
    clearInterval(R.tick);
    zuhoerenStoppen();
    Sprache.stopVorlesen();
    Sprache.ruhe();
    uhrLaeuft(false);
    vorlesenZaehlen(R, false); // Runde endet mitten im Vorlesen
    wachHalten(false);
  }

  // --- Auswertung ---
  // Zeit-Modus: je 4 Fehler ein Punkt weniger (ein Viertel pro Fehler, nur ganze Punkte),
  // damit wildes Drücken nichts bringt, ein Vertipper aber nicht gleich kostet.
  const FEHLER_PRO_PUNKT = 4;
  function abzug(falsch) { return Math.floor(falsch / FEHLER_PRO_PUNKT); }
  function zeitPunkte() { return R.richtig - abzug(R.falsch); }

  const TEMPO_FAKTOR = { gemuetlich: 1.5, normal: 1, flott: 0.8 };

  // Zielzeit der Runde in Sekunden: Summe der Zielzeiten der beantworteten Aufgaben.
  function rundenZiel() {
    const f = istBgbb() ? 1 : (TEMPO_FAKTOR[e.tempo] || 1);
    return R.liste.reduce((sum, x) => sum + Aufgaben.zielzeit(x.auf, x.gesprochen), 0) * f;
  }

  // Zeit für die Sterne in Sekunden, ohne Vorlesen: Aufgaben-Modus = gemessene Zeit
  // (Uhr steht beim Vorlesen), Zeit-Modus = Rundendauer abzüglich Vorlesen.
  function sterneZeit(s) {
    return istAufgaben(s) ? R.zeit / 1000 : Math.max(0, R.dauer - R.vorlesen / 1000);
  }

  function sterneBerechnen(s, ziel) {
    return Aufgaben.sterne({
      gestellt: istAufgaben(s) ? s.anzahl : R.liste.length,
      falsch: R.falsch,
      zeit: sterneZeit(s),
      ziel,
    });
  }

  function zielText(s, ziel) {
    if (!ziel) return '';
    if (istAufgaben(s)) return `🎯 Für 5 ⭐: alles richtig in ${fmt(ziel)}`;
    const n = Math.max(1, Math.floor(sterneZeit(s) / (ziel / R.liste.length)));
    return `🎯 Für 5 ⭐: ${n} Aufgaben ohne Fehler`;
  }

  function ergebnisAnzeigen(st, s, zusatzHtml) {
    $('#erg-titel').textContent = st >= 4 ? 'Super gemacht! 🎉' : st >= 2 ? 'Gut gemacht! 👍' : st === 1 ? 'Geschafft! 💪' : 'Probier es nochmal! 💪';
    const sterneEl = $('#erg-sterne');
    sterneEl.innerHTML = Array.from({ length: 5 }, () => '<span>⭐</span>').join('');
    const spans = sterneEl.querySelectorAll('span');
    for (let i = 0; i < st; i++) {
      setTimeout(() => { spans[i].classList.add('an'); Ton.stern(i); }, 450 + i * 320);
    }
    const kachel = (zeichen, wert, text, art) => `<div class="erg-kachel ${art}"><b>${zeichen} ${wert}</b><small>${text}</small></div>`;
    $('#erg-text').innerHTML = '<div class="erg-kacheln">'
      + kachel('⏱️', istAufgaben(s) ? fmt(R.zeit / 1000) : laengeText(s), 'Zeit', 'zeit')
      + kachel('✅', R.richtig, 'richtig', 'richtig')
      + kachel('❌', R.falsch, 'falsch', 'falsch')
      + '</div>'
      + (istAufgaben(s) ? '' : punkteRechnung())
      + zusatzHtml;

    // Fehler: Aufgabe mit durchgestrichener Antwort und richtiger Lösung in der Lücke
    const fehler = R.liste.filter((x) => !x.ok);
    $('#erg-fehler').innerHTML = fehler.length
      ? '<h3>Das üben wir noch</h3><div class="fehler-liste">' + fehler.map((x) => {
        const t = Aufgaben.teile(x.auf);
        const g = x.gegeben === null ? '⏭️' : Aufgaben.zahlText(x.gegeben, false);
        const luecke = `<span class="falsch">${g}</span> <span class="loesung">${Aufgaben.zahlText(x.auf.loesung, false)}</span>`;
        const zahl = (n, klammer) => (n === null ? luecke : Aufgaben.zahlText(n, klammer));
        return `<div class="fehler-zeile">${zahl(t.a, false)} ${t.zeichen} ${zahl(t.b, true)} = ${zahl(t.c, false)}</div>`;
      }).join('') + '</div>'
      : '';
  }

  function rundeEnde() {
    if (!R || !R.aktiv) return;
    rundeAufraeumen();
    if (tdot) { tdotRundeEnde(); return; }
    const s = R.s;
    const ziel = rundenZiel();
    const st = sterneBerechnen(s, ziel);
    // Längere Runden geben mehr Sterne: 10 Aufgaben bzw. 1 Minute = ×1, 5 Minuten = ×2.
    const faktor = istAufgaben(s) ? s.anzahl / 10 : 1 + (s.minuten - 1) / 4;
    const gewinn = st > 0 ? Math.max(1, Math.round(st * faktor)) : 0;
    d.sterne += gewinn;
    Online.merkeSterne(d, gewinn, 'runde');

    // Rekord
    const key = rekordSchluessel(s);
    const alt = key && d.rekorde[key];
    const geraeteBest = bestenliste(s)[0];
    let neuerRekord = false;
    let rekWert;
    if (istAufgaben(s)) {
      rekWert = Math.round(R.zeit / 1000 + R.falsch * e.strafe);
      if (key && R.richtig >= s.anzahl / 2 && (!alt || rekWert < alt.wert)) neuerRekord = true;
    } else {
      rekWert = zeitPunkte();
      if (key && rekWert > 0 && (!alt || rekWert > alt.wert)) neuerRekord = true;
    }
    if (neuerRekord) {
      d.rekorde[key] = { wert: rekWert, datum: Date.now() };
      Online.merkeRekord(d, key, rekWert, d.rekorde[key].datum);
    }
    const geraeteRekord = neuerRekord && Speicher.benutzer.liste.length > 1 && (!geraeteBest
      || (istAufgaben(s) ? rekWert < geraeteBest.wert : rekWert > geraeteBest.wert));

    const eintrag = {
      t: Date.now(), modus: s.modus, art: s.art, anzahl: s.anzahl, minuten: s.minuten,
      ops: Aufgaben.opsTeil(s.ops), raum: s.raum, negativ: Boolean(s.negativ),
      einsetzen: s.einsetzen, richtig: R.richtig, falsch: R.falsch,
      zeit: Math.round((istAufgaben(s) ? R.zeit / 1000 : R.dauer)), sterne: gewinn,
    };
    d.verlauf.unshift(eintrag);
    d.verlauf = d.verlauf.slice(0, 300);
    Online.merkeRunde(d, {
      typ: 'rechnen', t: eintrag.t, modus: s.modus, art: s.art, laenge: istAufgaben(s) ? s.anzahl : s.minuten,
      ops: eintrag.ops, raum: eintrag.raum, negativ: eintrag.negativ,
      einsetzen: s.einsetzen, richtig: R.richtig, falsch: R.falsch, zeit: eintrag.zeit, sterne: gewinn,
    });
    Speicher.speichern();
    sterneAnzeigen();
    const gesendet = Online.senden(Speicher.benutzer.aktiv);

    const faktorText = String(Math.round(faktor * 100) / 100).replace('.', ',');
    const kontoHtml = `<div class="erg-konto"><span class="gewinn">+${gewinn} ⭐</span>`
      + (faktor !== 1 && st > 0 ? `<small>${st} ⭐ × ${faktorText}</small>` : '')
      + `<span class="stand">Konto: ${d.sterne} ⭐</span></div>`;
    ergebnisAnzeigen(st, s, kontoHtml);
    const rek = $('#erg-rekord');
    rek.textContent = geraeteRekord ? '👑 Neuer Geräte-Rekord!'
      : neuerRekord ? (alt ? '🏆 Neuer Rekord!' : '🏆 Erster Rekord!')
        : key ? rekordText(d.rekorde[key], s) : '';
    rek.classList.toggle('neu', neuerRekord);
    $('#erg-tempo').textContent = zielText(s, ziel);
    bestenlisteZeigen(s, gesendet);
    if (neuerRekord) setTimeout(() => Ton.jubel(), 450 + st * 320 + 200);
    zeige('ergebnis');
  }

  // So kommen die Punkte im Zeit-Modus zustande, z. B. „22 richtig − 1 für 6 Fehler = 21 Punkte“
  function punkteRechnung() {
    const a = abzug(R.falsch);
    const p = zeitPunkte();
    const punkte = `${String(p).replace('-', '−')} ${p === 1 ? 'Punkt' : 'Punkte'}`;
    const rechnung = a
      ? `${R.richtig} richtig − ${a} für ${R.falsch} Fehler = ${punkte}`
      : `${punkte}${R.falsch ? ` – ${R.falsch} Fehler kosten noch nichts` : ''}`;
    return `<div class="erg-punkte"><b>${rechnung}</b><small>Je ${FEHLER_PRO_PUNKT} Fehler gibt es 1 Punkt weniger.</small></div>`;
  }

  $('#nochmal-runde').addEventListener('click', () => {
    if (tdot) { tdotNochmal(); return; }
    rundeStarten();
  });
  $('#erg-menue').addEventListener('click', () => { chipsAnzeigen(); zeige('start'); });
  $('#erg-spiele').addEventListener('click', spieleOeffnen);

  // Bestenliste: 🏠 alle Spieler auf diesem Gerät, 👥 eigene Gruppe und 🌍 Welt (wenn online verbunden)
  let welche = null;
  function bestenlisteZeigen(s, gesendet = Promise.resolve()) {
    const box = $('#erg-bestenliste');
    box.innerHTML = '';
    const key = rekordSchluessel(s);
    const geraet = bestenliste(s);
    const hatWelt = !!(key && d.online && d.online.status === 'ok');
    // Reiter: 🏠 Gerät (ab 2 Spielern), 👥 eigene Gruppe/Klasse, 🌍 Welt
    const reiter = [];
    if (Speicher.benutzer.liste.length > 1 && geraet.length > 0) reiter.push(['geraet', '🏠 Hier']);
    if (hatWelt && d.online.gruppe) reiter.push(['gruppe', `👥 ${d.online.gruppe}`]);
    if (hatWelt) reiter.push(['welt', '🌍 Welt']);
    if (!reiter.length) return;
    // Standard: zuerst die eigene Gruppe, sonst Welt, sonst Gerät
    if (!reiter.some(([w]) => w === welche)) welche = ['gruppe', 'welt', 'geraet'].find((w) => reiter.some(([x]) => x === w));

    const h = document.createElement('h3');
    h.textContent = `Bestenliste · ${laengeText(s)}`;
    box.appendChild(h);
    if (reiter.length > 1) {
      const tabs = document.createElement('div');
      tabs.className = 'listen-tabs';
      reiter.forEach(([w, text]) => {
        const b = document.createElement('button');
        b.textContent = text;
        b.classList.toggle('an', welche === w);
        b.addEventListener('click', () => { Ton.klick(); welche = w; bestenlisteZeigen(s); });
        tabs.appendChild(b);
      });
      box.appendChild(tabs);
    }
    const ol = document.createElement('ol');
    box.appendChild(ol);
    const eintrag = (platz, u, name, wert, ich) => listenEintrag(ol, platz, u, name, rekordWert(wert, s), ich);

    if (welche === 'geraet') {
      geraet.slice(0, 5).forEach((x, i) => eintrag(i + 1, x.benutzer, x.benutzer.name, x.wert, x.benutzer.id === Speicher.benutzer.aktiv));
      return;
    }
    const info = document.createElement('p');
    info.className = 'listen-info';
    const zeichen = welche === 'gruppe' ? '👥' : '🌍';
    info.textContent = `${zeichen} wird geladen …`;
    box.appendChild(info);
    const daten = d;
    gesendet.then(() => Online.liste(daten, key, welche)).then((j) => {
      if (daten !== d || !box.contains(ol)) return; // inzwischen woanders
      if (!j) { info.textContent = `${zeichen} Gerade keine Verbindung zur Bestenliste.`; return; }
      const u = (x) => ({ bild: { art: 'emoji', wert: x.emoji } });
      j.top.slice(0, 5).forEach((x) => eintrag(x.platz, u(x), x.name, x.wert, x.ich));
      if (j.ich && j.ich.platz > 5) eintrag(j.ich.platz, u(j.ich), j.ich.name, j.ich.wert, true);
      info.textContent = j.gesamt ? `${j.gesamt} ${j.gesamt === 1 ? 'Kind' : 'Kinder'} in dieser Liste` : 'Noch niemand in dieser Liste – sei der Erste!';
    });
  }

  function listenEintrag(ol, platz, u, name, wertText, ich) {
    const li = document.createElement('li');
    if (ich) li.className = 'ich';
    const p = document.createElement('span');
    p.className = 'platz';
    p.textContent = ['🥇', '🥈', '🥉'][platz - 1] || `${platz}.`;
    const n = document.createElement('span');
    n.className = 'name';
    n.textContent = name;
    const w = document.createElement('span');
    w.textContent = wertText;
    li.append(p, avatar(u, 'klein'), n, w);
    ol.appendChild(li);
  }

  // ---------- Highscores: alle Kategorien vom Server ----------
  // Kategorie = Rekord-Schlüssel „modus|art|ops|raum|flags", z. B. „schrift|zehn|+-|20|EN"
  const REKORD_ART = { zehn: '10 Aufgaben', a20: '20 Aufgaben', m1: '1 Minute', m5: '5 Minuten' };
  function kategorieText(key) {
    const teile = String(key || '').split('|');
    const [modus, art] = teile;
    if (teile.length >= 5) {
      const [, , ops, raum, flags = ''] = teile;
      return `${modus === 'sprache' ? '🎤' : '⌨️'} ${REKORD_ART[art]}: ${Aufgaben.opsText(ops, Number(raum), flags.includes('N'))}${flags.includes('E') ? ', Einsetzen' : ''}`;
    }
    const alt = Aufgaben.ausUebungen(teile[2]);
    return `${modus === 'sprache' ? '🎤' : '⌨️'} ${REKORD_ART[art]}: ${Aufgaben.opsText(alt.ops, alt.raum, false)}${teile[3] ? ', Einsetzen' : ''}`;
  }
  const kategorieWert = (key, wert) => (['zehn', 'a20'].includes(key.split('|')[1]) ? fmt(wert) : `${wert} Punkte`);

  let hsBereich = 'welt';
  let hsLauf = 0;
  function highscoresZeigen() {
    const o = d.online;
    const reiter = [['welt', '🌍 Welt']];
    if (o.gruppe) reiter.unshift(['gruppe', `👥 ${o.gruppe}`]);
    if (!reiter.some(([w]) => w === hsBereich)) hsBereich = 'welt';
    const tabs = $('#hs-tabs');
    tabs.innerHTML = '';
    reiter.forEach(([w, text]) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.classList.toggle('an', hsBereich === w);
      b.addEventListener('click', () => { Ton.klick(); hsBereich = w; highscoresZeigen(); });
      tabs.appendChild(b);
    });
    tabs.classList.toggle('versteckt', reiter.length < 2);
    const box = $('#hs-listen');
    box.innerHTML = '';
    $('#hs-info').textContent = '⏳ wird geladen …';
    zeige('highscores');
    const lauf = ++hsLauf;
    const daten = d;
    Online.bestenlisten(daten, hsBereich).then((j) => {
      if (lauf !== hsLauf || daten !== d) return;
      if (!j) { $('#hs-info').textContent = 'Gerade keine Verbindung zur Bestenliste.'; return; }
      // Die Kategorie der eigenen Einstellung zuerst
      const meine = rekordSchluessel(d.settings);
      const listen = [...j.listen].sort((a, b) => (b.key === meine) - (a.key === meine));
      $('#hs-info').textContent = listen.length ? '' : 'Noch keine Rekorde – sei der Erste!';
      const u = (x) => ({ bild: { art: 'emoji', wert: x.emoji } });
      listen.forEach((l) => {
        const block = document.createElement('div');
        block.className = `bestenliste${l.key === meine ? ' meine' : ''}`;
        const h = document.createElement('h3');
        h.textContent = kategorieText(l.key);
        const ol = document.createElement('ol');
        block.append(h, ol);
        l.top.forEach((x) => listenEintrag(ol, x.platz, u(x), x.name, kategorieWert(l.key, x.wert), x.ich));
        if (l.ich && l.ich.platz > l.top.length) listenEintrag(ol, l.ich.platz, u(l.ich), l.ich.name, kategorieWert(l.key, l.ich.wert), true);
        const info = document.createElement('p');
        info.className = 'listen-info';
        info.textContent = `${l.gesamt} ${l.gesamt === 1 ? 'Kind' : 'Kinder'}${l.key === meine ? ' · deine Einstellung' : ''}`;
        block.appendChild(info);
        box.appendChild(block);
      });
    });
  }
  $('#zu-highscores').addEventListener('click', () => { Ton.klick(); highscoresZeigen(); });

  // ---------- Spiele ----------
  function spieleOeffnen() {
    sterneAnzeigen();
    const preis = istBgbb() ? 10 : e.preis;
    $('#spiele-info').textContent = `Eine Spielrunde kostet ${preis} ⭐ – du hast genau einen Versuch!`;
    $('#spiele-meldung').textContent = '';
    const liste = $('#spiele-liste');
    liste.innerHTML = '';
    Spiele.liste.forEach((def) => {
      const k = document.createElement('button');
      k.className = 'spiel-karte' + (d.sterne < preis ? ' zu-teuer' : '');
      k.innerHTML = `<div class="emoji">${def.emoji}</div><div class="name">${def.name}</div>`
        + `<div class="beschr">${def.beschr}</div>`
        + `<div class="preis">${preis} ⭐${def.zeitlimit ? ` · ⏱️ ${Math.round(def.zeitlimit / 60)} Min` : ''}</div>`;
      k.addEventListener('click', () => {
        if (d.sterne < preis) {
          Ton.falsch();
          $('#spiele-meldung').textContent = `Du brauchst noch ${preis - d.sterne} ⭐ – rechne eine Runde!`;
          return;
        }
        d.sterne -= preis;
        Online.merkeSterne(d, -preis, 'spiel');
        Online.merkeRunde(d, { typ: 'spiel', t: Date.now(), spiel: def.id });
        Speicher.speichern();
        Online.senden(Speicher.benutzer.aktiv);
        sterneAnzeigen();
        spielStarten(def);
      });
      liste.appendChild(k);
    });
    zeige('spiele');
  }

  let S = null;
  function spielStarten(def) {
    Ton.init();
    zeige('spiel');
    $('#spiel-vorbei').classList.add('versteckt');
    $('#spiel-name').textContent = `${def.emoji} ${def.name}`;
    const flaeche = $('#spiel-flaeche');
    flaeche.innerHTML = '';
    const runde = { def, instanz: null, timer: null, uhr: null, zeitUm: false, pause: false };
    S = runde;
    spielUhr(runde);
    wachHalten(true);
    const hilfe = {
      ton: Ton,
      stand: () => (d.spielstand[def.id] = d.spielstand[def.id] || {}),
      speichern: () => Speicher.speichern(),
      // Uhr anhalten, z. B. während ein Level gebaut wird oder der Sieg-Hinweis zu sehen ist
      pause: (an) => { runde.pause = !!an; },
      // Das Spiel meldet: Runde zu Ende (verloren oder Level geschafft).
      // Kurz warten, damit man den Absturz bzw. das gelöste Level noch sieht.
      vorbei: () => {
        if (S !== runde || runde.timer) return;
        runde.timer = setTimeout(() => { if (S === runde) spielVorbei(true); }, 1500);
      },
    };
    requestAnimationFrame(() => { if (S === runde) runde.instanz = def.start(flaeche, hilfe); });
  }

  // Zeitlimit: zählt nur, solange die App sichtbar ist und das Spiel nicht pausiert.
  // Endet die Runde vorher (verloren), bleibt die Uhr stehen.
  function spielUhr(runde) {
    const uhr = $('#spiel-uhr');
    uhr.textContent = '';
    uhr.classList.remove('knapp');
    const limit = runde.def.zeitlimit;
    if (!limit) return;
    let rest = limit;
    let zuletzt = performance.now();
    const zeigen = () => {
      uhr.textContent = `⏱️ ${fmt(Math.ceil(rest))}`;
      uhr.classList.toggle('knapp', rest <= 15);
    };
    zeigen();
    runde.uhr = setInterval(() => {
      const jetzt = performance.now();
      if (document.visibilityState === 'visible' && !runde.timer && !runde.pause) rest -= (jetzt - zuletzt) / 1000;
      zuletzt = jetzt;
      if (S !== runde) { clearInterval(runde.uhr); return; }
      if (rest <= 0) {
        rest = 0;
        zeigen();
        runde.zeitUm = true;
        spielVorbei(true);
        return;
      }
      zeigen();
    }, 250);
  }

  function spielVorbei(fertig) {
    if (!S) return;
    clearTimeout(S.timer);
    clearInterval(S.uhr);
    const zeitUm = S.zeitUm;
    let text = '';
    try {
      if (S.instanz && S.instanz.zusammenfassung) text = S.instanz.zusammenfassung();
      if (S.instanz) S.instanz.stop();
    } catch (err) { console.error(err); }
    S = null;
    wachHalten(false);
    if (fertig) {
      $('#spiel-vorbei-text').textContent = (zeitUm ? '⏰ Zeit um! ' : '') + (text || '');
      $('#spiel-vorbei').classList.remove('versteckt');
      Ton.jubel();
    } else {
      $('#spiel-flaeche').innerHTML = '';
      spieleOeffnen();
    }
  }

  $('#spiel-ende').addEventListener('click', () => {
    if (confirm('Spiel beenden? Die Runde ist dann verbraucht.')) spielVorbei(false);
  });
  $('#spiel-zurueck').addEventListener('click', () => {
    $('#spiel-vorbei').classList.add('versteckt');
    $('#spiel-flaeche').innerHTML = '';
    spieleOeffnen();
  });

  // ---------- Eltern / Einstellungen ----------
  function elternOeffnen() {
    const bgbb = istBgbb();
    $('#eltern-titel').textContent = bgbb ? 'Einstellungen' : 'Eltern';
    $('#eltern').classList.toggle('ohne-eltern', bgbb);
    sterneAnzeigen();
    $$('[data-eltern]').forEach((inp) => { inp.value = e[inp.dataset.eltern]; });
    $$('[data-zeige]').forEach((el) => { el.textContent = e[el.dataset.zeige]; });
    verlaufZeigen();
    onlineZeigen();
    $('#erkennung').value = e.erkennung;
    $('#tempo').value = e.tempo;
    stimmeInfo();
    zeige('eltern');
  }

  async function stimmeInfo() {
    const st = await Sprache.stimmenBereit();
    const alle = Sprache.alleStimmen();
    $('#stimme-info').textContent = st
      ? `Vorlese-Stimme: ${st.name} (${st.lang})`
      : Sprache.jonasMoeglich
        ? 'Vorlese-Stimme: Jonas (mitgeliefert) – der Browser hat keine deutsche Stimme.'
        : `Keine deutsche Stimme gefunden (${alle.length} Stimmen vorhanden: ${alle.slice(0, 4).map((v) => v.lang).join(', ') || 'keine'}).`
        + ' Android: Einstellungen → Sprachausgabe → Deutsch installieren.';
  }

  $('#erkennung').addEventListener('change', () => {
    e.erkennung = $('#erkennung').value;
    Speicher.speichern();
    Sprache.setzeMotor(e.erkennung);
  });

  $('#tempo').addEventListener('change', () => {
    e.tempo = $('#tempo').value;
    Speicher.speichern();
  });

  $('#test-stimme').addEventListener('click', () => Sprache.vorlesen('7 plus 3'));

  let mikroTest = null;
  $('#test-mikro').addEventListener('click', () => {
    const aus = $('#mikro-test');
    if (!Sprache.kannHoeren) { aus.textContent = '❌ Dieser Browser kann keine Sprache erkennen – bitte Chrome verwenden.'; return; }
    if (mikroTest) mikroTest.stop();
    aus.textContent = '🎤 Sag eine Zahl …';
    // Zeitlimit erst, wenn wirklich zugehört wird (Modell laden kann dauern)
    let ende = null;
    const zeitlimit = () => { clearTimeout(ende); ende = setTimeout(() => { if (mikroTest) { mikroTest.stop(); mikroTest = null; Sprache.ruhe(); aus.textContent += ' (Zeit um – nichts erkannt)'; } }, 12000); };
    mikroTest = Sprache.zuhoeren({
      loesung: -1,
      onStatus: (st, meldung) => {
        if (st === 'laedt') aus.textContent = meldung === 'entpacken' ? '⏳ Sprachmodell wird vorbereitet …' : `⏳ Sprachmodell wird geladen … ${meldung} %`;
        if (st === 'hoert') zeitlimit();
        if (st === 'hoert') aus.textContent = `🎤 Ich höre zu (${Sprache.motor() === 'vosk' ? 'Vosk' : 'Google'}) – sag eine Zahl …`;
        if (st === 'aus') { clearTimeout(ende); mikroTest = null; Sprache.ruhe(); aus.textContent = `❌ ${meldung}`; }
      },
      onText: (t) => { aus.textContent = `🎤 Gehört: „${t}"`; },
      onZahl: (z) => { clearTimeout(ende); mikroTest = null; Sprache.ruhe(); aus.textContent += ` → ✅ Zahl ${z} erkannt`; },
    });
  });

  $$('[data-eltern]').forEach((inp) => inp.addEventListener('change', () => {
    const v = Number(inp.value);
    if (Number.isFinite(v) && v >= Number(inp.min)) { e[inp.dataset.eltern] = v; Speicher.speichern(); }
    inp.value = e[inp.dataset.eltern];
  }));
  $$('[data-sterne]').forEach((b) => b.addEventListener('click', () => {
    const vorher = d.sterne;
    d.sterne = Math.max(0, d.sterne + Number(b.dataset.sterne));
    Online.merkeSterne(d, d.sterne - vorher, 'eltern');
    Speicher.speichern();
    sterneAnzeigen();
    Online.senden(Speicher.benutzer.aktiv);
  }));
  $('#alles-loeschen').addEventListener('click', () => {
    const u = Speicher.aktiverBenutzer();
    const konto = d.online ? ' Die Sterne im Online-Konto werden auf 0 gesetzt; Online-Rekorde bleiben.' : '';
    if (!confirm(`Wirklich alles von ${u ? u.name : 'diesem Spieler'} löschen? Sterne, Rekorde, Verlauf und Einstellungen gehen verloren.${konto}`)) return;
    Online.merkeSterne(d, -d.sterne, 'eltern');
    Speicher.zuruecksetzen();
    Online.senden(Speicher.benutzer.aktiv);
    benutzerStarten(Speicher.benutzer.aktiv);
  });

  function verlaufZeigen() {
    const v = d.verlauf;
    if (!v.length) { $('#verlauf').textContent = 'Noch keine Runden gespielt.'; return; }
    const zeilen = v.slice(0, 100).map((x) => {
      const dt = new Date(x.t);
      const datum = `${dt.getDate()}.${dt.getMonth() + 1}. ${dt.getHours()}:${String(dt.getMinutes()).padStart(2, '0')}`;
      let was;
      if (x.ops && x.raum) {
        was = Aufgaben.opsText(x.ops, x.raum, Boolean(x.negativ));
      } else {
        const alt = Aufgaben.ausUebungen(x.uebungen);
        was = Aufgaben.opsText(alt.ops, alt.raum, false);
      }
      const art = ART_NAME[x.art] || laengeText(x);
      return `<tr><td>${datum}</td><td>${x.modus === 'sprache' ? '🎤' : '⌨️'} ${art}</td>`
        + `<td>${was}${x.einsetzen ? ' (E)' : ''}</td>`
        + `<td>✅${x.richtig} ❌${x.falsch}</td><td>${x.art === 'zehn' || x.art === 'aufgaben' ? fmt(x.zeit) : ''}</td><td>+${x.sterne}⭐</td></tr>`;
    }).join('');
    $('#verlauf').innerHTML = `<table><tr><th>Wann</th><th>Art</th><th>Rechnungen</th><th>Ergebnis</th><th>Zeit</th><th>Sterne</th></tr>${zeilen}</table>`;
  }

  // ---------- Online-Bestenliste (Eltern-Bereich) ----------
  // Welche Anmeldung es gibt, sagt der Server: codes (Einmal-Code), piazzi (Konto mit Passwort), bgbb (Microsoft-Schulkonto)
  let onlineServer = '';   // eigene Server-Adresse, leer = dieselbe wie die App
  let onlineReiter = 'neu'; // piazzi: 'neu' oder 'anmelden'
  let onlineHinweis = '';  // Meldung, die beim nächsten Zeichnen erscheint (z. B. nach der Microsoft-Anmeldung)
  let onlineLauf = 0;
  // Bietet der Server (dieselbe Adresse wie die App) Konten an: 'piazzi' | 'bgbb' | null.
  // Dann wird nach „Neuer Spieler" gleich ein Konto angeboten. Gemerkt, damit es auch offline gilt.
  const KONTEN = 'rechenheld-konten';
  let konten = null;
  try { konten = localStorage.getItem(KONTEN); } catch (err) { konten = null; }
  let ssoAbmeldenUrl = null;
  const istBgbb = () => konten === 'bgbb' || !!(d && d.online && d.online.art === 'bgbb');
  const bgbbModusAnwenden = () => {
    const bgbb = konten === 'bgbb';
    document.body.classList.toggle('bgbb-modus', bgbb);
    const titel = bgbb ? 'Einstellungen' : 'Eltern';
    $('#eltern-knopf').title = titel;
    $('#eltern-knopf').setAttribute('aria-label', titel);
    $('#eltern-titel').textContent = titel;
  };
  let imAnmelden = false;  // die Online-Box steht gerade auf dem Anmelde-Bildschirm statt im Eltern-Bereich
  const onlineBox = () => $(imAnmelden ? '#anmeldung-box' : '#online-box');
  const verbunden = () => !!(d && d.online && d.online.status === 'ok');

  function onlineZeigen() {
    const box = onlineBox();
    box.innerHTML = '';
    const u = Speicher.aktiverBenutzer();
    const o = d.online;
    const neu = (tag, text, klasse) => {
      const el = document.createElement(tag);
      if (text) el.textContent = text;
      if (klasse) el.className = klasse;
      return el;
    };
    const feld = (titel, wert, platzhalter, typ = 'text', ziel = box) => {
      const l = neu('label', titel);
      const i = neu('input', null, 'text');
      i.type = typ;
      i.value = wert || '';
      i.placeholder = platzhalter || '';
      i.autocomplete = typ === 'password' ? 'current-password' : 'off';
      l.appendChild(i);
      ziel.appendChild(l);
      return i;
    };
    // Bildauswahl wie bei „Neuer Spieler" – nur Emojis, keine Fotos
    const bildWahl = (start) => {
      let gewaehlt = start;
      const g = neu('div', null, 'bilder');
      BILDER.forEach((b) => {
        const k = neu('button', b);
        k.classList.toggle('an', b === gewaehlt);
        k.addEventListener('click', () => {
          Ton.klick();
          gewaehlt = b;
          g.querySelectorAll('button').forEach((x) => x.classList.toggle('an', x === k));
        });
        g.appendChild(k);
      });
      box.appendChild(g);
      return () => gewaehlt;
    };
    const meldung = neu('p', '', 'hinweis online-meldung');
    if (onlineHinweis) { meldung.textContent = onlineHinweis; onlineHinweis = ''; }
    const knopfZeile = (ziel = box) => { const z = neu('div', null, 'zeile'); ziel.appendChild(z); return z; };
    const knopf = (zeile, text, klasse, fn) => {
      const k = neu('button', text, `knopf klein ${klasse || ''}`);
      k.addEventListener('click', async () => {
        k.disabled = true;
        meldung.textContent = '';
        try { await fn(); } catch (err) { meldung.textContent = `❌ ${err.message}`; }
        k.disabled = false;
      });
      zeile.appendChild(k);
      return k;
    };
    const eigenesBild = u.bild && u.bild.art === 'emoji' && BILDER.includes(u.bild.wert) ? u.bild.wert : BILDER[0];
    // Nach dem Verbinden: speichern, Rekorde/Sterne senden, neu zeichnen
    const fertig = async (art) => {
      d.online.art = art;
      Speicher.speichern();
      sterneAnzeigen();
      await Online.senden(Speicher.benutzer.aktiv);
      if (imAnmelden) { anmeldungFertig(); return; }
      onlineZeigen();
    };
    const serverWahl = () => {
      // Auf dem Anmelde-Bildschirm gilt immer der eigene Server – dort nur nochmal versuchen
      if (imAnmelden) { knopf(knopfZeile(), '🔄 Nochmal versuchen', 'grau', async () => onlineZeigen()); return; }
      const mehr = neu('details', null, 'online-mehr');
      mehr.appendChild(neu('summary', 'Server-Adresse'));
      box.appendChild(mehr);
      const server = feld('Adresse (leer = dieselbe wie die App)', onlineServer, 'https://rechnen.example.at', 'url', mehr);
      knopf(knopfZeile(mehr), 'Übernehmen', 'grau', async () => { onlineServer = server.value.trim(); onlineZeigen(); });
    };

    if (o) {
      const status = o.status === 'gesperrt' ? '⛔ Dieser Spieler wurde gesperrt.'
        : o.status === 'ungueltig' ? `⚠️ Die Anmeldung gilt nicht mehr. Bitte ${o.art && o.art !== 'codes' ? 'abmelden und neu anmelden' : 'trennen und einen neuen Code eingeben'}.`
          : `✅ Verbunden als ${o.emoji} ${o.name}${o.benutzername && o.benutzername !== o.name ? ` (${o.benutzername})` : ''}${o.gruppe ? ` · Gruppe ${o.gruppe}` : ''}`;
      box.appendChild(neu('p', status, 'online-status'));
      const n = Online.wartet(d);
      if (n) box.appendChild(neu('p', `📤 ${n} ${n === 1 ? 'Eintrag wartet' : 'Einträge warten'} auf Übertragung (passiert automatisch, sobald Internet da ist).`, 'hinweis'));
      if (o.art && o.art !== 'codes') box.appendChild(neu('p', 'Sterne und Rekorde werden mit allen Geräten abgeglichen, auf denen dieses Konto angemeldet ist.', 'hinweis'));

      if (o.status === 'ok') {
        const nameFest = o.art === 'bgbb' || istBgbb();
        if (nameFest) {
          box.appendChild(neu('p', `Dein Benutzername am Server (${o.name}) kann nicht geändert werden.`, 'hinweis'));
          const bild = bildWahl(o.emoji);
          knopf(knopfZeile(), 'Bild speichern', '', async () => {
            await Online.aendern(d, undefined, bild());
            Speicher.benutzerAendern(
              u.id,
              undefined,
              u.bild && u.bild.art === 'foto' ? undefined : { art: 'emoji', wert: d.online.emoji },
            );
            Speicher.speichern();
            werAnzeigen();
            onlineZeigen();
          });
        } else {
          const name = feld('Spitzname', o.name);
          name.maxLength = 16;
          const bild = bildWahl(o.emoji);
          knopf(knopfZeile(), 'Spitzname/Bild speichern', '', async () => {
            await Online.aendern(d, name.value.trim(), bild());
            Speicher.benutzerAendern(
              u.id,
              d.online.name,
              u.bild && u.bild.art === 'foto' ? undefined : { art: 'emoji', wert: d.online.emoji },
            );
            Speicher.speichern();
            werAnzeigen();
            onlineZeigen();
          });
        }
        if (o.art === 'piazzi') {
          const pw = neu('details', null, 'online-mehr');
          pw.appendChild(neu('summary', 'Passwort ändern'));
          box.appendChild(pw);
          const alt = feld('Bisheriges Passwort', '', '', 'password', pw);
          const neuPw = feld('Neues Passwort (mind. 6 Zeichen)', '', '', 'password', pw);
          neuPw.autocomplete = 'new-password';
          knopf(knopfZeile(pw), 'Passwort ändern', '', async () => {
            await Online.passwortAendern(d, alt.value, neuPw.value);
            alt.value = '';
            neuPw.value = '';
            meldung.textContent = '✅ Passwort geändert';
          });
        }
      }
      const z = knopfZeile();
      if (o.status === 'ok') {
        knopf(z, '📤 Jetzt senden', 'blau', async () => {
          await Online.senden(Speicher.benutzer.aktiv);
          sterneAnzeigen();
          onlineZeigen();
        });
      }
      const konto = o.art && o.art !== 'codes';
      knopf(z, konto ? 'Auf diesem Gerät abmelden' : 'Trennen', 'grau', async () => {
        const frage = konto
          ? 'Auf diesem Gerät abmelden? Sterne und Rekorde bleiben im Konto – anmelden geht jederzeit wieder.'
          : 'Online-Verbindung trennen? Zum Wiederverbinden braucht es einen neuen Code.';
        if (!confirm(frage)) return;
        const warBgbb = o.art === 'bgbb';
        const server = o.server || '';
        if (konto && Online.wartet(d)) await Online.senden(Speicher.benutzer.aktiv);
        await Online.abmelden(d);
        Speicher.speichern();
        if (warBgbb) {
          let abmelden = ssoAbmeldenUrl;
          try { abmelden = (await Online.info(server)).ssoAbmelden || abmelden; } catch (err) { /* dann gemerkte Adresse */ }
          if (abmelden) {
            location.href = `${abmelden}?rd=${encodeURIComponent(location.origin + location.pathname)}`;
            return;
          }
        }
        onlineZeigen();
      });
      box.appendChild(meldung);
      return;
    }

    // Nicht verbunden: erst fragen, welche Anmeldung der Server anbietet
    box.appendChild(neu('p', '⏳ Verbinde mit dem Server …', 'hinweis'));
    const lauf = ++onlineLauf;
    Online.info(onlineServer).then((info) => formular(info, null), (err) => formular(null, err));

    function formular(info, err) {
      if (lauf !== onlineLauf || d.online || onlineBox() !== box) return;
      box.innerHTML = '';
      if (!info) {
        box.appendChild(neu('p', `❌ ${err.message}`, 'hinweis'));
        serverWahl();
        box.appendChild(meldung);
        return;
      }
      if (info.ssoAbmelden) ssoAbmeldenUrl = info.ssoAbmelden;

      if (info.anmeldung === 'piazzi') {
        box.appendChild(neu('p', `Mit einem Konto spielt ${u.name} bei der Bestenliste mit. Sterne und Rekorde gibt es dann auf jedem Gerät, auf dem das Konto angemeldet ist. Online sichtbar sind nur Benutzername und Bild – nie ein Foto.`, 'hinweis'));
        const reiter = knopfZeile();
        [['neu', '✨ Neues Konto'], ['anmelden', '🔑 Anmelden']].forEach(([wert, text]) => {
          const k = neu('button', text, `knopf klein ${onlineReiter === wert ? 'blau' : 'grau'}`);
          k.addEventListener('click', () => { onlineReiter = wert; onlineZeigen(); });
          reiter.appendChild(k);
        });
        if (onlineReiter === 'neu') {
          const email = feld('E-Mail-Adresse', '', `name@${info.domain}`, 'email');
          box.appendChild(neu('p', 'Die Adresse muss vom Admin freigegeben sein. Mehrere Kinder dürfen dieselbe Adresse verwenden.', 'hinweis'));
          const benutzer = feld('Benutzername (zum Anmelden, auch in der Bestenliste)', u.name.replace(/\s+/g, ''));
          benutzer.maxLength = 16;
          box.appendChild(neu('p', 'Bild für die Bestenliste:', 'hinweis'));
          const bild = bildWahl(eigenesBild);
          const pw1 = feld('Passwort (mind. 6 Zeichen)', '', '', 'password');
          const pw2 = feld('Passwort wiederholen', '', '', 'password');
          pw1.autocomplete = 'new-password';
          pw2.autocomplete = 'new-password';
          knopf(knopfZeile(), '🌍 Konto anlegen', 'gruen', async () => {
            if (!email.value.trim()) throw new Error('Bitte die E-Mail-Adresse eingeben.');
            if (pw1.value !== pw2.value) throw new Error('Die Passwörter sind verschieden.');
            const v = await Online.kontoAnlegen(onlineServer, email.value, benutzer.value.trim(), pw1.value, bild());
            Online.verbinden(d, v);
            await fertig('piazzi');
          });
        } else {
          const benutzer = feld('Benutzername', '');
          benutzer.autocomplete = 'username';
          const pw = feld('Passwort', '', '', 'password');
          knopf(knopfZeile(), '🔑 Anmelden', 'gruen', async () => {
            if (!benutzer.value.trim() || !pw.value) throw new Error('Bitte Benutzername und Passwort eingeben.');
            if (d.sterne > 0 && !confirm(`Die ${d.sterne} ⭐ von ${u.name} auf diesem Gerät werden durch den Sterne-Stand des Kontos ersetzt. Weiter?`)) return;
            const { verbindung, j } = await Online.anmelden(onlineServer, benutzer.value.trim(), pw.value);
            Online.verbinden(d, verbindung, j);
            Speicher.benutzerAendern(
              u.id,
              verbindung.name || verbindung.benutzername || u.name,
              u.bild && u.bild.art === 'foto' ? undefined : (verbindung.emoji ? { art: 'emoji', wert: verbindung.emoji } : undefined),
            );
            await fertig('piazzi');
          });
        }
      } else if (info.anmeldung === 'bgbb') {
        box.appendChild(neu('p', `Mit dem Schulkonto (@${info.domain}) spielt ${u.name} bei der Bestenliste der Klasse und der Schule mit. Sterne und Rekorde gibt es dann auf jedem Gerät, auf dem das Konto angemeldet ist. Online sichtbar sind nur dein Schul-Benutzername und Bild – nie ein Foto.`, 'hinweis'));
        box.appendChild(neu('p', 'Ist das Konto schon auf einem anderen Gerät benutzt worden, ersetzt sein Sterne-Stand die Sterne auf diesem Gerät.', 'hinweis'));
        knopf(knopfZeile(), '🔑 Mit Microsoft anmelden', 'blau', async () => {
          // Nach der Rückkehr von Microsoft weiß die App so, zu welchem Spieler die Anmeldung gehört
          try { sessionStorage.setItem('rh-sso', JSON.stringify({ spieler: Speicher.benutzer.aktiv, server: onlineServer, anmeldung: imAnmelden })); } catch (e) { /* dann ohne */ }
          Online.ssoStarten(onlineServer);
        });
      } else {
        box.appendChild(neu('p', `Mit einem Code nimmt ${u.name} an der Bestenliste der Klasse/Gruppe und der Welt teil. Online sichtbar sind nur Spitzname und Bild – nie ein Foto. Jeder Code gilt nur einmal.`, 'hinweis'));
        const code = feld('Code', '', 'RH-XXXX-XXXX');
        code.autocapitalize = 'characters';
        const name = feld('Spitzname', u.name);
        name.maxLength = 16;
        box.appendChild(neu('p', 'Bild für die Bestenliste:', 'hinweis'));
        const bild = bildWahl(eigenesBild);
        knopf(knopfZeile(), '🌍 Verbinden', 'gruen', async () => {
          if (!code.value.trim()) throw new Error('Bitte den Code eingeben.');
          Online.verbinden(d, await Online.einloesen(onlineServer, code.value, name.value.trim(), bild()));
          await fertig('codes');
        });
      }
      if (!imAnmelden && !istBgbb()) serverWahl();
      box.appendChild(meldung);
    }
  }

  // Rückkehr von der Microsoft-Anmeldung: /#sso=<Übergabe> bzw. /#sso-fehler=<Text>
  async function ssoRueckkehr() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (!h.has('sso') && !h.has('sso-fehler')) return;
    history.replaceState(null, '', location.pathname + location.search);
    let m = null;
    try { m = JSON.parse(sessionStorage.getItem('rh-sso')); sessionStorage.removeItem('rh-sso'); } catch (e) { m = null; }
    if (!m || !Speicher.benutzer.liste.some((x) => x.id === m.spieler)) {
      alert('Bitte zuerst einen Spieler wählen und dann in den Einstellungen nochmal mit Microsoft anmelden.');
      return;
    }
    onlineServer = m.server || '';
    benutzerStarten(m.spieler);
    if (h.has('sso-fehler')) {
      onlineHinweis = `❌ ${h.get('sso-fehler')}`;
    } else if (!d.online) {
      try {
        const { verbindung, j } = await Online.ssoEinloesen(onlineServer, h.get('sso'));
        Online.verbinden(d, verbindung, j.neu ? null : j);
        d.online.art = 'bgbb';
        Speicher.speichern();
        const u = Speicher.aktiverBenutzer();
        if (j.neu && u) {
          const gEmoji = u.bild && u.bild.art === 'emoji' && BILDER.includes(u.bild.wert) ? u.bild.wert : undefined;
          if (gEmoji) {
            try { await Online.profilAendern(u.id, undefined, gEmoji); } catch (err) { /* dann bleibt Server-Standard */ }
          }
        } else if (!j.neu && u) {
          Speicher.benutzerAendern(
            u.id,
            verbindung.name || verbindung.benutzername || u.name,
            u.bild && u.bild.art === 'foto' ? undefined : (verbindung.emoji ? { art: 'emoji', wert: verbindung.emoji } : undefined),
          );
          werAnzeigen();
        }
        sterneAnzeigen();
        await Online.senden(Speicher.benutzer.aktiv);
        onlineHinweis = '✅ Angemeldet';
      } catch (err) {
        onlineHinweis = `❌ ${err.message}`;
      }
    }
    // Von der Anmelde-Seite gestartet: bei Erfolg weiter zum Spielen, sonst dorthin zurück
    if (m.anmeldung) { if (!verbunden()) anmeldungZeigen(); return; }
    elternOeffnen();
  }

  // ---------- Anmelde-Bildschirm (Server mit Konten) ----------
  // Kommt gleich nach „Neuer Spieler" und über ➕ Konto neben dem Namen; ohne Konto spielen geht trotzdem.
  let kontoWahl = null; // Piazzi: bestehendes Konto aus „Wer rechnet?", das zum ersten Mal auf dieses Gerät kommt
  function anmeldungZeigen() {
    kontoWahl = null;
    $('#anmeldung-spaeter').classList.remove('versteckt');
    zeige('anmeldung');
    onlineZeigen();
  }
  function anmeldungFertig() {
    if (kontoWahl) { kontoWahl = null; benutzerZeigen(); return; }
    benutzerStarten(Speicher.benutzer.aktiv);
  }
  $('#anmeldung-zurueck').addEventListener('click', anmeldungFertig);
  $('#anmeldung-spaeter').addEventListener('click', anmeldungFertig);

  // Nur beim ersten Mal auf dem Gerät: Passwort, dann wird daraus ein Spieler hier, der verbunden bleibt
  function kontoWaehlen(k) {
    kontoWahl = k;
    onlineLauf++; // eine noch laufende Online-Box nicht mehr hierher zeichnen
    $('#anmeldung-spaeter').classList.add('versteckt');
    zeige('anmeldung');
    const box = $('#anmeldung-box');
    box.innerHTML = '';
    const hinweis = document.createElement('p');
    hinweis.className = 'online-status';
    const anzeige = k.name && k.name !== k.benutzername ? `${k.name} (${k.benutzername})` : k.benutzername;
    hinweis.textContent = `${k.emoji} ${anzeige}`;
    const erklaerung = document.createElement('p');
    erklaerung.className = 'hinweis';
    erklaerung.textContent = 'Zum ersten Mal auf diesem Gerät – bitte das Passwort eingeben. Danach geht es hier ohne Passwort.';
    const l = document.createElement('label');
    l.textContent = 'Passwort';
    const pw = document.createElement('input');
    pw.type = 'password';
    pw.className = 'text';
    pw.autocomplete = 'current-password';
    l.appendChild(pw);
    const meldung = document.createElement('p');
    meldung.className = 'hinweis online-meldung';
    const zeile = document.createElement('div');
    zeile.className = 'zeile';
    const los = document.createElement('button');
    los.className = 'knopf klein gruen';
    los.textContent = '🔑 Anmelden';
    zeile.appendChild(los);
    box.append(hinweis, erklaerung, l, zeile, meldung);
    const anmelden = async () => {
      if (!pw.value) { meldung.textContent = '❌ Bitte das Passwort eingeben.'; return; }
      los.disabled = true;
      meldung.textContent = '';
      try {
        const { verbindung, j } = await Online.anmelden('', k.benutzername, pw.value);
        if (kontoWahl !== k) return;
        const u = Speicher.benutzerAnlegen(verbindung.name || verbindung.benutzername || k.benutzername, { art: 'emoji', wert: verbindung.emoji || k.emoji });
        d = Speicher.waehlen(u.id);
        Online.verbinden(d, verbindung, j);
        d.online.art = 'piazzi';
        Speicher.speichern();
        kontoWahl = null;
        Ton.klick();
        benutzerStarten(u.id);
      } catch (err) {
        meldung.textContent = `❌ ${err.message}`;
      }
      los.disabled = false;
    };
    los.addEventListener('click', anmelden);
    pw.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') anmelden(); });
    pw.focus();
  }

  // Neben dem Namen: 🌍 am Bild, wenn verbunden; sonst (wenn der Server Konten anbietet) ein Knopf zum Anlegen
  function kontoTagZeigen() {
    const o = d && d.online;
    const wer = $('#wer');
    let abz = wer.querySelector('.konto-abzeichen');
    if (o && !abz) {
      abz = document.createElement('span');
      abz.className = 'konto-abzeichen';
      wer.insertBefore(abz, wer.firstChild.nextSibling); // der Name bleibt das letzte span (Kürzen mit …)
    }
    if (abz && !o) abz.remove();
    if (o) abz.textContent = o.status === 'ok' ? '🌍' : '⚠️';
    wer.title = o ? `Spieler wechseln – Online-Konto ${o.benutzername || o.name}` : 'Spieler wechseln';
    $('#konto-anlegen').classList.toggle('versteckt', !!o || !konten);
    $('#zu-highscores').classList.toggle('versteckt', !(o && o.status === 'ok'));
  }
  $('#konto-anlegen').addEventListener('click', () => { Ton.klick(); anmeldungZeigen(); });

  // Fragt den eigenen Server, ob er Konten anbietet
  function kontenPruefen() {
    Online.info('').then((info) => {
      ssoAbmeldenUrl = info.ssoAbmelden || null;
      const neu = info.anmeldung === 'codes' ? null : info.anmeldung;
      if (neu === konten) return;
      konten = neu;
      bgbbModusAnwenden();
      try { if (konten) localStorage.setItem(KONTEN, konten); else localStorage.removeItem(KONTEN); } catch (err) { /* egal */ }
      if (d) kontoTagZeigen();
      // Piazzi: bestehende Konten in „Wer rechnet?" zeigen
      const aktiv = $('.screen.aktiv').id;
      if (!tdotCode && (aktiv === 'benutzer' || (aktiv === 'neu' && !Speicher.benutzer.liste.length))) benutzerZeigen();
    }, () => { /* kein eigener Server oder offline: beim Gemerkten bleiben */ });
  }

  // ---------- Spieler ----------
  const BILDER = ['🚗', '✈️', '🐴', '🦄', '🚀', '🚒', '🚜', '🐶', '🐱', '🦁', '🐼', '🦊', '🐸', '🦖', '🐬', '🦋', '⚽', '🌈',
    '🐰', '🐻', '🐨', '🐯', '🐮', '🐷', '🐵', '🐧', '🐢', '🐙', '🦈', '🐳', '🦒', '🐘', '🦓', '🦔', '🐝', '🐞', '🦜', '🦉', '🐲', '🦕', '🌻', '🍓', '🍕', '🍦', '🎈', '🌙', '🏀', '🎸', '🚂', '🚁', '⛵', '👑', '🧸', '🎨', '🤖', '👻'];

  function avatar(u, klasse = '') {
    const el = document.createElement('span');
    el.className = `avatar ${klasse}`;
    if (u.bild && u.bild.art === 'foto') {
      const img = document.createElement('img');
      img.src = u.bild.wert;
      img.alt = '';
      el.appendChild(img);
    } else {
      el.textContent = (u.bild && u.bild.wert) || '🙂';
    }
    return el;
  }

  let bearbeitungsModus = false;
  let bearbeiteId = null;
  function benutzerZeigen() {
    bearbeiteId = null;
    const liste = Speicher.benutzerLaden();
    if (!liste.length) bearbeitungsModus = false;
    if (!liste.length && konten !== 'piazzi') { neuOeffnen(); return; }
    const box = $('#benutzer-liste');
    box.innerHTML = '';
    box.classList.toggle('bearbeiten', bearbeitungsModus);
    $('#benutzer-frage').textContent = bearbeitungsModus ? 'Wen möchtest du bearbeiten?' : 'Wer rechnet?';
    liste.forEach((u) => {
      const k = document.createElement('button');
      k.className = 'benutzer-karte';
      k.appendChild(avatar(u));
      const n = document.createElement('span');
      n.className = 'name';
      n.textContent = u.name;
      k.appendChild(n);
      const o = (Speicher.datenVon(u.id) || {}).online;
      if (o) {
        const kn = document.createElement('span');
        kn.className = 'konto-name';
        kn.textContent = `🌍 ${o.benutzername || o.name}`;
        k.appendChild(kn);
      }
      if (bearbeitungsModus) {
        const z = document.createElement('span');
        z.className = 'bearbeiten-zeichen';
        z.textContent = '✏️';
        k.appendChild(z);
      }
      k.addEventListener('click', () => {
        Ton.klick();
        if (!bearbeitungsModus) { benutzerStarten(u.id); return; }
        bearbeitenOeffnen(u.id);
      });
      box.appendChild(k);
    });
    $('#benutzer-bearbeiten').textContent = bearbeitungsModus ? '✔️ Fertig' : '✏️ Spieler bearbeiten';
    $('#benutzer-bearbeiten').classList.toggle('versteckt', !liste.length);
    zeige('benutzer');
    if (konten === 'piazzi' && !bearbeitungsModus) kontenAnzeigen(box, liste);
  }

  // Piazzi: Konten, die noch nicht auf diesem Gerät sind, als eigene Karten dazu
  let kontenLauf = 0;
  function kontenAnzeigen(box, liste) {
    const lauf = ++kontenLauf;
    const hier = new Set(liste.map((u) => ((Speicher.datenVon(u.id) || {}).online || {}).benutzername)
      .filter(Boolean).map((n) => n.toLowerCase()));
    const aktuell = () => lauf === kontenLauf && $('.screen.aktiv').id === 'benutzer';
    Online.konten('').then((alle) => {
      if (!aktuell()) return;
      const fremd = alle.filter((k) => !hier.has(k.benutzername.toLowerCase()));
      if (!liste.length && !fremd.length) { neuOeffnen(); return; }
      fremd.forEach((k) => {
        const karte = document.createElement('button');
        karte.className = 'benutzer-karte';
        karte.appendChild(avatar({ bild: { art: 'emoji', wert: k.emoji } }));
        const n = document.createElement('span');
        n.className = 'name';
        n.textContent = k.name || k.benutzername;
        karte.appendChild(n);
        const kn = document.createElement('span');
        kn.className = 'konto-name';
        kn.textContent = k.name && k.name !== k.benutzername ? `🔑 ${k.benutzername}` : '🔑 Konto';
        karte.appendChild(kn);
        karte.addEventListener('click', () => { Ton.klick(); kontoWaehlen(k); });
        box.appendChild(karte);
      });
    }, () => { if (aktuell() && !liste.length) neuOeffnen(); });
  }

  function werAnzeigen() {
    if (!d) return;
    const u = Speicher.aktiverBenutzer();
    if (!u) return;
    const wer = $('#wer');
    wer.innerHTML = '';
    wer.appendChild(avatar(u, 'klein'));
    const n = document.createElement('span');
    n.textContent = u.name;
    wer.appendChild(n);
    kontoTagZeigen();
  }

  function benutzerStarten(id) {
    d = Speicher.waehlen(id);
    e = d.eltern;
    Sprache.setzeMotor(e.erkennung);
    werAnzeigen();
    chipsAnzeigen();
    sterneAnzeigen();
    tonAnzeigen();
    // Liegengebliebenes nachschicken und Gruppe/Sperre auffrischen
    Online.senden(id);
    zeige('start');
  }
  window.addEventListener('online', () => { if (d) Online.senden(Speicher.benutzer.aktiv); });
  // Sterne/Rekorde/Profil können von einem anderen Gerät oder dem Admin kommen
  Online.beiAenderung = (id) => { if (d && id === Speicher.benutzer.aktiv) { sterneAnzeigen(); werAnzeigen(); } };

  function tonAnzeigen() {
    Ton.an = d.settings.ton !== false;
    const k = $('#ton-knopf');
    k.textContent = Ton.an ? '🔊' : '🔇';
    k.title = Ton.an ? 'Ton aus' : 'Ton an';
    k.setAttribute('aria-label', k.title);
  }
  $('#ton-knopf').addEventListener('click', () => {
    d.settings.ton = !Ton.an;
    Speicher.speichern();
    tonAnzeigen();
    Ton.klick();
  });

  $('#wer').addEventListener('click', () => { bearbeitungsModus = false; benutzerZeigen(); });
  $('#benutzer-neu').addEventListener('click', () => { bearbeitungsModus = false; neuOeffnen(); });
  $('#benutzer-bearbeiten').addEventListener('click', () => {
    Ton.klick();
    if (!bearbeitungsModus && Speicher.benutzer.liste.length === 1) {
      bearbeitenOeffnen(Speicher.benutzer.liste[0].id);
      return;
    }
    bearbeitungsModus = !bearbeitungsModus;
    benutzerZeigen();
  });

  // Neuer Spieler / Spieler bearbeiten: Name + Foto oder fertiges Bild
  let neuBild = null;
  function neuVorschau() {
    const v = $('#neu-vorschau');
    v.innerHTML = '';
    v.appendChild(avatar({ bild: neuBild }, 'riesig'));
    $$('#neu-bilder button').forEach((b) => b.classList.toggle('an', !!neuBild && neuBild.art === 'emoji' && b.textContent === neuBild.wert));
    const fotoHinweis = $('#neu-foto-hinweis');
    const o = bearbeiteId ? (Speicher.datenVon(bearbeiteId) || {}).online : null;
    if (o && o.status === 'ok' && neuBild && neuBild.art === 'foto') {
      fotoHinweis.textContent = `Online in der Bestenliste ist nur dein Bild-Emoji (${o.emoji}) sichtbar – nie ein Foto.`;
      fotoHinweis.classList.remove('versteckt');
    } else {
      fotoHinweis.textContent = '';
      fotoHinweis.classList.add('versteckt');
    }
  }
  function neuOeffnen() {
    bearbeiteId = null;
    neuBild = { art: 'emoji', wert: BILDER[Math.floor(Math.random() * BILDER.length)] };
    $('#neu-titel').textContent = 'Neuer Spieler';
    $('#neu-name').value = '';
    $('#neu-fehler').textContent = '';
    $('#neu-hinweis').textContent = 'Deine bisherigen Sterne und Rekorde gehören dann diesem Spieler.';
    $('#neu-hinweis').classList.toggle('versteckt', !Speicher.hatAlteDaten());
    $('#neu-zurueck').classList.toggle('unsichtbar', !Speicher.benutzer.liste.length && konten !== 'piazzi');
    $('#neu-fertig').textContent = 'Fertig ✅';
    $('#neu-fertig').disabled = false;
    $('#neu-loeschen').classList.add('versteckt');
    neuVorschau();
    zeige('neu');
  }
  function bearbeitenOeffnen(id) {
    const u = Speicher.benutzer.liste.find((x) => x.id === id);
    if (!u) { benutzerZeigen(); return; }
    bearbeiteId = u.id;
    neuBild = u.bild ? { ...u.bild } : { art: 'emoji', wert: BILDER[0] };
    $('#neu-titel').textContent = 'Spieler bearbeiten';
    $('#neu-name').value = u.name;
    $('#neu-fehler').textContent = '';
    const o = (Speicher.datenVon(u.id) || {}).online;
    if (o && o.status === 'ok' && o.art === 'bgbb') {
      $('#neu-hinweis').textContent = `Dein Benutzername am Server (${o.name}) kann nicht geändert werden – der Name hier gilt nur auf diesem Gerät.`;
      $('#neu-hinweis').classList.remove('versteckt');
    } else {
      $('#neu-hinweis').classList.add('versteckt');
    }
    $('#neu-zurueck').classList.remove('unsichtbar');
    $('#neu-fertig').textContent = 'Speichern ✅';
    $('#neu-fertig').disabled = false;
    $('#neu-loeschen').classList.remove('versteckt');
    $('#neu-loeschen').disabled = false;
    neuVorschau();
    zeige('neu');
  }
  BILDER.forEach((b) => {
    const k = document.createElement('button');
    k.textContent = b;
    k.addEventListener('click', () => { Ton.klick(); neuBild = { art: 'emoji', wert: b }; neuVorschau(); });
    $('#neu-bilder').appendChild(k);
  });

  // Foto quadratisch zuschneiden und klein rechnen, damit es in den Speicher passt.
  $('#neu-foto').addEventListener('change', (ev) => {
    const datei = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!datei) return;
    const url = URL.createObjectURL(datei);
    const img = new Image();
    img.onload = () => {
      const g = 240;
      const seite = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas');
      c.width = g; c.height = g;
      c.getContext('2d').drawImage(img, (img.naturalWidth - seite) / 2, (img.naturalHeight - seite) / 2, seite, seite, 0, 0, g, g);
      URL.revokeObjectURL(url);
      neuBild = { art: 'foto', wert: c.toDataURL('image/jpeg', 0.8) };
      neuVorschau();
    };
    img.onerror = () => { URL.revokeObjectURL(url); alert('Das Foto konnte nicht geladen werden.'); };
    img.src = url;
  });

  $('#neu-zurueck').addEventListener('click', benutzerZeigen);
  $('#neu-name').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') $('#neu-fertig').click(); });
  $('#neu-fertig').addEventListener('click', async () => {
    const name = $('#neu-name').value.replace(/\s+/g, ' ').trim();
    if (!name) {
      Ton.falsch();
      $('#neu-fehler').textContent = 'Bitte einen Namen eingeben.';
      $('#neu-name').focus();
      return;
    }
    if (!bearbeiteId) {
      $('#neu-fehler').textContent = '';
      const u = Speicher.benutzerAnlegen(name, neuBild);
      Ton.klick();
      benutzerStarten(u.id);
      if (konten) anmeldungZeigen();
      return;
    }
    const daten = Speicher.datenVon(bearbeiteId);
    const o = daten && daten.online;
    const bgbbKonto = Boolean(o && o.status === 'ok' && o.art === 'bgbb');
    if (o && o.status === 'ok' && !bgbbKonto && !/^[\p{L}\p{N} ._-]{1,16}$/u.test(name)) {
      Ton.falsch();
      $('#neu-fehler').textContent = 'Spitzname: 1–16 Buchstaben oder Ziffern (erlaubt: Leerzeichen, . _ -).';
      $('#neu-name').focus();
      return;
    }
    $('#neu-fehler').textContent = '';
    $('#neu-fertig').disabled = true;
    $('#neu-loeschen').disabled = true;
    if (o && o.status === 'ok') {
      const onlineEmoji = neuBild && neuBild.art === 'emoji' && BILDER.includes(neuBild.wert) ? neuBild.wert : o.emoji;
      if (!bgbbKonto || onlineEmoji !== o.emoji) {
        try {
          await Online.profilAendern(bearbeiteId, bgbbKonto ? undefined : name, onlineEmoji);
        } catch (err) {
          Ton.falsch();
          $('#neu-fehler').textContent = `❌ ${err.message}`;
          $('#neu-fertig').disabled = false;
          $('#neu-loeschen').disabled = false;
          return;
        }
      }
    }
    Speicher.benutzerAendern(bearbeiteId, name, neuBild);
    if (d && bearbeiteId === Speicher.benutzer.aktiv) werAnzeigen();
    $('#neu-fertig').disabled = false;
    $('#neu-loeschen').disabled = false;
    Ton.klick();
    bearbeitungsModus = false;
    bearbeiteId = null;
    benutzerZeigen();
  });
  $('#neu-loeschen').addEventListener('click', () => {
    const u = Speicher.benutzer.liste.find((x) => x.id === bearbeiteId);
    if (!u) { benutzerZeigen(); return; }
    const daten = Speicher.datenVon(u.id);
    const o = daten && daten.online;
    const zusatz = o && o.art && o.art !== 'codes'
      ? '\n\nDein Online-Konto bleibt erhalten – du kannst dich jederzeit wieder anmelden.'
      : o
        ? '\n\nDie Online-Verbindung auf diesem Gerät geht dabei verloren.'
        : '';
    if (!confirm(`${u.name} wirklich löschen? Alle lokalen Sterne, Rekorde und Einstellungen gehen verloren.${zusatz}`)) return;
    if (o && o.status === 'ok') Online.abmelden({ online: { ...o } });
    Speicher.benutzerLoeschen(u.id);
    bearbeitungsModus = false;
    bearbeiteId = null;
    Ton.klick();
    benutzerZeigen();
  });

  // ---------- Tag der offenen Tür (Schüler im normalen Rechner) ----------
  const tdotCode = (new URLSearchParams(location.search).get('tdot') || '').trim().toUpperCase();
  let tdot = null; // { code, station, spieler: { name, emoji }, bild }

  function tdotEinstellungenUebernehmen(station) {
    tdot.station = station;
    const st = station.einstellungen;
    d = Speicher.standard();
    e = d.eltern;
    d.settings.modus = st.modus;
    d.settings.art = st.art;
    d.settings.anzahl = st.anzahl;
    d.settings.minuten = st.minuten;
    if (st.ops) {
      d.settings.ops = [...Aufgaben.opsTeil(st.ops)];
      d.settings.raum = Aufgaben.raumGueltig(st.raum) ? Number(st.raum) : 10;
    } else {
      const alt = Aufgaben.ausUebungen(st.uebungen);
      d.settings.ops = alt.ops;
      d.settings.raum = alt.raum;
    }
    d.settings.negativ = Boolean(st.negativ);
    d.settings.einsetzen = Boolean(st.einsetzen);
    e.strafe = st.strafe;
    Sprache.setzeMotor(e.erkennung);
  }

  function tdotBildVorschau() {
    const v = $('#tdot-vorschau');
    if (!v || !tdot) return;
    v.innerHTML = '';
    v.appendChild(avatar({ bild: { art: 'emoji', wert: tdot.bild } }, 'riesig'));
    $$('#tdot-bilder button').forEach((b) => b.classList.toggle('an', b.textContent === tdot.bild));
  }

  function tdotTonAnzeigen() {
    const k = $('#tdot-ton');
    if (!k) return;
    k.textContent = Ton.an ? '🔊' : '🔇';
    k.title = Ton.an ? 'Ton aus' : 'Ton an';
    k.setAttribute('aria-label', k.title);
  }

  function tdotWertText(art, wert) {
    if (art === 'zeit') return `${wert} ${wert === 1 ? 'Punkt' : 'Punkte'}`;
    const sek = wert / 1000;
    if (sek < 60) return `${sek.toFixed(1).replace('.', ',')} s`;
    const min = Math.floor(sek / 60);
    const rest = (sek % 60).toFixed(1).padStart(4, '0').replace('.', ',');
    return `${min}:${rest}`;
  }

  async function tdotLaden() {
    $('#tdot-info').textContent = '⏳ Station wird geladen …';
    $('#tdot-formular').classList.add('versteckt');
    $('#tdot-fehler-aktionen').classList.add('versteckt');
    $('#tdot-fehler').textContent = '';
    zeige('tdot-beitritt');

    let j;
    try {
      const r = await fetch(`/api/tdot/${encodeURIComponent(tdot.code)}`, { cache: 'no-store' });
      j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.station) {
        $('#tdot-titel').textContent = 'Tag der offenen Tür';
        $('#tdot-info').textContent = (j && j.fehler) || 'Diese Station gibt es nicht mehr.';
        $('#tdot-fehler-aktionen').classList.remove('versteckt');
        return;
      }
    } catch (err) {
      $('#tdot-info').textContent = 'Server nicht erreichbar – bitte Internet prüfen.';
      $('#tdot-fehler-aktionen').classList.remove('versteckt');
      return;
    }

    const st = j.station;
    $('#tdot-titel').textContent = st.titel;
    if (!st.aktiv) {
      $('#tdot-info').textContent = '⏸️ Diese Station ist gerade pausiert.';
      $('#tdot-fehler-aktionen').classList.remove('versteckt');
      return;
    }

    tdotEinstellungenUebernehmen(st);
    const es = st.einstellungen;
    const modusText = es.modus === 'sprache' ? '🎤 Sprechen' : '⌨️ Tippen';
    const artText = es.art === 'zeit' ? `⏱️ ${es.minuten} ${es.minuten === 1 ? 'Minute' : 'Minuten'}` : `🔢 ${es.anzahl} Aufgaben`;
    const uebText = es.ops && es.raum
      ? Aufgaben.opsText(es.ops, es.raum, Boolean(es.negativ))
      : (() => { const alt = Aufgaben.ausUebungen(es.uebungen); return Aufgaben.opsText(alt.ops, alt.raum, Boolean(es.negativ)); })();
    const infoEl = $('#tdot-info');
    infoEl.textContent = `${modusText} · ${artText}`;
    const sm = document.createElement('small');
    sm.textContent = `${uebText}${es.einsetzen ? ' · Einsetzen' : ''}`;
    infoEl.appendChild(sm);

    $('#tdot-formular').classList.remove('versteckt');
    tdotBildVorschau();
  }

  function tdotStarten(code) {
    let gemerkt = null;
    try { gemerkt = JSON.parse(sessionStorage.getItem(`tdot-spieler:${code}`)); } catch (err) { gemerkt = null; }
    const bild = (gemerkt && BILDER.includes(gemerkt.emoji))
      ? gemerkt.emoji
      : BILDER[Math.floor(Math.random() * BILDER.length)];
    tdot = { code, station: null, spieler: null, bild };

    const bilderBox = $('#tdot-bilder');
    if (!bilderBox.childElementCount) {
      BILDER.forEach((b) => {
        const k = document.createElement('button');
        k.textContent = b;
        k.addEventListener('click', () => { Ton.klick(); tdot.bild = b; tdotBildVorschau(); });
        bilderBox.appendChild(k);
      });
    }
    if (gemerkt && gemerkt.name) $('#tdot-name').value = gemerkt.name;
    tdotTonAnzeigen();
    tdotLaden();
  }

  function tdotMitspielen() {
    if (!tdot || !tdot.station || !tdot.station.aktiv) return;
    const name = $('#tdot-name').value.replace(/\s+/g, ' ').trim();
    if (!/^[\p{L}\p{N} ._-]{1,16}$/u.test(name)) {
      Ton.falsch();
      $('#tdot-fehler').textContent = 'Bitte einen Spitznamen eingeben (1–16 Buchstaben oder Ziffern).';
      $('#tdot-name').focus();
      return;
    }
    $('#tdot-fehler').textContent = '';
    tdot.spieler = { name, emoji: tdot.bild };
    try { sessionStorage.setItem(`tdot-spieler:${tdot.code}`, JSON.stringify(tdot.spieler)); } catch (err) {}
    Ton.klick();
    rundeStarten();
  }

  async function tdotNochmal() {
    if (!tdot) return;
    try {
      const r = await fetch(`/api/tdot/${encodeURIComponent(tdot.code)}`, { cache: 'no-store' });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.station || !j.station.aktiv) {
        tdotLaden();
        return;
      }
      tdotEinstellungenUebernehmen(j.station);
      rundeStarten();
    } catch (err) {
      rundeStarten();
    }
  }

  async function tdotRundeEnde() {
    const s = R.s;
    const zeitMs = istAufgaben(s) ? Math.round(R.zeit) : R.dauer * 1000;
    const ziel = rundenZiel();
    const st = sterneBerechnen(s, ziel);

    const strafHtml = istAufgaben(s) && R.falsch > 0 && e.strafe > 0
      ? `<div class="erg-punkte"><b>Strafzeit: +${R.falsch * e.strafe} s (${R.falsch} × ${e.strafe} s)</b><small>Gesamtzeit für die Highscoreliste: ${tdotWertText('aufgaben', zeitMs + R.falsch * e.strafe * 1000)}</small></div>`
      : '';
    ergebnisAnzeigen(st, s, strafHtml);

    const rek = $('#erg-rekord');
    rek.classList.remove('neu');
    rek.textContent = '⏳ Ergebnis wird an den Beamer gesendet …';
    $('#erg-tempo').textContent = '';
    $('#erg-bestenliste').innerHTML = '';
    $('#erg-spiele').classList.add('versteckt');
    $('#erg-menue').classList.add('versteckt');
    $('#tdot-anderer-spieler').classList.remove('versteckt');
    zeige('ergebnis');

    try {
      const r = await fetch(`/api/tdot/${encodeURIComponent(tdot.code)}/ergebnis`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tdot.spieler.name,
          emoji: tdot.spieler.emoji,
          richtig: R.richtig,
          falsch: R.falsch,
          zeitMs,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        rek.textContent = `⚠️ ${j.fehler || 'Ergebnis konnte nicht gesendet werden.'}`;
        return;
      }
      if (!j.gewertet) {
        rek.textContent = j.grund || 'Ergebnis wurde nicht gewertet.';
      } else {
        if (j.neu) {
          rek.textContent = `🎉 Platz ${j.platz} auf dem Beamer!`;
        } else if (j.verbessert) {
          rek.textContent = `🏆 Neuer Bestwert – Platz ${j.platz}!`;
        } else {
          rek.textContent = `Dein Bestwert bleibt: ${tdotWertText(s.art, j.besterWert)} (Platz ${j.platz})`;
        }
        rek.classList.toggle('neu', Boolean(j.verbessert));
        if (j.verbessert) setTimeout(() => Ton.jubel(), 450 + st * 320 + 200);
      }

      if (Array.isArray(j.top) && j.top.length) {
        const box = $('#erg-bestenliste');
        const h = document.createElement('h3');
        h.textContent = 'Highscoreliste';
        const ol = document.createElement('ol');
        const u = (x) => ({ bild: { art: 'emoji', wert: x.emoji } });
        const meinId = j.ich && j.ich.id;
        j.top.forEach((x) => listenEintrag(ol, x.platz, u(x), x.name, tdotWertText(s.art, x.wert), x.id === meinId));
        if (j.ich && j.ich.platz > j.top.length) {
          listenEintrag(ol, j.ich.platz, u(j.ich), j.ich.name, tdotWertText(s.art, j.ich.wert), true);
        }
        const info = document.createElement('p');
        info.className = 'listen-info';
        info.textContent = `${j.gesamt} ${j.gesamt === 1 ? 'Kind' : 'Kinder'} in dieser Liste`;
        box.append(h, ol, info);
      }
    } catch (err) {
      rek.textContent = '⚠️ Keine Verbindung zum Beamer.';
    }
  }

  $('#tdot-ton').addEventListener('click', () => {
    Ton.an = !Ton.an;
    tdotTonAnzeigen();
    Ton.klick();
  });
  $('#tdot-los').addEventListener('click', tdotMitspielen);
  $('#tdot-name').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') tdotMitspielen(); });
  $('#tdot-neu-laden').addEventListener('click', () => { Ton.klick(); tdotLaden(); });
  $('#tdot-anderer-spieler').addEventListener('click', () => {
    if (!tdot) return;
    Ton.klick();
    $('#tdot-name').value = '';
    tdot.spieler = null;
    tdot.bild = BILDER[Math.floor(Math.random() * BILDER.length)];
    try { sessionStorage.removeItem(`tdot-spieler:${tdot.code}`); } catch (err) {}
    tdotLaden();
  });

  // ---------- Los ----------
  bgbbModusAnwenden();
  if (tdotCode) {
    tdotStarten(tdotCode);
    kontenPruefen();
  } else {
    benutzerZeigen();
    ssoRueckkehr();
    kontenPruefen();
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
