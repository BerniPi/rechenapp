// HTTP-Routen und SSE-Verwaltung für den Turniermodus (/api/turnier/*).
const H = require('./hilfe.js');
const Turnier = require('./turnier.js');

// SSE-Verbindungen: Map<TurnierCode, Set<Verbindung>>
// Verbindung: { res, req, rolle, schluessel, teilnehmerId, pingIntervall }
const verbindungen = new Map();
let alleVerbindungenZaehler = 0;
const MAX_VERBINDUNGEN_GESAMT = 2000;
const MAX_VERBINDUNGEN_PRO_SCHLUESSEL = 3;

// SSE-Format: 'event: <name>\ndata: <json>\n\n'
function sseSenden(res, event, daten) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(daten)}\n\n`);
  } catch (e) {
    // Client ggf. getrennt
  }
}

// Nachricht an Verbindungen eines Turniers senden
// filterFn: optional (conn) => boolean
function senden(code, event, daten, filterFn) {
  const pool = verbindungen.get(code);
  if (!pool) return;
  for (const conn of pool) {
    if (!filterFn || filterFn(conn)) {
      sseSenden(conn.res, event, daten);
    }
  }
}

// Keep-Alive Ping alle 20 Sekunden an alle offenen SSE-Streams
setInterval(() => {
  for (const pool of verbindungen.values()) {
    for (const conn of pool) {
      try {
        conn.res.write(': keepalive\n\n');
      } catch (e) {
        // Ignorieren
      }
    }
  }
}, 20000).unref();

// Server-Timer für Runden und Countdowns: Map<TurnierCode, { countdownTimer, rundenTimer }>
const timerMap = new Map();

function timerLoeschen(code) {
  const tObj = timerMap.get(code);
  if (tObj) {
    if (tObj.countdownTimer) clearTimeout(tObj.countdownTimer);
    if (tObj.rundenTimer) clearTimeout(tObj.rundenTimer);
    if (tObj.entscheidungTimer) clearTimeout(tObj.entscheidungTimer);
    timerMap.delete(code);
  }
}

function entscheidungAufgabenFuer(runde) {
  const map = {};
  if (!runde || !Array.isArray(runde.spiele)) return map;
  for (const sp of runde.spiele) {
    if (sp.entscheidung && !sp.entscheidung.geloestVon && !sp.entscheidung.losEntscheidung && sp.entscheidung.aufgabe) {
      map[sp.id] = Turnier.aufgabenFuerKind(sp.entscheidung.aufgabe);
    }
  }
  return map;
}

// Rundenende an alle Verbindungen senden
function rundenendeSenden(t, leitungSchluessel) {
  timerLoeschen(t.code);
  let runde;
  if (t.phase === 'auswertung') {
    // Nach einer Entscheidungsaufgabe ist die Runde schon ausgewertet – nur noch verschicken
    runde = t.runden[t.aktuelleRundeNr - 1];
    if (!runde) return;
  } else {
    try {
      runde = Turnier.rundeBeenden(t, leitungSchluessel);
    } catch (err) {
      return;
    }
  }

  // Phase 'entscheidung': Duelle mit Gleichstand
  if (t.phase === 'entscheidung') {
    const eTimer = setTimeout(() => {
      if (t.phase === 'entscheidung') {
        Turnier.entscheidungTimeoutAufloesen(t);
        rundenendeSenden(t);
      }
    }, 60000);
    eTimer.unref();
    timerMap.set(t.code, { entscheidungTimer: eTimer });

    const entscheidungAufgaben = entscheidungAufgabenFuer(runde);
    const pool = verbindungen.get(t.code);
    if (pool) {
      for (const c of pool) {
        if (c.rolle === 'kind') {
          const sp = runde.spiele.find(
            (s) => s.teilnehmer.includes(c.teilnehmerId) && s.entscheidung && !s.entscheidung.geloestVon && !s.entscheidung.losEntscheidung
          );
          if (sp) {
            sseSenden(c.res, 'entscheidung', {
              spiel: sp.id,
              aufgabe: Turnier.aufgabenFuerKind(sp.entscheidung.aufgabe),
              nachricht: 'Entscheidung! Wer zuerst richtig rechnet, gewinnt',
            });
            continue;
          }
        }
        const payload = {
          phase: t.phase,
          runde: rundeFuerAnzeige(t, c),
          teilnehmer: teilnehmerListe(t),
          ...(c.rolle === 'leitung' || c.rolle === 'zuschauer' ? { entscheidungAufgaben } : {}),
        };
        sseSenden(c.res, 'entscheidung_beamer', payload);
      }
    }
    return;
  }
  const pool = verbindungen.get(t.code);
  if (pool) {
    for (const c of pool) {
      const payload = {
        phase: t.phase,
        runde: rundeFuerAnzeige(t, c),
        ergebnisse: runde.spiele.map((sp) => ({ id: sp.id, ergebnis: sp.ergebnis })),
        teilnehmer: teilnehmerListe(t),
        siegerGrund: t.siegerGrund || null,
      };
      if (c.rolle === 'kind') {
        const tn = t.teilnehmer.get(c.teilnehmerId);
        if (tn) {
          const sp = runde.spiele.find((s) => s.teilnehmer.includes(c.teilnehmerId));
          const meinErg = sp && sp.ergebnis && sp.ergebnis.find((e) => e.id === c.teilnehmerId);

          let ausgang = 'verloren';
          let hatGespielt = false;
          if (!sp) {
            ausgang = 'zuschauer';
          } else if (sp.freilos) {
            ausgang = 'freilos';
          } else {
            hatGespielt = true;
            if (runde.stufe === 'liga') ausgang = 'liga';
            else if (runde.stufe === 'gruppe') ausgang = 'gruppe';
            else if (meinErg && meinErg.platz === 1) ausgang = 'gewonnen';
          }

          payload.ich = {
            platz: meinErg ? meinErg.platz : null,
            weiter: tn.aktiv,
            ausgang,
            hatGespielt,
            richtig: meinErg ? meinErg.richtig : 0,
            falsch: meinErg ? meinErg.falsch : 0,
            zeit: meinErg ? meinErg.zeit : 0,
            punkte: (meinErg ? meinErg.punkte : 0) || tn.punkte || 0,
            turnierPlatz: tn.platz,
            siegerGrund: (sp && sp.siegerGrund) || null,
          };
        }
      }
      sseSenden(c.res, t.phase === 'ende' ? 'ende' : 'rundenende', payload);
    }
  }
}

// Regelmäßiges Aufräumen inaktiver Turniere und deren Verbindungen
function aufraeumenAlle() {
  const geloescht = Turnier.aufraeumen();
  if (Array.isArray(geloescht)) {
    for (const code of geloescht) {
      timerLoeschen(code);
      const pool = verbindungen.get(code);
      if (pool) {
        for (const conn of pool) {
          try { conn.res.end(); } catch (e) {}
        }
        verbindungen.delete(code);
      }
    }
  }
}
setInterval(aufraeumenAlle, 10 * 60 * 1000).unref();

// Teilnehmer-Liste für die Anzeige vorbereiten
function teilnehmerListe(t) {
  return Array.from(t.teilnehmer.values()).map((tn) => ({
    id: tn.id,
    name: tn.name,
    emoji: tn.emoji,
    verbunden: tn.verbunden,
    aktiv: tn.aktiv,
    punkte: tn.punkte,
    platz: tn.platz,
  }));
}

// Aktuelle Runde für die Anzeige filtern
function rundeFuerAnzeige(t, conn) {
  const runde = t.runden[t.aktuelleRundeNr - 1];
  if (!runde) return null;

  const spiele = runde.spiele.map((sp) => {
    const teilnehmer = sp.teilnehmer.map((id) => {
      const tn = t.teilnehmer.get(id);
      return tn ? { id: tn.id, name: tn.name, emoji: tn.emoji } : { id, name: 'Freilos', emoji: '✨' };
    });

    const basis = {
      id: sp.id,
      freilos: sp.freilos,
      teilnehmer,
      stand: sp.stand || {},
      ergebnis: sp.ergebnis || null,
      siegerGrund: sp.siegerGrund || null,
      typ: sp.typ || null,
      gruppeNr: sp.gruppeNr || null,
      // Nur der Stand der Entscheidung, nie die Aufgabe (enthält die Lösung)
      entscheidung: sp.entscheidung
        ? {
          geloestVon: sp.entscheidung.geloestVon || null,
          losEntscheidung: sp.entscheidung.losEntscheidung || null,
          los: Boolean(sp.entscheidung.los),
        }
        : null,
    };

    // Kinder im selben Spiel bekommen ihre Aufgaben ohne Lösung
    if (conn && conn.rolle === 'kind' && sp.teilnehmer.includes(conn.teilnehmerId)) {
      basis.meineAufgaben = (sp.aufgaben || []).map(Turnier.aufgabenFuerKind);
    }

    // Beamer (Leitung/Zuschauer) sieht die aktuelle Aufgabe je Spieler ohne Lösung
    if (conn && (conn.rolle === 'leitung' || conn.rolle === 'zuschauer') && !sp.freilos && Array.isArray(sp.aufgaben)) {
      const aktuelleAufgaben = {};
      for (const id of sp.teilnehmer) {
        const st = sp.stand && sp.stand[id];
        const idx = st ? st.index : 0;
        const aufg = sp.aufgaben[idx];
        aktuelleAufgaben[id] = (st && st.fertigUm) || !aufg ? null : Turnier.aufgabenFuerKind(aufg);
      }
      basis.aktuelleAufgaben = aktuelleAufgaben;
    }

    return basis;
  });

  return {
    nr: runde.nr,
    stufe: runde.stufe,
    start: runde.start,
    dauerMs: runde.dauerMs,
    ende: runde.ende,
    spiele,
  };
}

// Zustand für hallo-Ereignis
function zustandFuer(t, conn) {
  const daten = {
    code: t.code,
    titel: t.titel,
    phase: t.phase,
    offen: t.offen,
    countdownBis: t.countdownBis || null,
    einstellungen: t.einstellungen,
    teilnehmer: teilnehmerListe(t),
    runde: rundeFuerAnzeige(t, conn),
    baum: t.baum,
    siegerGrund: t.siegerGrund || null,
  };
  if (t.phase === 'entscheidung' && conn && (conn.rolle === 'leitung' || conn.rolle === 'zuschauer')) {
    daten.entscheidungAufgaben = entscheidungAufgabenFuer(t.runden[t.aktuelleRundeNr - 1]);
  }

  if (conn.rolle === 'kind') {
    const tn = t.teilnehmer.get(conn.teilnehmerId);
    if (tn) {
      const runde = t.runden[t.aktuelleRundeNr - 1];
      const sp = runde && runde.spiele && runde.spiele.find((s) => s.teilnehmer.includes(conn.teilnehmerId));
      const st = sp && sp.stand && sp.stand[conn.teilnehmerId];
      daten.ich = {
        id: tn.id,
        name: tn.name,
        emoji: tn.emoji,
        aktiv: tn.aktiv,
        platz: tn.platz,
        punkte: tn.punkte,
        index: st ? st.index : 0,
        richtig: st ? st.richtig : 0,
        falsch: st ? st.falsch : 0,
        fertig: Boolean(st && st.fertigUm),
      };

      if (t.phase === 'auswertung') {
        const meinErg = sp && sp.ergebnis && sp.ergebnis.find((e) => e.id === conn.teilnehmerId);
        let ausgang = 'verloren';
        let hatGespielt = false;
        if (!sp) {
          ausgang = 'zuschauer';
        } else if (sp.freilos) {
          ausgang = 'freilos';
        } else {
          hatGespielt = true;
          if (runde.stufe === 'liga') ausgang = 'liga';
          else if (runde.stufe === 'gruppe') ausgang = 'gruppe';
          else if (meinErg && meinErg.platz === 1) ausgang = 'gewonnen';
        }
        daten.ich.ausgang = ausgang;
        daten.ich.hatGespielt = hatGespielt;
        daten.ich.spielPlatz = meinErg ? meinErg.platz : null;
        daten.ich.siegerGrund = (sp && sp.siegerGrund) || null;
        if (meinErg) {
          daten.ich.richtig = meinErg.richtig;
          daten.ich.falsch = meinErg.falsch;
          daten.ich.zeit = meinErg.zeit;
        }
      }

      if (t.phase === 'entscheidung' && sp && sp.entscheidung && !sp.entscheidung.geloestVon && !sp.entscheidung.losEntscheidung) {
        daten.entscheidung = {
          spiel: sp.id,
          aufgabe: Turnier.aufgabenFuerKind(sp.entscheidung.aufgabe),
          sperreBis: (sp.entscheidung.sperreBis && sp.entscheidung.sperreBis[conn.teilnehmerId]) || 0,
        };
      }
    }
  }

  return daten;
}

// SSE-Verbindung einrichten
function sseVerbinden(req, res, t, schluessel) {
  if (alleVerbindungenZaehler >= MAX_VERBINDUNGEN_GESAMT) {
    return H.fehler(res, 503, 'Server ausgelastet (zu viele Live-Verbindungen)');
  }

  // Rolle ermitteln
  let rolle = 'zuschauer';
  let teilnehmerId = null;

  if (schluessel) {
    if (Turnier.istLeitung(t, schluessel)) {
      rolle = 'leitung';
    } else {
      const tn = Turnier.teilnehmerNachSchluessel(t, schluessel);
      if (tn) {
        rolle = 'kind';
        teilnehmerId = tn.id;
        tn.verbunden = true;
      }
    }
  }

  // Begrenzung pro Schlüssel
  let pool = verbindungen.get(t.code);
  if (!pool) {
    pool = new Set();
    verbindungen.set(t.code, pool);
  }

  if (schluessel) {
    let zaehler = 0;
    for (const c of pool) {
      if (c.schluessel === schluessel) zaehler++;
    }
    if (zaehler >= MAX_VERBINDUNGEN_PRO_SCHLUESSEL) {
      return H.fehler(res, 429, 'Zu viele Verbindungen für diesen Schlüssel');
    }
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
    ...H.SICHER,
  });

  const conn = {
    res,
    req,
    rolle,
    schluessel,
    teilnehmerId,
  };

  pool.add(conn);
  alleVerbindungenZaehler++;

  // Erstes Ereignis: hallo
  sseSenden(res, 'hallo', {
    jetzt: Date.now(),
    rolle,
    zustand: zustandFuer(t, conn),
  });

  // Wenn ein Kind verbunden ist, Teilnehmerliste aktualisieren
  if (rolle === 'kind') {
    senden(t.code, 'teilnehmer', teilnehmerListe(t));
  }

  req.on('close', () => {
    pool.delete(conn);
    alleVerbindungenZaehler--;
    if (pool.size === 0) {
      verbindungen.delete(t.code);
    }
    if (rolle === 'kind' && teilnehmerId) {
      // Prüfen, ob noch eine Verbindung für dieses Kind offen ist
      let nochDa = false;
      for (const c of pool) {
        if (c.teilnehmerId === teilnehmerId) {
          nochDa = true;
          break;
        }
      }
      if (!nochDa) {
        const tn = t.teilnehmer.get(teilnehmerId);
        if (tn) {
          tn.verbunden = false;
          senden(t.code, 'teilnehmer', teilnehmerListe(t));
        }
      }
    }
  });
}

// Bearer-Schlüssel aus dem Authorization-Header holen
function schluesselAus(req) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.headers.authorization || '');
  return m ? m[1] : null;
}

// CORS-Header
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
}

// Haupt-Router für /api/turnier/*
async function anfrage(req, res, url) {
  cors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const clientIp = H.ip(req);
  const pfad = url.pathname.replace(/\/+$/, ''); // Trailing Slash entfernen
  const teile = pfad.split('/').filter(Boolean); // ['api', 'turnier', ...]

  // POST /api/turnier: Neues Turnier anlegen
  if (req.method === 'POST' && teile.length === 2) {
    if (!H.erlaubt(`turnier_neu:${clientIp}`, 10, 3600e3)) {
      return H.fehler(res, 429, 'Zu viele Turniere angelegt – bitte später wiederholen');
    }
    const b = await H.body(req, 4096);
    if (!b) return H.fehler(res, 400, 'Ungültige Anfrage');
    try {
      const ergebnis = Turnier.anlegen(b);
      return H.json(res, 200, {
        code: ergebnis.code,
        leitung: ergebnis.leitung,
      });
    } catch (err) {
      return H.fehler(res, 500, err.message);
    }
  }

  const code = teile[2] ? teile[2].toUpperCase() : null;
  const t = Turnier.finden(code);
  if (!t) {
    return H.fehler(res, 404, 'Turnier nicht gefunden');
  }

  // GET /api/turnier/:code: Kurzinfo
  if (req.method === 'GET' && teile.length === 3) {
    return H.json(res, 200, Turnier.kurzinfo(t));
  }

  // POST /api/turnier/:code/beitreten: Kind tritt bei
  if (req.method === 'POST' && teile.length === 4 && teile[3] === 'beitreten') {
    if (!H.erlaubt(`turnier_beitritt:${clientIp}`, 30, 60e3)) {
      return H.fehler(res, 429, 'Zu viele Beitrittsversuche – bitte kurz warten');
    }
    const b = await H.body(req, 1024);
    if (!b) return H.fehler(res, 400, 'Ungültige Anfrage');

    try {
      const { id, schluessel } = Turnier.beitreten(code, b);
      senden(t.code, 'teilnehmer', teilnehmerListe(t));
      return H.json(res, 200, { id, schluessel });
    } catch (err) {
      return H.fehler(res, err.status || 400, err.message);
    }
  }

  // GET /api/turnier/:code/ereignisse: SSE-Strom
  if (req.method === 'GET' && teile.length === 4 && teile[3] === 'ereignisse') {
    const s = url.searchParams.get('s');
    return sseVerbinden(req, res, t, s);
  }

  // POST /api/turnier/:code/befehl: Leitung steuert
  if (req.method === 'POST' && teile.length === 4 && teile[3] === 'befehl') {
    const schluessel = schluesselAus(req);
    if (!schluessel || !Turnier.istLeitung(t, schluessel)) {
      return H.fehler(res, 403, 'Nicht berechtigt');
    }
    const b = await H.body(req, 2048);
    if (!b || !b.befehl) return H.fehler(res, 400, 'Befehl fehlt');

    try {
      switch (b.befehl) {
        case 'starten': {
          Turnier.starten(t, schluessel);
          // Vorschau an alle senden
          const pool = verbindungen.get(t.code);
          if (pool) {
            for (const c of pool) {
              sseSenden(c.res, 'vorschau', {
                runde: rundeFuerAnzeige(t, c),
                baum: t.baum,
              });
            }
          }
          return H.json(res, 200, { ok: true, phase: t.phase });
        }
        case 'neu_mischen': {
          Turnier.neuMischen(t, schluessel);
          const pool = verbindungen.get(t.code);
          if (pool) {
            for (const c of pool) {
              sseSenden(c.res, 'vorschau', {
                runde: rundeFuerAnzeige(t, c),
                baum: t.baum,
              });
            }
          }
          return H.json(res, 200, { ok: true });
        }
        case 'runde_starten': {
          const { startUm, dauerMs, rundeNr } = Turnier.rundeStarten(t, schluessel);
          // Countdown verschicken
          senden(t.code, 'countdown', { startUm, dauerMs, runde: rundeNr });
          // Aufgaben an die einzelnen Teilnehmer verschicken
          const pool = verbindungen.get(t.code);
          if (pool) {
            const runde = t.runden[t.aktuelleRundeNr - 1];
            for (const c of pool) {
              if (c.rolle === 'kind') {
                const sp = runde.spiele.find((s) => s.teilnehmer.includes(c.teilnehmerId));
                if (sp && !sp.freilos) {
                  sseSenden(c.res, 'aufgaben', {
                    spiel: sp.id,
                    aufgaben: sp.aufgaben.map(Turnier.aufgabenFuerKind),
                  });
                }
              }
            }
          }

          // Timer für Countdown und Rundenende
          timerLoeschen(t.code);
          const cTimer = setTimeout(() => {
            if (t.phase === 'countdown') {
              Turnier.rundeAktivieren(t, Date.now());
            }
          }, Math.max(0, startUm - Date.now()));
          cTimer.unref();

          const rTimer = setTimeout(() => {
            if (t.phase === 'laeuft' || t.phase === 'countdown') {
              rundenendeSenden(t);
            }
          }, Math.max(0, startUm + dauerMs + 1000 - Date.now()));
          rTimer.unref();

          timerMap.set(t.code, { countdownTimer: cTimer, rundenTimer: rTimer });
          return H.json(res, 200, { ok: true, startUm });
        }
        case 'beenden': {
          rundenendeSenden(t, schluessel);
          return H.json(res, 200, { ok: true, phase: t.phase });
        }
        case 'abbrechen': {
          timerLoeschen(t.code);
          Turnier.abbrechen(t, schluessel);
          const pool = verbindungen.get(t.code);
          if (pool) {
            for (const c of pool) {
              sseSenden(c.res, 'vorschau', {
                runde: rundeFuerAnzeige(t, c),
                baum: t.baum,
              });
            }
          }
          return H.json(res, 200, { ok: true, phase: t.phase });
        }
        case 'naechste': {
          if (t.phase === 'entscheidung') {
            return H.fehler(res, 409, 'Entscheidungsaufgabe läuft noch');
          }
          Turnier.naechste(t, schluessel);
          const pool = verbindungen.get(t.code);
          if (pool) {
            for (const c of pool) {
              if (t.phase === 'ende') {
                sseSenden(c.res, 'ende', { teilnehmer: teilnehmerListe(t), siegerGrund: t.siegerGrund || null });
              } else {
                sseSenden(c.res, 'vorschau', {
                  runde: rundeFuerAnzeige(t, c),
                  baum: t.baum,
                });
              }
            }
          }
          return H.json(res, 200, { ok: true, phase: t.phase });
        }
        case 'beitritt': {
          Turnier.beitrittSchliessen(t, schluessel, b.offen);
          senden(t.code, 'beitritt', { offen: t.offen });
          return H.json(res, 200, { ok: true, offen: t.offen });
        }
        case 'entfernen': {
          const tn = Turnier.entfernen(t, schluessel, b.id);
          if (tn) {
            senden(t.code, 'entfernt', { id: b.id }, (c) => c.teilnehmerId === b.id);
            senden(t.code, 'teilnehmer', teilnehmerListe(t));
          }
          return H.json(res, 200, { ok: true });
        }
        case 'neues_turnier': {
          timerLoeschen(t.code);
          Turnier.neuesTurnierGleicheKinder(t, schluessel);
          const pool = verbindungen.get(t.code);
          if (pool) {
            for (const c of pool) {
              sseSenden(c.res, 'hallo', {
                jetzt: Date.now(),
                rolle: c.rolle,
                zustand: zustandFuer(t, c),
              });
            }
          }
          return H.json(res, 200, { ok: true });
        }
        default:
          return H.fehler(res, 400, `Unbekannter Befehl '${b.befehl}'`);
      }
    } catch (err) {
      return H.fehler(res, err.status || 400, err.message);
    }
  }

  // POST /api/turnier/:code/antwort: Kind sendet Antwort
  if (req.method === 'POST' && teile.length === 4 && teile[3] === 'antwort') {
    const schluessel = schluesselAus(req);
    if (!schluessel) return H.fehler(res, 401, 'Schlüssel fehlt');
    const tn = Turnier.teilnehmerNachSchluessel(t, schluessel);
    if (!tn) return H.fehler(res, 401, 'Teilnehmer nicht gefunden');

    if (!H.erlaubt(`turnier_antw:${tn.id}`, 10, 1000)) {
      return H.fehler(res, 429, 'Zu viele Antworten – bitte nicht spammen');
    }

    const b = await H.body(req, 1024);
    if (!b || b.spiel === undefined || b.wert === undefined) {
      return H.fehler(res, 400, 'Ungültige Antwortdaten');
    }

    try {
      const ergebnis = Turnier.antworten(t, schluessel, b);

      if (t.phase === 'entscheidung' || ergebnis.entscheidungGewonnen || ergebnis.aufgabeNeu) {
        if (ergebnis.richtig && ergebnis.entscheidungBeendet) {
          senden(t.code, 'entscheidung_fortschritt', {
            spiel: b.spiel,
            id: tn.id,
            richtig: true,
          }, (c) => c.rolle === 'leitung' || c.rolle === 'zuschauer');
          rundenendeSenden(t);
        } else if (!ergebnis.richtig && ergebnis.aufgabeNeu) {
          const runde = t.runden[t.aktuelleRundeNr - 1];
          const spiel = runde && runde.spiele.find((sp) => sp.id === b.spiel);
          if (spiel) {
            senden(t.code, 'entscheidung', {
              spiel: b.spiel,
              aufgabe: ergebnis.aufgabeNeu,
              nachricht: 'Entscheidung! Wer zuerst richtig rechnet, gewinnt',
            }, (c) => spiel.teilnehmer.includes(c.teilnehmerId));
            senden(t.code, 'entscheidung_fortschritt', {
              spiel: b.spiel,
              id: tn.id,
              richtig: false,
              sperreSek: ergebnis.restSek || 3,
              aufgabe: ergebnis.aufgabeNeu,
            }, (c) => c.rolle === 'leitung' || c.rolle === 'zuschauer');
          }
        }
        return H.json(res, 200, ergebnis);
      }

      // Fortschritt an Leitung, Zuschauer und Gegner im selben Spiel senden
      if (!ergebnis.ignoriert) {
        const runde = t.runden[t.aktuelleRundeNr - 1];
        const spiel = runde && runde.spiele.find((sp) => sp.id === b.spiel);
        if (spiel) {
          const st = spiel.stand[tn.id];
          const fortschrittPayload = {
            spiel: b.spiel,
            id: tn.id,
            index: st ? st.index : ergebnis.index,
            richtig: st ? st.richtig : 0,
            falsch: st ? st.falsch : 0,
            fertig: Boolean(st && st.fertigUm),
          };
          const beamerPayload = {
            ...fortschrittPayload,
            letzteRichtig: Boolean(ergebnis.richtig),
            aktuelleAufgabe: (!st || !st.fertigUm) && ergebnis.naechste ? ergebnis.naechste : null,
          };

          senden(t.code, 'fortschritt', beamerPayload, (c) => c.rolle === 'leitung' || c.rolle === 'zuschauer');
          if (t.einstellungen.challengeMode) {
            senden(t.code, 'fortschritt', fortschrittPayload, (c) => (
              c.rolle !== 'leitung' && c.rolle !== 'zuschauer' && spiel.teilnehmer.includes(c.teilnehmerId)
            ));
          }
        }

      }

      // Falls die Runde durch Zeitablauf oder durch Fertigstellung aller Spiele beendet wird
      if (ergebnis.zeitUm || ergebnis.rundeFertig) {
        if (t.phase === 'laeuft' || t.phase === 'countdown') {
          rundenendeSenden(t);
        }
      }

      return H.json(res, 200, ergebnis);
    } catch (err) {
      return H.fehler(res, err.status || 400, err.message);
    }
  }

  // POST /api/turnier/:code/verlassen: Kind verlässt Turnier
  if (req.method === 'POST' && teile.length === 4 && teile[3] === 'verlassen') {
    const schluessel = schluesselAus(req);
    if (!schluessel) return H.fehler(res, 401, 'Schlüssel fehlt');
    try {
      const ergebnis = Turnier.verlassen(code, schluessel);
      senden(t.code, 'teilnehmer', teilnehmerListe(t));
      return H.json(res, 200, ergebnis);
    } catch (err) {
      return H.fehler(res, err.status || 400, err.message);
    }
  }

  return H.fehler(res, 404, 'Unbekannte Turnier-Route');
}

module.exports = {
  anfrage,
  senden,
  verbindungen,
  rundenendeSenden,
  timerMap,
};
