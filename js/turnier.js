// Turniermodus Frontend-Logik für Lehrkraft (Beamer) und Kinder (Handy).
(() => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // Globale Emoji-Liste (analog zu H.EMOJIS und BILDER)
  const EMOJIS = ['🚗', '✈️', '🐴', '🦄', '🚀', '🚒', '🚜', '🐶', '🐱', '🦁', '🐼', '🦊', '🐸', '🦖', '🐬', '🦋', '⚽', '🌈', '🙂',
    '🐰', '🐻', '🐨', '🐯', '🐮', '🐷', '🐵', '🐧', '🐢', '🐙', '🦈', '🐳', '🦒', '🐘', '🦓', '🦔', '🐝', '🐞', '🦜', '🦉', '🐲', '🦕', '🌻', '🍓', '🍕', '🍦', '🎈', '🌙', '🏀', '🎸', '🚂', '🚁', '⛵', '👑', '🧸', '🎨', '🤖', '👻'];

  // Zustand der aktuellen Sitzung
  let rolle = 'gast'; // 'leitung' | 'kind' | 'zuschauer' | 'gast'
  let turnierCode = null;
  let leitungSchluessel = null;
  let meinTeilnehmer = null; // { id, schluessel, name, emoji }
  let eventSource = null;
  let aktuellerZustand = null;
  let uhrOffsetMs = 0; // Differenz: Serverzeit - lokale Zeit

  // Rechnen (Kind)
  let meinSpielId = null;
  let meineAufgaben = [];
  let aufgabenIndex = 0;
  let aktuelleEingabe = '';
  let wakeLock = null;
  let rundenLiveTimer = null;
  let istEntscheidung = false;
  let meinRichtig = 0;
  let meinFalsch = 0;
  let rundeAufgabenAnzahl = 10;
  let gegnerEmoji = '';
  let antwortWarteschlange = [];
  let warteschlangeAktiv = false;
  let entscheidungSendet = false;
  let tastaturGesperrt = false;
  let countdownAbgelaufen = false;
  let countdownStartTimeout = null;
  let blitzTimer = null;
  let spielStaende = new Map();
  let ssePruefungLaeuft = false;

  // Beamer: Live-Stände (inkl. aktueller Aufgabe) & Finale
  let beamerStaende = new Map();
  let finaleVerlauf = new Map();
  const finaleBlitzTimer = new Map();
  let schnellsterBlitzTimer = null;

  // Kind: Übungsmodus (für Freilose & ausgeschiedene Teilnehmer)
  let uebungsModus = false; // false | 'freilos' | 'ausgeschieden'
  let uebungsGen = null;
  let uebungsAufgabe = null;
  let uebungRichtig = 0;
  let uebungFalsch = 0;

  function spieleSortieren(spiele) {
    if (!Array.isArray(spiele)) return [];
    return spiele.slice().sort((a, b) => Number(Boolean(a && a.freilos)) - Number(Boolean(b && b.freilos)));
  }

  function meinAktuellesSpiel(runde) {
    if (!runde || !Array.isArray(runde.spiele) || !meinTeilnehmer) return null;
    return runde.spiele.find((s) => Array.isArray(s.teilnehmer) && s.teilnehmer.some((t) => t.id === meinTeilnehmer.id)) || null;
  }

  function istFinaleLive(runde) {
    if (!runde || !Array.isArray(runde.spiele) || runde.spiele.length !== 1) return false;
    const sp = runde.spiele[0];
    return Boolean(sp && !sp.freilos && Array.isArray(sp.teilnehmer) && sp.teilnehmer.length === 2
      && (runde.stufe === 'finale' || sp.typ === 'finale'));
  }

  function aufgabeHtml(auf) {
    if (!auf) return '';
    const luecke = '<span class="luecke">&nbsp;</span>';
    const zeichen = Aufgaben.ZEICHEN[auf.op] || auf.op;
    const zahl = (n, mitKlammer = false) => (n === null ? luecke : Aufgaben.zahlText(n, mitKlammer));
    return `${zahl(auf.a, false)} ${zeichen} ${zahl(auf.b, true)} = ${zahl(auf.c, false)}`;
  }

  function istChallengeModeAktiv() {
    return Boolean(aktuellerZustand && aktuellerZustand.einstellungen && aktuellerZustand.einstellungen.challengeMode);
  }

  function fmtUhr(sek) {
    const s = Math.max(0, Math.floor(sek));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function istZeitModusAktiv() {
    return Boolean(aktuellerZustand && aktuellerZustand.einstellungen && aktuellerZustand.einstellungen.art === 'zeit');
  }

  function rundenUhrStarten(startUm, dauerMs) {
    if (rundenLiveTimer) clearInterval(rundenLiveTimer);
    const basisStart = startUm || Date.now();
    const hatDauer = typeof dauerMs === 'number' && dauerMs > 0;
    const endeUm = hatDauer ? basisStart + dauerMs : null;

    function tick() {
      const serverJetzt = Date.now() + uhrOffsetMs;
      const beamerUhr = $('#live-uhr');
      if (beamerUhr && endeUm !== null) {
        const restSek = Math.max(0, Math.ceil((endeUm - serverJetzt) / 1000));
        const min = Math.floor(restSek / 60);
        const sek = restSek % 60;
        beamerUhr.textContent = `${String(min).padStart(2, '0')}:${String(sek).padStart(2, '0')}`;
      }

      const handyUhr = $('#uhr');
      if (handyUhr && uebungsModus !== 'ausgeschieden') {
        if (istEntscheidung || (istZeitModusAktiv() && endeUm !== null)) {
          const restMs = Math.max(0, (endeUm || (basisStart + 60000)) - serverJetzt);
          const restSek = Math.ceil(restMs / 1000);
          handyUhr.textContent = fmtUhr(restSek);
          if (!istEntscheidung && hatDauer) {
            const balken = $('#fortschritt .balken');
            if (balken && balken.firstElementChild) {
              balken.firstElementChild.style.width = `${Math.max(0, restMs / dauerMs) * 100}%`;
              balken.classList.toggle('knapp', restSek <= 10);
            }
          }
          if (restMs <= 0 && !beamerUhr) {
            clearInterval(rundenLiveTimer);
            rundenLiveTimer = null;
          }
        } else {
          const vergangenSek = Math.max(0, (serverJetzt - basisStart) / 1000);
          handyUhr.textContent = fmtUhr(vergangenSek);
        }
      }

      if (endeUm !== null && serverJetzt >= endeUm && (istEntscheidung || istZeitModusAktiv())) {
        clearInterval(rundenLiveTimer);
        rundenLiveTimer = null;
      }
    }
    tick();
    rundenLiveTimer = setInterval(tick, 200);
  }

  // Bildschirmwechsel
  function zeigeScreen(id) {
    $$('.screen').forEach((s) => s.classList.remove('aktiv'));
    const ziel = $(`#${id}`);
    if (ziel) ziel.classList.add('aktiv');
    document.body.classList.toggle('rechnen-aktiv', id === 'screen-rechnen');
    if (id === 'screen-rechnen') {
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      window.scrollTo(0, 0);
    }
  }

  // WakeLock für Handys anfordern
  async function wakeLockAktivieren() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (e) {
      // Ignorieren falls nicht unterstützt
    }
  }

  // -------------------------------------------------------------------
  // SSE: Server-Sent Events Live-Verbindung
  // -------------------------------------------------------------------
  function sseVerbinden(code, schluessel) {
    if (eventSource) eventSource.close();

    const param = schluessel ? `?s=${encodeURIComponent(schluessel)}` : '';
    eventSource = new EventSource(`/api/turnier/${code}/ereignisse${param}`);

    eventSource.addEventListener('open', () => {
      $('#offline-balken').classList.add('versteckt');
    });

    eventSource.addEventListener('error', async () => {
      $('#offline-balken').classList.remove('versteckt');
      const aktiverCode = turnierCode;
      if (!aktiverCode || ssePruefungLaeuft) return;
      ssePruefungLaeuft = true;
      try {
        const status = await turnierExistenzPruefen(aktiverCode);
        if (status === 'nicht_gefunden' && turnierCode === aktiverCode) {
          const alsKind = rolle === 'kind';
          allesZuruecksetzen(alsKind, alsKind ? 'Das Turnier wurde beendet oder existiert nicht mehr.' : '');
        }
      } finally {
        ssePruefungLaeuft = false;
      }
    });

    eventSource.addEventListener('hallo', (ev) => {
      $('#offline-balken').classList.add('versteckt');
      const daten = JSON.parse(ev.data);
      rolle = daten.rolle;
      uhrOffsetMs = daten.jetzt - Date.now();
      zustandAktualisieren(daten.zustand);
    });

    eventSource.addEventListener('teilnehmer', (ev) => {
      const liste = JSON.parse(ev.data);
      const vorher = ((aktuellerZustand && aktuellerZustand.teilnehmer) || []).length;
      teilnehmerRendern(liste);
      // Die Liste kommt auch, wenn ein Handy kurz die Verbindung verliert – klicken nur bei neuen Mitspielern in der Lobby
      const inLobby = aktuellerZustand && aktuellerZustand.phase === 'lobby';
      if (inLobby && liste.length > vorher && typeof Ton !== 'undefined') Ton.klick();
    });

    eventSource.addEventListener('vorschau', (ev) => {
      const daten = JSON.parse(ev.data);
      if (!aktuellerZustand) aktuellerZustand = { code: turnierCode };
      aktuellerZustand.phase = 'vorschau';
      aktuellerZustand.runde = daten.runde;
      if (daten.baum !== undefined) aktuellerZustand.baum = daten.baum;
      meineAufgaben = [];
      meinSpielId = null;
      aufgabenIndex = 0;
      if (uebungsModus === 'freilos') uebungBeenden(false);
      if (rolle === 'kind' && uebungsModus === 'ausgeschieden') return;
      zustandAktualisieren(aktuellerZustand);
    });

    eventSource.addEventListener('countdown', (ev) => {
      const daten = JSON.parse(ev.data);
      if (!aktuellerZustand) aktuellerZustand = { code: turnierCode };
      aktuellerZustand.phase = 'countdown';
      aktuellerZustand.countdownBis = daten.startUm;
      if (daten.dauerMs) {
        if (!aktuellerZustand.runde) aktuellerZustand.runde = {};
        aktuellerZustand.runde.start = daten.startUm;
        aktuellerZustand.runde.dauerMs = daten.dauerMs;
      }
      if (rolle === 'leitung' || rolle === 'zuschauer') {
        zeigeScreen('screen-live');
        liveRendern(aktuellerZustand.runde);
        countdownStarten(daten.startUm, daten.dauerMs);
        return;
      }
      if (rolle === 'kind') {
        if (uebungsModus === 'ausgeschieden') return;
        const sp = meinAktuellesSpiel(aktuellerZustand.runde);
        if (!sp) {
          countdownStoppen();
          zeigeScreen('screen-warten');
          $('#warten-status').textContent = 'Runde läuft – du schaust zu.';
          $('#warten-gegner-info').classList.add('versteckt');
          const uebBtn = $('#btn-warten-ueben');
          if (uebBtn) {
            uebBtn.textContent = '🏋️ Weiterüben (ohne Wertung)';
            uebBtn.classList.remove('versteckt');
          }
          return;
        }
        if (sp.freilos && uebungsModus === 'freilos') {
          rundenUhrStarten(daten.startUm, daten.dauerMs);
          return;
        }
        countdownStarten(daten.startUm, daten.dauerMs);
      }
    });

    eventSource.addEventListener('beitritt', (ev) => {
      const daten = JSON.parse(ev.data);
      if (aktuellerZustand) aktuellerZustand.offen = daten.offen;
      const btn = $('#btn-beitritt-toggle');
      if (btn) {
        btn.textContent = daten.offen ? 'Beitritt: Offen' : 'Beitritt: Geschlossen';
        btn.className = daten.offen ? 'knopf klein gruen' : 'knopf klein grau';
      }
    });

    eventSource.addEventListener('aufgaben', (ev) => {
      const daten = JSON.parse(ev.data);
      if (uebungsModus) uebungBeenden(false);
      meinSpielId = daten.spiel;
      meineAufgaben = daten.aufgaben || [];
      aufgabenIndex = 0;
      aktuelleEingabe = '';
      istEntscheidung = false;
      meinRichtig = 0;
      meinFalsch = 0;
      antwortWarteschlange = [];
      warteschlangeAktiv = false;
      entscheidungSendet = false;
      sperreAufheben();

      if (rolle === 'kind' && meineAufgaben.length > 0 && (countdownAbgelaufen || (aktuellerZustand && aktuellerZustand.phase === 'laeuft'))) {
        const startUm = (aktuellerZustand && (aktuellerZustand.countdownBis || (aktuellerZustand.runde && aktuellerZustand.runde.start))) || Date.now();
        const dauerMs = aktuellerZustand && aktuellerZustand.runde && aktuellerZustand.runde.dauerMs;
        rechnenStarten(startUm, dauerMs);
      }
    });

    eventSource.addEventListener('entscheidung', (ev) => {
      const daten = JSON.parse(ev.data);
      if (uebungsModus) uebungBeenden(false);
      const warSchonEntscheidung = istEntscheidung && meinSpielId === daten.spiel;
      istEntscheidung = true;
      meinSpielId = daten.spiel;
      meineAufgaben = [daten.aufgabe];
      aufgabenIndex = 0;
      aktuelleEingabe = '';
      entscheidungSendet = false;

      if (!warSchonEntscheidung) {
        antwortWarteschlange = [];
        warteschlangeAktiv = false;
        sperreAufheben();
        rechnenStarten(Date.now() + uhrOffsetMs, 60000);
      } else {
        aufgabeZeigen();
      }
    });

    eventSource.addEventListener('entscheidung_beamer', (ev) => {
      const daten = JSON.parse(ev.data);
      if (!aktuellerZustand) aktuellerZustand = { code: turnierCode };
      aktuellerZustand.phase = 'entscheidung';
      if (daten && daten.runde) aktuellerZustand.runde = daten.runde;
      if (daten && daten.entscheidungAufgaben) aktuellerZustand.entscheidungAufgaben = daten.entscheidungAufgaben;
      if (rolle === 'kind' && uebungsModus === 'ausgeschieden') return;
      zustandAktualisieren(aktuellerZustand);
    });

    eventSource.addEventListener('entscheidung_fortschritt', (ev) => {
      const daten = JSON.parse(ev.data);
      finaleEntscheidungFortschritt(daten);
    });

    eventSource.addEventListener('fortschritt', (ev) => {
      const daten = JSON.parse(ev.data);
      fortschrittAktualisieren(daten);
    });

    eventSource.addEventListener('rundenende', (ev) => {
      const daten = JSON.parse(ev.data);
      rundenendeRendern(daten);
    });

    eventSource.addEventListener('ende', (ev) => {
      const daten = JSON.parse(ev.data);
      turnierendeRendern(daten);
    });

    eventSource.addEventListener('entfernt', () => {
      alert('Du wurdest aus dem Turnier entfernt.');
      storageLoeschen();
      location.hash = '';
      location.reload();
    });
  }

  // -------------------------------------------------------------------
  // Zustands-Renderer
  // -------------------------------------------------------------------
  function zustandAktualisieren(zustand) {
    if (!zustand) return;
    aktuellerZustand = zustand;
    turnierCode = zustand.code;

    // Je nach Rolle und Phase auf den richtigen Bildschirm springen
    if (rolle === 'leitung' || rolle === 'zuschauer') {
      beamerZustandRendern(zustand);
    } else if (rolle === 'kind') {
      kindZustandRendern(zustand);
    }
  }

  function beamerZustandRendern(z) {
    $('#lobby-titel').textContent = z.titel || 'Rechen-Turnier';
    $('#lobby-code').textContent = z.code;
    $('#lobby-url-text').textContent = `${location.host}/turnier`;
    $$('.btn-turnier-reset').forEach((btn) => btn.classList.toggle('versteckt', rolle !== 'leitung'));

    switch (z.phase) {
      case 'lobby': {
        zeigeScreen('screen-lobby');
        qrCodeRendern(`${location.origin}/turnier#${z.code}`);
        teilnehmerRendern(z.teilnehmer || []);
        $('#btn-beitritt-toggle').textContent = z.offen ? 'Beitritt: Offen' : 'Beitritt: Geschlossen';
        $('#btn-beitritt-toggle').className = z.offen ? 'knopf klein gruen' : 'knopf klein grau';
        $('#btn-turnier-starten').disabled = !z.teilnehmer || z.teilnehmer.length < 2;
        break;
      }
      case 'vorschau': {
        zeigeScreen('screen-vorschau');
        vorschauRendern(z.runde);
        break;
      }
      case 'countdown':
      case 'laeuft': {
        zeigeScreen('screen-live');
        liveRendern(z.runde);
        if (z.phase === 'countdown' && z.countdownBis) {
          countdownStarten(z.countdownBis);
        } else if (z.runde && z.runde.start && z.runde.dauerMs) {
          rundenUhrStarten(z.runde.start, z.runde.dauerMs);
        }
        break;
      }
      case 'entscheidung': {
        if (istFinaleLive(z.runde)) {
          finaleEntscheidungRendern(z.runde, z.entscheidungAufgaben || {});
        } else {
          zeigeScreen('screen-ergebnis');
          ergebnisRendern(z.runde);
          const btn = $('#btn-naechste-runde');
          if (btn) btn.disabled = true;
        }
        break;
      }
      case 'auswertung': {
        zeigeScreen('screen-ergebnis');
        ergebnisRendern(z.runde);
        const btn = $('#btn-naechste-runde');
        if (btn) btn.disabled = false;
        break;
      }
      case 'ende': {
        zeigeScreen('screen-siegerehrung');
        siegerehrungRendern(z.teilnehmer || []);
        break;
      }
    }
  }

  function kindZustandRendern(z) {
    wakeLockAktivieren();
    const ich = z.ich;
    if (ich) {
      $('#warten-mein-emoji').textContent = ich.emoji;
      $('#warten-mein-name').textContent = ich.name;
    }

    switch (z.phase) {
      case 'lobby': {
        if (uebungsModus) uebungBeenden(false);
        const uebBtn = $('#btn-warten-ueben');
        if (uebBtn) uebBtn.classList.add('versteckt');
        zeigeScreen('screen-warten');
        $('#warten-status').textContent = 'Warte auf den Start durch die Lehrkraft …';
        $('#warten-gegner-info').classList.add('versteckt');
        $('#warten-zaehler').textContent = wartenZaehlerText((z.teilnehmer || []).length);
        break;
      }
      case 'vorschau': {
        countdownStoppen();
        sperreAufheben();
        spielStaende.clear();
        challengeAnzeigeVerstecken();
        meineAufgaben = [];
        meinSpielId = null;
        aufgabenIndex = 0;
        if (uebungsModus === 'freilos') uebungBeenden(false);
        if (uebungsModus === 'ausgeschieden') break;
        zeigeScreen('screen-warten');
        $('#warten-status').textContent = 'Runde wird vorbereitet …';
        kindGegnerInfoRendern(z.runde);
        break;
      }
      case 'countdown': {
        if (uebungsModus === 'ausgeschieden') break;
        const sp = meinAktuellesSpiel(z.runde);
        if (sp && !sp.freilos && ich && ich.aktiv) {
          if (Array.isArray(sp.meineAufgaben) && sp.meineAufgaben.length > 0) {
            meineAufgaben = sp.meineAufgaben;
            meinSpielId = sp.id;
          }
          aufgabenIndex = typeof ich.index === 'number' ? ich.index : 0;
          meinRichtig = ich.richtig || 0;
          meinFalsch = ich.falsch || 0;
          istEntscheidung = false;
        }
        if (!sp) {
          zeigeScreen('screen-warten');
          $('#warten-status').textContent = 'Runde startet gleich – du schaust zu.';
          $('#warten-gegner-info').classList.add('versteckt');
          const uebBtn = $('#btn-warten-ueben');
          if (uebBtn) {
            uebBtn.textContent = '🏋️ Weiterüben (ohne Wertung)';
            uebBtn.classList.remove('versteckt');
          }
          break;
        }
        if (z.countdownBis) countdownStarten(z.countdownBis, z.runde && z.runde.dauerMs);
        break;
      }
      case 'laeuft': {
        countdownStoppen();
        if (uebungsModus === 'ausgeschieden') break;
        const sp = meinAktuellesSpiel(z.runde);
        if (sp && sp.freilos) {
          uebungStarten('freilos', z.runde.start || (Date.now() + uhrOffsetMs), z.runde.dauerMs);
          break;
        }
        if (z.runde && sp && ich && ich.aktiv) {
          if (ich.fertig) {
            zeigeScreen('screen-warten');
            $('#warten-status').textContent = 'Du hast alle Aufgaben gelöst! Warte auf das Rundenende …';
            const uebBtn = $('#btn-warten-ueben');
            if (uebBtn) uebBtn.classList.add('versteckt');
            return;
          }
          if (Array.isArray(sp.meineAufgaben) && sp.meineAufgaben.length > 0) {
            meineAufgaben = sp.meineAufgaben;
            meinSpielId = sp.id;
          }
          aufgabenIndex = typeof ich.index === 'number' ? ich.index : 0;
          meinRichtig = ich.richtig || 0;
          meinFalsch = ich.falsch || 0;
          istEntscheidung = false;
          aktuelleEingabe = '';
          rechnenStarten(z.runde.start || (Date.now() + uhrOffsetMs), z.runde.dauerMs);
        } else {
          zeigeScreen('screen-warten');
          $('#warten-status').textContent = 'Du bist ausgeschieden und schaust zu.';
          $('#warten-gegner-info').classList.add('versteckt');
          const uebBtn = $('#btn-warten-ueben');
          if (uebBtn) {
            uebBtn.textContent = '🏋️ Weiterüben (ohne Wertung)';
            uebBtn.classList.remove('versteckt');
          }
        }
        break;
      }
      case 'entscheidung': {
        countdownStoppen();
        if (uebungsModus === 'ausgeschieden') break;
        if (z.entscheidung && z.entscheidung.aufgabe) {
          if (uebungsModus) uebungBeenden(false);
          istEntscheidung = true;
          meinSpielId = z.entscheidung.spiel;
          meineAufgaben = [z.entscheidung.aufgabe];
          aufgabenIndex = 0;
          aktuelleEingabe = '';
          rechnenStarten(Date.now() + uhrOffsetMs, 60000);
          const restSperreMs = (z.entscheidung.sperreBis || 0) - (Date.now() + uhrOffsetMs);
          if (restSperreMs > 0) {
            sperreAktivieren(Math.ceil(restSperreMs / 1000));
          }
        } else {
          zeigeScreen('screen-warten');
          $('#warten-status').textContent = 'Entscheidungsaufgabe läuft …';
          $('#warten-gegner-info').classList.add('versteckt');
          const uebBtn = $('#btn-warten-ueben');
          if (uebBtn) uebBtn.classList.toggle('versteckt', Boolean(ich && ich.aktiv));
        }
        break;
      }
      case 'auswertung': {
        if (uebungsModus === 'ausgeschieden') break;
        rundenendeRendern({ runde: z.runde, teilnehmer: z.teilnehmer, ich, siegerGrund: z.siegerGrund });
        break;
      }
      case 'ende': {
        if (uebungsModus) uebungBeenden(false);
        turnierendeRendern({ teilnehmer: z.teilnehmer, ich, siegerGrund: z.siegerGrund });
        break;
      }
    }
  }

  // -------------------------------------------------------------------
  // QR-Code rendern
  // -------------------------------------------------------------------
  function qrCodeRendern(url) {
    const kasten = $('#lobby-qr-code');
    if (!kasten || typeof qrcode === 'undefined') return;
    try {
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      kasten.innerHTML = qr.createSvgTag(6, 12);
    } catch (e) {
      kasten.textContent = url;
    }
  }

  // -------------------------------------------------------------------
  // Teilnehmerliste & Chips
  // -------------------------------------------------------------------
  function wartenZaehlerText(n) {
    return n === 1 ? '1 Teilnehmer ist dabei' : `${n} Teilnehmer sind dabei`;
  }

  function teilnehmerRendern(teilnehmer) {
    if (aktuellerZustand) aktuellerZustand.teilnehmer = teilnehmer;
    const wartenZaehler = $('#warten-zaehler');
    if (wartenZaehler && (!aktuellerZustand || aktuellerZustand.phase === 'lobby')) {
      wartenZaehler.textContent = wartenZaehlerText(teilnehmer.length);
    }
    const raster = $('#lobby-teilnehmer-raster');
    const zaehler = $('#lobby-zaehler');
    if (zaehler) zaehler.textContent = `${teilnehmer.length} Teilnehmer da`;
    if ($('#btn-turnier-starten')) {
      $('#btn-turnier-starten').disabled = teilnehmer.length < 2;
    }

    if (!raster) return;
    raster.innerHTML = '';
    teilnehmer.forEach((tn) => {
      const chip = document.createElement('div');
      chip.className = 'kind-chip';
      chip.innerHTML = `
        <span><span class="emoji">${tn.emoji}</span>${escapeHtml(tn.name)}</span>
        ${rolle === 'leitung' ? `<button class="loeschen-btn" data-id="${tn.id}" title="Entfernen">✕</button>` : ''}
      `;
      raster.appendChild(chip);
    });

    // Entfernen-Knöpfe
    if (rolle === 'leitung') {
      raster.querySelectorAll('.loeschen-btn').forEach((btn) => {
        btn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          const id = btn.dataset.id;
          if (confirm('Teilnehmer wirklich entfernen?')) {
            await befehlSenden('entfernen', { id });
          }
        });
      });
    }
  }

  // -------------------------------------------------------------------
  // Beamer-Raster: Karten füllen immer den ganzen Bildschirm
  // -------------------------------------------------------------------
  // Spaltenzahl so wählen, dass die Karten (Breite : Höhe = verhaeltnis) möglichst groß werden
  function rasterEinpassen(el) {
    const n = el.childElementCount;
    const breite = el.offsetWidth;
    const hoehe = el.offsetHeight;
    if (!n || !breite || !hoehe) return;
    const verhaeltnis = Number(el.dataset.verhaeltnis) || 3.2;
    let beste = 1;
    let besteGroesse = 0;
    for (let spalten = 1; spalten <= n; spalten++) {
      const groesse = Math.min(breite / spalten / verhaeltnis, hoehe / Math.ceil(n / spalten));
      if (groesse > besteGroesse) {
        besteGroesse = groesse;
        beste = spalten;
      }
    }
    el.style.setProperty('--spalten', beste);
    el.style.setProperty('--zeilen', Math.ceil(n / beste));
  }

  const rasterBeobachter = typeof ResizeObserver === 'undefined' ? null
    : new ResizeObserver((eintraege) => eintraege.forEach((e) => rasterEinpassen(e.target)));

  function rasterAktivieren(raster) {
    if (rasterBeobachter) rasterBeobachter.disconnect();
    [raster, ...raster.querySelectorAll('.gruppen-liste')].forEach((el) => {
      rasterEinpassen(el);
      if (rasterBeobachter) rasterBeobachter.observe(el);
    });
  }

  // Freilose als schmale Leiste unter dem Raster, damit die Duelle den Platz bekommen
  function freilosLeisteRendern(raster, spiele) {
    let leiste = raster.nextElementSibling;
    if (!leiste || !leiste.classList.contains('freilos-leiste')) {
      leiste = document.createElement('div');
      leiste.className = 'freilos-leiste';
      raster.after(leiste);
    }
    const namen = (spiele || []).filter((sp) => sp.freilos && sp.teilnehmer && sp.teilnehmer[0])
      .map((sp) => `<span class="freilos-name">${sp.teilnehmer[0].emoji} ${escapeHtml(sp.teilnehmer[0].name)}</span>`);
    leiste.classList.toggle('versteckt', !namen.length);
    leiste.innerHTML = namen.length ? `<strong>✨ Freilos</strong>${namen.join('')}` : '';
  }

  function cutText(runde) {
    const n = runde.spiele[0].teilnehmer.length;
    return `${n} rechnen mit – ${runde.cutRaus === 1 ? 'der letzte Platz scheidet' : `die letzten ${runde.cutRaus} scheiden`} aus`;
  }

  function spielTitel(sp, idx) {
    if (sp.typ === 'finale') return '🏆 Finale';
    if (sp.typ === 'cut') return 'Jeder für sich';
    return sp.gruppeNr ? `Gruppe ${sp.gruppeNr}` : `Spiel ${idx + 1}`;
  }

  function paarSeiteHtml(tn, zusatz = '', klasse = '') {
    const name = tn.name || '-';
    const laengstesWort = Math.max(...name.split(/[\s-]/).map((w) => w.length), 1);
    return `
      <div class="paar-seite ${klasse}">
        <span class="paar-emoji">${tn.emoji || '👤'}</span>
        <span class="paar-name" style="--zeichen: ${laengstesWort}">${escapeHtml(name)}</span>
        ${zusatz}
      </div>`;
  }

  function balkenHtml(spielId, tnId) {
    return `
      <div class="fortschritt-balken-rahmen">
        <div id="balken-${spielId}-${tnId}-richtig" class="fortschritt-segment richtig"></div>
        <div id="balken-${spielId}-${tnId}-falsch" class="fortschritt-segment falsch"></div>
      </div>`;
  }

  // Volle Balkenlänge: alle Aufgaben bzw. im Zeit-Modus der Fleißigste des Spiels
  function balkenSkala(staende) {
    if (!istZeitModusAktiv()) {
      return (aktuellerZustand && aktuellerZustand.einstellungen && aktuellerZustand.einstellungen.anzahl) || 10;
    }
    return Math.max(10, ...staende.map((e) => (e.richtig || 0) + (e.falsch || 0)));
  }

  // Alle Balken eines Spiels gemeinsam setzen, weil sich im Zeit-Modus der Maßstab ändert
  function balkenAktualisieren(spielId) {
    const staende = Array.from(beamerStaende.values()).filter((e) => e.spiel === spielId);
    const skala = balkenSkala(staende);
    staende.forEach((e) => {
      const score = $(`#score-${spielId}-${e.id}`);
      if (score) score.textContent = e.richtig;
      const r = $(`#balken-${spielId}-${e.id}-richtig`);
      const f = $(`#balken-${spielId}-${e.id}-falsch`);
      if (r) r.style.width = `${Math.min(100, (e.richtig / skala) * 100)}%`;
      if (f) f.style.width = `${Math.min(100, (e.falsch / skala) * 100)}%`;
    });
  }

  // Finale: Stand in der Mitte, Balken wachsen von unten nach oben
  function finaleMitteHtml(teilnehmer) {
    return `<div class="finale-mitte">${teilnehmer.map((tn) => `
      <div class="finale-saeule">
        <div class="finale-punkte" data-stand="punkte-${tn.id}">0</div>
        <div class="finale-saeule-rahmen">
          <div class="finale-saeule-teil falsch" data-stand="saeule-${tn.id}-falsch"></div>
          <div class="finale-saeule-teil richtig" data-stand="saeule-${tn.id}-richtig"></div>
        </div>
        <div class="finale-saeule-emoji">${tn.emoji}</div>
        <div class="finale-fehler" data-stand="fehler-${tn.id}"></div>
      </div>`).join('')}</div>`;
  }

  // Live- und Ergebnis-Bildschirm haben je eigene Säulen, daher nur im übergebenen Bereich suchen
  function finaleMitteAktualisieren(bereich, staende) {
    const skala = balkenSkala(staende);
    staende.forEach((e) => {
      const punkte = bereich.querySelector(`[data-stand="punkte-${e.id}"]`);
      if (!punkte) return;
      punkte.textContent = e.richtig || 0;
      bereich.querySelector(`[data-stand="fehler-${e.id}"]`).textContent = `${e.falsch || 0} Fehler`;
      bereich.querySelector(`[data-stand="saeule-${e.id}-richtig"]`).style.height = `${Math.min(100, ((e.richtig || 0) / skala) * 100)}%`;
      bereich.querySelector(`[data-stand="saeule-${e.id}-falsch"]`).style.height = `${Math.min(100, ((e.falsch || 0) / skala) * 100)}%`;
    });
  }

  // -------------------------------------------------------------------
  // Vorschau rendern
  // -------------------------------------------------------------------
  function vorschauRendern(runde) {
    if (!runde) return;
    $('#vorschau-stufe').textContent = rundeStufenName(runde.stufe, runde.nr);
    $('#vorschau-info').textContent = runde.stufe === 'cut' ? `✂️ ${cutText(runde)}` : 'Mache dich bereit für die nächste Runde';
    const btnNeuMischen = $('#btn-neu-mischen');
    if (btnNeuMischen) {
      // Beim Cut gibt es keine Paarungen zum Mischen
      btnNeuMischen.classList.toggle('versteckt', rolle !== 'leitung' || runde.nr !== 1 || runde.stufe === 'cut');
    }
    const raster = $('#vorschau-spiele-raster');
    if (!raster) return;
    raster.innerHTML = '';

    freilosLeisteRendern(raster, runde.spiele);
    runde.spiele.filter((sp) => !sp.freilos).forEach((sp, idx) => {
      const karte = document.createElement('div');
      const titel = `<div class="karte-titel">${spielTitel(sp, idx)}</div>`;
      if (sp.teilnehmer.length > 2) {
        karte.className = 'gruppen-karte';
        karte.innerHTML = `${titel}<div class="gruppen-liste" data-verhaeltnis="7">${sp.teilnehmer.map((tn) => `
          <div class="gruppen-zeile"><div class="gruppen-inhalt nur-name">
            <span class="gruppen-name">${tn.emoji} ${escapeHtml(tn.name)}</span>
          </div></div>`).join('')}</div>`;
      } else {
        const offen = { name: 'Offen', emoji: '❓' };
        karte.className = 'paar-karte';
        karte.innerHTML = `<div class="paar-inhalt">${titel}
          <div class="paar-zeile">
            ${paarSeiteHtml(sp.teilnehmer[0] || offen)}
            <div class="paar-mitte vs">VS</div>
            ${paarSeiteHtml(sp.teilnehmer[1] || offen, '', 'rechts')}
          </div></div>`;
      }
      raster.appendChild(karte);
    });
    rasterAktivieren(raster);
  }

  function kindGegnerInfoRendern(runde) {
    const kasten = $('#warten-gegner-info');
    const uebBtn = $('#btn-warten-ueben');
    if (!kasten) return;
    const sp = meinAktuellesSpiel(runde);
    if (!sp) {
      kasten.classList.add('versteckt');
      kasten.innerHTML = '';
      $('#warten-status').textContent = 'Du bist ausgeschieden und schaust zu.';
      if (uebBtn) {
        uebBtn.textContent = '🏋️ Weiterüben (ohne Wertung)';
        uebBtn.classList.remove('versteckt');
      }
      return;
    }

    kasten.classList.remove('versteckt');
    if (sp.teilnehmer.length > 2) {
      if (uebBtn) uebBtn.classList.add('versteckt');
      if (runde.stufe === 'cut') {
        kasten.innerHTML = `<p>✂️ ${cutText(runde)}</p>`;
        return;
      }
      const andere = sp.teilnehmer.filter((t) => t.id !== meinTeilnehmer.id);
      const namen = andere.map((t) => `${t.emoji} ${escapeHtml(t.name)}`).join(', ');
      kasten.innerHTML = `<p>${sp.gruppeNr ? `Gruppe ${sp.gruppeNr}` : 'Sprint'}: Du spielst gegen <strong>${namen}</strong></p>`;
      return;
    }

    const gegner = sp.teilnehmer.find((t) => t.id !== meinTeilnehmer.id);
    if (sp.freilos || !gegner) {
      kasten.innerHTML = '<p class="text-gruen">✨ Du hast in dieser Runde ein Freilos! Du kannst ohne Wertung mitrechnen.</p>';
      if (uebBtn) {
        uebBtn.textContent = '🏋️ Jetzt schon üben (ohne Wertung)';
        uebBtn.classList.remove('versteckt');
      }
    } else {
      if (uebBtn) uebBtn.classList.add('versteckt');
      kasten.innerHTML = `<p>Du spielst gegen <strong>${gegner.emoji} ${escapeHtml(gegner.name)}</strong></p>`;
    }
  }

  // -------------------------------------------------------------------
  // Countdown
  // -------------------------------------------------------------------
  let countdownTimer = null;
  function countdownStoppen() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    if (countdownStartTimeout) {
      clearTimeout(countdownStartTimeout);
      countdownStartTimeout = null;
    }
    const overlay = $('#countdown-overlay');
    if (overlay) overlay.classList.add('versteckt');
  }

  function countdownStarten(startUm, dauerMs) {
    countdownStoppen();
    countdownAbgelaufen = false;
    const overlay = $('#countdown-overlay');
    const zahl = $('#countdown-zahl');

    if (overlay) overlay.classList.remove('versteckt');

    function tick() {
      const restMs = startUm - (Date.now() + uhrOffsetMs);
      const sek = Math.ceil(restMs / 1000);
      if (sek > 0) {
        if (zahl) zahl.textContent = sek;
        if (typeof Ton !== 'undefined') Ton.note(440, 0, 0.08, 'triangle', 0.2);
      } else {
        if (zahl) zahl.textContent = 'Los!';
        if (typeof Ton !== 'undefined') Ton.note(880, 0, 0.2, 'triangle', 0.3);
        clearInterval(countdownTimer);
        countdownTimer = null;
        countdownStartTimeout = setTimeout(() => {
          countdownStartTimeout = null;
          countdownAbgelaufen = true;
          if (overlay) overlay.classList.add('versteckt');
          const effektiveDauerMs = dauerMs || (aktuellerZustand && aktuellerZustand.runde && aktuellerZustand.runde.dauerMs);
          if (rolle === 'kind') {
            const sp = meinAktuellesSpiel(aktuellerZustand && aktuellerZustand.runde);
            if (sp && !sp.freilos && meineAufgaben.length > 0) {
              rechnenStarten(startUm, effektiveDauerMs);
            } else if (sp && sp.freilos) {
              uebungStarten('freilos', startUm, effektiveDauerMs);
            }
          } else if (effektiveDauerMs) {
            rundenUhrStarten(startUm, effektiveDauerMs);
          }
        }, 600);
      }
    }

    tick();
    countdownTimer = setInterval(tick, 200);
  }

  // -------------------------------------------------------------------
  // Live-Anzeige (Beamer)
  // -------------------------------------------------------------------
  function beamerStandSetzen(sp) {
    if (!sp || sp.freilos) return;
    const aktuelle = sp.aktuelleAufgaben || {};
    (sp.teilnehmer || []).forEach((tn) => {
      const st = (sp.stand && sp.stand[tn.id]) || { richtig: 0, falsch: 0, index: 0 };
      const aufg = tn.id in aktuelle ? aktuelle[tn.id] : null;
      beamerStaende.set(tn.id, {
        id: tn.id,
        spiel: sp.id,
        name: tn.name || '-',
        emoji: tn.emoji || '👤',
        richtig: Number(st.richtig) || 0,
        falsch: Number(st.falsch) || 0,
        index: Number(st.index) || 0,
        fertig: Boolean(st.fertigUm),
        zuletzt: Number(st.letzterPunktUm) || 0,
        aufgabe: aufg,
      });
    });
  }

  function schnellsterAktualisieren(blitzId = null, blitzOk = null) {
    const kasten = $('#live-schnellster');
    if (!kasten || (rolle !== 'leitung' && rolle !== 'zuschauer')) return;
    const liste = $('#live-spiele-liste');
    if (liste && liste.classList.contains('finale-arena')) {
      kasten.classList.add('versteckt');
      return;
    }

    const kandidaten = Array.from(beamerStaende.values()).filter((e) => !e.fertig && e.aufgabe);
    const aktiv = kandidaten.length ? kandidaten : Array.from(beamerStaende.values()).filter((e) => e.richtig > 0 || e.index > 0);
    if (!aktiv.length) {
      kasten.classList.add('versteckt');
      return;
    }
    aktiv.sort((a, b) => {
      if (b.richtig !== a.richtig) return b.richtig - a.richtig;
      if (a.falsch !== b.falsch) return a.falsch - b.falsch;
      if (b.index !== a.index) return b.index - a.index;
      return (a.zuletzt || 0) - (b.zuletzt || 0);
    });
    const bester = aktiv[0];
    if (!bester) {
      kasten.classList.add('versteckt');
      return;
    }

    $('#live-schnellster-spieler').textContent = `${bester.emoji} ${bester.name}`;
    const ziel = istZeitModusAktiv()
      ? `${bester.richtig} richtig`
      : `${bester.richtig} / ${(aktuellerZustand && aktuellerZustand.einstellungen && aktuellerZustand.einstellungen.anzahl) || 10}`;
    $('#live-schnellster-stand').textContent = `${ziel}${bester.falsch ? ` · ${bester.falsch} ❌` : ''}`;
    const aufgEl = $('#live-schnellster-aufgabe');
    if (aufgEl) {
      aufgEl.innerHTML = bester.fertig ? '🏁 Fertig!' : (bester.aufgabe ? aufgabeHtml(bester.aufgabe) : '…');
    }
    kasten.classList.remove('versteckt');

    if (blitzId && blitzId === bester.id && typeof blitzOk === 'boolean') {
      kasten.classList.remove('ok', 'nok');
      void kasten.offsetWidth;
      kasten.classList.add(blitzOk ? 'ok' : 'nok');
      clearTimeout(schnellsterBlitzTimer);
      schnellsterBlitzTimer = setTimeout(() => kasten.classList.remove('ok', 'nok'), 450);
    }
  }

  function finaleFortschrittHtml(tnId, st, zielAnzahl, zeitModus, verlauf) {
    if (zeitModus) {
      return '';
    }
    if (zielAnzahl <= 20) {
      const idx = Number(st.index) || 0;
      const schritte = verlauf || [];
      return Array.from({ length: zielAnzahl }, (_, i) => {
        let cls = 'punkt';
        if (i < idx) {
          cls += schritte[i] === false ? ' falsch' : ' richtig';
        } else if (i === idx && !st.fertig) {
          cls += ' jetzt';
        }
        return `<span class="${cls}"></span>`;
      }).join('');
    }
    const prozent = Math.min(100, ((Number(st.index) || 0) / Math.max(1, zielAnzahl)) * 100);
    return `<div class="balken"><div style="width: ${prozent}%"></div></div>`;
  }

  function finaleArenaRendern(sp, entscheidungAufgabe = null) {
    const liste = $('#live-spiele-liste');
    const kasten = $('#live-schnellster');
    if (kasten) kasten.classList.add('versteckt');
    if (!liste || !sp) return;
    liste.className = 'live-spiele-liste finale-arena';
    liste.innerHTML = '';
    freilosLeisteRendern(liste, []);

    const zeitModus = istZeitModusAktiv();
    const zielAnzahl = (aktuellerZustand && aktuellerZustand.einstellungen && aktuellerZustand.einstellungen.anzahl) || 10;
    const keypad = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '⌫', '0', '⏭️']
      .map((z) => `<span>${z}</span>`).join('');

    sp.teilnehmer.forEach((tn, idx) => {
      if (idx === 1) {
        liste.insertAdjacentHTML('beforeend', finaleMitteHtml(sp.teilnehmer));
      }
      const eintrag = beamerStaende.get(tn.id) || {
        id: tn.id,
        richtig: 0,
        falsch: 0,
        index: 0,
        fertig: false,
        aufgabe: null,
      };
      const aufgabe = entscheidungAufgabe || eintrag.aufgabe;
      const ger = document.createElement('div');
      ger.className = 'finale-geraet';
      ger.id = `finale-geraet-${tn.id}`;
      ger.innerHTML = `
        <div class="finale-kopf">
          <div class="finale-spieler">
            <span>${tn.emoji}</span>
            <span>${escapeHtml(tn.name)}</span>
          </div>
        </div>
        <div class="finale-fortschritt fortschritt" id="finale-fortschritt-${tn.id}">
          ${entscheidungAufgabe
            ? '<span class="entscheidung-hinweis">⚡ Entscheidung – nächste richtige Antwort gewinnt!</span>'
            : finaleFortschrittHtml(tn.id, eintrag, zielAnzahl, zeitModus, finaleVerlauf.get(tn.id))}
        </div>
        <div class="finale-aufgabe-karte" id="finale-karte-${tn.id}">
          <div class="finale-aufgabe-text" id="finale-aufgabe-${tn.id}">${
            entscheidungAufgabe
              ? aufgabeHtml(entscheidungAufgabe)
              : eintrag.fertig ? '🏁 Fertig!' : (aufgabe ? aufgabeHtml(aufgabe) : '⏳')
          }</div>
          <div class="finale-aufgabe-status" id="finale-status-${tn.id}">${
            entscheidungAufgabe
              ? 'Entscheidungsaufgabe'
              : eintrag.fertig ? 'Alle Aufgaben gelöst' : (zeitModus ? 'Zeit-Challenge' : `Aufgabe ${Math.min(eintrag.index + 1, zielAnzahl)} von ${zielAnzahl}`)
          }</div>
        </div>
        <div class="finale-tastatur-deko" aria-hidden="true">${keypad}</div>
      `;
      liste.appendChild(ger);
    });
    finaleMitteAktualisieren(liste, Array.from(beamerStaende.values()));
  }

  function finaleBlitz(id, ok) {
    const ger = $(`#finale-geraet-${id}`);
    const karte = $(`#finale-karte-${id}`);
    if (!ger || !karte) return;
    ger.classList.remove('blitz-ok', 'blitz-nok');
    karte.classList.remove('ok', 'nok');
    void ger.offsetWidth;
    ger.classList.add(ok ? 'blitz-ok' : 'blitz-nok');
    karte.classList.add(ok ? 'ok' : 'nok');
    clearTimeout(finaleBlitzTimer.get(id));
    finaleBlitzTimer.set(id, setTimeout(() => {
      ger.classList.remove('blitz-ok', 'blitz-nok');
      karte.classList.remove('ok', 'nok');
    }, 550));
  }

  function finaleEntscheidungRendern(runde, aufgabenMap = {}) {
    if (!runde || !Array.isArray(runde.spiele) || !runde.spiele[0]) return;
    const sp = runde.spiele[0];
    $('#live-stufe').textContent = '🏆 Finale · ⚡ Entscheidung!';
    const uhr = $('#live-uhr');
    if (uhr) uhr.textContent = '⚡';
    zeigeScreen('screen-live');
    beamerStaende.clear();
    beamerStandSetzen(sp);
    finaleArenaRendern(sp, aufgabenMap[sp.id] || null);
  }

  function finaleEntscheidungFortschritt(daten) {
    if (!daten || (rolle !== 'leitung' && rolle !== 'zuschauer')) return;
    const liste = $('#live-spiele-liste');
    if (!liste || !liste.classList.contains('finale-arena')) return;
    finaleBlitz(daten.id, Boolean(daten.richtig));
    const statusEl = $(`#finale-status-${daten.id}`);
    if (statusEl && !daten.richtig) {
      statusEl.textContent = `❌ Falsch – ${daten.sperreSek || 3} s Sperre`;
    } else if (statusEl && daten.richtig) {
      statusEl.textContent = '🏆 Richtig – Finale gewonnen!';
    }
    if (daten.aufgabe) {
      $$('[id^="finale-aufgabe-"]').forEach((el) => {
        el.innerHTML = aufgabeHtml(daten.aufgabe);
      });
    }
  }

  function liveRendern(runde) {
    if (!runde) return;
    $('#live-stufe').textContent = rundeStufenName(runde.stufe, runde.nr);
    const liste = $('#live-spiele-liste');
    if (!liste) return;
    liste.innerHTML = '';
    beamerStaende.clear();
    finaleVerlauf.clear();

    const spiele = spieleSortieren(runde.spiele);
    spiele.forEach((sp) => beamerStandSetzen(sp));

    if (istFinaleLive(runde)) {
      finaleArenaRendern(spiele[0], null);
      return;
    }

    liste.className = 'live-spiele-liste spiele-raster';
    freilosLeisteRendern(liste, spiele);
    spiele.filter((sp) => !sp.freilos).forEach((sp, idx) => {
      const karte = document.createElement('div');
      karte.id = `live-spiel-${sp.id}`;
      const titel = `<div class="karte-titel">${spielTitel(sp, idx)}</div>`;
      if (sp.teilnehmer.length > 2) {
        karte.className = 'gruppen-karte';
        karte.innerHTML = `${sp.gruppeNr ? titel : ''}<div class="gruppen-liste" data-verhaeltnis="11">${sp.teilnehmer.map((tn) => `
          <div class="gruppen-zeile"><div class="gruppen-inhalt">
            <span class="gruppen-name">${tn.emoji} ${escapeHtml(tn.name)}</span>
            ${balkenHtml(sp.id, tn.id)}
            <span class="gruppen-wert" id="score-${sp.id}-${tn.id}">0</span>
          </div></div>`).join('')}</div>`;
      } else {
        const t1 = sp.teilnehmer[0] || { id: 't1', name: '-', emoji: '❓' };
        const t2 = sp.teilnehmer[1] || { id: 't2', name: '-', emoji: '❓' };
        karte.className = 'paar-karte';
        karte.innerHTML = `<div class="paar-inhalt">
          <div class="paar-zeile">
            ${paarSeiteHtml(t1)}
            <div class="paar-mitte"><span id="score-${sp.id}-${t1.id}">0</span><i>:</i><span id="score-${sp.id}-${t2.id}">0</span></div>
            ${paarSeiteHtml(t2, '', 'rechts')}
          </div>
          <div class="paar-balken">${balkenHtml(sp.id, t1.id)}${balkenHtml(sp.id, t2.id)}</div>
        </div>`;
      }
      liste.appendChild(karte);
      balkenAktualisieren(sp.id);
    });
    rasterAktivieren(liste);

    schnellsterAktualisieren();
  }

  function fortschrittAktualisieren(daten) {
    const { spiel, id, index, richtig, falsch } = daten;
    const istZeitModus = aktuellerZustand && aktuellerZustand.einstellungen && aktuellerZustand.einstellungen.art === 'zeit';
    const zielAnzahl = (aktuellerZustand && aktuellerZustand.einstellungen && aktuellerZustand.einstellungen.anzahl) || 10;

    // Beamer: aktuellen Stand & Aufgabe aktualisieren
    if (rolle === 'leitung' || rolle === 'zuschauer') {
      const eintrag = beamerStaende.get(id) || { id, spiel, name: '-', emoji: '👤', richtig: 0, falsch: 0, index: 0, fertig: false, zuletzt: 0, aufgabe: null };
      if (richtig > eintrag.richtig) eintrag.zuletzt = Date.now();
      if (typeof daten.letzteRichtig === 'boolean') {
        const liste = finaleVerlauf.get(id) || [];
        const schrittIdx = Math.max(0, (Number(index) || 1) - 1);
        liste[schrittIdx] = daten.letzteRichtig;
        finaleVerlauf.set(id, liste);
      }
      eintrag.richtig = richtig;
      eintrag.falsch = falsch;
      eintrag.index = index;
      eintrag.fertig = Boolean(daten.fertig);
      if ('aktuelleAufgabe' in daten) eintrag.aufgabe = daten.aktuelleAufgabe;
      beamerStaende.set(id, eintrag);

      const liveListe = $('#live-spiele-liste');
      if (liveListe && liveListe.classList.contains('finale-arena')) {
        finaleMitteAktualisieren(liveListe, Array.from(beamerStaende.values()));
        const fortEl = $(`#finale-fortschritt-${id}`);
        if (fortEl) {
          fortEl.innerHTML = finaleFortschrittHtml(id, eintrag, zielAnzahl, istZeitModus, finaleVerlauf.get(id));
        }
        const aufgEl = $(`#finale-aufgabe-${id}`);
        if (aufgEl) {
          aufgEl.innerHTML = eintrag.fertig ? '🏁 Fertig!' : (eintrag.aufgabe ? aufgabeHtml(eintrag.aufgabe) : '…');
        }
        const statusEl = $(`#finale-status-${id}`);
        if (statusEl) {
          statusEl.textContent = eintrag.fertig
            ? 'Alle Aufgaben gelöst'
            : (istZeitModus ? 'Zeit-Challenge' : `Aufgabe ${Math.min(index + 1, zielAnzahl)} von ${zielAnzahl}`);
        }
        if (typeof daten.letzteRichtig === 'boolean') finaleBlitz(id, daten.letzteRichtig);
      } else {
        balkenAktualisieren(spiel);
        schnellsterAktualisieren(id, daten.letzteRichtig);
      }
    }

    // Challenge-Anzeige am Handy aktualisieren
    if (rolle === 'kind' && meinTeilnehmer && istChallengeModeAktiv() && spiel === meinSpielId) {
      const eintrag = spielStaende.get(id);
      if (eintrag) {
        if (richtig > eintrag.richtig) eintrag.zuletzt = Date.now();
        eintrag.richtig = richtig;
        eintrag.falsch = falsch;
        eintrag.index = index;
        eintrag.fertig = Boolean(daten.fertig);
        challengeAnzeigeAktualisieren();
      }
    }
  }

  // -------------------------------------------------------------------
  // Ergebnis der Runde (Beamer)
  // -------------------------------------------------------------------
  function siegerGrundIcon(art) {
    switch (art) {
      case 'zusatzaufgabe': return '⚡';
      case 'los': return '🎲';
      case 'zeit':
      case 'strafzeit':
      case 'zeit_und_fehler':
      case 'letzter_punkt':
        return '⏱️';
      case 'fehler':
      case 'fehlerabzug':
        return '✓';
      default:
        return 'ℹ️';
    }
  }

  function ergebnisWertText(e, sp) {
    if (sp.freilos || e.freilos) return 'Freilos';
    if (e.kampflos && e.nichtAngetreten) return 'Verlassen';
    if (e.kampflos) return 'Kampflos weiter';
    if (e.nichtAngetreten) return 'Nicht angetreten';
    const zeitModus = istZeitModusAktiv();
    const fehlerTeil = e.falsch ? `, ${e.falsch} Fehler` : '';
    if (zeitModus) {
      const punkteTeil = e.punkte !== e.richtig ? ` → ${e.punkte} Pkt.` : '';
      return `${e.richtig} richtig${fehlerTeil}${punkteTeil}`;
    }
    return `${e.richtig} richtig${fehlerTeil} (${e.zeit} s)`;
  }

  function istLetzteRunde(runde) {
    if (!runde) return false;
    const einst = (aktuellerZustand && aktuellerZustand.einstellungen) || {};
    if (einst.format === 'sprint') return true;
    if (einst.format === 'liga' && runde.nr >= (einst.ligaRunden || 3)) return true;
    return runde.stufe === 'finale' || (Array.isArray(runde.spiele) && runde.spiele.some((sp) => sp.typ === 'finale'));
  }

  function entscheidungOffen(sp) {
    return Boolean(sp.entscheidung && !sp.entscheidung.geloestVon && !sp.entscheidung.losEntscheidung);
  }

  function siegerGrundHtml(sp) {
    if (entscheidungOffen(sp)) return '<div class="karte-grund">⚡ Entscheidung läuft …</div>';
    if (!sp.siegerGrund || !sp.siegerGrund.text) return '';
    return `<div class="karte-grund">${siegerGrundIcon(sp.siegerGrund.art)} ${escapeHtml(sp.siegerGrund.text)}</div>`;
  }

  // Fehler und Zeit – die Zahl der richtigen Aufgaben steht groß in der Mitte
  function ergebnisDetailText(e, sp) {
    if (e.kampflos || e.nichtAngetreten) return ergebnisWertText(e, sp);
    const fehler = `${e.falsch || 0} Fehler`;
    if (!istZeitModusAktiv()) return `${fehler} · ${String(e.zeit).replace('.', ',')} s`;
    return e.punkte !== e.richtig ? `${fehler} → ${e.punkte} Pkt.` : fehler;
  }

  function ergebnisSeiteHtml(sp, tn, klasse = '') {
    const e = (sp.ergebnis || []).find((x) => x.id === tn.id);
    const gewonnen = Boolean(e && e.platz === 1 && !entscheidungOffen(sp));
    const zusatz = e ? `<span class="paar-detail">${escapeHtml(ergebnisDetailText(e, sp))}</span>` : '';
    return paarSeiteHtml(tn, zusatz, `${klasse} ${gewonnen ? 'sieger' : (entscheidungOffen(sp) ? '' : 'verlierer')}`);
  }

  function ergebnisStandHtml(sp) {
    const werte = sp.teilnehmer.map((tn) => (sp.ergebnis || []).find((x) => x.id === tn.id));
    if (werte.some((e) => !e || e.kampflos)) return '–';
    return `<span>${werte[0].richtig}</span><i>:</i><span>${werte[1].richtig}</span>`;
  }

  function finaleErgebnisRendern(raster, sp) {
    const [t1, t2] = sp.teilnehmer;
    raster.innerHTML = `${ergebnisSeiteHtml(sp, t1)}${finaleMitteHtml(sp.teilnehmer)}${ergebnisSeiteHtml(sp, t2)}${siegerGrundHtml(sp)}`;
    finaleMitteAktualisieren(raster, sp.ergebnis || []);
  }

  function ergebnisRendern(runde) {
    if (!runde) return;
    const titelEl = $('#ergebnis-titel');
    if (titelEl) {
      titelEl.textContent = runde.stufe === 'finale' ? '🏆 Ergebnis des Finales' : 'Ergebnis der Runde';
    }
    const naechsteBtn = $('#btn-naechste-runde');
    if (naechsteBtn) {
      naechsteBtn.textContent = istLetzteRunde(runde) ? '🏆 Zur Siegerehrung ➔' : 'Nächste Runde ➔';
    }
    const raster = $('#ergebnis-spiele-raster');
    if (!raster) return;
    raster.innerHTML = '';

    freilosLeisteRendern(raster, runde.spiele);
    const spiele = runde.spiele.filter((sp) => !sp.freilos);
    raster.className = istFinaleLive(runde) ? 'spiele-raster finale-ergebnis' : 'spiele-raster';
    if (istFinaleLive(runde)) {
      finaleErgebnisRendern(raster, spiele[0]);
      return;
    }

    spiele.forEach((sp, idx) => {
      const karte = document.createElement('div');
      const erg = sp.ergebnis || [];
      const titel = `<div class="karte-titel">${spielTitel(sp, idx)}</div>`;
      if (sp.teilnehmer.length > 2) {
        karte.className = 'gruppen-karte';
        karte.innerHTML = `${sp.gruppeNr ? titel : ''}<div class="gruppen-liste" data-verhaeltnis="11">${erg.map((e) => {
          const tn = sp.teilnehmer.find((t) => t.id === e.id) || { name: e.id, emoji: '👤' };
          const klasse = e.raus ? ' raus' : (e.platz === 1 || runde.stufe === 'cut' ? ' sieger' : '');
          return `<div class="gruppen-zeile${klasse}"><div class="gruppen-inhalt ergebnis">
            <span class="gruppen-platz">${e.raus ? '✂️' : `${e.platz}.`}</span>
            <span class="gruppen-name">${tn.emoji} ${escapeHtml(tn.name)}</span>
            <span class="gruppen-detail">${escapeHtml(ergebnisWertText(e, sp))}</span>
          </div></div>`;
        }).join('')}</div>${siegerGrundHtml(sp)}`;
      } else {
        const [t1, t2] = sp.teilnehmer;
        karte.className = 'paar-karte';
        karte.innerHTML = `<div class="paar-inhalt">
          <div class="paar-zeile">
            ${ergebnisSeiteHtml(sp, t1)}
            <div class="paar-mitte">${ergebnisStandHtml(sp)}</div>
            ${ergebnisSeiteHtml(sp, t2, 'rechts')}
          </div>
          ${siegerGrundHtml(sp)}
        </div>`;
      }
      raster.appendChild(karte);
    });
    rasterAktivieren(raster);
  }

  // -------------------------------------------------------------------
  // Siegerehrung & Podest
  // -------------------------------------------------------------------
  function siegerehrungRendern(teilnehmer) {
    if (typeof Ton !== 'undefined') Ton.jubel();
    const titelElem = $('#siegerehrung-titel');
    if (titelElem) {
      titelElem.textContent = (aktuellerZustand && aktuellerZustand.titel) || 'Rechen-Turnier';
    }
    const grundElem = $('#siegerehrung-grund');
    const grund = aktuellerZustand && aktuellerZustand.siegerGrund;
    if (grundElem) {
      if (grund && grund.text) {
        grundElem.textContent = `${siegerGrundIcon(grund.art)} ${grund.text}`;
        grundElem.classList.remove('versteckt');
      } else {
        grundElem.textContent = '';
        grundElem.classList.add('versteckt');
      }
    }
    const sortiert = teilnehmer.slice().sort((a, b) => {
      const pA = Number.parseInt(a.platz) || 999;
      const pB = Number.parseInt(b.platz) || 999;
      return pA - pB;
    });

    const p1 = sortiert.find((t) => String(t.platz) === '1');
    const p2 = sortiert.find((t) => String(t.platz) === '2');
    const p3 = sortiert.find((t) => String(t.platz) === '3');

    $('#podest-emoji-1').textContent = p1 ? p1.emoji : '🥇';
    $('#podest-name-1').textContent = p1 ? p1.name : '-';
    $('#podest-emoji-2').textContent = p2 ? p2.emoji : '🥈';
    $('#podest-name-2').textContent = p2 ? p2.name : '-';
    const platz3Box = $('.podest-platz.platz-3');
    if (platz3Box) platz3Box.classList.toggle('versteckt', !p3);
    $('#podest-emoji-3').textContent = p3 ? p3.emoji : '🥉';
    $('#podest-name-3').textContent = p3 ? p3.name : '-';

    const tbody = $('#endrangliste tbody');
    if (tbody) {
      tbody.innerHTML = '';
      sortiert.forEach((t) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>Platz ${t.platz || '-'}</strong></td>
          <td>${t.emoji} ${escapeHtml(t.name)}</td>
        `;
        tbody.appendChild(tr);
      });
    }
  }

  function kindErgebnisDetailsRendern(ich) {
    const detailsElem = $('#kind-ergebnis-details');
    if (!detailsElem || !ich) return;
    const hatZahlen = typeof ich.richtig === 'number';
    const grundHtml = ich.siegerGrund && ich.siegerGrund.text
      ? `<p class="sieger-grund mt-1">${escapeHtml(ich.siegerGrund.text)}</p>`
      : '';
    if (!hatZahlen) {
      detailsElem.innerHTML = grundHtml;
      return;
    }
    detailsElem.innerHTML = `
      <p><strong>${ich.richtig || 0}</strong> richtig${ich.falsch ? `, <strong>${ich.falsch}</strong> Fehler` : ''}</p>
      ${ich.zeit && !istZeitModusAktiv() ? `<p class="grau klein">Zeit: ${ich.zeit} s</p>` : ''}
      ${grundHtml}
    `;
  }

  function rundenendeRendern(daten) {
    if (!aktuellerZustand) aktuellerZustand = { code: turnierCode };
    aktuellerZustand.phase = 'auswertung';
    if (daten && daten.runde) aktuellerZustand.runde = daten.runde;
    if (daten && daten.teilnehmer) aktuellerZustand.teilnehmer = daten.teilnehmer;
    if (daten && daten.ich) aktuellerZustand.ich = daten.ich;
    aktuellerZustand.siegerGrund = (daten && daten.siegerGrund) || null;

    countdownStoppen();
    sperreAufheben();
    spielStaende.clear();
    challengeAnzeigeVerstecken();
    antwortWarteschlange = [];
    warteschlangeAktiv = false;
    entscheidungSendet = false;
    istEntscheidung = false;
    meineAufgaben = [];
    meinSpielId = null;
    aufgabenIndex = 0;

    if (rolle === 'leitung' || rolle === 'zuschauer') {
      beamerStaende.clear();
      finaleVerlauf.clear();
      finaleBlitzTimer.forEach((t) => clearTimeout(t));
      finaleBlitzTimer.clear();
      clearTimeout(schnellsterBlitzTimer);
      const schnellster = $('#live-schnellster');
      if (schnellster) schnellster.classList.add('versteckt');
      if (rundenLiveTimer) { clearInterval(rundenLiveTimer); rundenLiveTimer = null; }
      zeigeScreen('screen-ergebnis');
      ergebnisRendern((daten && daten.runde) || (aktuellerZustand && aktuellerZustand.runde));
      // War vorher eine Entscheidung offen, ist der Knopf noch gesperrt
      const btn = $('#btn-naechste-runde');
      if (btn) btn.disabled = false;
    } else if (rolle === 'kind') {
      const ich = (daten && daten.ich) || (aktuellerZustand && aktuellerZustand.ich);
      if (uebungsModus === 'ausgeschieden') return;

      const warFreilosUebung = uebungsModus === 'freilos';
      const geuebtR = uebungRichtig;
      const geuebtF = uebungFalsch;
      if (warFreilosUebung) uebungBeenden(false);
      if (rundenLiveTimer) { clearInterval(rundenLiveTimer); rundenLiveTimer = null; }

      const ergUebBtn = $('#btn-ergebnis-ueben');
      if (ergUebBtn) ergUebBtn.classList.add('versteckt');

      if (ich && ich.ausgang === 'zuschauer') {
        zeigeScreen('screen-warten');
        $('#warten-status').textContent = 'Runde beendet – du bist ausgeschieden und schaust zu.';
        $('#warten-gegner-info').classList.add('versteckt');
        const uebBtn = $('#btn-warten-ueben');
        if (uebBtn) {
          uebBtn.textContent = '🏋️ Weiterüben (ohne Wertung)';
          uebBtn.classList.remove('versteckt');
        }
        return;
      }

      zeigeScreen('screen-kind-ergebnis');
      if (ich) {
        const ausgang = ich.ausgang || (ich.weiter ? 'gewonnen' : 'verloren');
        if (ausgang === 'freilos') {
          $('#kind-ergebnis-emoji').textContent = '✨';
          $('#kind-ergebnis-titel').textContent = 'Freilos!';
          $('#kind-ergebnis-nachricht').textContent = 'Du bist automatisch eine Runde weiter!';
          const detailsElem = $('#kind-ergebnis-details');
          if (detailsElem) {
            detailsElem.innerHTML = warFreilosUebung && (geuebtR + geuebtF > 0)
              ? `<p>Ohne Wertung mitgerechnet: <strong>${geuebtR}</strong> richtig${geuebtF ? `, <strong>${geuebtF}</strong> Fehler` : ''}</p>`
              : '<p class="grau klein">In der nächsten Runde rechnest du regulär mit.</p>';
          }
          return;
        }
        if (ausgang === 'gewonnen') {
          $('#kind-ergebnis-emoji').textContent = '🎉';
          $('#kind-ergebnis-titel').textContent = 'Gewonnen!';
          $('#kind-ergebnis-nachricht').textContent = 'Du bist weiter!';
        } else if (ausgang === 'weiter') {
          $('#kind-ergebnis-emoji').textContent = '🎉';
          $('#kind-ergebnis-titel').textContent = 'Du bist weiter!';
          $('#kind-ergebnis-nachricht').textContent = `Platz ${ich.spielPlatz || ich.platz || '-'} – du hast den Cut geschafft.`;
        } else if (ausgang === 'gruppe') {
          $('#kind-ergebnis-emoji').textContent = '👏';
          $('#kind-ergebnis-titel').textContent = 'Runde beendet!';
          $('#kind-ergebnis-nachricht').textContent = `Platz ${ich.spielPlatz || ich.platz || '-'} in deiner Gruppe – ${ich.punkte || 0} Punkte`;
        } else if (ausgang === 'liga') {
          $('#kind-ergebnis-emoji').textContent = '👏';
          $('#kind-ergebnis-titel').textContent = 'Runde beendet!';
          $('#kind-ergebnis-nachricht').textContent = `Runde abgeschlossen! Platz ${ich.spielPlatz || ich.platz || '-'}`;
        } else {
          $('#kind-ergebnis-emoji').textContent = '👏';
          $('#kind-ergebnis-titel').textContent = 'Stark gekämpft!';
          $('#kind-ergebnis-nachricht').textContent = 'Du scheidest aus und schaust jetzt zu.';
          if (ergUebBtn) ergUebBtn.classList.remove('versteckt');
        }
        kindErgebnisDetailsRendern(ich);
      }
    }
  }

  function turnierendeRendern(daten) {
    countdownStoppen();
    sperreAufheben();
    spielStaende.clear();
    beamerStaende.clear();
    finaleVerlauf.clear();
    finaleBlitzTimer.forEach((t) => clearTimeout(t));
    finaleBlitzTimer.clear();
    clearTimeout(schnellsterBlitzTimer);
    challengeAnzeigeVerstecken();
    antwortWarteschlange = [];
    warteschlangeAktiv = false;
    entscheidungSendet = false;
    istEntscheidung = false;
    meineAufgaben = [];
    meinSpielId = null;
    aufgabenIndex = 0;
    if (uebungsModus) uebungBeenden(false);
    if (rundenLiveTimer) { clearInterval(rundenLiveTimer); rundenLiveTimer = null; }
    if (!aktuellerZustand) aktuellerZustand = { code: turnierCode };
    aktuellerZustand.phase = 'ende';
    if (daten && daten.teilnehmer) aktuellerZustand.teilnehmer = daten.teilnehmer;
    if (daten && daten.ich) aktuellerZustand.ich = daten.ich;
    aktuellerZustand.siegerGrund = (daten && daten.siegerGrund) || null;

    const schnellster = $('#live-schnellster');
    if (schnellster) schnellster.classList.add('versteckt');
    const ergUebBtn = $('#btn-ergebnis-ueben');
    if (ergUebBtn) ergUebBtn.classList.add('versteckt');
    const wartUebBtn = $('#btn-warten-ueben');
    if (wartUebBtn) wartUebBtn.classList.add('versteckt');

    if (rolle === 'leitung' || rolle === 'zuschauer') {
      zeigeScreen('screen-siegerehrung');
      siegerehrungRendern((daten && daten.teilnehmer) || (aktuellerZustand && aktuellerZustand.teilnehmer) || []);
    } else if (rolle === 'kind') {
      zeigeScreen('screen-kind-ergebnis');
      $('#kind-ergebnis-emoji').textContent = '🏆';
      $('#kind-ergebnis-titel').textContent = 'Turnier beendet!';
      let meinPlatz = null;
      if (daten && daten.teilnehmer && meinTeilnehmer) {
        const tn = daten.teilnehmer.find((t) => t.id === meinTeilnehmer.id);
        if (tn) meinPlatz = tn.platz;
      }
      $('#kind-ergebnis-nachricht').textContent = meinPlatz ? `Du hast Platz ${meinPlatz} erreicht!` : 'Tolle Leistung!';
      const detailsElem = $('#kind-ergebnis-details');
      if (detailsElem) {
        detailsElem.innerHTML = '<p class="text-gruen fett">Danke fürs Mitmachen!</p>';
      }
    }
  }

  // -------------------------------------------------------------------
  // Kind: Rechnen & Eingabe
  // -------------------------------------------------------------------
  function gegnerBadgeVorbereiten() {
    const badge = $('#turnier-gegner-badge');
    gegnerEmoji = '';
    if (!badge) return;
    badge.textContent = istEntscheidung ? '⚡' : '';
  }

  function challengeAnzeigeVerstecken() {
    const el = $('#challenge-anzeige');
    if (el) {
      el.classList.add('versteckt');
      el.textContent = '';
    }
  }

  function challengeAnzeigeAktualisieren() {
    const el = $('#challenge-anzeige');
    if (!el) return;
    if (!istChallengeModeAktiv() || istEntscheidung || rolle !== 'kind' || !meinTeilnehmer || spielStaende.size < 2) {
      challengeAnzeigeVerstecken();
      return;
    }

    const zeitModus = istZeitModusAktiv();
    if (spielStaende.size === 2) {
      let gegner = null;
      for (const eintrag of spielStaende.values()) {
        if (eintrag.id !== meinTeilnehmer.id) {
          gegner = eintrag;
          break;
        }
      }
      if (!gegner) {
        challengeAnzeigeVerstecken();
        return;
      }
      el.textContent = zeitModus
        ? `⚔️ ${gegner.emoji} ${gegner.name}: ${gegner.richtig} richtig`
        : `⚔️ ${gegner.emoji} ${gegner.name}: ${gegner.richtig} / ${rundeAufgabenAnzahl}${gegner.fertig ? ' ✓' : ''}`;
      el.classList.remove('versteckt');
      return;
    }

    const sortiert = Array.from(spielStaende.values()).sort((a, b) => {
      if (b.richtig !== a.richtig) return b.richtig - a.richtig;
      if (a.falsch !== b.falsch) return a.falsch - b.falsch;
      return (a.zuletzt || 0) - (b.zuletzt || 0);
    });
    const bester = sortiert[0];
    if (!bester || bester.richtig <= 0) {
      el.textContent = '👑 Führend: –';
    } else if (bester.id === meinTeilnehmer.id) {
      el.textContent = `👑 Du führst! (${bester.richtig})`;
    } else {
      el.textContent = `👑 Führend: ${bester.emoji} ${bester.name} (${bester.richtig})`;
    }
    el.classList.remove('versteckt');
  }

  function challengeVorbereiten() {
    spielStaende.clear();
    if (!istChallengeModeAktiv() || istEntscheidung || rolle !== 'kind' || !meinTeilnehmer) {
      challengeAnzeigeVerstecken();
      return;
    }
    const runde = aktuellerZustand && aktuellerZustand.runde;
    const sp = runde && runde.spiele
      && runde.spiele.find((s) => (meinSpielId && s.id === meinSpielId) || (s.teilnehmer && s.teilnehmer.some((t) => t.id === meinTeilnehmer.id)));
    if (sp && Array.isArray(sp.teilnehmer)) {
      sp.teilnehmer.forEach((tn) => {
        const st = (sp.stand && sp.stand[tn.id]) || {};
        spielStaende.set(tn.id, {
          id: tn.id,
          name: tn.name || '-',
          emoji: tn.emoji || '👤',
          richtig: Number(st.richtig) || 0,
          falsch: Number(st.falsch) || 0,
          index: Number(st.index) || 0,
          fertig: Boolean(st.fertigUm),
          zuletzt: Number(st.letzterPunktUm) || 0,
        });
      });
    }
    challengeAnzeigeAktualisieren();
  }

  function istNegativAktiv() {
    return Boolean(aktuellerZustand && aktuellerZustand.einstellungen && aktuellerZustand.einstellungen.negativ);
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

  function eingabeAnzeigen() {
    const l = $('#luecke');
    if (l) l.textContent = aktuelleEingabe.replace('-', '−');
    const minusBtn = $('#minus-taste');
    if (minusBtn) minusBtn.classList.toggle('an', aktuelleEingabe.startsWith('-'));
    aufgabeEinpassen();
  }

  function vorzeichenToggeln() {
    if (tastaturGesperrt || !istNegativAktiv()) return;
    const screen = $('#screen-rechnen');
    if (!screen || !screen.classList.contains('aktiv')) return;
    if (istEntscheidung && entscheidungSendet) return;
    aktuelleEingabe = aktuelleEingabe.startsWith('-') ? aktuelleEingabe.slice(1) : `-${aktuelleEingabe}`;
    eingabeAnzeigen();
    if (typeof Ton !== 'undefined') Ton.klick();
  }

  function rechnenVorbereiten() {
    sperreAufheben();
    antwortWarteschlange = [];
    warteschlangeAktiv = false;
    entscheidungSendet = false;
    aktuelleEingabe = '';
    clearTimeout(blitzTimer);
    const karte = $('#aufgabe-karte');
    if (karte) karte.classList.remove('ok', 'nok');
    const b = $('#blitz');
    if (b) b.className = 'blitz';

    const einstellungen = (aktuellerZustand && aktuellerZustand.einstellungen) || {};
    const zeitModus = istZeitModusAktiv();
    rundeAufgabenAnzahl = Number(einstellungen.anzahl) || meineAufgaben.length || 10;

    const tastatur = $('#tastatur');
    if (tastatur) tastatur.classList.toggle('mit-minus', istNegativAktiv());
    const minusBtn = $('#minus-taste');
    if (minusBtn) {
      minusBtn.classList.toggle('versteckt', !istNegativAktiv());
      minusBtn.classList.remove('an');
    }

    const fort = $('#fortschritt');
    if (fort) {
      if (istEntscheidung) {
        fort.innerHTML = '<span class="entscheidung-hinweis">⚡ Entscheidung</span>';
      } else if (!zeitModus && rundeAufgabenAnzahl <= 20) {
        fort.innerHTML = Array.from({ length: rundeAufgabenAnzahl }, () => '<span class="punkt"></span>').join('');
      } else {
        fort.innerHTML = '<div class="balken"><div></div></div>';
      }
    }

    const btnUeberspringen = $('#ueberspringen');
    if (btnUeberspringen) {
      btnUeberspringen.classList.toggle('unsichtbar', istEntscheidung);
      btnUeberspringen.disabled = istEntscheidung;
    }

    gegnerBadgeVorbereiten();
    challengeVorbereiten();
    const uebBtn = $('#btn-uebung-beenden');
    if (uebBtn) uebBtn.classList.toggle('versteckt', !uebungsModus);
  }

  function uebungNaechsteAufgabe() {
    if (!uebungsModus || !uebungsGen) return;
    uebungsAufgabe = uebungsGen();
    aktuelleEingabe = '';
    const t = Aufgaben.teile(uebungsAufgabe);
    const luecke = `<span class="luecke" id="luecke">${aktuelleEingabe}</span>`;
    const zahl = (n, mitKlammer = false) => (n === null ? luecke : Aufgaben.zahlText(n, mitKlammer));
    const aufgEl = $('#aufgabe');
    if (aufgEl) {
      aufgEl.innerHTML = `${zahl(t.a, false)} ${t.zeichen} ${zahl(t.b, true)} = ${zahl(t.c, false)}`;
    }
    eingabeAnzeigen();
    zaehlerAktualisieren();
  }

  function uebungStarten(grund, startUm = null, dauerMs = null) {
    if (typeof Aufgaben === 'undefined' || !Aufgaben.erzeuger) return;
    countdownStoppen();
    uebungsModus = grund; // 'freilos' | 'ausgeschieden'
    const einst = (aktuellerZustand && aktuellerZustand.einstellungen) || {};
    uebungsGen = Aufgaben.erzeuger({
      ops: Array.isArray(einst.ops) && einst.ops.length ? einst.ops : ['+'],
      raum: Number(einst.raum) || 10,
      negativ: Boolean(einst.negativ),
      einsetzen: Boolean(einst.einsetzen),
    });
    uebungRichtig = 0;
    uebungFalsch = 0;
    uebungsAufgabe = null;

    rechnenVorbereiten();
    const fort = $('#fortschritt');
    if (fort) {
      fort.innerHTML = grund === 'freilos'
        ? '<span class="uebung-hinweis">✨ Freilos · Üben (ohne Wertung)</span>'
        : '<span class="uebung-hinweis">🏋️ Übungsmodus · ohne Wertung</span>';
    }
    const badge = $('#turnier-gegner-badge');
    if (badge) badge.textContent = '';
    challengeAnzeigeVerstecken();
    const btnUeberspringen = $('#ueberspringen');
    if (btnUeberspringen) {
      btnUeberspringen.classList.remove('unsichtbar');
      btnUeberspringen.disabled = false;
    }

    zeigeScreen('screen-rechnen');
    uebungNaechsteAufgabe();

    if (grund === 'freilos' && startUm && dauerMs) {
      rundenUhrStarten(startUm, dauerMs);
    } else {
      if (rundenLiveTimer) { clearInterval(rundenLiveTimer); rundenLiveTimer = null; }
      const uhr = $('#uhr');
      if (uhr) uhr.textContent = '∞';
    }
  }

  function uebungBeenden(zuWarten = true) {
    uebungsModus = false;
    uebungsGen = null;
    uebungsAufgabe = null;
    const uebBtn = $('#btn-uebung-beenden');
    if (uebBtn) uebBtn.classList.add('versteckt');
    if (rundenLiveTimer) { clearInterval(rundenLiveTimer); rundenLiveTimer = null; }
    if (zuWarten) {
      zeigeScreen('screen-warten');
      const istAusgeschieden = aktuellerZustand && aktuellerZustand.ich && !aktuellerZustand.ich.aktiv;
      if (istAusgeschieden) {
        $('#warten-status').textContent = 'Du bist ausgeschieden und schaust zu.';
        $('#warten-gegner-info').classList.add('versteckt');
        const wBtn = $('#btn-warten-ueben');
        if (wBtn) {
          wBtn.textContent = '🏋️ Weiterüben (ohne Wertung)';
          wBtn.classList.remove('versteckt');
        }
      } else {
        $('#warten-status').textContent = 'Warte auf den Start durch die Lehrkraft …';
        if (aktuellerZustand && aktuellerZustand.runde) kindGegnerInfoRendern(aktuellerZustand.runde);
      }
    }
  }

  function rechnenStarten(startUm, dauerMs) {
    if (uebungsModus) uebungBeenden(false);
    countdownStoppen();
    rechnenVorbereiten();
    zeigeScreen('screen-rechnen');
    aufgabeZeigen();
    rundenUhrStarten(startUm, dauerMs);
  }

  function zaehlerAktualisieren() {
    const el = $('#zaehler');
    if (!el || tastaturGesperrt) return;
    if (uebungsModus) {
      el.textContent = `✅ ${uebungRichtig}   ❌ ${uebungFalsch}`;
    } else if (istEntscheidung) {
      el.textContent = '⚡ Entscheidung – wer zuerst richtig rechnet, gewinnt!';
    } else if (istZeitModusAktiv()) {
      el.textContent = `✅ ${meinRichtig}   ❌ ${meinFalsch}`;
    } else {
      const gesamt = rundeAufgabenAnzahl || meineAufgaben.length;
      el.textContent = `Aufgabe ${Math.min(aufgabenIndex + 1, gesamt)} von ${gesamt}`;
    }
  }

  function aufgabeZeigen() {
    if (uebungsModus) { uebungNaechsteAufgabe(); return; }
    const zeitModus = istZeitModusAktiv();
    if (!istEntscheidung && !zeitModus && aufgabenIndex >= rundeAufgabenAnzahl) {
      zeigeScreen('screen-warten');
      $('#warten-status').textContent = 'Du hast alle Aufgaben gelöst! Warte auf das Rundenende …';
      return;
    }
    if (aufgabenIndex >= meineAufgaben.length) {
      zeigeScreen('screen-warten');
      $('#warten-status').textContent = 'Geschafft! Warte auf das Rundenende …';
      return;
    }

    aktuelleEingabe = '';
    const auf = meineAufgaben[aufgabenIndex];
    if (!auf) return;

    const luecke = `<span class="luecke" id="luecke">${aktuelleEingabe}</span>`;
    const zeichen = Aufgaben.ZEICHEN[auf.op] || auf.op;
    const zahl = (n, mitKlammer = false) => (n === null ? luecke : Aufgaben.zahlText(n, mitKlammer));
    const aufgEl = $('#aufgabe');
    if (aufgEl) {
      aufgEl.innerHTML = `${zahl(auf.a, false)} ${zeichen} ${zahl(auf.b, true)} = ${zahl(auf.c, false)}`;
    }
    eingabeAnzeigen();

    if (!istEntscheidung && !zeitModus) {
      $$('#fortschritt .punkt').forEach((p, i) => p.classList.toggle('jetzt', i === aufgabenIndex));
      const balken = $('#fortschritt .balken');
      if (balken && balken.firstElementChild && rundeAufgabenAnzahl > 0) {
        balken.firstElementChild.style.width = `${(aufgabenIndex / rundeAufgabenAnzahl) * 100}%`;
      }
    }

    zaehlerAktualisieren();
  }

  function blitz(ok) {
    const b = $('#blitz');
    const k = $('#aufgabe-karte');
    if (b) {
      b.className = `blitz ${ok ? 'ok' : 'nok'}`;
      requestAnimationFrame(() => { b.className = 'blitz'; });
    }
    if (k) {
      k.classList.remove('ok', 'nok');
      k.classList.add(ok ? 'ok' : 'nok');
      clearTimeout(blitzTimer);
      blitzTimer = setTimeout(() => k.classList.remove('ok', 'nok'), 250);
    }
  }

  function zifferTippen(z) {
    if (tastaturGesperrt) return;
    const screen = $('#screen-rechnen');
    if (!screen || !screen.classList.contains('aktiv')) return;
    if (istEntscheidung && entscheidungSendet) return;

    if (uebungsModus) {
      if (!uebungsAufgabe) return;
      aktuelleEingabe += String(z);
      eingabeAnzeigen();
      if (typeof Ton !== 'undefined') Ton.klick();
      const zielStellen = String(Math.abs(uebungsAufgabe.loesung)).length;
      if (aktuelleEingabe.replace('-', '').length >= zielStellen) {
        const roh = Number(aktuelleEingabe);
        const wert = roh === 0 ? 0 : roh;
        const ok = wert === uebungsAufgabe.loesung;
        if (ok) { uebungRichtig++; if (typeof Ton !== 'undefined') Ton.richtig(); }
        else { uebungFalsch++; if (typeof Ton !== 'undefined') Ton.falsch(); }
        blitz(ok);
        uebungNaechsteAufgabe();
      }
      return;
    }

    const auf = meineAufgaben[aufgabenIndex];
    if (!auf) return;

    aktuelleEingabe += String(z);
    eingabeAnzeigen();

    if (typeof Ton !== 'undefined') Ton.klick();

    const zielStellen = Math.max(1, Number(auf.stellen) || 1);
    if (aktuelleEingabe.replace('-', '').length >= zielStellen) {
      const roh = Number(aktuelleEingabe);
      const wert = roh === 0 ? 0 : roh;
      aktuelleEingabe = '';
      eingabeAnzeigen();
      eingabeAbschicken(wert);
    }
  }

  function zifferZurueck() {
    if (tastaturGesperrt) return;
    const screen = $('#screen-rechnen');
    if (!screen || !screen.classList.contains('aktiv')) return;
    if (istEntscheidung && entscheidungSendet) return;
    if (!aktuelleEingabe) return;

    aktuelleEingabe = aktuelleEingabe.slice(0, -1);
    eingabeAnzeigen();
  }

  function aufgabeUeberspringen() {
    if (tastaturGesperrt || istEntscheidung) return;
    const screen = $('#screen-rechnen');
    if (!screen || !screen.classList.contains('aktiv')) return;

    if (uebungsModus) {
      if (!uebungsAufgabe) return;
      aktuelleEingabe = '';
      eingabeAnzeigen();
      uebungFalsch++;
      if (typeof Ton !== 'undefined') Ton.falsch();
      blitz(false);
      uebungNaechsteAufgabe();
      return;
    }

    const auf = meineAufgaben[aufgabenIndex];
    if (!auf) return;

    aktuelleEingabe = '';
    eingabeAnzeigen();
    if (typeof Ton !== 'undefined') Ton.klick();
    eingabeAbschicken(null);
  }

  function eingabeAbschicken(wert) {
    if (istEntscheidung) {
      entscheidungSendet = true;
      antwortWarteschlange.push({
        spiel: meinSpielId,
        index: aufgabenIndex,
        wert,
        entscheidung: true,
      });
      warteschlangeAbarbeiten();
      return;
    }

    const index = aufgabenIndex;
    aufgabenIndex++;
    antwortWarteschlange.push({
      spiel: meinSpielId,
      index,
      wert,
      entscheidung: false,
    });
    warteschlangeAbarbeiten();

    const zeitModus = istZeitModusAktiv();
    if (!zeitModus && aufgabenIndex >= rundeAufgabenAnzahl) {
      zeigeScreen('screen-warten');
      $('#warten-status').textContent = 'Du hast alle Aufgaben gelöst! Warte auf das Rundenende …';
    } else if (aufgabenIndex >= meineAufgaben.length) {
      zeigeScreen('screen-warten');
      $('#warten-status').textContent = 'Geschafft! Warte auf das Rundenende …';
    } else {
      aufgabeZeigen();
    }
  }

  let sperreTimer = null;
  function sperreAufheben() {
    if (sperreTimer) {
      clearInterval(sperreTimer);
      sperreTimer = null;
    }
    tastaturGesperrt = false;
    const tastatur = $('#tastatur');
    if (tastatur) tastatur.classList.remove('gesperrt');
  }

  function sperreAktivieren(sekunden) {
    sperreAufheben();
    tastaturGesperrt = true;
    const tastatur = $('#tastatur');
    if (tastatur) tastatur.classList.add('gesperrt');
    const el = $('#zaehler');
    let rest = Math.max(1, sekunden);
    if (el) el.textContent = `⏳ Sperre (${rest} s)`;
    sperreTimer = setInterval(() => {
      rest--;
      if (rest > 0) {
        if (el) el.textContent = `⏳ Sperre (${rest} s)`;
      } else {
        sperreAufheben();
        zaehlerAktualisieren();
      }
    }, 1000);
  }

  async function antwortSendenMitRetry(item, versuch = 0) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
    try {
      return await fetch(`/api/turnier/${turnierCode}/antwort`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${meinTeilnehmer.schluessel}`,
        },
        body: JSON.stringify({
          spiel: item.spiel,
          index: item.index,
          wert: item.wert,
        }),
        signal: controller ? controller.signal : undefined,
      });
    } catch (err) {
      if (versuch < 1 && item.spiel === meinSpielId && (!aktuellerZustand || aktuellerZustand.phase === 'laeuft' || aktuellerZustand.phase === 'entscheidung' || aktuellerZustand.phase === 'countdown')) {
        return antwortSendenMitRetry(item, versuch + 1);
      }
      throw err;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  async function warteschlangeAbarbeiten() {
    if (warteschlangeAktiv) return;
    warteschlangeAktiv = true;

    try {
      while (antwortWarteschlange.length > 0) {
        const item = antwortWarteschlange.shift();
        if (!item || !meinTeilnehmer || !turnierCode) continue;
        if (item.spiel !== meinSpielId) continue;

        try {
          const res = await antwortSendenMitRetry(item);
          if (!res.ok) {
            if (item.entscheidung) {
              entscheidungSendet = false;
              aufgabeZeigen();
            }
            continue;
          }

          const daten = await res.json();
          if (item.spiel !== meinSpielId) continue;

          if (daten.gesperrt) {
            if (typeof Ton !== 'undefined') Ton.falsch();
            blitz(false);
            if (daten.aufgabeNeu) {
              meineAufgaben = [daten.aufgabeNeu];
              aufgabenIndex = 0;
            }
            sperreAktivieren(daten.restSek || 3);
            if (item.entscheidung) {
              entscheidungSendet = false;
              aufgabeZeigen();
            }
            continue;
          }

          if (daten.ignoriert) {
            if (daten.fertig) {
              zeigeScreen('screen-warten');
              $('#warten-status').textContent = 'Du hast alle Aufgaben gelöst! Warte auf das Rundenende …';
            } else if (antwortWarteschlange.length === 0 && typeof daten.aktuellerIndex === 'number') {
              aufgabenIndex = daten.aktuellerIndex;
              if (daten.naechste) meineAufgaben[aufgabenIndex] = daten.naechste;
              if (aufgabenIndex >= meineAufgaben.length) {
                zeigeScreen('screen-warten');
                $('#warten-status').textContent = 'Geschafft! Warte auf das Rundenende …';
              } else if ($('#screen-rechnen').classList.contains('aktiv')) {
                aufgabeZeigen();
              }
            }
            if (item.entscheidung) entscheidungSendet = false;
            continue;
          }

          if (daten.richtig === true) {
            meinRichtig++;
            if (typeof Ton !== 'undefined') Ton.richtig();
            blitz(true);
          } else if (daten.richtig === false) {
            meinFalsch++;
            if (typeof Ton !== 'undefined') Ton.falsch();
            blitz(false);
          }

          if (!item.entscheidung && !istZeitModusAktiv()) {
            const p = $$('#fortschritt .punkt')[item.index];
            if (p) p.classList.add(daten.richtig ? 'richtig' : 'falsch');
          }
          if (istZeitModusAktiv() && $('#screen-rechnen').classList.contains('aktiv')) {
            zaehlerAktualisieren();
          }

          if (daten.naechste && typeof daten.index === 'number') {
            meineAufgaben[daten.index] = daten.naechste;
          }

          if (daten.entscheidungGewonnen || daten.fertig) {
            zeigeScreen('screen-warten');
            $('#warten-status').textContent = daten.entscheidungGewonnen
              ? 'Geschafft! Auswertung läuft …'
              : 'Du hast alle Aufgaben gelöst! Warte auf das Rundenende …';
          }
          if (item.entscheidung) entscheidungSendet = false;
        } catch (err) {
          if (item.entscheidung) {
            entscheidungSendet = false;
            aufgabeZeigen();
          }
        }
      }
    } finally {
      warteschlangeAktiv = false;
      entscheidungSendet = false;
    }
  }

  // -------------------------------------------------------------------
  // API-Helfer
  // -------------------------------------------------------------------
  async function befehlSenden(befehl, daten = {}) {
    if (!turnierCode || !leitungSchluessel) return;
    try {
      const res = await fetch(`/api/turnier/${turnierCode}/befehl`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${leitungSchluessel}`,
        },
        body: JSON.stringify({ befehl, ...daten }),
      });
      if (!res.ok) {
        const err = await res.json();
        alert(err.fehler || 'Befehl fehlgeschlagen');
      }
    } catch (e) {
      alert('Netzwerkfehler');
    }
  }

  function rundeStufenName(stufe, nr) {
    switch (stufe) {
      case 'sprint': return 'Sprint';
      case 'cut': {
        const format = aktuellerZustand && aktuellerZustand.einstellungen && aktuellerZustand.einstellungen.format;
        return `Cut ${format === 'cut40' ? 40 : 50} % (Runde ${nr})`;
      }
      case 'finale': return '🏆 Finale';
      case 'halbfinale': return 'Halbfinale';
      case 'viertelfinale': return 'Viertelfinale';
      case 'achtelfinale': return 'Achtelfinale';
      case 'gruppe': return `Gruppenphase (Runde ${nr})`;
      case 'liga': return `Liga (Runde ${nr})`;
      default: return `Runde ${nr}`;
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  // -------------------------------------------------------------------
  // Initialisierung & UI-Events
  // -------------------------------------------------------------------
  function initRechenarten() {
    const kasten = $('#turnier-ops');
    if (!kasten) return;
    kasten.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const aktiv = kasten.querySelectorAll('.chip.gewaehlt');
        if (chip.classList.contains('gewaehlt') && aktiv.length <= 1) return;
        chip.classList.toggle('gewaehlt');
      });
    });
  }

  function initEmojiRaster() {
    const raster = $('#kind-emoji-raster');
    if (!raster) return;
    raster.innerHTML = '';
    EMOJIS.forEach((em, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `emoji-knopf ${idx === 0 ? 'gewaehlt' : ''}`;
      btn.textContent = em;
      btn.dataset.emoji = em;
      btn.addEventListener('click', () => {
        raster.querySelectorAll('.emoji-knopf').forEach((b) => b.classList.remove('gewaehlt'));
        btn.classList.add('gewaehlt');
      });
      raster.appendChild(btn);
    });
  }

  function storageSpeichern(art, daten) {
    try {
      localStorage.setItem(`turnier-${art}`, JSON.stringify(daten));
      sessionStorage.setItem(`turnier-${art}`, JSON.stringify(daten));
    } catch (e) {}
  }

  function storageLaden(art) {
    try {
      const s = sessionStorage.getItem(`turnier-${art}`) || localStorage.getItem(`turnier-${art}`);
      return s ? JSON.parse(s) : null;
    } catch (e) {
      return null;
    }
  }

  function storageLoeschen() {
    try {
      localStorage.removeItem('turnier-teilnehmer');
      sessionStorage.removeItem('turnier-teilnehmer');
    } catch (e) {}
  }

  function leitungStorageLoeschen() {
    try {
      localStorage.removeItem('turnier-leitung');
      sessionStorage.removeItem('turnier-leitung');
    } catch (e) {}
  }

  async function turnierExistenzPruefen(code) {
    if (!code) return 'nicht_gefunden';
    try {
      const res = await fetch(`/api/turnier/${encodeURIComponent(code)}`, { cache: 'no-store' });
      if (res.status === 404) return 'nicht_gefunden';
      return res.ok ? 'ok' : 'netzwerk';
    } catch (e) {
      return 'netzwerk';
    }
  }

  function allesZuruecksetzen(zuBeitritt = false, hinweis = '') {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (rundenLiveTimer) {
      clearInterval(rundenLiveTimer);
      rundenLiveTimer = null;
    }
    countdownStoppen();
    sperreAufheben();
    spielStaende.clear();
    beamerStaende.clear();
    finaleVerlauf.clear();
    finaleBlitzTimer.forEach((t) => clearTimeout(t));
    finaleBlitzTimer.clear();
    clearTimeout(schnellsterBlitzTimer);
    challengeAnzeigeVerstecken();
    antwortWarteschlange = [];
    warteschlangeAktiv = false;
    entscheidungSendet = false;
    istEntscheidung = false;
    uebungsModus = false;
    uebungsGen = null;
    uebungsAufgabe = null;

    const schnellster = $('#live-schnellster');
    if (schnellster) schnellster.classList.add('versteckt');
    const wartUeb = $('#btn-warten-ueben');
    if (wartUeb) wartUeb.classList.add('versteckt');
    const ergUeb = $('#btn-ergebnis-ueben');
    if (ergUeb) ergUeb.classList.add('versteckt');
    const uebBeenden = $('#btn-uebung-beenden');
    if (uebBeenden) uebBeenden.classList.add('versteckt');

    const offlineBalken = $('#offline-balken');
    if (offlineBalken) offlineBalken.classList.add('versteckt');

    leitungStorageLoeschen();
    storageLoeschen();

    rolle = 'gast';
    turnierCode = null;
    leitungSchluessel = null;
    meinTeilnehmer = null;
    aktuellerZustand = null;
    meinSpielId = null;
    meineAufgaben = [];
    aufgabenIndex = 0;
    aktuelleEingabe = '';

    if (location.hash) {
      try {
        history.replaceState(null, '', '/turnier');
      } catch (e) {
        location.hash = '';
      }
    }

    const startCode = $('#start-code-eingabe');
    if (startCode) startCode.value = '';
    const startCodeFehler = $('#start-code-fehler');
    if (startCodeFehler) {
      startCodeFehler.textContent = '';
      startCodeFehler.classList.add('versteckt');
    }

    if (zuBeitritt) {
      const codeBox = $('#box-code-eingabe');
      if (codeBox) codeBox.classList.remove('versteckt');
      const codeEingabe = $('#kind-code');
      if (codeEingabe) codeEingabe.value = '';
      const fehlerBox = $('#beitritt-fehler');
      if (fehlerBox) {
        if (hinweis) {
          fehlerBox.textContent = hinweis;
          fehlerBox.classList.remove('versteckt');
        } else {
          fehlerBox.textContent = '';
          fehlerBox.classList.add('versteckt');
        }
      }
      zeigeScreen('screen-beitreten');
    } else {
      zeigeScreen('screen-erstellen');
    }
  }

  function bgbbModusPruefen() {
    try {
      document.body.classList.toggle('bgbb-modus', localStorage.getItem('rechenheld-konten') === 'bgbb');
    } catch (e) {}
    fetch('/api/ping', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j || !j.anmeldung) return;
        document.body.classList.toggle('bgbb-modus', j.anmeldung === 'bgbb');
        try {
          if (j.anmeldung === 'codes') localStorage.removeItem('rechenheld-konten');
          else localStorage.setItem('rechenheld-konten', j.anmeldung);
        } catch (e) {}
      })
      .catch(() => {});
  }

  async function appStarten() {
    bgbbModusPruefen();
    initRechenarten();
    initEmojiRaster();

    // Modus-Umschalter für Rundenlänge
    $('#turnier-art').addEventListener('change', (ev) => {
      const zeit = ev.target.value === 'zeit';
      $('#feld-anzahl').classList.toggle('versteckt', zeit);
      $('#feld-zeit').classList.toggle('versteckt', !zeit);
    });

    // 3 und 5 Minuten gibt es nur im Sprint
    function zeitenAnpassen() {
      const sprint = $('#turnier-format').value === 'sprint';
      const auswahl = $('#turnier-sekunden');
      auswahl.querySelectorAll('[data-nur-sprint]').forEach((o) => {
        o.hidden = !sprint;
        o.disabled = !sprint;
      });
      if (!sprint && Number(auswahl.value || 300) > 120) auswahl.value = '120';
    }
    $('#turnier-format').addEventListener('change', zeitenAnpassen);
    zeitenAnpassen();

    // Tastatur-Events (Kind) – identisch zu app.js mit Touch/Pointer-Fallback
    const tastaturEl = $('#tastatur');
    function tasteVerarbeiten(btn) {
      if (!btn) return;
      if (btn.id === 'ueberspringen') {
        aufgabeUeberspringen();
      } else if (btn.id === 'zurueck') {
        zifferZurueck();
      } else if (btn.id === 'minus-taste') {
        vorzeichenToggeln();
      } else if (btn.dataset.z !== undefined) {
        zifferTippen(btn.dataset.z);
      }
    }

    if ('PointerEvent' in window) {
      tastaturEl.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        const btn = ev.target.closest('button');
        if (!btn) return;
        ev.preventDefault();
        tasteVerarbeiten(btn);
      });
    } else {
      tastaturEl.addEventListener('touchstart', (ev) => {
        const btn = ev.target.closest('button');
        if (!btn) return;
        ev.preventDefault();
        tasteVerarbeiten(btn);
      }, { passive: false });
      tastaturEl.addEventListener('mousedown', (ev) => {
        if (ev.button !== 0) return;
        const btn = ev.target.closest('button');
        if (!btn) return;
        ev.preventDefault();
        tasteVerarbeiten(btn);
      });
    }

    // Tastaturbedienung per Fokus + Enter/Leertaste (Barrierefreiheit)
    tastaturEl.addEventListener('click', (ev) => {
      if (ev.detail !== 0) return;
      const btn = ev.target.closest('button');
      if (!btn) return;
      tasteVerarbeiten(btn);
    });

    // Physische Tastatur unterstützen
    document.addEventListener('keydown', (ev) => {
      if (!$('#screen-rechnen').classList.contains('aktiv')) return;
      if (/^[0-9]$/.test(ev.key)) {
        zifferTippen(ev.key);
      } else if (ev.key === '-') {
        ev.preventDefault();
        vorzeichenToggeln();
      } else if (ev.key === 'Backspace') {
        ev.preventDefault();
        zifferZurueck();
      }
    });

    window.addEventListener('resize', () => {
      if ($('#screen-rechnen').classList.contains('aktiv')) aufgabeEinpassen();
    });

    // Knöpfe der Lehrkraft
    $('#btn-turnier-anlegen').addEventListener('click', async () => {
      const ops = $$('#turnier-ops .chip.gewaehlt').map((c) => c.dataset.op);
      if (!ops.length) {
        alert('Bitte mindestens eine Rechenart auswählen.');
        return;
      }
      const raum = Number($('#turnier-raum').value) || 10;
      const negativ = Boolean($('#turnier-negativ') && $('#turnier-negativ').checked);
      const titel = $('#turnier-titel').value.trim();
      const einsetzen = $('#turnier-einsetzen').checked;
      const challengeMode = Boolean($('#turnier-challenge') && $('#turnier-challenge').checked);
      const art = $('#turnier-art').value;
      const anzahl = Number($('#turnier-anzahl').value);
      const sekunden = Number($('#turnier-sekunden').value);
      const format = $('#turnier-format').value;

      try {
        const res = await fetch('/api/turnier', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            titel,
            einstellungen: { ops, raum, negativ, einsetzen, challengeMode, art, anzahl, sekunden, format },
          }),
        });
        if (!res.ok) throw new Error('Fehler beim Anlegen');
        const daten = await res.json();
        turnierCode = daten.code;
        leitungSchluessel = daten.leitung;
        rolle = 'leitung';
        storageSpeichern('leitung', { code: turnierCode, leitung: leitungSchluessel });
        sseVerbinden(turnierCode, leitungSchluessel);
      } catch (err) {
        alert(err.message);
      }
    });

    $('#btn-beitritt-toggle').addEventListener('click', () => {
      if (!aktuellerZustand) return;
      befehlSenden('beitritt', { offen: !aktuellerZustand.offen });
    });

    $('#btn-turnier-starten').addEventListener('click', () => befehlSenden('starten'));
    $('#btn-neu-mischen').addEventListener('click', () => befehlSenden('neu_mischen'));
    $('#btn-runde-starten').addEventListener('click', () => befehlSenden('runde_starten'));
    $('#btn-runde-beenden').addEventListener('click', () => befehlSenden('beenden'));
    $('#btn-runde-abbrechen').addEventListener('click', () => befehlSenden('abbrechen'));
    $('#btn-naechste-runde').addEventListener('click', () => befehlSenden('naechste'));
    $('#btn-neues-turnier-gleiche').addEventListener('click', () => befehlSenden('neues_turnier'));

    const ladenResetBtn = $('#btn-laden-reset');
    if (ladenResetBtn) {
      ladenResetBtn.addEventListener('click', () => allesZuruecksetzen(false));
    }

    function leitungTurnierZuruecksetzen() {
      if (confirm('Turnier wirklich beenden und ein neues anlegen?')) {
        allesZuruecksetzen(false);
      }
    }
    $$('.btn-turnier-reset').forEach((btn) => btn.addEventListener('click', leitungTurnierZuruecksetzen));
    $('#btn-turnier-beenden').addEventListener('click', leitungTurnierZuruecksetzen);

    $$('.btn-kind-verlassen').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Turnier wirklich verlassen?')) return;
        if (turnierCode && meinTeilnehmer && meinTeilnehmer.schluessel) {
          try {
            await fetch(`/api/turnier/${encodeURIComponent(turnierCode)}/verlassen`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${meinTeilnehmer.schluessel}` },
            });
          } catch (e) {}
        }
        allesZuruecksetzen(true);
      });
    });

    $('#btn-drucken').addEventListener('click', () => window.print());

    $('#btn-fullscreen').addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    });

    // Kind: Beitreten
    $('#btn-kind-beitreten').addEventListener('click', async () => {
      const codeInput = $('#kind-code').value.trim().toUpperCase() || turnierCode;
      const name = $('#kind-name').value.trim();
      const gewaehltesEmoji = $('#kind-emoji-raster .emoji-knopf.gewaehlt');
      const emoji = gewaehltesEmoji ? gewaehltesEmoji.dataset.emoji : '🦊';
      const fehlerBox = $('#beitritt-fehler');

      if (!codeInput || codeInput.length !== 4) {
        fehlerBox.textContent = 'Bitte einen gültigen 4-stelligen Code eingeben.';
        fehlerBox.classList.remove('versteckt');
        return;
      }
      if (!name || name.length < 2) {
        fehlerBox.textContent = 'Bitte einen Namen mit mindestens 2 Buchstaben eingeben.';
        fehlerBox.classList.remove('versteckt');
        return;
      }

      fehlerBox.classList.add('versteckt');

      try {
        const res = await fetch(`/api/turnier/${codeInput}/beitreten`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, emoji }),
        });
        const daten = await res.json();
        if (!res.ok) {
          fehlerBox.textContent = daten.fehler || 'Beitritt fehlgeschlagen';
          fehlerBox.classList.remove('versteckt');
          return;
        }

        turnierCode = codeInput;
        meinTeilnehmer = { id: daten.id, schluessel: daten.schluessel, name, emoji };
        rolle = 'kind';
        storageSpeichern('teilnehmer', { code: turnierCode, ...meinTeilnehmer });
        location.hash = `#${turnierCode}`;
        sseVerbinden(turnierCode, daten.schluessel);
      } catch (e) {
        fehlerBox.textContent = 'Verbindungsfehler';
        fehlerBox.classList.remove('versteckt');
      }
    });

    $('#btn-kind-weiter').addEventListener('click', () => {
      zeigeScreen('screen-warten');
      $('#warten-gegner-info').classList.add('versteckt');
      const ergUeb = $('#btn-ergebnis-ueben');
      if (ergUeb && !ergUeb.classList.contains('versteckt')) {
        $('#warten-status').textContent = 'Du bist ausgeschieden und schaust zu.';
        const wartUeb = $('#btn-warten-ueben');
        if (wartUeb) {
          wartUeb.textContent = '🏋️ Weiterüben (ohne Wertung)';
          wartUeb.classList.remove('versteckt');
        }
      } else {
        $('#warten-status').textContent = 'Warte auf die nächste Runde …';
        const wartUeb = $('#btn-warten-ueben');
        if (wartUeb) wartUeb.classList.add('versteckt');
      }
    });

    const btnWartenUeben = $('#btn-warten-ueben');
    if (btnWartenUeben) {
      btnWartenUeben.addEventListener('click', () => {
        const sp = meinAktuellesSpiel(aktuellerZustand && aktuellerZustand.runde);
        const grund = sp && sp.freilos ? 'freilos' : 'ausgeschieden';
        const istLaeuft = aktuellerZustand && aktuellerZustand.phase === 'laeuft';
        const r = aktuellerZustand && aktuellerZustand.runde;
        uebungStarten(grund, istLaeuft && r ? r.start : null, istLaeuft && r ? r.dauerMs : null);
      });
    }
    const btnErgebnisUeben = $('#btn-ergebnis-ueben');
    if (btnErgebnisUeben) {
      btnErgebnisUeben.addEventListener('click', () => uebungStarten('ausgeschieden'));
    }
    const btnUebungBeenden = $('#btn-uebung-beenden');
    if (btnUebungBeenden) {
      btnUebungBeenden.addEventListener('click', () => uebungBeenden(true));
    }

    async function mitCodeWeiter() {
      const codeInput = $('#start-code-eingabe');
      const fehlerBox = $('#start-code-fehler');
      const code = codeInput ? codeInput.value.trim().toUpperCase() : '';
      if (code.length !== 4) {
        if (fehlerBox) {
          fehlerBox.textContent = 'Bitte einen 4-stelligen Turnier-Code eingeben.';
          fehlerBox.classList.remove('versteckt');
        }
        return;
      }
      const status = await turnierExistenzPruefen(code);
      if (status === 'nicht_gefunden') {
        if (fehlerBox) {
          fehlerBox.textContent = 'Turnier mit diesem Code nicht gefunden.';
          fehlerBox.classList.remove('versteckt');
        }
        return;
      }
      if (fehlerBox) {
        fehlerBox.textContent = '';
        fehlerBox.classList.add('versteckt');
      }
      turnierCode = code;
      if ($('#kind-code')) $('#kind-code').value = code;
      if ($('#box-code-eingabe')) $('#box-code-eingabe').classList.remove('versteckt');
      const beitrittFehler = $('#beitritt-fehler');
      if (beitrittFehler) {
        beitrittFehler.textContent = '';
        beitrittFehler.classList.add('versteckt');
      }
      try {
        history.replaceState(null, '', `/turnier#${code}`);
      } catch (e) {
        location.hash = `#${code}`;
      }
      zeigeScreen('screen-beitreten');
      if ($('#kind-name')) $('#kind-name').focus();
    }

    const btnMitCodeWeiter = $('#btn-mit-code-weiter');
    if (btnMitCodeWeiter) btnMitCodeWeiter.addEventListener('click', mitCodeWeiter);
    const startCodeEingabe = $('#start-code-eingabe');
    if (startCodeEingabe) {
      startCodeEingabe.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') mitCodeWeiter();
      });
    }
    const btnBeitrittZurueck = $('#btn-beitritt-zurueck');
    if (btnBeitrittZurueck) {
      btnBeitrittZurueck.addEventListener('click', () => allesZuruecksetzen(false));
    }

    // -----------------------------------------------------------------
    // Routing beim Laden
    // -----------------------------------------------------------------
    const hash = location.hash.replace(/^#/, '').trim().toUpperCase();
    const istZuschauer = location.search.includes('zuschauen');

    if (hash && hash.length === 4) {
      // Kind- oder Zuschauer-Modus mit Code
      turnierCode = hash;
      const gespeichertesKind = storageLaden('teilnehmer');
      if (gespeichertesKind && gespeichertesKind.code === turnierCode) {
        const status = await turnierExistenzPruefen(turnierCode);
        if (status === 'nicht_gefunden') {
          allesZuruecksetzen(true, 'Dieses Turnier existiert nicht mehr – gib einen neuen Code ein.');
        } else {
          meinTeilnehmer = gespeichertesKind;
          rolle = 'kind';
          sseVerbinden(turnierCode, meinTeilnehmer.schluessel);
        }
      } else if (istZuschauer) {
        const status = await turnierExistenzPruefen(turnierCode);
        if (status === 'nicht_gefunden') {
          allesZuruecksetzen(true, 'Dieses Turnier existiert nicht mehr.');
        } else {
          rolle = 'zuschauer';
          sseVerbinden(turnierCode, null);
        }
      } else {
        // Neu beitreten
        const status = await turnierExistenzPruefen(turnierCode);
        if (status === 'nicht_gefunden') {
          $('#kind-code').value = '';
          $('#box-code-eingabe').classList.remove('versteckt');
          const fehlerBox = $('#beitritt-fehler');
          if (fehlerBox) {
            fehlerBox.textContent = 'Dieses Turnier existiert nicht mehr – gib einen neuen Code ein.';
            fehlerBox.classList.remove('versteckt');
          }
          zeigeScreen('screen-beitreten');
        } else {
          $('#kind-code').value = turnierCode;
          $('#box-code-eingabe').classList.add('versteckt');
          zeigeScreen('screen-beitreten');
        }
      }
    } else {
      // Kein Hash: Prüfen, ob wir eine aktive Leitungssitzung haben
      const gespeicherteLeitung = storageLaden('leitung');
      if (gespeicherteLeitung && gespeicherteLeitung.code && gespeicherteLeitung.leitung) {
        const status = await turnierExistenzPruefen(gespeicherteLeitung.code);
        if (status === 'nicht_gefunden') {
          allesZuruecksetzen(false);
        } else {
          turnierCode = gespeicherteLeitung.code;
          leitungSchluessel = gespeicherteLeitung.leitung;
          rolle = 'leitung';
          sseVerbinden(turnierCode, leitungSchluessel);
        }
      } else {
        zeigeScreen('screen-erstellen');
      }
    }
  }

  window.addEventListener('DOMContentLoaded', appStarten);
})();
