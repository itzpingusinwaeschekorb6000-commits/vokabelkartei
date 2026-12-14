# Card box overview and lesson editing

The start view shows the card box with boxes 1 to 5, the number of cards due today, and the lessons grouped by language. From a lesson row the user learns, quizzes, shares, edits or removes duplicates.

## Sub-features

- `kartei-kasten`: the box drawing with cards and due cards per box.
- `kartei-filter`: the language chips "Alle", "Latein" and "Englisch".
- `kartei-heute`: the due count and the "Fällige lernen" button.
- `kartei-editor`: rename a lesson, edit or delete rows, reset progress, delete a lesson.
- `kartei-doppelt`: the "Doppelte entfernen" button for duplicate cards.
- `kartei-beispiel`: "Beispiel-Lektionen laden" when the box is empty.

## How to get to it (user POV)

- Open the app, or tap the "Kartei" tab.
- Tap "Bearbeiten" in a lesson row to open the editor.

## Driving it with fahre.mjs

- **Overview.** Run with the seed. `#heute .gross` shows the due count, and `#lektionen .lektion` has one row per seeded lesson.
- **Filter.** `$('[data-filter="en"]').click()`. Afterwards only the English group is in `#lektionen`, and the box sign reads "Englisch".
- **Edit.** In the first row, run `act('l-edit')`, then `type($('#e-name'), 'Umbenannt')` and change a word in `#editor .t-zeile input[data-f="wort"]`. Then run `act('e-speichern')`. The toast reads "Änderungen gespeichert", and `lektionen.json` and `karten.json` hold the new values.
- **Confirm-twice buttons.** "Fortschritt zurücksetzen" (`e-reset`), "Lektion löschen" (`e-loeschen`) and "Doppelte entfernen" (`l-doppelt`) only act on the second click within 4 seconds. Call `act()` twice.
- **Empty box.** Run with `--leer`. `#lektionen` shows "Noch keine Lektion". `act('beispiel')` loads the example lessons.

## Gotchas

- Duplicates only exist if you make them, for example by saving the same row twice through `#neu`. The example seed has none.
- The box drawing is `role="img"`. Read its counts from the `aria-label` on `.kasten`.
