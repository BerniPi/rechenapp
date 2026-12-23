# Rechenarena

Rechen-Trainer für die Volksschule als Web-App (PWA) – ohne Build-Schritt, reines HTML/CSS/JS.

- **Tippen**: Aufgabe sehen, Ergebnis auf der Bildschirmtastatur tippen. Bewertet wird, sobald so viele Ziffern getippt sind, wie das Ergebnis Stellen hat; „⌫ Zurück" löscht die letzte Ziffer, „Überspringen" zählt als falsch.
- **Sprechen**: Aufgabe wird vorgelesen, das Kind sagt das Ergebnis. Erkennung wahlweise mit **Vosk** (offline im Browser, nur Zahlwörter 0–100 erlaubt – Standard) oder der Google-Erkennung von Chrome (braucht Internet). Umschalten im Eltern-Bereich. Mikrofon braucht HTTPS.
- **Spielarten**: Aufgaben auf Zeit (5–50 Aufgaben) oder Zeit-Challenge (1–10 Minuten). Rekorde gibt es bei 10/20 Aufgaben und 1/5 Minuten.
- **Spieler**: Beim Start Spieler wählen, anlegen (Name + Foto oder Bild), bearbeiten (Name oder Bild ändern) oder löschen. Alles wird pro Spieler gespeichert; die Bestenliste vergleicht alle Spieler auf dem Gerät.
- Übungen nach Klassen: 1. Klasse Plus/Minus bis 10 und bis 20 (ohne/mit Zehnerübergang), 2. Klasse Zehner, Plus/Minus bis 100 (ohne/mit Übergang), Einmaleins (2, 5, 10 bzw. alle), Geteilt. Mehrere Übungen sind mischbar, dazu Einsetzaufgaben.
- 1–5 Sterne pro Runde, fair für jede Aufgabenart: jede Aufgabe hat eine Zielzeit (z. B. 3 s für 3 + 4, 7 s für 47 + 38). 5 ⭐ = alles richtig in der Zielzeit, weniger Sterne bei Fehlern oder langsamerem Tempo → Sterne sind Währung für Minispiele: Flattervogel, Apfelschlange, Farbblöcke, Tierturm, Schrauben, Ausparken.
- **Eltern-Bereich**: Zahnrad oben links, geschützt mit einer **Eltern-PIN** (beim ersten Mal festlegen; vergessen → eine Zahl in Worten eintippen) – Tempo für die Sterne (gemütlich/normal/flott), Spielpreis (mind. 10 ⭐ für genau eine Runde), Verlauf.
- **Weihnachtstheme**: jedes Jahr automatisch von 15. bis 24. Dezember – Schneeflocken, Lichterkette, Countdown bis Weihnachten, Schlitten, Geschenkeregen mit „Jingle Bells" beim Jubeln. Beim Rechnen schneit es nur leise, in den Minispielen gar nicht. Auch der Turniermodus ist geschmückt, während der Runden schneit es dort nur leise. Zum Ansehen außerhalb der Zeit `?weihnachten=1` an die Adresse hängen (`0` schaltet es aus).

## Lokal starten

```bash
python -m http.server 8765
```

Dann http://localhost:8765 öffnen.

## Tests

```bash
node tools/test.js
```

Prüft Aufgaben-Generator (keine negativen Ergebnisse, keine Reste, eindeutige Lücken), Zahlwort-Erkennung und die Level-Generatoren von Schrauben und Ausparken.

## Aufs Tablet bringen

Mikrofon und Installation brauchen HTTPS – z.B. über GitHub Pages. Danach in Chrome am Tablet öffnen → Menü → „Zum Startbildschirm hinzufügen".

Nach Änderungen an Dateien `VERSION` in `sw.js` hochzählen, damit Geräte die neue Fassung laden.

Icons neu erzeugen: `node tools/icon.js`

### Mitgelieferte Stimme

Hat der Browser keine deutsche Vorlese-Stimme (z. B. Brave), liest die App mit der mitgelieferten Stimme **Jonas** (Microsoft, de-AT) aus Wortschnipseln in `audio/jonas/` vor. Gibt es eine deutsche System-Stimme, wird weiter diese verwendet.

Schnipsel neu erzeugen: `python tools/stimme.py`. Mit `AZURE_SPEECH_KEY` und `AZURE_SPEECH_REGION` in der Umgebung über den offiziellen Azure-Dienst (Gratisstufe reicht, ca. 3.000 Zeichen), sonst über `edge-tts` (`pip install edge-tts`), das nur zum Ausprobieren gedacht ist. Danach in `sw.js` den Namen `GROSS` hochzählen, sonst behalten Geräte die alten Schnipsel.

## Online-Bestenliste (Server mit Docker)

Optionaler Server in `server/` (Node, keine Abhängigkeiten, SQLite): globale Bestenliste, Aktivität pro Spieler und eine Admin-Seite. Er liefert auch die App selbst aus – App und API laufen dann unter derselben Adresse.

```bash
cp server/.env.example server/.env
```

In `server/.env` ein langes `ADMIN_PASSWORT` setzen, dann:

```bash
docker compose -f server/docker-compose.yml up -d --build
```

Der Container hört nur auf `127.0.0.1:8080`; im Reverse-Proxy z. B. `https://rechnen.example.at` → `http://127.0.0.1:8080` eintragen (HTTPS macht der Proxy). Wer `/admin` zusätzlich schützen will, kann es im Proxy auf Heim-IP/VPN beschränken.

- **Gruppen** (z. B. Klassen 1a, 1b): auf der Admin-Seite anlegen; beim Erzeugen eines Codes die Gruppe wählen – das Kind landet beim Einlösen darin. Jede Gruppe hat in der App ihre eigene Bestenliste (Reiter 👥 1a neben 🏠 Hier und 🌍 Welt). Verbundene Spieler sehen auf dem Startbildschirm außerdem „🏆 Bestenliste": alle Kategorien mit Rekorden vom Server, je die besten 5 und der eigene Platz. Spieler lassen sich später in eine andere Gruppe verschieben.
- **Admin-Seite** `https://…/admin`: Gruppen verwalten, Codes erzeugen (mit Gruppe und Notiz, für wen), Codes widerrufen, Spieler umbenennen/sperren/löschen, Rekorde ansehen, Aktivität (Rechenrunden gesamt/7 Tage/heute, Minispiele, letzte Runden, Runden pro Tag). Die Anmeldung gilt 12 Stunden.
- **Code einlösen**: In der App Spieler wählen → Eltern-Bereich → „Online-Bestenliste" → Code, Spitzname und Bild. Jeder Code gilt **einmal** und verbindet genau einen Spieler; der Spieler bekommt dafür einen dauerhaften geheimen Schlüssel.
- Online sichtbar sind nur Spitzname und Emoji – nie Fotos. Die Liste sehen nur verbundene Spieler.
- Ohne Netz geht alles weiter; Rekorde und Runden werden gesammelt und später nachgeschickt.
- Liegt die App woanders (z. B. GitHub Pages), im Eltern-Bereich die Server-Adresse eintragen und diese Adresse der App in `ERLAUBTE_ORIGIN` setzen.
- Daten liegen im Docker-Volume `rechenheld-daten` (`rechenheld.db`). Sicherung: `docker cp rechenheld:/daten/rechenheld.db .`

Lokal ohne Docker (Node 24): `ADMIN_PASSWORT=test HINTER_PROXY=0 node server/server.js` → http://localhost:8080

### Anmeldung: Codes, Piazzi oder BGBB

Derselbe Code kann drei Arten der Anmeldung; gewählt wird mit `ANMELDUNG` in der Env-Datei. Die App fragt den Server und zeigt im Eltern-Bereich die passende Anmeldung.

Bei `piazzi` und `bgbb` fragt die App, wenn sie vom Server selbst ausgeliefert wird, nach „Neuer Spieler" gleich nach einem Konto (Registrieren oder Anmelden). Spielen geht auch ohne („Später"). Verbundene Spieler haben ein 🌍 am Bild neben dem Namen; ohne Konto gibt es auf dem Startbildschirm „Konto anlegen oder anmelden".

Bei `piazzi` zeigt „Wer rechnet?" außerdem alle Konten des Servers (Benutzername und Bild, öffentlich abrufbar unter `/api/konten`). Wer ein Konto antippt, das noch nicht auf dem Gerät ist, gibt einmal das Passwort ein; danach ist es ein normaler Spieler auf dem Gerät.

| `ANMELDUNG` | Wer darf? | Anmeldung |
|---|---|---|
| `codes` (Standard) | wer einen Code bekommt | Einmal-Code, wie oben beschrieben |
| `piazzi` | wer eine im Admin freigegebene Adresse `@piazzi.at` angibt | Konto mit Benutzername, Bild und Passwort |
| `bgbb` | alle mit Microsoft-Schulkonto `@bgblumenstrasse.at` | „Mit Microsoft anmelden", Benutzername = Teil vor dem @ |

Bei `piazzi` und `bgbb` ist ein Konto auf **mehreren Geräten** gleichzeitig anmeldbar. **Sterne und Rekorde** werden abgeglichen: jede Änderung wird als Buchung (+/−) geschickt, der Kontostand kommt vom Server. Beim ersten Verbinden eines neuen Kontos werden die Sterne des Geräts zum Startguthaben; beim Anmelden an einem bestehenden Konto ersetzt dessen Stand die Sterne auf dem Gerät. Bestehende Code-Verbindungen bekommen beim ersten Senden ebenfalls ein Startguthaben und gleichen ab dann ab.

**Piazzi**
- Admin → „Adressen": Adressen freigeben (eine pro Zeile). Eine Adresse darf für mehrere Konten verwendet werden (z. B. Geschwister). Es wird keine Mail verschickt.
- App → Eltern-Bereich → Online-Bestenliste → „Neues Konto" (Adresse, Benutzername, Bild, Passwort) bzw. „Anmelden" auf weiteren Geräten.
- Admin → Spieler: Passwort zurücksetzen (neues Einmal-Passwort wird einmal angezeigt), alle Geräte abmelden.

**BGBB (Microsoft-SSO)**

Die Anmeldung läuft über den zentralen Dienst **M365-Login** (`oauth2-proxy` unter `https://login.bgblumenstrasse.at`) und Caddy `forward_auth` auf `/auth/microsoft` – eigene Entra-Zugangsdaten braucht Rechenarena nicht:

1. In der `Caddyfile` des Servers den Baustein `m365_login` vor `reverse_proxy` einbinden:
   ```caddy
   rechnen.bgblumenstrasse.at {
       import m365_login 127.0.0.1:8082
       reverse_proxy 127.0.0.1:8082
   }
   ```
2. Danach Caddy neu laden (`docker exec caddy caddy reload --config /etc/caddy/Caddyfile`).
3. In der Env-Datei genügt `ANMELDUNG=bgbb` (Standard für `M365_LOGIN_URL` ist `https://login.bgblumenstrasse.at`, für `MAIL_DOMAIN` ist `bgblumenstrasse.at`). Beim Abmelden leitet die App automatisch an den zentralen Login (`oauth2/sign_out`) weiter.
4. Im `bgbb`-Modus zeigt die App automatisch das Schullogo (`icons/bgbb-logo.png`). Es gibt keine Eltern-Optionen und keine Eltern-PIN (das Zahnrad öffnet direkt die normalen Einstellungen), und der Benutzername am Server lässt sich nicht selbst ändern (nur das Emoji-Bild).

Geprüft werden die Proxy-Header (`X-Auth-Request-Email` bzw. `X-Auth-Request-Preferred-Username`) und die Domain `@bgblumenstrasse.at`. Lokal ohne Caddy kann außerhalb von `production` mit `DEV_M365_EMAIL` getestet werden.

Klassen: Admin → „Klassen-Import" → CSV hochladen, z. B.

```
benutzername;klasse
max.muster;1a
lena.berg@bgblumenstrasse.at;2b
```

Trenner `;` `,` oder Tab, Kopfzeile optional, Adresse oder Benutzername. Fehlende Klassen werden angelegt, schon angemeldete Schüler:innen sofort verschoben, alle anderen beim ersten Anmelden.

**Zwei Instanzen auf einem Server** – je eine Env-Datei in `server/`, z. B. `piazzi.env`:

```
NAME=rechenheld-piazzi
PORT_HOST=8081
ENV_DATEI=piazzi.env
ANMELDUNG=piazzi
ADMIN_PASSWORT=…
```

```bash
docker compose -p piazzi --env-file server/piazzi.env -f server/docker-compose.yml up -d --build
```

Genauso `bgbb.env` mit `NAME=rechenheld-bgbb`, `PORT_HOST=8082`, `ENV_DATEI=bgbb.env` und `-p bgbb`. Jede Instanz hat ihr eigenes Volume und damit ihre eigene Datenbank.

## Turniermodus

Unter `/turnier` kann jede Lehrkraft ohne Anmeldung ein Rechen-Turnier für die Klasse anlegen.

- **Lehrkraft (Laptop am Beamer)**: Wählt Übungen und Format (Sprint, K.-o.-Duelle, Cut 50 %/40 %, Gruppenphase oder Liga) und zeigt den QR-Code am Beamer.
- **Cut 50 % / Cut 40 %**: Jeder rechnet für sich, nach jeder Runde scheidet die untere Hälfte bzw. scheiden die unteren 40 % aus (aufgerundet, zwei bleiben immer übrig). Sind nur noch zwei übrig, ist Finale.
- **Sprint** gibt es als Zeit-Challenge auch mit 3 und 5 Minuten.
- **Kinder (Handy)**: Scannen den QR-Code, wählen Spitzname und Bild und landen im Wartebereich. Keine Registrierung, keine Fotos. Bei Verbindungsverlust oder Neuladen wird automatisch wiederverbunden.
- **Fairness & Live-Anzeige**: Im selben Duell bekommen alle dieselben Aufgaben. Lösungen verlassen nie den Server. Der Beamer zeigt Duelle platzsparend vor Freilosen, die aktuelle Aufgabe des Schnellsten und im Finale beide Bildschirme nebeneinander mit Grün/Rot-Rückmeldung; am Ende folgt die Siegerehrung (Podest 1–3 mit Konfetti). Freilose in der Vorrunde und ausgeschiedene Teilnehmer können ohne Wertung lokal weiterüben.
- **Reverse-Proxy-Hinweis für SSE**: Für die Live-Anzeige verwendet der Server Server-Sent Events (SSE). Ein vorgeschalteter Reverse-Proxy (z. B. nginx) darf die Verbindung nicht puffern:
  ```nginx
  location /api/turnier/ {
      proxy_pass http://localhost:8080;
      proxy_http_version 1.1;
      proxy_set_header Connection "";
      proxy_buffering off;
      proxy_cache off;
      proxy_read_timeout 3600s;
  }
  ```

## Tag der offenen Tür

Unter `/offene-tuer` (auch direkt im Eltern-Bereich verlinkt) richtet die Lehrperson eine Station mit Rechenarten, Modus (Tippen/Sprechen), Aufgabenanzahl oder Zeitlimit ein:

- **Beamer**: Zeigt den QR-Code und die Live-Highscoreliste (über SSE unter `/api/tdot/`). Einstellungen lassen sich jederzeit anpassen, die Station pausieren oder einzelne Einträge bzw. die ganze Liste löschen.
- **Schüler**: Scannen den QR-Code (`/?tdot=CODE`), wählen Spitznamen und Bild und spielen direkt im normalen Rechenarena-Rechner. Je Name zählt das beste Ergebnis; nach der Runde erscheinen Rang und Live-Top-5.
- **Reverse-Proxy-Hinweis für SSE**: Analog zum Turniermodus auch `/api/tdot/` ohne Proxy-Pufferung weiterleiten (`proxy_buffering off;`).

## Fremde Bestandteile

- `audio/jonas/` – Wortschnipsel der Microsoft-Stimme „Jonas" (de-AT-JonasNeural), erzeugt mit `tools/stimme.py`. Derzeit über edge-tts erzeugt; für eine öffentlich verteilte App über Azure AI Speech neu erzeugen.
- `vendor/vosk.js` – [vosk-browser](https://github.com/ccoreilly/vosk-browser) 0.0.8, Apache-2.0
- `vendor/qrcode.js` – [QRCode for JavaScript](http://www.d-project.com/) (Kazuhiko Arase), MIT
- `models/vosk-model-small-de-0.15.tar.gz` – [Vosk](https://alphacephei.com/vosk/models) deutsches Modell, Apache-2.0 (Lizenz liegt im Archiv). Aus der Original-ZIP unverändert als tar.gz umgepackt.
