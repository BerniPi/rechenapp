# Projektwissen Rechenarena

> **Pflege-Regel:** Betrifft eine Änderung etwas, das hier beschrieben ist (Datei, Tabelle, Route, Regel, Befehl), wird diese Datei **im selben Commit** angepasst. Nur Dauerhaftes, nichts für eine einzelne Aufgabe.

## Überblick

Rechentrainer für die Volksschule als PWA. Kinder rechnen (tippen oder sprechen), verdienen Sterne und geben sie für Minispiele aus. Optionaler Node-Server für Online-Bestenliste, Konten und Admin-Seite.

- Frontend: reines HTML/CSS/JS, **kein Build-Schritt**, keine Abhängigkeiten, keine Module (globale Objekte, Reihenfolge der `<script>`-Tags in `index.html` zählt)
- Server: Node 24, **keine npm-Abhängigkeiten**, `node:http` + `node:sqlite` (experimentell → `--disable-warning=ExperimentalWarning`)
- Code, Bezeichner, Kommentare und Texte durchgehend **Deutsch**

| Ordner/Datei | Inhalt |
|---|---|
| `index.html` | alle Bildschirme als `<section class="screen">`: `benutzer`, `neu`, `anmeldung`, `tdot-beitritt`, `start`, `runde`, `ergebnis`, `spiele`, `spiel`, `highscores`, `pin`, `eltern` |
| `turnier.html` | Turniermodus (Lehrkraft-Lobby, Beamer-Live, Rechnen auf Handys) |
| `offene-tuer.html` | Tag der offenen Tür (Lehrkraft-Setup, Beamer-Highscoreliste + QR-Code) |
| `css/turnier.css` | Styling für Turniermodus (Beamer, Mobilgeräte, Podest) |
| `css/offene-tuer.css` | Styling für Tag der offenen Tür (Setup & 16:9 Beamer) |
| `css/style.css` | gesamtes Styling |
| `css/weihnachten.css` | Weihnachtstheme, wirkt nur bei `body.weihnachten` |
| `js/` | App-Logik (siehe Frontend) |
| `js/spiele/` | Minispiele + Register `spiele.js` |
| `sw.js` | Service Worker (Offline-Cache, ohne `/api/`, `/auth/`, `/admin`, `/turnier`, `/offene-tuer`) |
| `icons/` | App-Icons + `bgbb-logo.png` (Schullogo, nur im `bgbb`-Modus sichtbar) |
| `server/` | Server, Admin-Seite (`server/admin/`), Docker |
| `audio/jonas/` | ~310 MP3-Wortschnipsel der Ersatz-Stimme |
| `models/` | Vosk-Sprachmodell Deutsch (tar.gz) |
| `vendor/vosk.js` | vosk-browser 0.0.8 |
| `vendor/qrcode.js` | QRCode for JavaScript (Kazuhiko Arase, MIT) |
| `tools/` | `test.js` (Selbsttest), `icon.js` (Icons), `stimme.py` (Schnipsel erzeugen) |

## Befehle

| Zweck | Befehl |
|---|---|
| App lokal (ohne Server) | `python -m http.server 8765` → http://localhost:8765 (launch.json: `rechenheld`) |
| Server lokal | `ADMIN_PASSWORT=test HINTER_PROXY=0 node --disable-warning=ExperimentalWarning server/server.js` → :8080 |
| Server lokal als piazzi | launch.json `server-piazzi` (Port 8081, Daten in `server/daten/piazzi`, Admin-PW `test`) |
| Tests | `node tools/test.js` |
| Typprüfung / Build | gibt es nicht |
| Docker | `docker compose -f server/docker-compose.yml up -d --build` (Env aus `server/.env`, Vorlage `.env.example`) |
| Zweite Instanz | `docker compose -p piazzi --env-file server/piazzi.env -f server/docker-compose.yml up -d --build` |
| Icons | `node tools/icon.js` |
| Stimme neu | `python tools/stimme.py` (Azure mit `AZURE_SPEECH_KEY`/`_REGION`, sonst edge-tts) |

`tools/test.js` prüft: Aufgaben-Generator je Rechenart/Zahlenraum/Negativ (Grenzen, keine Reste, eindeutige Lücken, Klammern/Vorlesesatz), Rekord-Schlüssel und Umstellung alter Schlüssel (auch `Speicher.uebungenUmstellen`, dafür exportiert `speicher.js` für Node), Zahlwort-Parser (inkl. „minus“ und bis 1000), Vosk-Grammatik (`VoskErkennung.WOERTER`), Jonas-Schnipsel vollständig, Level-Generatoren Schrauben/Unblock, Server-Helfer (`hilfe.js`: Benutzername, Mail, Klassen-CSV, Rekord-Schlüssel, Passwort-Hash), zentrales M365-SSO (`sso.js`: Proxy-Header, Abmelde-URL, Übergabe-Token), Turnier-Logik (`turnier.js`: Gruppen, K.-o.-Baum, Wertung, Zustandsautomat, Aufgabenfilter, Durchspielen), Tag-der-offenen-Tür-Logik (`tdot.js`: Stationen, Wertung, Bestwert, Pause/Löschen). Kein Test für HTTP-Routen oder UI.

## Frontend

Einstieg: `index.html` lädt der Reihe nach `speicher → online → aufgaben → ton → vosk-erkennung → sprache → spiele/* → app.js → weihnachten`.

| Datei | Zuständig für |
|---|---|
| `js/turnier.js` | Turniermodus UI (Lehrkraft & Kind), SSE-Live-Verbindung, Countdown, Live-Fortschritt |
| `js/offene-tuer.js` | Tag der offenen Tür UI (Lehrkraft-Setup & Live-Beamer-Highscoreliste per SSE) |
| `js/app.js` | gesamte UI in einer IIFE: Bildschirme, Rechenrunde, Auswertung/Sterne, Rekorde, Spiele-Auswahl, Eltern-Bereich + PIN, Online-UI, Anmelde-Bildschirm, Spielerwahl. Abschnitte mit `// ---------- … ----------` |
| `js/speicher.js` | `Speicher`: localStorage je Spieler, Standardwerte (`standard()`), Migrationen alter Daten in `laden()` |
| `js/online.js` | `Online`: Server-Anfragen, Verbinden (Code/Konto/SSO), Warteschlange für offline, `senden()` = `POST /api/sync` |
| `js/aufgaben.js` | `Aufgaben`: `OPS` (`+-*/`), `RAEUME` (`10..1000`), Generator `erzeuger({ops, raum, negativ, einsetzen})`, `alsText`, `alsSatz`, `zielzeit(auf, sprechen)`, `sterne({gestellt, falsch, zeit, ziel})`, Abwärtskompatibilität `ausUebungen`. Wird auch vom Server per `require('../js/aufgaben.js')` genutzt |
| `js/sprache.js` | `Zahlwort` (Parser Wörter→Zahl bis ±1000, inkl. „minus“ und Verhörer „nein“→9), `Jonas` (Ersatz-Stimme aus Schnipseln), `Sprache` (Vorlesen/Erkennen) |
| `js/vosk-erkennung.js` | Offline-Erkennung, Grammatik für Zahlwörter 0–1000 inkl. `minus` |
| `js/ton.js` | Töne per WebAudio |
| `js/weihnachten.js` | Weihnachtstheme 15.–24. Dezember (Gerätedatum, minütlich geprüft; `?weihnachten=1`/`0` erzwingt an/aus). Eigenständig: fügt eigene `wn-`-Elemente ein, ersetzt solange `Ton.jubel`; eingebunden in `index.html` und `turnier.html` (eigener Abschnitt am Ende von `css/weihnachten.css`), nicht in `offene-tuer.html` |
| `js/spiele/spiele.js` | `Spiele.registrieren(def)`, Schnittstelle der Spiele (siehe Kommentar dort), `spielCanvas`, `levelBilanz` |

**Minispiele:** `flappy`, `snake`, `bloecke`, `tierturm`, `schrauben`, `unblock` (Anzeigenamen markenrechtlich neutral halten: Flattervogel, Apfelschlange, Farbblöcke, Tierturm, Schrauben, Ausparken). Alle `zeitlimit: 60`. Level-Spiele (Schrauben, Unblock) laufen bis zum Zeitlimit Level für Level, Stand bleibt in `spielstand`. Level-Generatoren sind deterministisch (gleiche Nummer = gleiches Level) und exportieren für Node (`module.exports`).

### Lokale Daten (localStorage)

| Schlüssel | Inhalt |
|---|---|
| `rechenheld-benutzer` | `{ liste: [{ id, name, bild: {art:'emoji'\|'foto', wert} }], aktiv }` |
| `rechenheld-v1:<id>` | Daten eines Spielers: `settings`, `sterne`, `rekorde`, `verlauf`, `spielstand`, `online`, `eltern` |
| `rechenheld-v1` | Altdaten vor Mehrspieler → gehen an den ersten neu angelegten Spieler |
| `rechenheld-pin` | Eltern-PIN (4 Ziffern, für das ganze Gerät) |

Neue Felder: Standardwert in `Speicher.standard()` setzen; `laden()` mischt gespeicherte Daten darüber. Umbenennungen/Umbauten als Migration in `laden()`.

## Server

Einstieg `server/server.js` (ein `http.createServer`, Routing per `"${METHODE} ${pfad}"`-Vergleich in `api()`).

| Datei | Inhalt |
|---|---|
| `server.js` | Spieler-API, Auslieferung der App (nur Pfade aus `APP_ERLAUBT`) |
| `admin.js` | `/admin` + `/admin/api/*` (Login per Cookie, 12 h; schreibende Aufrufe brauchen Header `X-Admin: 1`) |
| `admin/` | Admin-Oberfläche (HTML/CSS/JS) |
| `db.js` | SQLite-Schema + Migrationen, `transaktion(fn)` |
| `hilfe.js` | Validierung (Name, Emoji, Benutzername, Mail, Rekord-Key/-Wert), JSON-Antworten, Hashing, scrypt-Passwörter, Rate-Limit `erlaubt()`, `ip()` |
| `turnier.js` | Spiellogik für Turniere (ohne HTTP): Zustand im RAM, Paarungen, K.-o.-Baum, Wertung |
| `turnier-routen.js` | HTTP-Routen `/api/turnier/*` und SSE-Live-Verbindungen |
| `tdot.js` | SQLite-Dienst für „Tag der offenen Tür“ (Stationen, Highscores, Bestwert-Logik) |
| `tdot-routen.js` | HTTP-Routen `/api/tdot/*` und SSE-Live-Verbindungen für den Beamer |
| `einstellungen.js` | `ANMELDUNG`, `DOMAIN`, `M365` (`url`, `devEmail`), `ADRESSE` aus Env |
| `sso.js` | zentraler M365-Login (`bgbb`): Proxy-Header `X-Auth-Request-*` auslesen → `/#sso=<Übergabe>` → einlösen |

**Env:** `PORT` (8080), `DATEN` (Ordner der DB), `ADMIN_PASSWORT` (fehlt → /admin aus), `ERLAUBTE_ORIGIN` (CORS, Komma-Liste), `APP` (App-Ordner, leer = nur API), `HINTER_PROXY` (`0` = X-Forwarded-For ignorieren), `ANMELDUNG` (`codes`|`piazzi`|`bgbb`), `MAIL_DOMAIN`, `M365_LOGIN_URL` (Standard `https://login.bgblumenstrasse.at` bei `bgbb`), `DEV_M365_EMAIL` (nur lokal außerhalb `production`), `OEFFENTLICHE_ADRESSE` (optional).

### Routen `/api` und `/auth`

| Route | Wann | Zweck |
|---|---|---|
| `GET /api/ping` | immer | `{anmeldung, domain, ssoAbmelden?}` – App entscheidet daran über Anmeldung, Schullogo (`bgbb-modus`) und zentrale Abmelde-URL |
| `POST /api/einloesen` | codes | Einmal-Code → Spieler + Geräte-Schlüssel |
| `POST /api/konto`, `POST /api/anmelden`, `GET /api/konten` | piazzi | Konto anlegen, anmelden, öffentliche Kontenliste (Name + Emoji) |
| `GET /auth/microsoft` | bgbb | liest `X-Auth-Request-Email` / `-Preferred-Username` / `-User` (Caddy `forward_auth`) → `/#sso=<Übergabe>` |
| `GET /api/sso/start` | bgbb | Weiterleitung `302` auf `/auth/microsoft` (Abwärtskompatibilität für gecachte PWAs) |
| `POST /api/sso/einloesen` | bgbb | einmaliges Übergabe-Token → Spieler + Geräte-Schlüssel |
| `POST /sync` | Bearer | Rekorde, Runden, Sterne-Buchungen hochladen; Antwort mit Name, Gruppe, Rekorden, Kontostand |
| `GET /liste?key=&bereich=gruppe` | Bearer | eine Bestenliste (Top 20 + eigener Platz) |
| `GET /bestenlisten?bereich=` | Bearer | alle Kategorien, je Top 5 + eigener Platz |
| `GET/PATCH/DELETE /ich` | Bearer | eigene Daten, Name/Emoji/Passwort ändern (im `bgbb`-Modus ist der Server-Name fest, nur Emoji änderbar; Namensänderung liefert `400`), Gerät abmelden |

Auth: `Authorization: Bearer <schluessel>`; gespeichert wird nur `sha256` in Tabelle `schluessel` (ein Schlüssel pro Gerät).

## Datenmodell (SQLite `rechenheld.db`)

| Tabelle | Schlüssel | Inhalt |
|---|---|---|
| `gruppen` | `id` | Klassen, `name` UNIQUE NOCASE |
| `spieler` | `id` (Text, zufällig) | `name`, `emoji`, `gesperrt`, `gruppe_id`, `benutzername` (UNIQUE NOCASE wenn gesetzt), `pw_hash`, `email`, `ms_oid`; `schluessel_hash` ist Altlast (bei Konten Platzhalter `konto:…`) |
| `schluessel` | `hash` | Geräte-Schlüssel → `spieler_id`, `zuletzt` (max. stündlich aktualisiert) |
| `codes` | `id` | Einmal-Codes, nur `hash` + `ende` (letzte 4 Zeichen), `used_at`, `widerrufen`, `gruppe_id` |
| `rekorde` | (`spieler_id`, `key`) | bester Wert je Kategorie |
| `runden` | `id`, UNIQUE (`spieler_id`, `client_id`) | jede Rechenrunde (`typ='rechnen'`, Übungen in `uebungen`; `ops`/`raum` nur bei alten Runden) bzw. jedes Minispiel (`typ='spiel'`) |
| `sterne_buchungen` | `id`, UNIQUE (`spieler_id`, `client_id`) | `delta` ±, `grund` ∈ `runde`/`spiel`/`eltern`/`start`; Kontostand = Summe |
| `erlaubte_adressen` | `email` | piazzi: freigegebene Adressen (mehrere Konten pro Adresse erlaubt) |
| `klassen_zuordnung` | `benutzername` | bgbb: Klasse aus CSV-Import, gilt auch vor dem ersten Login |
| `tdot_stationen` | `code` | Tag der offenen Tür: Stationen mit Titel, Status (`aktiv`), Einstellungen, `leitung_hash` |
| `tdot_ergebnisse` | `id`, UNIQUE (`station_code`, `teilnehmer_key`) | Tag der offenen Tür: bestes Ergebnis je Name (`wert` = ms inkl. Strafzeit bzw. Punkte) |

**Migrationen:** keine Versionsnummern. Neue Tabellen mit `CREATE TABLE IF NOT EXISTS`, neue Spalten über `spalte(tabelle, name, def)` in `db.js` (prüft `PRAGMA table_info`). Läuft bei jedem Start. Nur additiv ändern.

## Fachliche Regeln und Fallstricke

- **Aufgabenauswahl:** Rechenarten `Aufgaben.OPS` (`+`, `-`, `*`, `/`) × Zahlenraum `Aufgaben.RAEUME` (`10, 20, 50, 100, 200, 500, 1000`) × `negativ` (`false`/`true`, Bereich `−raum` bis `+raum`). Ist `negativ` aktiv, erscheint in der unteren Tastenreihe neben `0` die kompakte `−`-Taste (4er-Reihe); Auto-Submit zählt nur Ziffern ohne `-`. Geplant: Brüche, Klapustri.
- **Rekord-Key** `modus|art|ops|raum|flags` (z. B. `schrift|zehn|+-|20|`, `sprache|m1|*|100|EN`), `ops` in kanonischer Reihenfolge `+-*/` (`Aufgaben.opsTeil`), `flags` ∈ `'' | 'E' | 'N' | 'EN'`. Aufbau in `app.js` `schluessel()`, Prüfung in `hilfe.js` `rekordKey()`. Alte `uebungen`-Einstellungen und 4-teilige Rekord-Keys stellt `Speicher.uebungenUmstellen` über `Aufgaben.ausUebungen` um.
- Dockerfile kopiert `js/aufgaben.js` nach `/app/js`, damit der Server ihn findet.
- Rekorde nur für feste Längen: `zehn` (10 Aufgaben), `a20` (20 Aufgaben) → kleinere Zeit besser; `m1`, `m5` (1/5 Minuten) → mehr Punkte besser. Server-Grenzen in `rekordWert()`.
- **Emoji-Liste** existiert doppelt: `server/hilfe.js` `EMOJIS` und `js/app.js` `BILDER`. Neue Bilder in beiden eintragen, sonst lehnt der Server sie ab.
- Zeit-Modus: Punkte = richtig − ⌊falsch / 4⌋ (`FEHLER_PRO_PUNKT`).
- Aufgaben-Modus Rekord: Zeit + falsch × `eltern.strafe` Sekunden.
- **Sterne 1–5** (`Aufgaben.sterne`): Genauigkeit zuerst, dann Zeit ÷ Zielzeit. Zielzeit der Runde = Summe `Aufgaben.zielzeit` der beantworteten Aufgaben × Tempo-Faktor (`eltern.tempo`: gemuetlich 1,5 / normal 1 / flott 0,8). +1,5 s nur für tatsächlich gesprochene Antworten (`gesprochen` in `R.liste`, nicht beim Ausweichen aufs Tippen). **Vorlesen zählt nie:** Aufgaben-Modus hält dabei die Uhr an, Zeit-Modus rechnet mit Rundendauer − `R.vorlesen` (`sterneZeit()` in `app.js`). 5 ⭐ fehlerfrei ≤ 1×, 4 ⭐ ≤ max(1, n/20) Fehler ≤ 1,4×, 3 ⭐ ≥ 90 % ≤ 2×, 2 ⭐ ≥ 80 %, 1 ⭐ ≥ 50 %, sonst 0. Kein Anpassen ans eigene Tempo (gab es früher, wurde verworfen: Fortschritt war unsichtbar). Alte Felder `tempo`, `eltern.anpassen/zehn/minute` entfernt `Speicher.laden()`.
- Spielpreis `eltern.preis` (Standard 10, mind. 1); genau eine Runde à 60 s pro Kauf.
- **BGBB-Modus (`ANMELDUNG=bgbb`):** Es gibt keine Eltern-Optionen und keine Eltern-PIN (das Zahnrad öffnet direkt `Einstellungen`, mit Standard-Tempo `normal` und Standard-Spielpreis `10`). Der Server-Benutzername (`spieler.name`) lässt sich nur über `/admin` ändern, nicht durch Nutzer:innen.
- **Sterne-Abgleich:** Änderungen nur als Buchung über `Online.merkeSterne(d, delta, grund)`, nie `d.sterne` allein ändern, wenn verbunden. Kontostand kommt vom Server. Neues Konto: Gerätesterne werden Startguthaben (`grund: 'start'`); Anmelden an bestehendem Konto ersetzt die Gerätesterne.
- `client_id` macht Runden und Buchungen idempotent (`INSERT OR IGNORE`) → Wiederholtes Senden aus der Warteschlange ist unschädlich. `/sync` überspringt Ungültiges, statt abzubrechen.
- Zeitstempel vom Gerät werden auf [jetzt − 1 Jahr, jetzt] begrenzt.
- Online sichtbar sind nur Spitzname + Emoji, nie Fotos.
- `ip()` nimmt den **letzten** X-Forwarded-For-Eintrag (vom eigenen Proxy). Lokal ohne Proxy `HINTER_PROXY=0`.
- Routen für eine `ANMELDUNG`-Art gibt es nur, wenn sie aktiv ist (sonst 404).
- Admin „Geräte abmelden“ setzt zusätzlich `schluessel_hash` auf `konto:…`, sonst übernimmt `db.js` den Altschlüssel beim nächsten Start wieder.
- **Service Worker:** nach jeder Änderung an App-Dateien `VERSION` in `sw.js` hochzählen. Neue JS-Datei → auch in `DATEIEN` eintragen. Werden Dateien in `audio/`, `models/`, `vendor/` ausgetauscht → `GROSS` hochzählen (Cache-first, sonst behalten Geräte die alten).
- Neue App-Ordner/Dateitypen: im Server `APP_ERLAUBT` und `TYPEN` ergänzen, im `Dockerfile` mitkopieren.
- Mikrofon und Installation brauchen HTTPS (oder localhost).
- Nicht im Repo: `server/.env`, `server/*.env`, `server/daten/`, `.claude/`.
- **Turniermodus (`/turnier`)**:
  - Reine In-Memory-Verwaltung (`server/turnier.js`), keine SQLite-Speicherung, keine Sterne- oder Rekordänderung.
  - Zustände: `lobby` ──starten──▶ `vorschau` ──runde_starten──▶ `countdown` (3 s) ──▶ `laeuft` ──alle fertig / Zeit um / beenden──▶ `auswertung` ──naechste──▶ `vorschau` (Folgerunde) bzw. `ende` (letzte Runde). `neu_mischen` ist nur in `vorschau` vor Runde 1 erlaubt.
  - SSE-Ereignisse: `hallo` (Zustand + Synchronzeit), `teilnehmer`, `beitritt` (`{ offen }`), `vorschau`, `countdown`, `aufgaben` (ohne Lösungen), `fortschritt` (Beamer inkl. `letzteRichtig` + `aktuelleAufgabe` ohne Lösung), `entscheidung_beamer`, `entscheidung_fortschritt`, `rundenende`, `ende`, `entfernt`.
  - Server-Timer: Automatischer Countdown (3 s) und Runden-Timeout (`dauerMs` + 2 s Kulanz). Bei Abbruch/vorzeitigem Beenden werden die Timer per `timerLoeschen()` aufgeräumt.
  - Inaktive Turniere (>3 h inaktiv oder >8 h alt) werden alle 10 min per `aufraeumenAlle()` entfernt und deren offene SSE-Verbindungen ordentlich per `res.end()` geschlossen.
  - Formate: Sprint (1 Runde, alle zusammen; nur hier auch 180/300 s), Cut (`cut50`/`cut40`: alle in einem Spiel, Stufe `cut`; danach scheiden `cutAnzahl()` Letzte aus – aufgerundet, zwei bleiben immer; Gleichstand an der Grenze → bisherige Runden, dann Los; bei zwei Aktiven Stufe `finale` wie beim K.-o.), K.-o. (1-gegen-1 mit Freilosen, Kampflos-Wertung bei Ausfall, Entscheidungsaufgabe bei Duell-Gleichstand, Finale ohne Spiel um Platz 3; Ausgeschiedene werden nach richtiger Aufgabenanzahl ihrer letzten Runde statt ex aequo gereiht; bei Gleichstand wird `siegerGrund` angegeben), Liga (Sprintrunden mit Punkten 10, 8, 6, 5...), Gruppenphase → K.-o. (feste Gruppen über Vorrunden, danach K.-o.-Baum der besten Aufsteiger). Freilose rechnen in ihrer Freilos-Runde lokal ohne Wertung mit; Ausgeschiedene können optional lokal ohne Wertung weiterüben (`uebungsModus`). Am Beamer erscheinen aktive Duelle vor Freilosen, der aktuell Schnellste samt Aufgabe (ohne Lösung), und im Finale werden beide Bildschirme nebeneinander mit Richtig/Falsch-Blitz simuliert; dazwischen steht der Stand als zwei Säulen, die von unten nach oben wachsen (`finaleMitteHtml`, auch im Finalergebnis).
  - Beamer-Layout: Vorschau, Live und Ergebnis (`.beamer-voll`) füllen genau den Bildschirm. `rasterEinpassen()` in `turnier.js` wählt die Spaltenzahl (`--spalten`/`--zeilen`), die Schrift wächst über Container-Einheiten mit der Karte. Freilose stehen in einer Leiste unter dem Raster.
  - Das SSE-Ereignis `teilnehmer` kommt auch bei jedem Verbindungsabbruch/-aufbau eines Handys; der Klick-Ton spielt deshalb nur in der Lobby und nur bei neuen Mitspielern.
- **Tag der offenen Tür (`/offene-tuer`, Schüler über `/?tdot=CODE`)**:
  - Stationen und Highscores liegen dauerhaft in SQLite (`tdot_stationen`, `tdot_ergebnisse`), geschützt für die Lehrkraft über `leitung_hash` (Bearer-Token im `localStorage`/`sessionStorage`).
  - Schüler scannen den QR-Code (`/?tdot=CODE`), geben Spitznamen + Emoji ein und rechnen direkt im normalen Rechner (`index.html` `#runde`, ohne `Speicher`- oder `Online`-Nutzung).
  - Je Person (`teilnehmer_key = name.toLowerCase()`) bleibt nur der beste Wert gespeichert; Beamer-Updates laufen über `/api/tdot/:code/ereignisse` (SSE `hallo`, `update`, `station`, `beendet`).

## Arbeitsweise

- Commits: Conventional Commits auf Deutsch, z. B. `feat(sterne): …`, `fix(server): …`, `refactor(spiele): …`. Bereiche bisher: `sprache`, `tippen`, `sterne`, `spiele`, `ton`, `server`, `zeit`, `ergebnis`, `anmeldung`.
- Hauptzweig `main`; Server-Arbeit läuft auf Zweig `server`.
- Vor dem Commit `node tools/test.js`. Neue Generatoren/Parser/Server-Helfer dort mit Tests abdecken.
- Neue Funktionen auch im `README.md` beschreiben (Nutzersicht); hier nur Entwicklerwissen.
- Stil: 2 Leerzeichen, einfache Anführungszeichen, Semikolons, kurze deutsche Kommentare über dem „Warum“.
- Keine Datei mit „CLAUDE“ im Namen im Projekt.
