# Vokabelkartei

Karteikasten-App für Latein- und Englisch-Vokabeln. Man gibt ihr Fotos oder Dokumente mit Vokabeln, sie liest sie auf dem Gerät ab, und man lernt mit einem Karteikasten mit 5 Fächern. Zum Abfragen im Gespräch gibt die App die Wörter an ChatGPT weiter, dort läuft die Abfrage per Sprache mit dem eigenen Gratis-Konto.

Eine reine Web-App (PWA) ohne Server, ohne KI-Schlüssel und ohne Kosten. Freunde bekommen nur einen Link. Karten liegen nur auf dem eigenen Gerät.

## Stand am 14.12.2026

| Schritt | Stand |
|---|---|
| 1. Eigenständige App, offline, installierbar | fertig, getestet |
| 2. Fotos, PDF, Word und Text einlesen ohne KI | fertig, getestet |
| 3. Live-Gespräch über ChatGPT | fertig, vom Nutzer mit echter Stimme getestet |
| 4. Lektion teilen, Sicherung, alte Karten holen | fertig, getestet |
| 5. Veröffentlicht über GitHub Pages, https://itzpingusinwaeschekorb6000-commits.github.io/vokabelkartei/ | live, auf einem Android-Handy installiert und getestet |

Am 14.12.2026 hat der Nutzer zwei Dinge bestätigt. Die Abfrage mit der ChatGPT-Stimme klappt, und die App lässt sich am Android-Handy über Chrome installieren und benutzen.

Offen:

- Offline-Start ist nur lokal getestet, nicht auf der Live-Seite, weil der Test GitHub nicht abschalten kann. Am Handy prüfen: Flugmodus an, App öffnen.
- Wünsche zum Aussehen hat der Nutzer noch nicht genannt.

### Nächste Sitzung: hier anfangen

1. Den Nutzer nach Wünschen zum Aussehen fragen, oder nach dem nächsten Punkt aus der Liste unten.
2. Vor jeder Änderung `npm test` laufen lassen. Eine neue Funktion mit dem Skill `verify-vokabelkartei` aus Sicht des Nutzers prüfen. Nach dem Push die Live-Seite mit `VK_URL=… node test/browser.js …` prüfen.
3. **Ein Push auf `main` veröffentlicht sofort für alle Freunde.** Nur pushen, wenn der Nutzer Ja gesagt hat und alle Tests grün sind.

Später möglich: Abgleich zwischen Handy und Laptop, Sprachabfrage ganz ohne KI-Konto, Statistik über mehrere Tage, eigene Stil-Wünsche.

## Starten und testen

```
npm start          # http://127.0.0.1:8765
npm test           # alles: Kern-Tests und Browser-Tests (braucht chromium)
npm run test:kern  # nur die schnellen Tests
node test/browser.js foto teilen   # nur einzelne Browser-Tests
node test/browser.js bilder        # Bildschirmfotos nach test/shots/
node test/browser.js echt          # die 6 echten Seiten; nur mit test/privat/ und den Fotos
node .claude/skills/verify-vokabelkartei/fahre.mjs doctor   # eine Funktion aus Sicht des Nutzers prüfen, siehe Skill verify-vokabelkartei
VK_URL=https://itzpingusinwaeschekorb6000-commits.github.io/vokabelkartei/ node test/browser.js foto teilen   # gegen die veröffentlichte Seite (nicht: offline, bilder, echt)
```

Zuletzt: 45 Kern-Tests und 78 Browser-Prüfungen, alle gut. Es muss nichts installiert werden, alle Bibliotheken liegen in `app/vendor/`. Die Browser-Tests legen im Temp-Ordner Profile `vk-test-*` an und räumen sie nicht weg.

**Wie gut ist die Texterkennung?** Gemessen an 6 echten Seiten aus dem Latein-Unterricht (153 Vokabeln): alle 153 Zeilen richtig getrennt, alle 153 Bedeutungen richtig, lateinische Buchstaben bei 136 von 153 richtig, mit Längenzeichen bei 131 von 153. Rund jede siebte Latein-Zeile braucht also eine Korrektur, dafür ist die Prüftabelle da.

## Aufbau

Alles, was veröffentlicht wird, liegt in `app/`. Einfaches JavaScript, kein Build. Die Begriffe stehen in `GLOSSARY.md`.

| Datei | Aufgabe |
|---|---|
| `index.html`, `app.css`, `app.js` | Oberfläche und Zustand. Ansichten über die Adresse: `#kartei`, `#lernen`, `#abfrage`, `#neu` |
| `kasten.js` | Regeln des Karteikastens: Fächer, fällig, nächster Stand, Zwillinge erkennen und zusammenführen. Ohne Oberfläche, in Node getestet |
| `lernrunde.js` | Eine Lernrunde: Stapel, Bewerten, Zurücknehmen, Ergebnis. Gibt Änderungen am Kasten zurück, statt selbst zu speichern |
| `speicher.js` | Speichert Lektionen und Karten im Browser (IndexedDB): `alle`, `schreibe`, `loesche` |
| `einlesen.js` | Liest Bilder (Tesseract), PDF (pdf.js), Word (fflate), Text |
| `vokabeln.js` | Macht aus erkanntem Text Zeilen mit Wort, Formen, Bedeutung, Notiz |
| `gespraech.js` | Anweisung für das Gespräch in ChatGPT, Lesen der Ergebniszeile `1=r 2=f` |
| `ki.js` | Texte zum Kopieren für „Mit KI ergänzen“, Lesen der Antwort |
| `teilen.js` | Lektion als Link (`#teilen=…`), Sicherung schreiben und lesen. Prüft alles, was von außen kommt |
| `sw.js`, `manifest.webmanifest`, `symbol/` | Offline und installierbar |
| `vendor/`, `schrift/` | Fremde Bibliotheken und Schriften mit Lizenzen, rund 19 MB. Die Bibliotheken werden nur bei Bedarf geladen |

Gut zu wissen:

- Beim Veröffentlichen setzt der Workflow `pages.yml` in `sw.js` den Namen `FEST` auf eine Prüfsumme über `vendor/` und `schrift/`. Ändert sich dort eine Datei, laden die Geräte sie deshalb von selbst neu. Lokal heißt der Cache `fest-1`. **Neue eigene Dateien in `sw.js` bei `DATEIEN` eintragen**, sonst fehlen sie ohne Internet.
- Die Sicherheitsregel (CSP) in `index.html` erlaubt nur die eigene Adresse. Die App kann Fotos also gar nicht woanders hinschicken.
- Tesseract liest jede Latein-Seite zweimal: mit `deu` (Buchstaben) und mit `mri`, dem Maori-Paket (Längenzeichen). `vokabeln.js` fügt beides zusammen. Dunkle Balken werden vorher entfernt.
- Der Link zum Teilen enthält die ganze Lektion, aber keinen Lernstand. Sie steht hinter dem `#` und geht deshalb an keinen Server.
- **iPhone:** Die App vom Home-Bildschirm hat einen anderen Speicher als Safari. Safari löscht Daten nach etwa 7 Tagen ohne Besuch. Deshalb gibt es den Hinweis zum Installieren und „Geteilte Lektion einfügen“.
- `merken()` in `app.js` sichert eine laufende Abfrage, damit beim Wechsel zu ChatGPT nichts verloren geht.

### Datenmodell

- `lektionen`: `{ id, name, sprache: "la"|"en", erstellt }`
- `karten`: `{ id, lektion, sprache, pos, wort, formen, bedeutung, notiz, fach: 1–5, faellig: "JJJJ-MM-TT", richtig, falsch, zuletzt, erstellt }`
- Sicherung: `{ "app": "vokabelkartei", "v": 1, "lektionen": […], "karten": […] }`

### Doppelte Karten

Doppelt heißt: gleiche Lektion, gleiches Wort und gleiche Bedeutung (Längenzeichen und Großschreibung egal). Beim Lernen und Abfragen kommt jedes Wort nur einmal, die Bewertung gilt für alle Kopien. Beim Einlesen und Speichern werden Doppelte weggelassen. Vorhandene entfernt der Knopf „Doppelte entfernen“ in der Kartei; die zuletzt gelernte Karte bleibt. Den drückt der Nutzer selbst, Claude löscht keine Karten.

## Alte App und Umzug

Die erste Fassung war ein privates Claude-Artifact, im git-Tag `artifact-v1`. Sie bleibt unverändert. **Claude löscht dort nichts.**

Die Karten von dort liegen seit dem 11.12.2026 mit Lernstand als Sicherung in `umzug/vokabelkartei-sicherung.json`. Die Datei liegt nur lokal, nicht in git, und wird **nie veröffentlicht**. In der neuen App lädt man sie in der Kartei mit „Sicherung laden“. Wird in der alten App weitergelernt, ist die Datei veraltet.

## Veröffentlichen

Die App liegt auf GitHub Pages. Jeder Push auf `main` veröffentlicht den Ordner `app/` (Workflow `.github/workflows/pages.yml`). Nie `umzug/` oder `test/privat/` hochladen, beide stehen in `.gitignore`. Alle Pfade in der App sind relativ, sie läuft deshalb auch im Unterordner `…github.io/vokabelkartei/`. Danach prüfen: Seite öffnet, Foto einlesen geht (die `.gz`-Dateien müssen richtig ankommen), Offline-Start geht.

## Entscheidungen

👤 = vom Nutzer entschieden, 💡 = von Claude vorgeschlagen und vom Nutzer bestätigt

### 11.12.2026: eigenständige App

- 👤 Eigenständige App, die man **Freunden schicken** kann, mit Einlesen von Bildern und Dokumenten, einfachem Karteikasten und einem Modus, in dem eine KI live abfragt.
- 👤 Das Live-Gespräch soll sich **wie ein Telefonat** anfühlen und mit einem **Gratis-Abo** gehen. **Jeder benutzt sein eigenes Konto.**
- 👤 Karten **nur auf dem Gerät** speichern.
- 💡 Das Gespräch läuft in der **ChatGPT-App** (Sprache ist im Gratis-Konto dabei, mit Limit pro 24 Stunden; ab 13, unter 18 mit Erlaubnis der Eltern). Ein Gratis-Konto lässt sich in keine fremde App einbauen, deshalb kopiert unsere App die Anweisung und liest danach die Ergebniszeile. Geprüft und verworfen: eingebaute Sprach-KI (kostet geschätzt 20 bis 80 Cent pro 10 Minuten), Googles Gratis-Zugang (verbietet Apps für unter 18-Jährige), Claude-Artifact (Freunde bekommen kein Mikrofon).
- 💡 Einlesen **ohne KI** auf dem Gerät. „Mit KI ergänzen“ (für „→ W“, „→ EV“ und fehlende Lernformen) geht über Kopieren und Einfügen.
- 💡 git nur lokal. Veröffentlichen erst nach Test und Ja des Nutzers.
- 👤 Statt Vercel: Code auf **GitHub**. 💡 Keine eigene Android-App (bringt keine neue Funktion, Freunde müssten eine APK von Hand installieren, iPhones gingen leer aus), sondern die Web-App über GitHub Pages; Android installiert sie über Chrome. Eine Play-Store-Fassung (TWA) ginge später ohne neuen Code.

### 10.12.2026: erste Fassung

- 👤 Fächer: Latein und Englisch.
- 👤 Fotos werden **direkt in der App** hochgeladen.
- 👤 Latein: Lernformen (Genitiv + Geschlecht, Stammformen, Adjektivendungen) werden mitgespeichert und **mit abgefragt**, also beim Lernen versteckt.
- 👤 **Gewusste Karten kommen in der Runde nicht wieder. „Nicht gewusst“ gibt keinen Fortschritt:** Der Balken bleibt stehen, die Karte kommt nach ein paar Karten wieder und bleibt in Fach 1 und heute fällig. Weiß man sie erst beim zweiten Mal, bleibt sie in Fach 1 (morgen fällig).
- 👤 Lernformen und Lösung stehen auf der Karte in **eigenen Zeilen** unter dem Wort.
- 👤 Wörter mit **„→ W“** und Eigennamen mit **„→ EV“** sollen nachgeschlagen werden, bei allen Verben, Nomen und Adjektiven die Lernformen ergänzt. Nachgeschlagenes hat die Notiz „(nachgeschlagen)“.
- 💡 Vor der Abfrage: Sprache, Lektionen, Richtung (Fremd→Deutsch, Deutsch→Fremd, gemischt) und Anzahl auswählen. Bevorzugt kommen Wörter, die oft falsch waren oder fällig sind.
- 💡 Bewertet wird fair: Artikel, Synonyme und eine von mehreren Bedeutungen zählen. Bei Fehlern gibt es eine kurze Erklärung mit Eselsbrücke. Ergebnisse zählen für den Karteikasten. (Die alte Regel „Formen müssen exakt stimmen“ gilt beim Sprechen nach Klang.)
- 💡 Jede Liste kommt in eine **Lektion** mit Namen, z. B. „Latein L12“.
- 💡 **Karteikasten mit 5 Fächern** (Leitner). Gewusst heißt ein Fach weiter, nicht gewusst zurück in Fach 1. Fach n ist alle 2^(n-1) Tage fällig (1, 2, 4, 8, 16).
- Stilfragen wurden übersprungen. Look von Claude: Königsblau, gezeichneter Karteikasten, linierte Karteikarten (Latein gelb, Englisch rosa), Schriften Atkinson Hyperlegible und Shantell Sans.
