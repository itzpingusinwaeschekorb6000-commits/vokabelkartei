# Adding vocabulary from photo, file or text

The user adds a photo, a PDF, a Word file, a text file or a pasted list. The app reads it on the device, shows the rows in an editable table, and saves them into a new or an existing lesson.

## Sub-features

- `neu-datei`: choose or drop files (photo, `.pdf`, `.docx`, `.txt`/`.csv`/`.tsv`/`.md`), then "Vokabeln erkennen".
- `neu-liste`: "Liste einfügen" opens the paste dialog. It accepts tab, `=` or dash-separated lines, or ChatGPT JSON.
- `neu-eintippen`: "Eintippen" adds an empty row.
- `neu-ki`: "Mit KI ergänzen". It copies a prompt, and the reply is pasted back in.
- `neu-speichern`: saving into a new lesson (a name is needed) or an existing one. Duplicates are left out.
- `neu-abbrechen`: "Abbrechen" while the text recognition is reading.

## How to get to it (user POV)

- The "Hinzufügen" tab.
- "Neue Lektion" or "Vokabeln hinzufügen" on the Kartei view.

## Driving it with fahre.mjs

- **Text file.** Run `gehe('neu')`, then `ablegen([new File(['amicus, -i m.\tder Freund\nsed\taber\n'], 'l.txt', { type: 'text/plain' })])`. Wait with `bis(() => $('.foto'))`, run `act('erkennen')`, then `bis(() => $('#neu .t-zeile'))`. Expect two rows: `amicus|-i m.|der Freund|` and `sed||aber|`.
- **Save.** Run `type($('#n-name'), 'Testlektion')`, then `act('n-speichern')`. The view switches to `#kartei`, the toast names the lesson, and `lektionen.json` and `karten.json` contain it with `fach: 1`.
- **Paste a list.** Run `act('liste-einfuegen')`, `type($('#einf-text'), 'domus = das Haus')` and `$('#einf-form').requestSubmit()`. A row appears.
- **Photo.** Drop a PNG or JPEG. Text recognition loads Tesseract from `app/vendor/` the first time, which takes several seconds. Wait up to 60 s for `#neu .t-zeile`. `#lese-status` shows the progress.

## Gotchas

- Photo recognition needs a real vocabulary photo. The repo has no public test photo, and `test/privat/` is private.
- While it is reading, the save button is disabled.
- If no lesson name is given, the save fails with "Gib der Lektion noch einen Namen" and `#n-name` gets focus.
