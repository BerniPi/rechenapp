// Selbsttest: node tools/test.js
const assert = require('assert');
const A = require('../js/aufgaben.js');
const { Zahlwort, Jonas } = require('../js/sprache.js');
const VoskErkennung = require('../js/vosk-erkennung.js');
const Schrauben = require('../js/spiele/schrauben.js');
const Unblock = require('../js/spiele/unblock.js');
const Weihnachten = require('../js/weihnachten.js');

let fehler = 0;
const pruefe = (name, f) => { try { f(); console.log('ok  ', name); } catch (e) { fehler++; console.log('FAIL', name, '-', e.message); } };

// ---- Aufgaben ----
for (const op of A.OPS) {
  for (const raum of A.RAEUME) {
    for (const negativ of [false, true]) {
      for (const einsetzen of [false, true]) {
        pruefe(`Aufgaben ${op} bis ${raum}${negativ ? ' N' : ''}${einsetzen ? ' E' : ''}`, () => {
          const gen = A.erzeuger({ ops: [op], raum, negativ, einsetzen });
          let hatNeg = false;
          for (let i = 0; i < 600; i++) {
            const t = gen();
            const { a, b, c } = t;
            assert.strictEqual(t.op, op);
            [a, b, c].forEach((n) => {
              assert(Number.isInteger(n), `keine Ganzzahl: ${A.alsText(t, true)}`);
              if (!negativ) assert(n >= 0 && n <= raum, `außerhalb [0,${raum}]: ${A.alsText(t, true)}`);
              else assert(Math.abs(n) <= raum, `außerhalb [-${raum},${raum}]: ${A.alsText(t, true)}`);
              if (n < 0) hatNeg = true;
            });
            if (op === '+') assert(a + b === c, A.alsText(t, true));
            if (op === '-') assert(a - b === c, A.alsText(t, true));
            if (op === '*') assert(a * b === c, A.alsText(t, true));
            if (op === '/') assert(b !== 0 && (negativ || b > 0) && b * c === a, A.alsText(t, true));
            if (!einsetzen) assert(t.luecke === 'c');
            assert.strictEqual(t.loesung, t[t.luecke]);
            if (b < 0 && t.luecke !== 'b') {
              assert(A.alsText(t, true).includes(`(−${Math.abs(b)})`), `Klammer fehlt: ${A.alsText(t, true)}`);
            }
            if ((a < 0 && t.luecke !== 'a') || (b < 0 && t.luecke !== 'b')) {
              assert(A.alsSatz(t).includes('minus '), `Satz ohne minus: ${A.alsSatz(t)}`);
            }
            // Eindeutigkeit der Lücke
            if (t.luecke !== 'c') {
              const minX = negativ ? -raum : 0;
              const passt = [];
              for (let x = minX; x <= raum; x++) {
                const aa = t.luecke === 'a' ? x : a;
                const bb = t.luecke === 'b' ? x : b;
                const r = op === '+' ? aa + bb : op === '-' ? aa - bb : op === '*' ? aa * bb : bb ? aa / bb : NaN;
                if (r === c) passt.push(x);
              }
              assert(passt.length === 1, `mehrdeutig: ${A.alsText(t)} -> ${passt}`);
            }
          }
          if (negativ) assert(hatNeg, `keine negativen Zahlen bei ${op} bis ${raum}`);
        });
      }
    }
  }
}
pruefe('keine direkte Wiederholung', () => {
  const gen = A.erzeuger({ ops: ['+'], raum: 20, einsetzen: false });
  const l = Array.from({ length: 10 }, gen).map((t) => t.key);
  assert(new Set(l).size === 10, l.join(' '));
});

// ---- Zielzeit, Rekord-Schlüssel und Sterne ----
const H = require('../server/hilfe.js');
pruefe('Zielzeit je Aufgabe', () => {
  const z = (a, op, b, c, luecke = 'c', sp = false) => A.zielzeit({ a, op, b, c, luecke }, sp);
  assert.strictEqual(z(3, '+', 4, 7), 3);
  assert.strictEqual(z(12, '+', 5, 17), 3);
  assert.strictEqual(z(8, '+', 7, 15), 4);
  assert.strictEqual(z(84, '-', 21, 63), 5);
  assert.strictEqual(z(45, '+', 38, 83), 7);
  assert.strictEqual(z(340, '+', 180, 520), 7);
  assert.strictEqual(z(345, '+', 187, 532), 9);
  assert.strictEqual(z(6, '*', 7, 42), 4);
  assert.strictEqual(z(12, '*', 15, 180), 6);
  assert.strictEqual(z(56, '/', 7, 8), 5);
  assert.strictEqual(z(360, '/', 9, 40), 7);
  assert.strictEqual(z(-3, '*', 4, -12), 5.5);
  assert.strictEqual(z(3, '+', 4, 7, 'a'), 5);       // Einsetzen
  assert.strictEqual(z(3, '+', 4, 7, 'c', true), 4.5); // gesprochene Antwort
});
pruefe('Rechenarten, Rekord-Schlüssel und Speicher-Migration', () => {
  assert.strictEqual(A.opsTeil(['-', '+', '-']), '+-');
  assert(A.opsGueltig('+-*/'));
  assert(!A.opsGueltig('-+'));
  assert(!A.opsGueltig('++'));
  assert(!A.opsGueltig(''));
  assert(A.raumGueltig(1000));
  assert(!A.raumGueltig(15));
  assert.strictEqual(A.opsText('+-', 200, false), '+ − bis 200');
  assert.strictEqual(A.opsText('+-', 200, true), '+ − (−200 bis 200)');
  assert.deepStrictEqual(A.ausUebungen(['plus20u', 'mal']), { ops: ['+', '*'], raum: 100 });

  assert.deepStrictEqual(H.rekordKey('schrift|zehn|+|10|'), { key: 'schrift|zehn|+|10|', art: 'zehn' });
  assert.deepStrictEqual(H.rekordKey('sprache|m5|+-*/|1000|EN'), { key: 'sprache|m5|+-*/|1000|EN', art: 'm5' });
  assert.deepStrictEqual(H.rekordKey('schrift|a20|-*|200|N'), { key: 'schrift|a20|-*|200|N', art: 'a20' });
  assert.strictEqual(H.rekordKey('schrift|zehn|-+|10|'), null);
  assert.strictEqual(H.rekordKey('schrift|zehn|+|15|'), null);
  assert.strictEqual(H.rekordKey('schrift|zehn|+|10|NE'), null);
  assert(H.kategorieText('sprache|m1|+-|200|EN').includes('−200 bis 200'));
  assert(H.kategorieText('sprache|m1|+-|200|EN').includes('Einsetzen'));

  global.Aufgaben = A;
  const S = require('../js/speicher.js');
  const geraet = {
    settings: { uebungen: ['plus20u', 'minus20'] },
    rekorde: {
      'schrift|zehn|plus10|': { wert: 15 },
      'schrift|zehn|+|10|': { wert: 12 },
      'sprache|a20|mal|E': { wert: 40 },
    },
  };
  S.uebungenUmstellen(geraet);
  assert.deepStrictEqual(geraet.settings.ops, ['+', '-']);
  assert.strictEqual(geraet.settings.raum, 20);
  assert.strictEqual(geraet.settings.negativ, false);
  assert.strictEqual(geraet.settings.uebungen, undefined);
  assert.deepStrictEqual(Object.keys(geraet.rekorde).sort(), ['schrift|zehn|+|10|', 'sprache|a20|*|100|E']);
  assert.strictEqual(geraet.rekorde['schrift|zehn|+|10|'].wert, 12);

  const speicher = {};
  global.localStorage = {
    getItem: (k) => (k in speicher ? speicher[k] : null),
    setItem: (k, v) => { speicher[k] = String(v); },
    removeItem: (k) => { delete speicher[k]; },
  };
  S.benutzerLaden();
  const u1 = S.benutzerAnlegen('Anna', { art: 'emoji', wert: '🦊' });
  const u2 = S.benutzerAnlegen('Ben', { art: 'emoji', wert: '🐻' });
  const geaendert = S.benutzerAendern(u1.id, 'Anni', { art: 'emoji', wert: '🦄' });
  assert.strictEqual(geaendert.name, 'Anni');
  assert.deepStrictEqual(geaendert.bild, { art: 'emoji', wert: '🦄' });
  assert.strictEqual(S.benutzerAendern('unbekannt', 'X', { art: 'emoji', wert: '🚀' }), null);
  const neuGeladen = S.benutzerLaden();
  assert.strictEqual(neuGeladen[0].name, 'Anni');
  assert.deepStrictEqual(neuGeladen[0].bild, { art: 'emoji', wert: '🦄' });
  assert.strictEqual(neuGeladen[1].name, 'Ben');
  assert.deepStrictEqual(neuGeladen[1].bild, { art: 'emoji', wert: '🐻' });
  delete global.localStorage;
});
pruefe('Sterne nach Genauigkeit und Tempo', () => {
  const st = (gestellt, falsch, zeit, ziel = 30) => A.sterne({ gestellt, falsch, zeit, ziel });
  assert.strictEqual(st(10, 0, 30), 5);
  assert.strictEqual(st(10, 0, 31), 4);
  assert.strictEqual(st(10, 1, 20), 4);
  assert.strictEqual(st(10, 1, 50), 3);
  assert.strictEqual(st(10, 0, 70), 2);        // fehlerfrei, aber sehr langsam
  assert.strictEqual(st(10, 2, 20), 2);
  assert.strictEqual(st(10, 4, 20), 1);
  assert.strictEqual(st(10, 6, 20), 0);        // weniger als die Hälfte richtig
  assert.strictEqual(st(40, 2, 30), 4);        // 2 Fehler bei 40 Aufgaben erlaubt
  assert.strictEqual(st(0, 0, 60), 0);
});

// ---- Zahlwörter & Vosk-Grammatik ----
const FAELLE = {
  'sieben': 7, 'siebzehn': 17, 'dreiundvierzig': 43, 'drei und vierzig': 43, 'hundert': 100,
  'zwo': 2, 'null': 0, 'elf': 11, 'zwölf': 12, 'einundzwanzig': 21, 'neunundneunzig': 99,
  'dreißig': 30, '42': 42, 'das ist 8': 8, 'drei plus vier ist sieben': 7, 'Fünfzehn.': 15,
  'achtundfünfzig': 58, 'eins': 1, 'sechzig': 60, 'hallo': null, '': null,
  'nein': 9, 'Neu': 9, 'nine': 9, 'Nein.': 9, 'neun': 9, 'sex': 6, 'frei': 3,
  'minus fünf': -5, 'minus dreiundzwanzig': -23, '-12': -12, '−7': -7, 'minus nein': -9, 'minus null': 0,
  'drei minus acht ist minus fünf': -5, 'sieben minus zwei ist fünf': 5,
  'zweihundert': 200, 'zweihundertfünfzig': 250, 'dreihundert und vier': 304,
  'neunhundertneunundneunzig': 999, 'tausend': 1000, 'eintausend': 1000,
  'minus zweihundertfünfzig': -250, 'minus tausend': -1000,
};
for (const [t, z] of Object.entries(FAELLE)) {
  pruefe(`Zahlwort "${t}"`, () => assert.strictEqual(Zahlwort.parse(t), z));
}
pruefe('Vosk-Grammatik enthält minus und bis 1000', () => {
  assert(Array.isArray(VoskErkennung.WOERTER));
  assert(VoskErkennung.WOERTER.includes('minus'));
  assert(VoskErkennung.WOERTER.includes('zweihundert'));
  assert(VoskErkennung.WOERTER.includes('tausend'));
});
pruefe('alle Zahlen 0-100 als Wort', () => {
  const E = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
  const T = { 10: 'zehn', 11: 'elf', 12: 'zwölf', 13: 'dreizehn', 14: 'vierzehn', 15: 'fünfzehn', 16: 'sechzehn', 17: 'siebzehn', 18: 'achtzehn', 19: 'neunzehn' };
  const Z = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
  for (let n = 0; n <= 100; n++) {
    let w;
    if (n < 10) w = E[n];
    else if (n < 20) w = T[n];
    else if (n === 100) w = 'hundert';
    else if (n % 10 === 0) w = Z[n / 10];
    else w = (n % 10 === 1 ? 'ein' : E[n % 10]) + 'und' + Z[Math.floor(n / 10)];
    assert.strictEqual(Zahlwort.parse(w), n, w);
  }
});

// ---- Jonas-Schnipsel ----
const fs = require('fs');
const path = require('path');
pruefe('Jonas zerlegt Vorlese-Sätze', () => {
  assert.deepStrictEqual(Jonas.zerlegen('7 minus 5'), ['z7', 'minus', 'e5']);
  assert.deepStrictEqual(Jonas.zerlegen('Wie viel plus 4 ergibt 9?'), ['wieviel-anfang', 'plus', 'z4', 'ergibt', 'f9']);
  assert.deepStrictEqual(Jonas.zerlegen('23 durch wie viel ergibt 1?'), ['z23', 'durch', 'wieviel', 'ergibt', 'f1']);
  assert.strictEqual(Jonas.zerlegen('Hallo Welt'), null);
});
pruefe('Jonas hat Schnipsel für alle Aufgaben bis 100', () => {
  for (const negativ of [false, true]) {
    const gen = A.erzeuger({ ops: A.OPS, raum: 100, negativ, einsetzen: true });
    for (let i = 0; i < 5000; i++) {
      const namen = Jonas.zerlegen(A.alsSatz(gen()));
      assert.ok(namen);
      for (const n of namen) assert.ok(fs.existsSync(path.join(__dirname, '..', 'audio', 'jonas', n + '.mp3')), n);
    }
  }
});

// ---- Schrauben ----
pruefe('Schrauben-Levels 1-20 lösbar', () => {
  for (let nr = 1; nr <= 20; nr++) {
    const t0 = Date.now();
    const s = Schrauben.level(nr);
    assert(Schrauben.loesbar(s), `Level ${nr}`);
    assert(!Schrauben.geloest(s), `Level ${nr} schon gelöst`);
    assert(Date.now() - t0 < 3000, `Level ${nr} zu langsam`);
  }
});
pruefe('Schrauben gleiche Nummer = gleiches Level', () => {
  assert.deepStrictEqual(Schrauben.level(5), Schrauben.level(5));
});

// ---- Unblock ----
pruefe('Unblock-Levels 1-30', () => {
  const d = [];
  for (let nr = 1; nr <= 30; nr++) {
    const t0 = Date.now();
    const lv = Unblock.level(nr);
    assert(lv && lv.d >= 1, `Level ${nr} leer`);
    assert(!Unblock.geloest(lv.pos), `Level ${nr} schon gelöst`);
    const ms = Date.now() - t0;
    assert(ms < 4000, `Level ${nr} braucht ${ms} ms`);
    d.push(`${nr}:${lv.d}(${ms}ms)`);
  }
  console.log('      Mindestzüge:', d.join(' '));
});

// ---- Weihnachtstheme ----
pruefe('Weihnachtstheme nur 15. bis 24. Dezember', () => {
  const an = (m, t, ...zeit) => Weihnachten.aktiv(new Date(2026, m - 1, t, ...zeit));
  assert(!an(12, 14, 23, 59) && an(12, 15) && an(12, 24, 23, 59) && !an(12, 25));
  assert(!an(11, 20) && !an(1, 20));
  assert(Weihnachten.aktiv(new Date(2031, 11, 20)), 'gilt jedes Jahr');
  assert(Weihnachten.countdown(new Date(2026, 11, 23)).includes('Noch 1-mal'));
  assert(Weihnachten.countdown(new Date(2026, 11, 24)).includes('Heute'));
});

// ---- Server: Konten und Klassen-Import ----
pruefe('Benutzername und Adresse', () => {
  assert.strictEqual(H.benutzername(' lena.m '), 'lena.m');
  assert.strictEqual(H.benutzername('max mustermann'), null);
  assert.strictEqual(H.benutzername('a'), null);
  assert.strictEqual(H.email('Lena@Piazzi.at', 'piazzi.at'), 'lena@piazzi.at');
  assert.strictEqual(H.email('lena@piazzi.at.evil.com', 'piazzi.at'), null);
  assert.strictEqual(H.email('lena@xpiazzi.at', 'piazzi.at'), null);
  assert.strictEqual(H.passwort('12345'), null);
});
pruefe('Klassen-CSV', () => {
  const csv = '﻿Benutzername;Klasse\r\nmax.muster;1a\r\n\r\n"Lena.Berg@bgblumenstrasse.at","2b"\nfremd@gmail.com;1a\nnurname\nzu viel leer;1a\nanna\t3c\n';
  const r = H.klassenCsv(csv, 'bgblumenstrasse.at');
  assert.deepStrictEqual(r.zeilen, [
    { benutzername: 'max.muster', klasse: '1a' }, { benutzername: 'lena.berg', klasse: '2b' }, { benutzername: 'anna', klasse: '3c' },
  ]);
  assert.deepStrictEqual(r.fehler.map((f) => f.zeile), [5, 6, 7]);
});

// ---- Turniermodus (server/turnier.js) ----
const Turnier = require('../server/turnier.js');
const TurnierRouten = require('../server/turnier-routen.js');

const antwortenUndSenden = (turnier, schluessel, daten, jetzt) => {
  const res = Turnier.antworten(turnier, schluessel, daten, jetzt);
  if (res.rundeFertig || res.zeitUm) {
    TurnierRouten.rundenendeSenden(turnier);
  }
  return res;
};

pruefe('Turnier-Gruppen für n = 2..60', () => {
  for (let n = 2; n <= 60; n++) {
    const kinder = Array.from({ length: n }, (_, i) => `k_${i + 1}`);
    for (const gg of [3, 4, 5]) {
      const gruppen = Turnier.gruppenEinteilen(kinder, gg);
      assert(gruppen.length >= 1, `n=${n}, gg=${gg}: keine Gruppen`);
      const enthalten = new Set();
      let minGr = Infinity;
      let maxGr = 0;
      for (const g of gruppen) {
        assert(g.length >= 2, `n=${n}, gg=${gg}: Gruppe kleiner als 2: ${g.length}`);
        if (g.length < minGr) minGr = g.length;
        if (g.length > maxGr) maxGr = g.length;
        for (const k of g) {
          assert(!enthalten.has(k), `n=${n}, gg=${gg}: doppelt ${k}`);
          enthalten.add(k);
        }
      }
      assert.strictEqual(enthalten.size, n, `n=${n}, gg=${gg}: nicht alle Kinder`);
      assert(maxGr - minGr <= 1, `n=${n}, gg=${gg}: ungleichmäßig ${minGr}..${maxGr}`);
    }
  }
});

pruefe('Turnier-KO-Baum für k = 2..60', () => {
  for (let k = 2; k <= 60; k++) {
    const kinder = Array.from({ length: k }, (_, i) => `k_${i + 1}`);
    const baum = Turnier.koBaumErstellen(kinder);
    const zweierpotenz = 2 ** Math.ceil(Math.log2(k));
    assert.strictEqual(baum.groesse, zweierpotenz);
    assert.strictEqual(baum.freiloseAnzahl, zweierpotenz - k);

    const gefunden = new Set();
    baum.duelleRunde1.forEach((d) => {
      [d.t1, d.t2].filter(Boolean).forEach((id) => {
        assert(!gefunden.has(id), `k=${k}: doppeltes Kind ${id}`);
        gefunden.add(id);
      });
      if (d.freilos) {
        assert(d.t1 && !d.t2, `k=${k}: Freilos-Slot ungültig`);
        assert.strictEqual(d.sieger, d.t1);
      }
    });
    assert.strictEqual(gefunden.size, k, `k=${k}: nicht alle Kinder im Baum`);
  }
});

pruefe('Turnier-Wertung Aufgaben- und Zeitmodus', () => {
  // Aufgaben-Modus: mehr richtig > weniger Zeit (inkl. Strafe)
  const spAufgaben = {
    teilnehmer: ['k1', 'k2', 'k3'],
    freilos: false,
    dauerMs: 20000,
    start: 1000,
    stand: {
      k1: { index: 10, richtig: 9, falsch: 1, fertigUm: 15000, letzterPunktUm: 14000 }, // 9 richtig, 14s + 5s = 19s
      k2: { index: 10, richtig: 9, falsch: 0, fertigUm: 18000, letzterPunktUm: 18000 }, // 9 richtig, 17s + 0s = 17s -> gewinnt vor k1!
      k3: { index: 10, richtig: 10, falsch: 0, fertigUm: 19000, letzterPunktUm: 19000 }, // 10 richtig -> Platz 1!
    },
  };
  const ergA = Turnier.wertungSpiel(spAufgaben, 'aufgaben', { strafe: 5 });
  assert.strictEqual(ergA[0].id, 'k3');
  assert.strictEqual(ergA[0].platz, 1);
  assert.strictEqual(ergA[1].id, 'k2');
  assert.strictEqual(ergA[1].platz, 2);
  assert.strictEqual(ergA[2].id, 'k1');
  assert.strictEqual(ergA[2].platz, 3);

  // Zeit-Modus: Punkte = richtig - floor(falsch/4)
  const spZeit = {
    teilnehmer: ['z1', 'z2', 'z3'],
    freilos: false,
    start: 1000,
    stand: {
      z1: { index: 15, richtig: 12, falsch: 3, fertigUm: null, letzterPunktUm: 20000 }, // 12 - 0 = 12 Pkt, 3 Falsch
      z2: { index: 16, richtig: 13, falsch: 3, fertigUm: null, letzterPunktUm: 22000 }, // 13 - 0 = 13 Pkt -> Platz 1
      z3: { index: 16, richtig: 12, falsch: 1, fertigUm: null, letzterPunktUm: 21000 }, // 12 - 0 = 12 Pkt, 1 Falsch -> vor z1
    },
  };
  const ergZ = Turnier.wertungSpiel(spZeit, 'zeit');
  assert.strictEqual(ergZ[0].id, 'z2');
  assert.strictEqual(ergZ[0].platz, 1);
  assert.strictEqual(ergZ[1].id, 'z3');
  assert.strictEqual(ergZ[1].platz, 2);
  assert.strictEqual(ergZ[2].id, 'z1');
  assert.strictEqual(ergZ[2].platz, 3);

  // Nicht angetreten verliert
  const spNicht = {
    teilnehmer: ['a1', 'a2'],
    freilos: false,
    start: 1000,
    stand: {
      a1: { index: 1, richtig: 0, falsch: 1, fertigUm: null, letzterPunktUm: null },
      a2: { index: 0, richtig: 0, falsch: 0, fertigUm: null, letzterPunktUm: null }, // nicht angetreten
    },
  };
  const ergNicht = Turnier.wertungSpiel(spNicht, 'aufgaben');
  assert.strictEqual(ergNicht[0].id, 'a1');
  assert.strictEqual(ergNicht[1].id, 'a2');
  assert.strictEqual(ergNicht[1].nichtAngetreten, true);

  // Freilos
  const spFrei = { freilos: true, sieger: 'f1', teilnehmer: ['f1'] };
  const ergFrei = Turnier.wertungSpiel(spFrei, 'aufgaben');
  assert.strictEqual(ergFrei[0].id, 'f1');
  assert.strictEqual(ergFrei[0].freilos, true);
});

pruefe('Turnier-Aufgaben für Kinder ohne Lösung', () => {
  const aufg = { a: 7, op: '+', b: 5, c: 12, luecke: 'c', loesung: 12, uebung: 'plus20' };
  const gefiltert = Turnier.aufgabenFuerKind(aufg);
  assert.strictEqual(gefiltert.loesung, undefined);
  assert.strictEqual(gefiltert.c, null);
  assert.strictEqual(gefiltert.a, 7);
  assert.strictEqual(gefiltert.b, 5);
  assert.strictEqual(gefiltert.stellen, 2);

  const lueckeA = { a: 4, op: '+', b: 6, c: 10, luecke: 'a', loesung: 4, uebung: 'plus10' };
  const gefiltertA = Turnier.aufgabenFuerKind(lueckeA);
  assert.strictEqual(gefiltertA.a, null);
  assert.strictEqual(gefiltertA.c, 10);
  assert.strictEqual(gefiltertA.stellen, 1);

  const neg = { a: 3, op: '-', b: 8, c: -5, luecke: 'c', loesung: -5 };
  const gefiltertNeg = Turnier.aufgabenFuerKind(neg);
  assert.strictEqual(gefiltertNeg.stellen, 1);
});

pruefe('Turnier-Zustandsautomat und doppelte Antwort', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Test-Cup',
    einstellungen: { format: 'sprint', anzahl: 5 },
  });

  // Befehl naechste in lobby muss abgelehnt werden
  assert.throws(() => Turnier.naechste(t, leitung), /nicht erlaubt/);

  // Kinder beitreten
  const k1 = Turnier.beitreten(code, { name: 'Anna', emoji: '🦊' });
  const k2 = Turnier.beitreten(code, { name: 'Ben', emoji: '🐻' });
  assert.strictEqual(t.teilnehmer.size, 2);

  // Name doppelt ablehnen
  assert.throws(() => Turnier.beitreten(code, { name: 'anna', emoji: '🐼' }), /gibt es schon/);

  // Starten -> vorschau
  Turnier.starten(t, leitung);
  assert.strictEqual(t.phase, 'vorschau');

  // Runde starten -> countdown -> laeuft
  const { startUm } = Turnier.rundeStarten(t, leitung, 1000);
  assert.strictEqual(t.phase, 'countdown');
  Turnier.rundeAktivieren(t, startUm);
  assert.strictEqual(t.phase, 'laeuft');

  // Antworten
  const spielId = t.runden[0].spiele[0].id;
  const aufg0 = t.runden[0].spiele[0].aufgaben[0];

  // Richtig antworten mit Index 0
  const r1 = Turnier.antworten(t, k1.schluessel, { spiel: spielId, index: 0, wert: aufg0.loesung }, 2000);
  assert.strictEqual(r1.richtig, true);
  assert.strictEqual(r1.index, 1);

  // Selbe Antwort mit Index 0 nochmal senden -> muss ignoriert werden!
  const rDoppelt = Turnier.antworten(t, k1.schluessel, { spiel: spielId, index: 0, wert: aufg0.loesung }, 2100);
  assert.strictEqual(rDoppelt.ignoriert, true);
  assert.strictEqual(t.runden[0].spiele[0].stand[k1.id].richtig, 1);

  // Vorzeitiges Beenden durch Leitung
  Turnier.rundeBeenden(t, leitung, 3000);
  assert.strictEqual(t.phase, 'auswertung');
  Turnier.naechste(t, leitung);
  assert.strictEqual(t.phase, 'ende'); // Sprint endet nach naechste!

  // Antwort nach Rundenende wird ignoriert
  const rSpät = Turnier.antworten(t, k2.schluessel, { spiel: spielId, index: 0, wert: 5 }, 4000);
  assert.strictEqual(rSpät.ignoriert, true);
});

pruefe('A1: Schnelleres Kind gewinnt bei gleicher Anzahl Richtiger', () => {
  // k_langsam ist zuerst gelistet (Index 0), hat aber 100 s gebraucht.
  // k_schnell ist an Index 1, hat 5 s gebraucht.
  const sp = {
    teilnehmer: ['k_langsam', 'k_schnell'],
    freilos: false,
    stand: {
      k_langsam: { index: 10, richtig: 10, falsch: 0, fertigUm: 101000, letzterPunktUm: 101000 },
      k_schnell: { index: 10, richtig: 10, falsch: 0, fertigUm: 6000, letzterPunktUm: 6000 },
    },
  };
  // Rundenstart t=1000
  const erg = Turnier.wertungSpiel(sp, 'aufgaben', { strafe: 5 }, 1000, 120000);
  assert.strictEqual(erg[0].id, 'k_schnell', 'k_schnell muss gewinnen');
  assert.strictEqual(erg[0].platz, 1);
  assert.strictEqual(erg[1].id, 'k_langsam');
  assert.strictEqual(erg[1].platz, 2);
});

pruefe('A3: Duell mit Gleichstand wechselt in Phase entscheidung und Sieger kommt weiter', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Entscheidung-Test',
    einstellungen: { format: 'ko', anzahl: 5 },
  });
  const k1 = Turnier.beitreten(code, { name: 'KindA', emoji: '🦊' });
  const k2 = Turnier.beitreten(code, { name: 'KindB', emoji: '🐻' });

  Turnier.starten(t, leitung);
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);

  const spiel = t.runden[0].spiele[0];
  assert.strictEqual(spiel.teilnehmer.length, 2);

  // Beide Kinder antworten identisch zu identischen Zeitpunkten (5 Richtige, 0 Fehler)
  spiel.aufgaben.forEach((aufg, i) => {
    const tMs = 5000 + i * 1000;
    antwortenUndSenden(t, k1.schluessel, { spiel: spiel.id, index: i, wert: aufg.loesung }, tMs);
    antwortenUndSenden(t, k2.schluessel, { spiel: spiel.id, index: i, wert: aufg.loesung }, tMs);
  });

  // Durch den Gleichstand muss die Phase 'entscheidung' sein!
  assert.strictEqual(t.phase, 'entscheidung', 'Phase muss nach Gleichstand entscheidung sein');
  assert(spiel.entscheidung, 'Spiel muss Entscheidungsaufgabe haben');
  assert(spiel.entscheidung.aufgabe, 'Entscheidungsaufgabe muss vorhanden sein');
  assert.strictEqual(spiel.entscheidung.geloestVon, null);

  // Kind A antwortet falsch
  const rFalsch = Turnier.antworten(t, k1.schluessel, { spiel: spiel.id, wert: 9999 }, 11000);
  assert.strictEqual(rFalsch.richtig, false);
  assert.strictEqual(rFalsch.gesperrt, true);

  // Kind A versucht sofort noch einmal während der 3s-Sperre
  const rGesperrt = Turnier.antworten(t, k1.schluessel, { spiel: spiel.id, wert: spiel.entscheidung.aufgabe.loesung }, 12000);
  assert.strictEqual(rGesperrt.ignoriert, true);
  assert.strictEqual(rGesperrt.gesperrt, true);

  // Kind B antwortet richtig auf die (neue) Aufgabe
  const aufgNeu = spiel.entscheidung.aufgabe;
  const rRichtig = Turnier.antworten(t, k2.schluessel, { spiel: spiel.id, wert: aufgNeu.loesung }, 15000);
  assert.strictEqual(rRichtig.richtig, true);
  assert.strictEqual(rRichtig.entscheidungGewonnen, true);

  // Nun muss die Runde beendet sein und Kind B als Sieger feststehen
  assert.strictEqual(t.phase, 'auswertung');
  assert.strictEqual(spiel.ergebnis[0].id, k2.id, 'Kind B muss Duell gewonnen haben');
  assert.strictEqual(spiel.ergebnis[1].id, k1.id, 'Kind A muss verloren haben');

  // Nächste Runde beendet das Turnier (da Finale)
  Turnier.naechste(t, leitung);
  assert.strictEqual(t.phase, 'ende');
  assert.strictEqual(t.teilnehmer.get(k2.id).platz, 1);
  assert.strictEqual(t.teilnehmer.get(k1.id).platz, 2);
});

// Duell mit Gleichstand bis zur Phase 'entscheidung', mit nachgebauten Live-Verbindungen
function entscheidungsDuell(titel) {
  const { code, leitung, turnier: t } = Turnier.anlegen({ titel, einstellungen: { format: 'ko', anzahl: 5 } });
  const k1 = Turnier.beitreten(code, { name: 'KindA', emoji: '🦊' });
  const k2 = Turnier.beitreten(code, { name: 'KindB', emoji: '🐻' });
  const post = { leitung: [], [k1.id]: [], [k2.id]: [] };
  const verbindung = (rolle, id) => ({ res: { write: (m) => post[id || 'leitung'].push(m) }, rolle, schluessel: null, teilnehmerId: id });
  TurnierRouten.verbindungen.set(code, new Set([verbindung('leitung', null), verbindung('kind', k1.id), verbindung('kind', k2.id)]));
  // Ereignisse eines Empfängers als [{ ev, daten }]
  const ereignisse = (id) => post[id].map((m) => {
    const ev = /event: (\w+)/.exec(m);
    return ev ? { ev: ev[1], daten: JSON.parse(/data: (.*)/.exec(m)[1]) } : null;
  }).filter(Boolean);

  Turnier.starten(t, leitung);
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);
  const spiel = t.runden[0].spiele[0];
  spiel.aufgaben.slice(0, 5).forEach((aufg, i) => {
    antwortenUndSenden(t, k1.schluessel, { spiel: spiel.id, index: i, wert: aufg.loesung }, 5000 + i * 1000);
    antwortenUndSenden(t, k2.schluessel, { spiel: spiel.id, index: i, wert: aufg.loesung }, 5000 + i * 1000);
  });
  assert.strictEqual(t.phase, 'entscheidung');
  return { code, leitung, t, k1, k2, spiel, ereignisse };
}

pruefe('Entscheidung gelöst: rundenende geht an Lehrkraft und Kinder, Beamer sieht den Sieger', () => {
  const { code, t, k1, k2, spiel, ereignisse } = entscheidungsDuell('Entscheidung-Senden');
  const r = Turnier.antworten(t, k2.schluessel, { spiel: spiel.id, wert: spiel.entscheidung.aufgabe.loesung }, 12000);
  assert.strictEqual(r.entscheidungBeendet, true);
  // So ruft es die Route auf
  TurnierRouten.rundenendeSenden(t);

  const ende = (id) => ereignisse(id).filter((e) => e.ev === 'rundenende');
  assert.strictEqual(ende('leitung').length, 1, 'Lehrkraft bekommt rundenende');
  assert.strictEqual(ende(k1.id).length, 1, 'Kind A bekommt rundenende');
  assert.strictEqual(ende(k2.id).length, 1, 'Kind B bekommt rundenende');
  assert.strictEqual(ende(k2.id)[0].daten.ich.ausgang, 'gewonnen');
  assert.strictEqual(ende(k1.id)[0].daten.ich.ausgang, 'verloren');

  // Beamer: Stand der Entscheidung ja, Aufgabe mit Lösung nein
  const anzeige = ende('leitung')[0].daten.runde.spiele[0];
  assert.strictEqual(anzeige.entscheidung.geloestVon, k2.id);
  assert.strictEqual(anzeige.entscheidung.aufgabe, undefined, 'Entscheidungsaufgabe darf nicht an den Beamer');
  assert.strictEqual(anzeige.ergebnis[0].id, k2.id);
  assert.deepStrictEqual(anzeige.ergebnis.map((e) => e.platz), [1, 2], 'nach der Entscheidung kein geteilter Platz');
  TurnierRouten.verbindungen.delete(code);
});

pruefe('Entscheidung nach 60 s ohne Lösung: rundenende geht trotzdem raus', () => {
  const { code, t, k1, spiel, ereignisse } = entscheidungsDuell('Entscheidung-Zeit');
  // So ruft es der 60-s-Timer auf
  Turnier.entscheidungTimeoutAufloesen(t);
  TurnierRouten.rundenendeSenden(t);
  assert.strictEqual(t.phase, 'auswertung');
  assert.strictEqual(ereignisse('leitung').filter((e) => e.ev === 'rundenende').length, 1, 'Lehrkraft bekommt rundenende');
  assert.strictEqual(ereignisse(k1.id).filter((e) => e.ev === 'rundenende').length, 1, 'Kind bekommt rundenende');
  assert(spiel.entscheidung.losEntscheidung, 'Sieger per Los oder Fehlerzahl festgelegt');
  TurnierRouten.verbindungen.delete(code);
});

pruefe('A2: Zeit-Runde beendet sich zur Zeitgrenze und blockiert späte Antworten', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Zeit-Test',
    einstellungen: { format: 'sprint', art: 'zeit', sekunden: 30 },
  });
  const k1 = Turnier.beitreten(code, { name: 'Kati', emoji: '🐱' });
  const k2 = Turnier.beitreten(code, { name: 'Lars', emoji: '🦁' });

  // Verbindung simulieren
  const gesendet = [];
  const fakeRes = { write: (msg) => gesendet.push(msg) };
  TurnierRouten.verbindungen.set(code, new Set([{
    res: fakeRes,
    rolle: 'leitung',
    schluessel: leitung,
    teilnehmerId: null,
  }]));

  Turnier.starten(t, leitung);
  Turnier.rundeStarten(t, leitung, 1000); // startUm = 4000, dauer = 30000, endeUm = 34000
  Turnier.rundeAktivieren(t, 4000);
  assert.strictEqual(t.phase, 'laeuft');

  const spielId = t.runden[0].spiele[0].id;
  const aufg0 = t.runden[0].spiele[0].aufgaben[0];

  // Antwort während der Runde (t=10000) -> gezählt
  const r1 = Turnier.antworten(t, k1.schluessel, { spiel: spielId, index: 0, wert: aufg0.loesung }, 10000);
  assert.strictEqual(r1.richtig, true);

  // Antwort 1,5s nach dem EndeUm (t=35500) -> ignoriert und meldet zeitUm
  const rSpät = Turnier.antworten(t, k2.schluessel, { spiel: spielId, index: 0, wert: aufg0.loesung }, 35500);
  assert.strictEqual(rSpät.ignoriert, true);
  assert.strictEqual(rSpät.zeitUm, true);
  assert.strictEqual(rSpät.grund, 'Zeit um');

  // turnier.js beendet die Runde nicht mehr still im Hintergrund
  assert.strictEqual(t.phase, 'laeuft');

  // Die Route ruft daraufhin rundenendeSenden(t) auf
  TurnierRouten.rundenendeSenden(t);
  assert.strictEqual(t.phase, 'auswertung');
  assert(gesendet.some((m) => m.includes('event: rundenende')), 'rundenende-Event muss gesendet werden');

  // Spätere Antwort nach Beendigung wird wegen phase !== laeuft abgelehnt
  const rDanach = Turnier.antworten(t, k2.schluessel, { spiel: spielId, index: 0, wert: aufg0.loesung }, 36000);
  assert.strictEqual(rDanach.ignoriert, true);
  assert.strictEqual(rDanach.grund, 'Runde läuft nicht');
});

pruefe('A3: Liga mit 13 Kindern spielt 3 Runden und endet mit Rangliste', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Liga-Test',
    einstellungen: { format: 'liga', ligaRunden: 3, anzahl: 5 },
  });

  const kinder = Array.from({ length: 13 }, (_, i) =>
    Turnier.beitreten(code, { name: `Kind_${i + 1}`, emoji: H.EMOJIS[i] })
  );

  Turnier.starten(t, leitung);
  assert.strictEqual(t.phase, 'vorschau');

  // 3 Liga-Runden durchspielen
  for (let r = 1; r <= 3; r++) {
    Turnier.rundeStarten(t, leitung, 1000);
    Turnier.rundeAktivieren(t, 4000);
    assert.strictEqual(t.phase, 'laeuft');

    const runde = t.runden[t.aktuelleRundeNr - 1];
    const spiel = runde.spiele[0];
    assert.strictEqual(spiel.teilnehmer.length, 13, 'Alle 13 müssen im selben Sprint sein');

    // Jedes Kind antwortet
    spiel.teilnehmer.forEach((tnId, tIdx) => {
      const tn = kinder.find((k) => k.id === tnId);
      spiel.aufgaben.forEach((aufg, aIdx) => {
        // Erste Kinder antworten schneller und richtig
        const wert = aIdx === 0 && tIdx > 8 ? 9999 : aufg.loesung;
        antwortenUndSenden(t, tn.schluessel, { spiel: spiel.id, index: aIdx, wert }, 4100 + tIdx * 100 + aIdx * 10);
      });
    });

    assert.strictEqual(t.phase, 'auswertung');
    Turnier.naechste(t, leitung);
  }

  // Nach Runde 3 muss die Liga beendet sein
  assert.strictEqual(t.phase, 'ende');
  kinder.forEach((k) => {
    const tn = t.teilnehmer.get(k.id);
    assert(tn.platz !== null, `Kind ${tn.name} hat keinen Platz`);
    assert(tn.punkte >= 0, `Kind ${tn.name} hat keine Punkte`);
  });
  const sieger = Array.from(t.teilnehmer.values()).find((tn) => tn.platz === 1);
  assert(sieger, 'Sieger muss Platz 1 haben');
});

pruefe('A3: Gruppenphase mit 13 Kindern wechselt in KO-Baum bis zum Ende', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Gruppen-KO-Test',
    einstellungen: { format: 'gruppen_ko', gruppenGroesse: 4, gruppenRunden: 2, weiterProGruppe: 2, anzahl: 5 },
  });

  const kinder = Array.from({ length: 13 }, (_, i) =>
    Turnier.beitreten(code, { name: `Schueler_${i + 1}`, emoji: H.EMOJIS[i] })
  );

  Turnier.starten(t, leitung);
  assert.strictEqual(t.phase, 'vorschau');

  // Gruppenrunde 1 und 2 spielen
  for (let r = 1; r <= 2; r++) {
    Turnier.rundeStarten(t, leitung, 1000);
    Turnier.rundeAktivieren(t, 4000);
    assert.strictEqual(t.phase, 'laeuft');

    const runde = t.runden[t.aktuelleRundeNr - 1];
    assert.strictEqual(runde.stufe, 'gruppe');

    runde.spiele.forEach((sp) => {
      sp.teilnehmer.forEach((tnId, tIdx) => {
        const tn = kinder.find((k) => k.id === tnId);
        sp.aufgaben.forEach((aufg, aIdx) => {
          antwortenUndSenden(t, tn.schluessel, { spiel: sp.id, index: aIdx, wert: aufg.loesung }, 4100 + tIdx * 100 + aIdx * 10);
        });
      });
    });

    assert.strictEqual(t.phase, 'auswertung');
    Turnier.naechste(t, leitung);
  }

  // Nach 2 Gruppenrunden muss Runde 3 in der KO-Phase sein!
  const runde3 = t.runden[t.aktuelleRundeNr - 1];
  assert(t.inKoPhase, 'Muss in KO-Phase sein');
  assert(runde3.stufe !== 'gruppe', 'Runde 3 darf keine Gruppenrunde mehr sein');

  // KO-Phase bis zum Ende durchspielen
  let limit = 0;
  while (t.phase !== 'ende' && limit < 10) {
    limit++;
    Turnier.rundeStarten(t, leitung, 1000);
    Turnier.rundeAktivieren(t, 4000);

    const runde = t.runden[t.aktuelleRundeNr - 1];
    runde.spiele.forEach((sp) => {
      if (sp.freilos) return;
      sp.teilnehmer.forEach((tnId, tIdx) => {
        const tn = kinder.find((k) => k.id === tnId);
        sp.aufgaben.forEach((aufg, aIdx) => {
          antwortenUndSenden(t, tn.schluessel, { spiel: sp.id, index: aIdx, wert: aufg.loesung }, 4100 + tIdx * 200 + aIdx * 10);
        });
      });
    });

    if (t.phase === 'auswertung') {
      Turnier.naechste(t, leitung);
    }
  }

  assert.strictEqual(t.phase, 'ende');
  kinder.forEach((k) => {
    const tn = t.teilnehmer.get(k.id);
    assert(tn.platz !== null, `Kind ${tn.name} muss am Ende einen Platz haben`);
  });
});

pruefe('B4: Gruppen werden zufaellig gemischt und bei neuMischen neu ausgelost', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Gruppen-Mischen-Test',
    einstellungen: { format: 'gruppen_ko', gruppenGroesse: 3, gruppenRunden: 2, weiterProGruppe: 2, anzahl: 5 },
  });
  for (let i = 1; i <= 12; i++) {
    Turnier.beitreten(code, { name: `Schueler_${i}`, emoji: '🦊' });
  }
  Turnier.starten(t, leitung);
  const gruppen1 = JSON.stringify(t.gruppen);

  let veraendert = false;
  for (let i = 0; i < 20; i++) {
    Turnier.neuMischen(t, leitung);
    if (JSON.stringify(t.gruppen) !== gruppen1) {
      veraendert = true;
      break;
    }
  }
  assert(veraendert, 'Gruppenaufteilung muss sich durch neuMischen aendern');
});

pruefe('B5: Gruppen-KO Setzung trennt Gruppengegner und wertet Punkte > Richtig > Zeit', () => {
  const { code, turnier: t } = Turnier.anlegen({
    titel: 'Setzung-Test',
    einstellungen: { format: 'gruppen_ko', gruppenGroesse: 3, gruppenRunden: 1, weiterProGruppe: 2, anzahl: 5 },
  });
  const g1k1 = Turnier.beitreten(code, { name: 'G1_Erster', emoji: '🦊' });
  const g1k2 = Turnier.beitreten(code, { name: 'G1_Zweiter', emoji: '🐻' });
  const g1k3 = Turnier.beitreten(code, { name: 'G1_Dritter', emoji: '🐼' });
  const g2k1 = Turnier.beitreten(code, { name: 'G2_Erster', emoji: '🦁' });
  const g2k2 = Turnier.beitreten(code, { name: 'G2_Zweiter', emoji: '🐯' });
  const g2k3 = Turnier.beitreten(code, { name: 'G2_Dritter', emoji: '🐨' });

  t.gruppen = [
    [g1k1.id, g1k2.id, g1k3.id],
    [g2k1.id, g2k2.id, g2k3.id],
  ];

  const tnG1E = t.teilnehmer.get(g1k1.id);
  const tnG1Z = t.teilnehmer.get(g1k2.id);
  tnG1E.punkte = 5; tnG1E.gesamtRichtig = 10; tnG1E.gesamtZeit = 20;
  tnG1Z.punkte = 5; tnG1Z.gesamtRichtig = 8;  tnG1Z.gesamtZeit = 15;

  const tnG2E = t.teilnehmer.get(g2k1.id);
  const tnG2Z = t.teilnehmer.get(g2k2.id);
  tnG2E.punkte = 6; tnG2E.gesamtRichtig = 10; tnG2E.gesamtZeit = 20;
  tnG2Z.punkte = 4; tnG2Z.gesamtRichtig = 7;  tnG2Z.gesamtZeit = 25;

  const gesetzte = Turnier.gruppenKoSetzung(t.gruppen, t.teilnehmer, 2);
  assert.strictEqual(gesetzte[0], g2k1.id, 'G2_Erster muss bester Gruppensieger sein');
  assert.strictEqual(gesetzte[1], g1k1.id, 'G1_Erster muss zweiter Gruppensieger sein');

  const baum = Turnier.koBaumErstellen(gesetzte);
  const duell1 = baum.duelleRunde1[0];
  const duell2 = baum.duelleRunde1[1];
  const obereIds = [duell1.t1, duell1.t2];
  const untereIds = [duell2.t1, duell2.t2];

  assert(obereIds.includes(g2k1.id), 'G2_Erster muss in oberer Hälfte sein');
  assert(untereIds.includes(g2k2.id), 'G2_Zweiter muss in unterer Hälfte sein');
  assert(untereIds.includes(g1k1.id), 'G1_Erster muss in unterer Hälfte sein');
  assert(obereIds.includes(g1k2.id), 'G1_Zweiter muss in oberer Hälfte sein');
});

pruefe('B5: Neues Turnier nur in Phase ende erlaubt', () => {
  const { leitung, turnier: t } = Turnier.anlegen({ titel: 'Test' });
  assert.strictEqual(t.phase, 'lobby');
  assert.throws(() => Turnier.neuesTurnierGleicheKinder(t, leitung), /nur in Phase 'ende'/);
});

pruefe('B6: Kampflos-Sieg bei verlassenen/ausgeschiedenen Teilnehmern in KO', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Kampflos-Test',
    einstellungen: { format: 'ko', anzahl: 5 },
  });
  const k1 = Turnier.beitreten(code, { name: 'Aktiv1', emoji: '🦊' });
  const k2 = Turnier.beitreten(code, { name: 'Aktiv2', emoji: '🐻' });
  const k3 = Turnier.beitreten(code, { name: 'Verlaesst', emoji: '🐼' });
  const k4 = Turnier.beitreten(code, { name: 'Aktiv3', emoji: '🦁' });

  Turnier.starten(t, leitung);
  // k3 verlässt vor Rundenstart
  Turnier.verlassen(code, k3.schluessel);
  assert.strictEqual(t.teilnehmer.get(k3.id).aktiv, false);

  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);

  const runde = t.runden[0];
  const spielMitK3 = runde.spiele.find((sp) => sp.teilnehmer.includes(k3.id));
  assert(spielMitK3, 'Spiel mit k3 muss existieren');
  // Spiel muss kampflos für den Gegner gewertet werden
  const gegnerId = spielMitK3.teilnehmer.find((id) => id !== k3.id);
  const erg = Turnier.wertungSpiel(spielMitK3, 'aufgaben', t.einstellungen, runde.start, runde.dauerMs);
  assert.strictEqual(erg[0].id, gegnerId, 'Gegner gewinnt kampflos');
  assert.strictEqual(erg[1].nichtAngetreten, true);
});

pruefe('B6: KO-Turnier mit 5 Kindern durchspielen (Freilose, Halbfinale, Finale ohne Platz 3)', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'KO-5-Test',
    einstellungen: { format: 'ko', anzahl: 5 },
  });
  const kinder = Array.from({ length: 5 }, (_, i) =>
    Turnier.beitreten(code, { name: `Kind_${i + 1}`, emoji: H.EMOJIS[i] })
  );

  Turnier.starten(t, leitung);
  assert.strictEqual(t.phase, 'vorschau');

  let sicherheit = 0;
  while (t.phase !== 'ende' && sicherheit < 10) {
    sicherheit++;
    Turnier.rundeStarten(t, leitung, 1000);
    Turnier.rundeAktivieren(t, 4000);

    const runde = t.runden[t.aktuelleRundeNr - 1];
    runde.spiele.forEach((sp) => {
      if (sp.freilos || sp.kampflos) return;
      sp.teilnehmer.forEach((tnId, tIdx) => {
        const tn = kinder.find((k) => k.id === tnId);
        sp.aufgaben.forEach((aufg, aIdx) => {
          const wert = (aIdx === 0 && tIdx === 1) ? 9999 : aufg.loesung;
          antwortenUndSenden(t, tn.schluessel, { spiel: sp.id, index: aIdx, wert }, 4100 + tIdx * 100 + aIdx * 10);
        });
      });
    });

    if (t.phase === 'auswertung') {
      Turnier.naechste(t, leitung);
    }
  }

  assert.strictEqual(t.phase, 'ende');
  const finaleRunde = t.runden[t.runden.length - 1];
  assert.strictEqual(finaleRunde.spiele.length, 1, 'Finale darf nur 1 Spiel haben (kein Spiel um Platz 3)');
  const plaetze = kinder.map((k) => t.teilnehmer.get(k.id).platz).sort((a, b) => a - b);
  assert.deepStrictEqual(plaetze, [1, 2, 3, 4, 5], 'Plätze 1 bis 5 müssen eindeutig vergeben sein');
});

pruefe('B6: Sprint mit 4 Kindern bis ende', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Sprint-Test',
    einstellungen: { format: 'sprint', anzahl: 5 },
  });
  const kinder = Array.from({ length: 4 }, (_, i) =>
    Turnier.beitreten(code, { name: `Sprinter_${i + 1}`, emoji: H.EMOJIS[i] })
  );

  Turnier.starten(t, leitung);
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);

  const runde = t.runden[0];
  const spiel = runde.spiele[0];
  spiel.teilnehmer.forEach((tnId, tIdx) => {
    const tn = kinder.find((k) => k.id === tnId);
    spiel.aufgaben.forEach((aufg, aIdx) => {
      let wert = aufg.loesung;
      if (tIdx === 2 && aIdx >= 4) wert = 9999;
      if (tIdx === 3 && aIdx >= 3) wert = 9999;
      antwortenUndSenden(t, tn.schluessel, { spiel: spiel.id, index: aIdx, wert }, 4100 + tIdx * 500 + aIdx * 10);
    });
  });

  assert.strictEqual(t.phase, 'auswertung');
  Turnier.naechste(t, leitung);
  assert.strictEqual(t.phase, 'ende');

  assert.strictEqual(t.teilnehmer.get(kinder[0].id).platz, 1);
  assert.strictEqual(t.teilnehmer.get(kinder[1].id).platz, 2);
  assert.strictEqual(t.teilnehmer.get(kinder[2].id).platz, 3);
  assert.strictEqual(t.teilnehmer.get(kinder[3].id).platz, 4);
});

pruefe('Cut: Anzahl der Ausscheidenden', () => {
  assert.strictEqual(Turnier.cutAnzahl(2, 50), 0);
  assert.strictEqual(Turnier.cutAnzahl(3, 40), 1);
  assert.strictEqual(Turnier.cutAnzahl(5, 50), 3);
  assert.strictEqual(Turnier.cutAnzahl(20, 50), 10);
  assert.strictEqual(Turnier.cutAnzahl(20, 40), 8);
  assert.strictEqual(Turnier.cutAnzahl(6, 40), 3); // aufgerundet
  for (const p of [40, 50]) {
    for (let n = 3; n <= 60; n++) {
      const raus = Turnier.cutAnzahl(n, p);
      assert(raus >= 1 && n - raus >= 2, `${n} bei ${p} %`);
    }
  }
});

function cutTurnier(format, n, extra = {}) {
  const { code, leitung, turnier: t } = Turnier.anlegen({ einstellungen: { format, anzahl: 5, ...extra } });
  const kinder = Array.from({ length: n }, (_, i) =>
    Turnier.beitreten(code, { name: `Cutter_${i + 1}`, emoji: H.EMOJIS[i] }));
  Turnier.starten(t, leitung);
  return { code, leitung, t, kinder };
}

// Alle Aktiven rechnen richtig, frühere Kinder schneller
function cutRundeSpielen({ t, leitung, kinder }, basis) {
  Turnier.rundeStarten(t, leitung, basis);
  Turnier.rundeAktivieren(t, basis + 3000);
  const spiel = t.runden[t.aktuelleRundeNr - 1].spiele[0];
  kinder.forEach((k, i) => {
    if (!spiel.teilnehmer.includes(k.id)) return;
    spiel.aufgaben.forEach((a, idx) => {
      Turnier.antworten(t, k.schluessel, { spiel: spiel.id, index: idx, wert: a.loesung }, basis + 3100 + i * 500 + idx * 10);
    });
  });
  Turnier.rundeBeenden(t, leitung, basis + 60000);
}

pruefe('Cut 50 % und 40 %: bis zum Finale mit eindeutigen Plätzen', () => {
  for (const [format, erwartet] of [['cut50', [10, 5, 2]], ['cut40', [10, 6, 3, 2]]]) {
    const c = cutTurnier(format, 10);
    const groessen = [];
    let basis = 100000;
    while (c.t.phase !== 'ende') {
      const runde = c.t.runden[c.t.aktuelleRundeNr - 1];
      assert.strictEqual(runde.spiele.length, 1);
      const n = runde.spiele[0].teilnehmer.length;
      groessen.push(n);
      assert.strictEqual(runde.stufe, n === 2 ? 'finale' : 'cut');
      cutRundeSpielen(c, basis);
      basis += 100000;
      Turnier.naechste(c.t, c.leitung);
    }
    assert.deepStrictEqual(groessen, erwartet);
    assert.deepStrictEqual(c.kinder.map((k) => c.t.teilnehmer.get(k.id).platz), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  }
});

pruefe('Cut: zwei Teilnehmer starten direkt mit dem Finale', () => {
  const { t } = cutTurnier('cut40', 2);
  assert.strictEqual(t.runden[0].stufe, 'finale');
});

pruefe('Cut: Gleichstand an der Grenze entscheidet das Los', () => {
  const { t, leitung } = cutTurnier('cut50', 6);
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);
  Turnier.rundeBeenden(t, leitung, 9000); // niemand hat gerechnet
  const sp = t.runden[0].spiele[0];
  assert.strictEqual(sp.ergebnis.filter((e) => e.raus).length, 3);
  assert.strictEqual(sp.siegerGrund.art, 'los');
  assert.strictEqual([...t.teilnehmer.values()].filter((tn) => tn.aktiv).length, 3);
});

pruefe('Cut: wer das Turnier verlässt, nimmt keinem den Platz weg', () => {
  const c = cutTurnier('cut40', 3); // einer scheidet aus
  Turnier.verlassen(c.code, c.kinder[0].schluessel);
  cutRundeSpielen(c, 100000);
  const aktiv = c.kinder.map((k) => c.t.teilnehmer.get(k.id).aktiv);
  assert.deepStrictEqual(aktiv, [false, true, true]);
  // Alle bis auf einen gehen: Turnier endet ohne Finale
  c.kinder.slice(2).forEach((k) => Turnier.verlassen(c.code, k.schluessel));
  Turnier.naechste(c.t, c.leitung);
  assert.strictEqual(c.t.phase, 'ende');
  assert.strictEqual(c.t.teilnehmer.get(c.kinder[1].id).platz, 1);
});

pruefe('Cut: Finale mit Gleichstand geht in die Entscheidungsaufgabe', () => {
  const { t, leitung, kinder } = cutTurnier('cut50', 2);
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);
  const sp = t.runden[0].spiele[0];
  sp.aufgaben.forEach((a, idx) => kinder.forEach((k) => {
    Turnier.antworten(t, k.schluessel, { spiel: sp.id, index: idx, wert: a.loesung }, 5000 + idx * 100);
  }));
  Turnier.rundeBeenden(t, leitung, 9000);
  assert.strictEqual(t.phase, 'entscheidung');
  Turnier.antworten(t, kinder[1].schluessel, { spiel: sp.id, index: 0, wert: sp.entscheidung.aufgabe.loesung }, 10000);
  Turnier.naechste(t, leitung);
  assert.strictEqual(t.teilnehmer.get(kinder[1].id).platz, 1);
  assert.strictEqual(t.teilnehmer.get(kinder[0].id).platz, 2);
});

pruefe('Sprint: 3 und 5 Minuten, andere Formate nicht', () => {
  for (const sekunden of [180, 300]) {
    const s = Turnier.anlegen({ einstellungen: { format: 'sprint', art: 'zeit', sekunden } }).turnier;
    assert.strictEqual(s.einstellungen.sekunden, sekunden);
    assert(Turnier.aufgabenErzeugen(s.einstellungen).length >= sekunden / 1.5);
    const k = Turnier.anlegen({ einstellungen: { format: 'ko', art: 'zeit', sekunden } }).turnier;
    assert.strictEqual(k.einstellungen.sekunden, 60);
  }
});

pruefe('B8: Antwort auf eine schon fertige Aufgabenliste liefert ignoriert: true', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Fertig-Test',
    einstellungen: { format: 'sprint', anzahl: 5 },
  });
  const k1 = Turnier.beitreten(code, { name: 'FertigKind', emoji: '🦊' });
  Turnier.beitreten(code, { name: 'AnderesKind', emoji: '🐻' });

  Turnier.starten(t, leitung);
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);

  const sp = t.runden[0].spiele[0];
  for (let i = 0; i < 4; i++) {
    Turnier.antworten(t, k1.schluessel, { spiel: sp.id, index: i, wert: sp.aufgaben[i].loesung }, 5000 + i * 100);
  }
  const rFertig = Turnier.antworten(t, k1.schluessel, { spiel: sp.id, index: 4, wert: sp.aufgaben[4].loesung }, 6000);
  assert.strictEqual(rFertig.fertig, true);

  const rExtra = Turnier.antworten(t, k1.schluessel, { spiel: sp.id, index: 5, wert: 42 }, 7000);
  assert.strictEqual(rExtra.ignoriert, true);
  assert.strictEqual(rExtra.fertig, true);
  assert.strictEqual(rExtra.richtig, null);
});

pruefe('Turnier: Überspringen (wert: null) zählt als falsch auch bei Lösung 0', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Skip-Test',
    einstellungen: { format: 'sprint', anzahl: 5 },
  });
  const k1 = Turnier.beitreten(code, { name: 'SkipKind', emoji: '🦊' });
  Turnier.beitreten(code, { name: 'Partner', emoji: '🐻' });

  Turnier.starten(t, leitung);
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);

  const sp = t.runden[0].spiele[0];
  sp.aufgaben[0] = { a: 5, op: '-', b: 5, c: 0, luecke: 'c', loesung: 0, uebung: 'minus10' };

  const res = Turnier.antworten(t, k1.schluessel, { spiel: sp.id, index: 0, wert: null }, 5000);
  assert.strictEqual(res.richtig, false);
  assert.strictEqual(res.index, 1);

  const st = sp.stand[k1.id];
  assert.strictEqual(st.richtig, 0);
  assert.strictEqual(st.falsch, 1);
  assert.strictEqual(st.index, 1);
});

pruefe('Turnier: Challenge-Mode Standard false und aktivierbar', () => {
  const { turnier: tStd } = Turnier.anlegen({ titel: 'Standard' });
  assert.strictEqual(tStd.einstellungen.challengeMode, false);

  const { turnier: tCh } = Turnier.anlegen({
    titel: 'Challenge',
    einstellungen: { challengeMode: true, format: 'sprint' },
  });
  assert.strictEqual(tCh.einstellungen.challengeMode, true);
});

pruefe('Turnier: neuMischen nur vor Runde 1 erlaubt (KO und Gruppen-KO)', () => {
  for (const format of ['ko', 'gruppen_ko']) {
    const { code, leitung, turnier: t } = Turnier.anlegen({
      titel: `Mischen-${format}`,
      einstellungen: { format, gruppenGroesse: 3, gruppenRunden: 2, anzahl: 5 },
    });
    const kinder = Array.from({ length: 6 }, (_, i) =>
      Turnier.beitreten(code, { name: `MKind_${i + 1}`, emoji: H.EMOJIS[i] })
    );

    Turnier.starten(t, leitung);
    assert.strictEqual(t.aktuelleRundeNr, 1);
    Turnier.neuMischen(t, leitung);
    assert.strictEqual(t.aktuelleRundeNr, 1);

    Turnier.rundeStarten(t, leitung, 1000);
    Turnier.rundeAktivieren(t, 4000);
    const runde1 = t.runden[0];
    runde1.spiele.forEach((sp) => {
      sp.teilnehmer.forEach((tnId, tIdx) => {
        const tn = kinder.find((k) => k.id === tnId);
        sp.aufgaben.forEach((aufg, aIdx) => {
          const wert = (aIdx === 0 && tIdx === 1) ? 9999 : aufg.loesung;
          antwortenUndSenden(t, tn.schluessel, { spiel: sp.id, index: aIdx, wert }, 4100 + tIdx * 100 + aIdx * 10);
        });
      });
    });
    assert.strictEqual(t.phase, 'auswertung');
    Turnier.naechste(t, leitung);
    assert.strictEqual(t.phase, 'vorschau');
    assert.strictEqual(t.aktuelleRundeNr, 2);
    assert.throws(
      () => Turnier.neuMischen(t, leitung),
      (err) => err.status === 409 && /nur vor der ersten Runde/.test(err.message),
    );
  }
});

pruefe('Turnier: KO mit 8 Kindern reiht Ausgeschiedene nach Richtigen der letzten Runde (kein Platz 3, kein ex aequo)', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'KO-8-Ranking',
    einstellungen: { format: 'ko', anzahl: 5 },
  });
  const kinder = Array.from({ length: 8 }, (_, i) =>
    Turnier.beitreten(code, { name: `Acht_${i + 1}`, emoji: H.EMOJIS[i] })
  );
  Turnier.starten(t, leitung);

  // Viertelfinale (4 Duelle): Verlierer erhalten gezielt 4, 3, 2, 1 richtige Aufgaben
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);
  const vf = t.runden[0];
  const vfVerlierer = [];
  vf.spiele.forEach((sp, sIdx) => {
    const gewinnerId = sp.teilnehmer[0];
    const verliererId = sp.teilnehmer[1];
    vfVerlierer.push({ id: verliererId, richtig: 4 - sIdx });
    const gTn = kinder.find((k) => k.id === gewinnerId);
    const vTn = kinder.find((k) => k.id === verliererId);
    sp.aufgaben.forEach((aufg, aIdx) => {
      antwortenUndSenden(t, gTn.schluessel, { spiel: sp.id, index: aIdx, wert: aufg.loesung }, 4100 + aIdx * 10);
      const wertV = aIdx < (4 - sIdx) ? aufg.loesung : 9999;
      antwortenUndSenden(t, vTn.schluessel, { spiel: sp.id, index: aIdx, wert: wertV }, 4150 + aIdx * 10);
    });
  });
  assert.strictEqual(t.phase, 'auswertung');
  Turnier.naechste(t, leitung);

  // Halbfinale (2 Duelle): Verlierer erhalten 4 bzw. 2 richtige Aufgaben
  assert.strictEqual(t.runden[1].stufe, 'halbfinale');
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);
  const hf = t.runden[1];
  const hfVerlierer = [];
  hf.spiele.forEach((sp, sIdx) => {
    const gewinnerId = sp.teilnehmer[0];
    const verliererId = sp.teilnehmer[1];
    const sollRichtig = sIdx === 0 ? 4 : 2;
    hfVerlierer.push({ id: verliererId, richtig: sollRichtig });
    const gTn = kinder.find((k) => k.id === gewinnerId);
    const vTn = kinder.find((k) => k.id === verliererId);
    sp.aufgaben.forEach((aufg, aIdx) => {
      antwortenUndSenden(t, gTn.schluessel, { spiel: sp.id, index: aIdx, wert: aufg.loesung }, 4100 + aIdx * 10);
      const wertV = aIdx < sollRichtig ? aufg.loesung : 9999;
      antwortenUndSenden(t, vTn.schluessel, { spiel: sp.id, index: aIdx, wert: wertV }, 4150 + aIdx * 10);
    });
  });
  assert.strictEqual(t.phase, 'auswertung');
  Turnier.naechste(t, leitung);

  // Finale: nur 1 Spiel (kein Spiel um Platz 3!)
  const finale = t.runden[2];
  assert.strictEqual(finale.stufe, 'finale');
  assert.strictEqual(finale.spiele.length, 1, 'Kein Spiel um Platz 3 im Finale');
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);
  const fSp = finale.spiele[0];
  fSp.teilnehmer.forEach((tnId, tIdx) => {
    const tn = kinder.find((k) => k.id === tnId);
    fSp.aufgaben.forEach((aufg, aIdx) => {
      const wert = (tIdx === 1 && aIdx === 0) ? 9999 : aufg.loesung;
      antwortenUndSenden(t, tn.schluessel, { spiel: fSp.id, index: aIdx, wert }, 4100 + tIdx * 50 + aIdx * 10);
    });
  });
  Turnier.naechste(t, leitung);
  assert.strictEqual(t.phase, 'ende');

  // Halbfinal-Verlierer: 4 Richtige -> Platz 3, 2 Richtige -> Platz 4
  assert.strictEqual(t.teilnehmer.get(hfVerlierer[0].id).platz, 3);
  assert.strictEqual(t.teilnehmer.get(hfVerlierer[1].id).platz, 4);

  // Viertelfinal-Verlierer: 4, 3, 2, 1 Richtige -> Plätze 5, 6, 7, 8
  assert.strictEqual(t.teilnehmer.get(vfVerlierer[0].id).platz, 5);
  assert.strictEqual(t.teilnehmer.get(vfVerlierer[1].id).platz, 6);
  assert.strictEqual(t.teilnehmer.get(vfVerlierer[2].id).platz, 7);
  assert.strictEqual(t.teilnehmer.get(vfVerlierer[3].id).platz, 8);
});

pruefe('Turnier: Gruppen-KO reiht auch in der Gruppenphase Ausgeschiedene nach richtiger Anzahl der letzten Runde', () => {
  const { code, leitung, turnier: t } = Turnier.anlegen({
    titel: 'Gruppen-Aus-Ranking',
    einstellungen: { format: 'gruppen_ko', gruppenGroesse: 4, gruppenRunden: 2, weiterProGruppe: 2, anzahl: 5 },
  });
  const kinder = Array.from({ length: 8 }, (_, i) =>
    Turnier.beitreten(code, { name: `GrKind_${i + 1}`, emoji: H.EMOJIS[i] })
  );
  Turnier.starten(t, leitung);

  // Runde 1: Alle gleich (5 Richtige), damit Runde 2 entscheidet
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);
  t.runden[0].spiele.forEach((sp) => {
    sp.teilnehmer.forEach((tnId, tIdx) => {
      const tn = kinder.find((k) => k.id === tnId);
      sp.aufgaben.forEach((aufg, aIdx) => {
        antwortenUndSenden(t, tn.schluessel, { spiel: sp.id, index: aIdx, wert: aufg.loesung }, 4100 + tIdx * 100 + aIdx * 10);
      });
    });
  });
  Turnier.naechste(t, leitung);

  // Runde 2: Top 2 je Gruppe bekommen 5 Richtige, die anderen 4 Ausgeschiedenen 4, 3, 2, 1 Richtige
  Turnier.rundeStarten(t, leitung, 1000);
  Turnier.rundeAktivieren(t, 4000);
  const r2Ziele = new Map();
  let zielAus = 4;
  t.runden[1].spiele.forEach((sp) => {
    sp.teilnehmer.forEach((tnId, tIdx) => {
      const soll = tIdx < 2 ? 5 : zielAus--;
      r2Ziele.set(tnId, soll);
      const tn = kinder.find((k) => k.id === tnId);
      sp.aufgaben.forEach((aufg, aIdx) => {
        const wert = aIdx < soll ? aufg.loesung : 9999;
        antwortenUndSenden(t, tn.schluessel, { spiel: sp.id, index: aIdx, wert }, 4100 + tIdx * 20 + aIdx * 10);
      });
    });
  });
  Turnier.naechste(t, leitung);

  // 4 Aufsteiger spielen Halbfinale und Finale
  assert.strictEqual(t.runden[2].stufe, 'halbfinale');
  let sicherheit = 0;
  while (t.phase !== 'ende' && sicherheit < 5) {
    sicherheit++;
    Turnier.rundeStarten(t, leitung, 1000);
    Turnier.rundeAktivieren(t, 4000);
    const runde = t.runden[t.aktuelleRundeNr - 1];
    runde.spiele.forEach((sp) => {
      if (sp.freilos || sp.kampflos) return;
      sp.teilnehmer.forEach((tnId, tIdx) => {
        const tn = kinder.find((k) => k.id === tnId);
        sp.aufgaben.forEach((aufg, aIdx) => {
          const wert = (tIdx === 1 && aIdx === 0) ? 9999 : aufg.loesung;
          antwortenUndSenden(t, tn.schluessel, { spiel: sp.id, index: aIdx, wert }, 4100 + tIdx * 50 + aIdx * 10);
        });
      });
    });
    if (t.phase === 'auswertung') {
      Turnier.naechste(t, leitung);
    }
  }
  assert.strictEqual(t.phase, 'ende');

  const plaetze = kinder.map((k) => t.teilnehmer.get(k.id).platz).sort((a, b) => a - b);
  assert.deepStrictEqual(plaetze, [1, 2, 3, 4, 5, 6, 7, 8], 'Alle 8 Kinder müssen eindeutige ganze Plätze 1..8 haben');
  const ausgeschiedene = kinder
    .map((k) => t.teilnehmer.get(k.id))
    .filter((tn) => tn.platz >= 5)
    .sort((a, b) => a.platz - b.platz);
  assert.strictEqual(ausgeschiedene.length, 4);
  for (let i = 1; i < ausgeschiedene.length; i++) {
    assert(r2Ziele.get(ausgeschiedene[i - 1].id) > r2Ziele.get(ausgeschiedene[i].id), 'Ausgeschiedene müssen streng nach richtiger Anzahl der letzten Runde sortiert sein');
  }
});

pruefe('Turnier: siegerGrundErmitteln erklärt jeden Gleichstand und schweigt bei klarem Sieg', () => {
  // 1. Klarer Sieg (mehr Richtige) -> null
  const spKlar = {
    teilnehmer: ['k1', 'k2'],
    start: 1000,
    stand: {
      k1: { index: 10, richtig: 10, falsch: 0, fertigUm: 12000, letzterPunktUm: 12000 },
      k2: { index: 10, richtig: 9, falsch: 1, fertigUm: 10000, letzterPunktUm: 9500 },
    },
  };
  const ergKlar = Turnier.wertungSpiel(spKlar, 'aufgaben', { strafe: 5 }, 1000, 30000);
  assert.strictEqual(Turnier.siegerGrundErmitteln(spKlar, ergKlar, 'aufgaben', { strafe: 5 }), null);

  // 2. Aufgaben: Gleichstand bei Richtigen -> schneller
  const spZeit = {
    teilnehmer: ['k1', 'k2'],
    start: 1000,
    stand: {
      k1: { index: 10, richtig: 10, falsch: 0, fertigUm: 16000, letzterPunktUm: 16000 },
      k2: { index: 10, richtig: 10, falsch: 0, fertigUm: 11500, letzterPunktUm: 11500 },
    },
  };
  const ergZeit = Turnier.wertungSpiel(spZeit, 'aufgaben', { strafe: 5 }, 1000, 30000);
  const gZeit = Turnier.siegerGrundErmitteln(spZeit, ergZeit, 'aufgaben', { strafe: 5 });
  assert.strictEqual(gZeit.art, 'zeit');
  assert(/schneller/.test(gZeit.text));

  // 3. Aufgaben: Gleichstand -> weniger Fehler (inkl. Strafzeit)
  const spStrafe = {
    teilnehmer: ['k1', 'k2'],
    start: 1000,
    stand: {
      k1: { index: 10, richtig: 9, falsch: 1, fertigUm: 13000, letzterPunktUm: 12000 }, // 12s + 5s = 17s
      k2: { index: 10, richtig: 9, falsch: 0, fertigUm: 15000, letzterPunktUm: 15000 }, // 14s + 0s = 14s
    },
  };
  const ergStrafe = Turnier.wertungSpiel(spStrafe, 'aufgaben', { strafe: 5 }, 1000, 30000);
  const gStrafe = Turnier.siegerGrundErmitteln(spStrafe, ergStrafe, 'aufgaben', { strafe: 5 });
  assert.strictEqual(gStrafe.art, 'strafzeit');
  assert(/weniger Fehler/.test(gStrafe.text));

  // 4. Zeit-Modus: gleiche Punktzahl -> weniger Fehler (und nicht geteilter Platz 1!)
  const spZeitFehler = {
    teilnehmer: ['z1', 'z2'],
    start: 1000,
    stand: {
      z1: { index: 15, richtig: 12, falsch: 3, fertigUm: null, letzterPunktUm: 20000 },
      z2: { index: 13, richtig: 12, falsch: 1, fertigUm: null, letzterPunktUm: 21000 },
    },
  };
  const ergZF = Turnier.wertungSpiel(spZeitFehler, 'zeit');
  assert.strictEqual(ergZF[0].id, 'z2');
  assert.deepStrictEqual(ergZF.map((e) => e.platz), [1, 2]);
  const gZF = Turnier.siegerGrundErmitteln(spZeitFehler, ergZF, 'zeit');
  assert.strictEqual(gZF.art, 'fehler');
  assert(/weniger Fehler/.test(gZF.text));

  // 5. Zeit-Modus: gleiche Punkte und gleiche Fehler -> früherer letzter Punkt
  const spLetzter = {
    teilnehmer: ['z1', 'z2'],
    start: 1000,
    stand: {
      z1: { index: 12, richtig: 12, falsch: 0, fertigUm: null, letzterPunktUm: 25000 },
      z2: { index: 12, richtig: 12, falsch: 0, fertigUm: null, letzterPunktUm: 21000 },
    },
  };
  const ergLetzter = Turnier.wertungSpiel(spLetzter, 'zeit');
  const gLetzter = Turnier.siegerGrundErmitteln(spLetzter, ergLetzter, 'zeit', {}, 1000);
  assert.strictEqual(gLetzter.art, 'letzter_punkt');
  assert(/früher gelöst/.test(gLetzter.text));

  // 6. Zeit-Modus: gleiche Punktzahl nach Fehlerabzug (13 mit 4 Fehlern vs. 12 mit 0 Fehlern -> beide 12 Pkt.)
  const spAbzug = {
    teilnehmer: ['z1', 'z2'],
    start: 1000,
    stand: {
      z1: { index: 17, richtig: 13, falsch: 4, fertigUm: null, letzterPunktUm: 20000 },
      z2: { index: 12, richtig: 12, falsch: 0, fertigUm: null, letzterPunktUm: 25000 },
    },
  };
  const ergAbzug = Turnier.wertungSpiel(spAbzug, 'zeit');
  assert.strictEqual(ergAbzug[0].id, 'z2');
  const gAbzug = Turnier.siegerGrundErmitteln(spAbzug, ergAbzug, 'zeit');
  assert.strictEqual(gAbzug.art, 'fehler');
  assert(/Fehlerabzug/.test(gAbzug.text));

  // 7. Entscheidungsaufgabe (Zusatzaufgabe + Timeout-Los) -> SSE übermittelt siegerGrund
  const { code, t, k1, k2, spiel, ereignisse } = entscheidungsDuell('Grund-SSE');
  Turnier.antworten(t, k2.schluessel, { spiel: spiel.id, wert: spiel.entscheidung.aufgabe.loesung }, 12000);
  TurnierRouten.rundenendeSenden(t);
  const endeLeitung = ereignisse('leitung').find((e) => e.ev === 'rundenende');
  const endeKind = ereignisse(k1.id).find((e) => e.ev === 'rundenende');
  assert.strictEqual(endeLeitung.daten.runde.spiele[0].siegerGrund.art, 'zusatzaufgabe');
  assert.strictEqual(endeKind.daten.ich.siegerGrund.art, 'zusatzaufgabe');
  TurnierRouten.verbindungen.delete(code);
});

// ---- Tag der offenen Tür (server/tdot.js) ----
const { DatabaseSync } = require('node:sqlite');
const Tdot = require('../server/tdot.js');

function erstelleTestTdot() {
  const memDb = new DatabaseSync(':memory:');
  memDb.exec('PRAGMA foreign_keys = ON;');
  const tx = (fn) => {
    memDb.exec('BEGIN IMMEDIATE');
    try { const r = fn(); memDb.exec('COMMIT'); return r; } catch (e) { memDb.exec('ROLLBACK'); throw e; }
  };
  return { memDb, dienst: Tdot.erstelleDienst(memDb, tx) };
}

pruefe('Tdot: Station anlegen, Code-Format und Einstellungen normalisieren', () => {
  const { dienst } = erstelleTestTdot();
  const { code, leitung, station } = dienst.anlegen({
    titel: '  Mathe-Tag 2026  ',
    einstellungen: {
      modus: 'schrift',
      art: 'aufgaben',
      anzahl: 13,
      minuten: 99,
      ops: ['-', '+'],
      raum: 200,
      negativ: true,
      einsetzen: true,
      strafe: 5,
    },
  });
  assert(/^[2-9A-HJ-NP-Z]{4}$/.test(code), `Code ungültig: ${code}`);
  assert(dienst.istLeitung(code, leitung));
  assert(!dienst.istLeitung(code, 'falsch'));
  assert.strictEqual(station.titel, 'Mathe-Tag 2026');
  assert.strictEqual(station.aktiv, true);
  assert.strictEqual(station.einstellungen.anzahl, 15);
  assert.strictEqual(station.einstellungen.minuten, 10);
  assert.deepStrictEqual(station.einstellungen.ops, ['+', '-']);
  assert.strictEqual(station.einstellungen.raum, 200);
  assert.strictEqual(station.einstellungen.negativ, true);
  assert.strictEqual(station.einstellungen.einsetzen, true);
  assert.strictEqual(station.einstellungen.strafe, 5);

  const fallback = dienst.anlegen({
    titel: 'Alt-Format',
    einstellungen: { uebungen: ['plus20u', 'mal'] },
  });
  assert.deepStrictEqual(fallback.station.einstellungen.ops, ['+', '*']);
  assert.strictEqual(fallback.station.einstellungen.raum, 100);
  assert.strictEqual(fallback.station.einstellungen.negativ, false);
});

pruefe('Tdot: Aufgaben-Modus Wertung, Bestwert je Person und Schwelle', () => {
  const { dienst } = erstelleTestTdot();
  const { code } = dienst.anlegen({
    titel: 'Aufgaben-Station',
    einstellungen: { modus: 'schrift', art: 'aufgaben', anzahl: 10, ops: ['+'], raum: 10, strafe: 3 },
  });

  // Unter 50 % richtig -> nicht gewertet
  const unter = dienst.ergebnisEintragen(code, { name: 'Max', emoji: '🦊', richtig: 4, falsch: 6, zeitMs: 12000 });
  assert.strictEqual(unter.gewertet, false);

  // Anna: 10 richtig in 15.000 ms -> wert 15000
  const r1 = dienst.ergebnisEintragen(code, { name: 'Anna', emoji: '🦄', richtig: 10, falsch: 0, zeitMs: 15000 });
  assert.strictEqual(r1.gewertet, true);
  assert.strictEqual(r1.neu, true);
  assert.strictEqual(r1.platz, 1);

  // Ben: 9 richtig, 1 falsch in 11.000 ms -> 11000 + 3000 = 14000 -> Platz 1 vor Anna
  const r2 = dienst.ergebnisEintragen(code, { name: 'Ben', emoji: '🚀', richtig: 9, falsch: 1, zeitMs: 11000 });
  assert.strictEqual(r2.platz, 1);
  assert.strictEqual(r2.besterWert, 14000);

  // Anna spielt schlechter (18.000 ms) -> alter Bestwert (15000) bleibt, versuche = 2
  const r3 = dienst.ergebnisEintragen(code, { name: 'anna', emoji: '🦄', richtig: 10, falsch: 0, zeitMs: 18000 });
  assert.strictEqual(r3.neu, false);
  assert.strictEqual(r3.verbessert, false);
  assert.strictEqual(r3.besterWert, 15000);
  assert.strictEqual(r3.eintrag.versuche, 2);
  assert.strictEqual(r3.platz, 2);

  // Anna verbessert sich auf 12.000 ms -> neuer Platz 1, versuche = 3
  const r4 = dienst.ergebnisEintragen(code, { name: 'Anna', emoji: '🦄', richtig: 10, falsch: 0, zeitMs: 12000 });
  assert.strictEqual(r4.verbessert, true);
  assert.strictEqual(r4.besterWert, 12000);
  assert.strictEqual(r4.eintrag.versuche, 3);
  assert.strictEqual(r4.platz, 1);
  assert.strictEqual(r4.rundenGesamt, 4);
});

pruefe('Tdot: Zeit-Modus Wertung (richtig - floor(falsch/4))', () => {
  const { dienst } = erstelleTestTdot();
  const { code } = dienst.anlegen({
    einstellungen: { modus: 'schrift', art: 'zeit', minuten: 1, ops: ['*'], raum: 100 },
  });

  const nullPunkte = dienst.ergebnisEintragen(code, { name: 'Lea', emoji: '🐱', richtig: 1, falsch: 4, zeitMs: 60000 });
  assert.strictEqual(nullPunkte.gewertet, false);

  const p1 = dienst.ergebnisEintragen(code, { name: 'Lea', emoji: '🐱', richtig: 18, falsch: 5, zeitMs: 60000 });
  assert.strictEqual(p1.gewertet, true);
  assert.strictEqual(p1.besterWert, 17);

  const p2 = dienst.ergebnisEintragen(code, { name: 'Tom', emoji: '🦁', richtig: 20, falsch: 0, zeitMs: 60000 });
  assert.strictEqual(p2.platz, 1);
  assert.strictEqual(p2.besterWert, 20);
});

pruefe('Tdot: Pause, Berechtigung, Löschen und Station beenden', () => {
  const { memDb, dienst } = erstelleTestTdot();
  const { code, leitung } = dienst.anlegen({ titel: 'Test-Station' });

  const erg = dienst.ergebnisEintragen(code, { name: 'Mia', emoji: '🐼', richtig: 10, falsch: 0, zeitMs: 14000 });
  assert.strictEqual(erg.gesamt, 1);

  // Falsches Secret -> 403
  assert.throws(() => dienst.aktualisieren(code, 'falsch', { aktiv: false }), (err) => err.status === 403);

  // Pausieren -> neue Ergebnisse werden mit 403 abgelehnt
  const pause = dienst.aktualisieren(code, leitung, { aktiv: false });
  assert.strictEqual(pause.station.aktiv, false);
  assert.throws(
    () => dienst.ergebnisEintragen(code, { name: 'Tim', emoji: '🐶', richtig: 10, falsch: 0, zeitMs: 13000 }),
    (err) => err.status === 403,
  );

  // Wieder aktivieren -> Ergebnis wird wieder angenommen
  dienst.aktualisieren(code, leitung, { aktiv: true });
  const erg2 = dienst.ergebnisEintragen(code, { name: 'Tim', emoji: '🐶', richtig: 10, falsch: 0, zeitMs: 13000 });
  assert.strictEqual(erg2.gesamt, 2);

  // Einzelnen Eintrag löschen
  const nachDel = dienst.eintragLoeschen(code, leitung, erg.eintrag.id);
  assert.strictEqual(nachDel.geloescht, true);
  assert.strictEqual(nachDel.gesamt, 1);

  // Einstellungen mit Liste leeren
  const nachReset = dienst.aktualisieren(code, leitung, {
    einstellungen: { art: 'zeit', minuten: 2, ops: ['+'], raum: 100, negativ: true },
    listeLeeren: true,
  });
  assert.strictEqual(nachReset.gesamt, 0);
  assert.strictEqual(nachReset.station.einstellungen.art, 'zeit');
  assert.strictEqual(nachReset.station.einstellungen.negativ, true);

  // Station löschen entfernt auch verknüpfte Ergebnisse per CASCADE
  dienst.ergebnisEintragen(code, { name: 'Tim', emoji: '🐶', richtig: 15, falsch: 0, zeitMs: 120000 });
  assert.strictEqual(memDb.prepare('SELECT COUNT(*) AS n FROM tdot_ergebnisse WHERE station_code = ?').get(code).n, 1);
  dienst.stationLoeschen(code, leitung);
  assert.strictEqual(dienst.finden(code), null);
  assert.strictEqual(memDb.prepare('SELECT COUNT(*) AS n FROM tdot_ergebnisse WHERE station_code = ?').get(code).n, 0);
});

(async () => {
  const { Readable } = require('node:stream');
  async function simuliereAntwort(code, schluessel, bodyObj) {
    const req = Readable.from([Buffer.from(JSON.stringify(bodyObj))]);
    req.method = 'POST';
    req.headers = { authorization: `Bearer ${schluessel}`, 'content-type': 'application/json' };
    req.socket = { remoteAddress: '127.0.0.1' };
    let status = 0;
    const res = {
      setHeader() {},
      writeHead(s) { status = s; },
      end() {},
    };
    await TurnierRouten.anfrage(req, res, new URL(`http://localhost/api/turnier/${code}/antwort`));
    return status;
  }

  for (const challengeMode of [false, true]) {
    const { code, leitung, turnier: t } = Turnier.anlegen({
      titel: `SSE-Challenge-${challengeMode}`,
      einstellungen: { format: 'sprint', anzahl: 5, challengeMode },
    });
    const k1 = Turnier.beitreten(code, { name: 'KindEins', emoji: '🦊' });
    const k2 = Turnier.beitreten(code, { name: 'KindZwei', emoji: '🐻' });
    const logLeitung = [];
    const logK2 = [];
    TurnierRouten.verbindungen.set(code, new Set([
      { res: { write: (m) => logLeitung.push(m) }, rolle: 'leitung', schluessel: leitung, teilnehmerId: null },
      { res: { write: (m) => logK2.push(m) }, rolle: 'kind', schluessel: k2.schluessel, teilnehmerId: k2.id },
    ]));

    const jetzt = Date.now();
    Turnier.starten(t, leitung);
    Turnier.rundeStarten(t, leitung, jetzt - 5000);
    Turnier.rundeAktivieren(t, jetzt);

    const sp = t.runden[0].spiele[0];
    const st = await simuliereAntwort(code, k1.schluessel, {
      spiel: sp.id,
      index: 0,
      wert: sp.aufgaben[0].loesung,
    });
    TurnierRouten.verbindungen.delete(code);

    pruefe(`Turnier: fortschritt SSE bei challengeMode=${challengeMode}`, () => {
      assert.strictEqual(st, 200);
      const leitungFortschritt = logLeitung.find((m) => m.includes('event: fortschritt'));
      assert(leitungFortschritt, 'Leitung muss fortschritt immer erhalten');
      const lDaten = JSON.parse(/data: (.*)/.exec(leitungFortschritt)[1]);
      assert.strictEqual(lDaten.letzteRichtig, true);
      assert(lDaten.aktuelleAufgabe && lDaten.aktuelleAufgabe.loesung === undefined, 'Beamer bekommt nächste Aufgabe ohne Lösung');
      const k2Fortschritt = logK2.find((m) => m.includes('event: fortschritt'));
      assert.strictEqual(Boolean(k2Fortschritt), challengeMode);
      if (k2Fortschritt) {
        const kDaten = JSON.parse(/data: (.*)/.exec(k2Fortschritt)[1]);
        assert.strictEqual(kDaten.aktuelleAufgabe, undefined);
        assert.strictEqual(kDaten.letzteRichtig, undefined);
      }
    });
  }

  pruefe('Turnier: rundenendeSenden meldet ausgang=freilos und ausgang=zuschauer korrekt', () => {
    const { code, leitung, turnier: t } = Turnier.anlegen({
      titel: 'KO-Freilos-Zuschauer',
      einstellungen: { format: 'ko', anzahl: 5 },
    });
    const kinder = Array.from({ length: 5 }, (_, i) => Turnier.beitreten(code, { name: `K_${i + 1}`, emoji: H.EMOJIS[i] }));
    const post = Object.fromEntries(kinder.map((k) => [k.id, []]));
    TurnierRouten.verbindungen.set(code, new Set(
      kinder.map((k) => ({ res: { write: (m) => post[k.id].push(m) }, rolle: 'kind', schluessel: k.schluessel, teilnehmerId: k.id })),
    ));
    const letztesRundenende = (id) => {
      const treffer = post[id].filter((m) => m.includes('event: rundenende'));
      return JSON.parse(/data: (.*)/.exec(treffer[treffer.length - 1])[1]);
    };

    Turnier.starten(t, leitung);
    const freilosSpiel = t.runden[0].spiele.find((sp) => sp.freilos);
    const freilosId = freilosSpiel.teilnehmer[0];
    const duellSpiel = t.runden[0].spiele.find((sp) => !sp.freilos);
    const gewinnerId = duellSpiel.teilnehmer[0];
    const verliererId = duellSpiel.teilnehmer[1];

    Turnier.rundeStarten(t, leitung, 1000);
    Turnier.rundeAktivieren(t, 4000);
    const gTn = kinder.find((k) => k.id === gewinnerId);
    duellSpiel.aufgaben.forEach((aufg, i) => {
      Turnier.antworten(t, gTn.schluessel, { spiel: duellSpiel.id, index: i, wert: aufg.loesung }, 4100 + i * 10);
    });
    TurnierRouten.rundenendeSenden(t, leitung);

    const r1Freilos = letztesRundenende(freilosId);
    assert.strictEqual(r1Freilos.ich.ausgang, 'freilos');
    assert.strictEqual(r1Freilos.ich.hatGespielt, false);
    const r1Verlierer = letztesRundenende(verliererId);
    assert.strictEqual(r1Verlierer.ich.ausgang, 'verloren');
    assert.strictEqual(r1Verlierer.ich.hatGespielt, true);

    Turnier.naechste(t, leitung);
    Turnier.rundeStarten(t, leitung, 10000);
    Turnier.rundeAktivieren(t, 13000);
    TurnierRouten.rundenendeSenden(t, leitung);

    const r2Zuschauer = letztesRundenende(verliererId);
    assert.strictEqual(r2Zuschauer.ich.ausgang, 'zuschauer');
    assert.strictEqual(r2Zuschauer.ich.hatGespielt, false);
    TurnierRouten.verbindungen.delete(code);
  });

  const h = await H.pwHash('geheim123');
  pruefe('Passwort-Hash', () => assert(/^scrypt\$[\w-]+\$[\w-]+$/.test(h) && !h.includes('geheim123')));
  const [ja, nein, leer] = await Promise.all([H.pwPruefen('geheim123', h), H.pwPruefen('geheim124', h), H.pwPruefen('x', null)]);
  pruefe('Passwort prüfen', () => { assert(ja); assert(!nein); assert(!leer); });

  const SSO = require('../server/sso.js');
  pruefe('SSO: bereit, Abmelde-Adresse und Header-Auswertung', () => {
    assert(SSO.bereit({ url: 'https://login.bgblumenstrasse.at', devEmail: '' }));
    assert(SSO.bereit({ url: '', devEmail: 'dev@bgblumenstrasse.at' }));
    assert(!SSO.bereit({ url: '', devEmail: '' }));
    assert.strictEqual(SSO.abmeldeAdresse({ url: 'https://login.bgblumenstrasse.at', devEmail: '' }), 'https://login.bgblumenstrasse.at/oauth2/sign_out');
    assert.strictEqual(SSO.abmeldeAdresse({ url: '', devEmail: 'dev@bgblumenstrasse.at' }), null);

    const a1 = SSO.ausAnfrage({
      headers: {
        'x-auth-request-email': '  Max.Muster@bgblumenstrasse.at  ',
        'x-auth-request-preferred-username': 'alt@bgblumenstrasse.at',
        'x-auth-request-user': 'sub-123',
      },
    }, { url: 'https://login.bgblumenstrasse.at', devEmail: '' });
    assert.deepStrictEqual(a1, {
      email: 'Max.Muster@bgblumenstrasse.at',
      preferredUsername: 'alt@bgblumenstrasse.at',
      userId: 'sub-123',
    });

    const a2 = SSO.ausAnfrage({
      headers: { 'x-auth-request-preferred-username': 'lena.berg@bgblumenstrasse.at' },
    }, { url: 'https://login.bgblumenstrasse.at', devEmail: '' });
    assert.strictEqual(a2.email, '');
    assert.strictEqual(a2.preferredUsername, 'lena.berg@bgblumenstrasse.at');

    const aDev = SSO.ausAnfrage({ headers: { 'x-auth-request-email': 'fremd@example.com' } }, { url: '', devEmail: 'test@bgblumenstrasse.at' });
    assert.deepStrictEqual(aDev, {
      email: 'test@bgblumenstrasse.at',
      preferredUsername: 'test@bgblumenstrasse.at',
      userId: 'dev:test@bgblumenstrasse.at',
    });
  });

  pruefe('SSO: Übergabe-Token gilt genau einmal', () => {
    const t = SSO.uebergabe('spieler-42');
    assert(typeof t === 'string' && t.length >= 20);
    assert.strictEqual(SSO.einloesen(t), 'spieler-42');
    assert.strictEqual(SSO.einloesen(t), null);
    assert.strictEqual(SSO.einloesen('unbekannt'), null);
  });

  console.log(fehler ? `\n${fehler} Fehler` : '\nAlles ok');
  process.exit(fehler ? 1 : 0);
})();
