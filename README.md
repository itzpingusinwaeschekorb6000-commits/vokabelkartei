# Vokabelkartei

Karteikasten-App für **Latein- und Englisch-Vokabeln**. Vokabellisten werden als Foto hochgeladen, Claude liest sie ab, man prüft die Liste und speichert. Gelernt wird mit einem Karteikasten mit 5 Fächern oder in einer Live-Abfrage, in der Claude im Gespräch abfragt.

- **Live-App (privat):** https://claude.ai/artifact/8d7asHeLQw64R7fdNdukLU
- **Artifact-Slug:** `3dbacdc7-38c9-47d9-82c0-baf411ef5ff5`
- Dateien: `index.html`, `app.css`, `app.js`, `beispiel.json` (werden 1:1 veröffentlicht)

## Entscheidungen aus dem Chat (10.12.2026)

👤 = vom Nutzer entschieden, 💡 = von Claude vorgeschlagen und vom Nutzer bestätigt („Alles was du genannt hast war gut“)

- 👤 Fächer: Latein und Englisch.
- 👤 Fotos werden **direkt in der App** hochgeladen (nicht über den Claude-Chat).
- 👤 Latein: Lernformen (Genitiv + Geschlecht, Stammformen, Adjektivendungen) werden mitgespeichert und **mit abgefragt**, also beim Lernen versteckt.
- 👤 Es gibt eine **Live-Abfrage**, in der Claude im Gespräch abfragt. Sie soll „richtig gut“ sein.
- 💡 Live-Abfrage: Standard ist Tippen (übt Rechtschreibung), dazu ein Mikrofon-Knopf und „Vorlesen“ zum Einschalten.
- 💡 Vor der Abfrage: Sprache, Lektion(en), Richtung (Fremd→Deutsch, Deutsch→Fremd, gemischt) und Anzahl auswählen.
- 💡 Claude fragt bevorzugt Wörter ab, die oft falsch waren oder fällig sind. Bewertet wird fair: Artikel, Synonyme und eine von mehreren Bedeutungen zählen. Die Formen müssen exakt stimmen.
- 💡 Bei Fehlern gibt es eine kurze Erklärung mit Eselsbrücke. Ab und zu kommen andere Fragearten (Form bilden, Satz, Lückensatz). Man kann zwischendurch selbst fragen.
- 💡 Am Ende gibt es eine Zusammenfassung. Ergebnisse der Abfrage zählen für den Karteikasten.
- 💡 Jedes Foto bzw. jede Liste kommt in eine **Lektion** mit Namen, z. B. „Latein L12“ oder „Englisch Unit 3“.
- 💡 **Karteikasten mit 5 Fächern** (Leitner): Karte ansehen, umdrehen, selbst bewerten. Gewusst heißt ein Fach weiter, nicht gewusst heißt zurück in Fach 1.
- 👤 **Gewusste Karten kommen in der Runde nicht wieder. „Nicht gewusst“ gibt keinen Fortschritt:** Der Balken bleibt stehen, die Karte kommt nach ein paar Karten wieder und bleibt in Fach 1 und heute fällig. Weiß man sie erst beim zweiten Mal, bleibt sie in Fach 1 (morgen fällig).
- 👤 Lernformen und Lösung stehen auf der Karte in **eigenen Zeilen** unter dem Wort.
- 👤 Wörter mit **„→ W“** soll Claude nachschlagen, außerdem bei **allen Verben, Nomen und Adjektiven** die Lernformen ergänzen. Nachgeschlagene Bedeutungen haben die Notiz „(nachgeschlagen)“. Gilt genauso für Eigennamen mit „→ EV“.
- 👤 Die Live-Abfrage soll ein **direktes Gespräch** mit Claude werden, ohne Chat-Fenster (noch nicht gebaut, siehe nächste Schritte).
- 💡 Fach n ist alle 2^(n-1) Tage fällig (1, 2, 4, 8, 16).
- Stilfragen wurden übersprungen („Starte den Code zu schreiben“). Look von Claude: Königsblau, gezeichneter Karteikasten, linierte Karteikarten (Latein gelb, Englisch rosa), Schriften Atkinson Hyperlegible und Shantell Sans.

## Aufbau

Läuft als Claude-Artifact, damit Foto-Erkennung und Live-Abfrage ohne eigenen API-Schlüssel gehen. Benutzte Fähigkeiten (per `declare_capabilities` gesetzt):

| Fähigkeit | Wofür |
|---|---|
| `db` | Speichert Lektionen und Karten. Regeln: `lektionen` und `karten` nur für den Besitzer lesbar und schreibbar |
| `user` | gehört zu `db` |
| `sample` (`images: true`) | Foto-Erkennung (modelTier `complex`) und Live-Abfrage (modelTier `default`, Werkzeug `ergebnis`) |
| `dictation` | Mikrofon-Knopf in der Live-Abfrage |
| `tts` | „Vorlesen“ in der Live-Abfrage |
| `ui` (`claims: "all"`) | eigene Kopfzeile `<claude-header>` |

### Fotos

Claude nimmt pro Anfrage nur `limits().images.maxCount` Bilder an (am 10.12.2026 waren es nach Nutzerbeobachtung 4). Bei mehr Bildern kommt `image_rejected`. Deshalb liest `erkennen()` mehr Fotos nacheinander in Portionen dieser Größe. Gelesene Fotos bekommen das Schild „gelesen“ und werden bei einem erneuten Klick nicht noch einmal geschickt. Fehlermeldungen zeigen den Fehlercode.

### Datenmodell

- `lektionen/<id>`: `{ id, name, sprache: "la"|"en", erstellt }`
- `karten/<id>`: `{ id, lektion, sprache, pos, wort, formen, bedeutung, notiz, fach: 1–5, faellig: "JJJJ-MM-TT", richtig, falsch, zuletzt, erstellt }`

Die Beispiel-Lektionen haben die ids `bsp-la`, `bsp-en`, `bsp-la-01` …, `bsp-en-08` und lassen sich in der App über „Bearbeiten → Lektion löschen“ entfernen.

### Ansichten (Hash-Routing)

`#kartei` (Kasten und Lektionen, inklusive Bearbeiten), `#lernen` (Karten umdrehen), `#abfrage` (Live-Abfrage), `#neu` (Foto oder Eintippen, dann Prüftabelle).

## Neu veröffentlichen

Mit `publish_files` (slug oben, `base_version` vorher per `get_artifact` holen) die vier Dateien erneut senden. Die Fähigkeiten bleiben erhalten. Kommt eine neue Fähigkeit dazu: zuerst `declare_capabilities` (komplette Liste), dann den Code veröffentlichen.

## Lokal testen

`test/` enthält die Tests (wird nicht veröffentlicht): `fake.js` baut `window.claude` nach, `t.js` enthält die Prüfungen, `cdp.mjs` steuert Chromium. `run.sh` und `cdp.mjs` erwarten einen Arbeitsordner mit Unterordner `shots`: alle Dateien dorthin kopieren, Pfade am Anfang von `run.sh` und in `cdp.mjs` (`--user-data-dir`) prüfen, dort `python3 -m http.server 8765 --bind 127.0.0.1` starten, dann `./run.sh`.

## Doppelte Karten

Doppelt heißt: gleiche Lektion, gleiches Wort und gleiche Bedeutung (Längenzeichen und Großschreibung egal). Beim Lernen und Abfragen kommt jedes Wort nur einmal, die Bewertung gilt für alle Kopien. Beim Foto-Einlesen und Speichern werden Doppelte weggelassen. Vorhandene entfernt der Knopf „Doppelte entfernen“ in der Kartei; die zuletzt gelernte Karte bleibt. In „1.4 + 1.5“ waren am 10.12.2026 389 Karten, davon 135 verschiedene. Claude hat dort nichts gelöscht, das macht der Nutzer per Knopf.

## Stand und nächste Schritte (10.12.2026)

- **Offen: Live-Abfrage als Sprachgespräch.** Entwurf: nur die aktuelle Frage groß, Claude spricht sie (`tts`), großer Knopf „Antworten“ (`dictation`), automatisch absenden nach kurzer Pause, Leertaste am Computer, Punkte als Fortschritt. Grenzen: Aufnahme braucht pro Antwort ein Tippen, Vorlesen und Aufnehmen gehen nicht gleichzeitig, `dictation` fehlt auf iPhone/iPad (dort ein Textfeld). Latein nach Klang bewerten. **Noch zu fragen: Auf welchem Gerät wird abgefragt?**
- Offen: Die neue Foto-Anweisung („→ W“, Lernformen ergänzen) ist noch nicht mit echtem Claude getestet.

Weitere Ideen:


- Eigene Stil-Wünsche einarbeiten (Farben, Schrift, Layout)
- Statistik über mehrere Tage (Lernserie)
- Teilen mit Mitschülern (dafür müssten die `db`-Regeln geändert werden)
