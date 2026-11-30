// Speichert Einstellungen, Sternekonto, Rekorde und Verlauf im localStorage – je Benutzer getrennt.
const Speicher = {
  ALT: 'rechenheld-v1',            // Daten aus der Zeit vor den Benutzern
  BENUTZER: 'rechenheld-benutzer', // { liste: [{ id, name, bild: { art: 'emoji'|'foto', wert } }], aktiv }
  data: null,
  benutzer: null,

  standard() {
    return {
      // art: 'aufgaben' (anzahl Aufgaben auf Zeit) oder 'zeit' (minuten lang so viele wie möglich)
      settings: { modus: 'schrift', art: 'aufgaben', anzahl: 10, minuten: 1, ops: ['+'], raum: 10, negativ: false, einsetzen: false, ton: true },
      sterne: 0,
      rekorde: {},
      verlauf: [],
      spielstand: {},
      online: null,              // Online-Bestenliste, siehe js/online.js
      eltern: {
        tempo: 'normal',         // Zielzeit für Sterne: 'gemuetlich' (×1,5), 'normal', 'flott' (×0,8)
        strafe: 3,               // Strafsekunden pro falscher Antwort (nur Rekord)
        preis: 10,               // Sterne pro Spielrunde (Eltern können 1–50 einstellen)
        erkennung: 'vosk',       // 'vosk' oder 'google'
      },
    };
  },

  // ---------- Benutzer ----------
  key(id) { return `rechenheld-v1:${id}`; },

  benutzerLaden() {
    let b = null;
    try { b = JSON.parse(localStorage.getItem(this.BENUTZER)); } catch (e) { b = null; }
    this.benutzer = b && Array.isArray(b.liste) ? b : { liste: [], aktiv: null };
    return this.benutzer.liste;
  },

  benutzerSpeichern() {
    try { localStorage.setItem(this.BENUTZER, JSON.stringify(this.benutzer)); } catch (e) { /* privat/voll */ }
  },

  aktiverBenutzer() {
    return this.benutzer.liste.find((u) => u.id === this.benutzer.aktiv) || null;
  },

  // Gibt es noch Daten von vor den Benutzern? Die bekommt der erste neue Benutzer.
  hatAlteDaten() {
    try { return !this.benutzer.liste.length && localStorage.getItem(this.ALT) !== null; } catch (e) { return false; }
  },

  benutzerAnlegen(name, bild) {
    const u = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, bild };
    if (this.hatAlteDaten()) {
      try {
        localStorage.setItem(this.key(u.id), localStorage.getItem(this.ALT));
        localStorage.removeItem(this.ALT);
      } catch (e) { /* dann eben frisch */ }
    }
    this.benutzer.liste.push(u);
    this.benutzerSpeichern();
    return u;
  },

  benutzerAendern(id, name, bild) {
    if (!this.benutzer || !Array.isArray(this.benutzer.liste)) return null;
    const u = this.benutzer.liste.find((x) => x.id === id);
    if (!u) return null;
    if (name !== undefined) u.name = name;
    if (bild !== undefined) u.bild = bild;
    this.benutzerSpeichern();
    return u;
  },

  benutzerLoeschen(id) {
    this.benutzer.liste = this.benutzer.liste.filter((u) => u.id !== id);
    if (this.benutzer.aktiv === id) { this.benutzer.aktiv = null; this.data = null; }
    try { localStorage.removeItem(this.key(id)); } catch (e) { /* egal */ }
    this.benutzerSpeichern();
  },

  // Wählt den Benutzer aus und lädt seine Daten.
  waehlen(id) {
    this.benutzer.aktiv = id;
    this.benutzerSpeichern();
    return this.laden();
  },

  // ---------- Daten des aktiven Benutzers ----------
  laden() {
    const std = this.standard();
    let d = {};
    try { d = JSON.parse(localStorage.getItem(this.key(this.benutzer.aktiv))) || {}; } catch (e) { d = {}; }
    this.data = {
      ...std,
      ...d,
      settings: { ...std.settings, ...(d.settings || {}) },
      eltern: { ...std.eltern, ...(d.eltern || {}) },
      spielstand: { ...(d.spielstand || {}) },
    };
    delete this.data.eltern.spielMinuten;
    // Sterne früher nach eigenem Schnitt bzw. festen Schwellen, jetzt nach Zielzeit pro Aufgabe
    delete this.data.tempo;
    ['anpassen', 'zehn', 'minute'].forEach((k) => delete this.data.eltern[k]);
    if (!['gemuetlich', 'normal', 'flott'].includes(this.data.eltern.tempo)) this.data.eltern.tempo = 'normal';
    // alte feste Spielarten
    const st = this.data.settings;
    if (st.art === 'zehn') { st.art = 'aufgaben'; st.anzahl = 10; }
    if (st.art === 'm1' || st.art === 'm5') { st.minuten = st.art === 'm5' ? 5 : 1; st.art = 'zeit'; }
    if (!(this.data.eltern.preis >= 1)) this.data.eltern.preis = 10;
    if (d.settings && d.settings.uebungen && !d.settings.ops) delete this.data.settings.ops;
    this.uebungenUmstellen(this.data);
    return this.data;
  },

  // Rechenarten × Zahlenraum × Negative Zahlen normalisieren; ältere Übungs-IDs umstellen.
  uebungenUmstellen(d) {
    const st = d.settings;
    if (!st.ops && st.uebungen) {
      const alt = Aufgaben.ausUebungen(st.uebungen);
      st.ops = alt.ops;
      st.raum = alt.raum;
      delete st.uebungen;
    } else {
      delete st.uebungen;
    }
    st.ops = [...Aufgaben.opsTeil(st.ops)];
    st.raum = Aufgaben.raumGueltig(st.raum) ? Number(st.raum) : 10;
    st.negativ = Boolean(st.negativ);

    const umstellen = (rek, klein) => {
      if (!rek) return;
      Object.keys(rek).forEach((k) => {
        const teile = String(k || '').split('|');
        if (teile.length === 4 && ['schrift', 'sprache'].includes(teile[0]) && ['zehn', 'a20', 'm1', 'm5'].includes(teile[1])) {
          const r = rek[k];
          delete rek[k];
          const alt = Aufgaben.ausUebungen(teile[2]);
          const neu = `${teile[0]}|${teile[1]}|${Aufgaben.opsTeil(alt.ops)}|${alt.raum}|${teile[3] === 'E' ? 'E' : ''}`;
          const bisher = rek[neu];
          if (!bisher || (klein(neu) ? r.wert < bisher.wert : r.wert > bisher.wert)) rek[neu] = r;
        }
      });
    };
    const klein = (k) => ['zehn', 'a20'].includes(k.split('|')[1]);
    umstellen(d.rekorde, klein);
    if (d.online && d.online.warte && d.online.warte.rekorde) umstellen(d.online.warte.rekorde, klein);
  },

  // Rekorde aller Spieler auf diesem Gerät für einen Rekord-Schlüssel.
  bestenliste(key) {
    return this.benutzer.liste.map((u) => {
      let r = null;
      try {
        const x = u.id === this.benutzer.aktiv ? this.data : JSON.parse(localStorage.getItem(this.key(u.id)));
        // andere Spieler haben evtl. noch alte Rekord-Schlüssel (nur im Speicher umstellen)
        if (x && x !== this.data && x.settings) { x.rekorde = x.rekorde || {}; this.uebungenUmstellen(x); }
        r = x && x.rekorde && x.rekorde[key];
      } catch (e) { r = null; }
      return r ? { benutzer: u, wert: r.wert, datum: r.datum } : null;
    }).filter(Boolean);
  },

  speichern() {
    if (!this.data || !this.benutzer.aktiv) return;
    this.speichernFuer(this.benutzer.aktiv, this.data);
  },

  // Daten eines beliebigen Spielers (der aktive aus dem Speicher, sonst frisch gelesen)
  datenVon(id) {
    if (id === this.benutzer.aktiv && this.data) return this.data;
    if (!this.benutzer.liste.some((u) => u.id === id)) return null;
    try { return JSON.parse(localStorage.getItem(this.key(id))); } catch (e) { return null; }
  },

  speichernFuer(id, data) {
    try { localStorage.setItem(this.key(id), JSON.stringify(data)); } catch (e) { /* privat/voll */ }
  },

  zuruecksetzen() {
    // Die Online-Verbindung bleibt – sonst wäre der Einladungs-Code verloren. Offene Sterne-Buchungen bleiben,
    // damit das Konto mit auf 0 geht.
    const online = this.data && this.data.online;
    this.data = this.standard();
    if (online) this.data.online = { ...online, warte: { rekorde: {}, runden: [], sterne: online.warte.sterne || [] } };
    this.speichern();
  },
};

if (typeof module !== 'undefined') module.exports = Speicher;
