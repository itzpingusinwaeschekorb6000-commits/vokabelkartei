# Learning round with flip cards

The user picks a language, lessons, a direction and which cards to use, then flips each card and rates it honestly. A card rated "Gewusst" moves up one box. A card rated "Nicht gewusst" comes back a few cards later and stays in box 1.

## Sub-features

- `lernen-auswahl`: the form with the fields `sprache`, `lek`, `dir` (`fd`, `df`, `mix`) and `nur` (`faellig`, `alle`).
- `lernen-runde`: flip, rate, and the progress bar.
- `lernen-undo`: "Letzte Bewertung zurücknehmen", or Backspace.
- `lernen-tasten`: Space or Enter flips, the right arrow means known, the left arrow means not known.
- `lernen-ende`: the result screen, plus "Falsche nochmal üben" (a practice round that doesn't change the box).

## How to get to it (user POV)

- The "Lernen" tab, then the start button.
- "Fällige lernen" on the Kartei view.
- "Lernen" in a lesson row.

## Driving it with fahre.mjs

A proven example run is in `beispiele/lernen.mjs`: `node .claude/skills/verify-vokabelkartei/fahre.mjs lauf .claude/skills/verify-vokabelkartei/beispiele/lernen.mjs`.

- **Start.** Run `los()`. It switches to `#lernen`, picks the direction `fd` and submits the form. `#karte` appears.
- **Rate known.** Remember `wort()` and the card id from `alle('karten')`, then run `bew('gewusst')`. In `karten.json` the card's `fach` is one higher and its `faellig` is in the future.
- **Rate not known.** Run `bew('nicht')`. The card has `fach: 1` and `faellig === ds(0)`, and it shows up again within the next 5 cards.
- **Undo.** After rating, run `act('undo')`. The same word is on the front again, and the stored card matches its state before the rating.
- **End.** Rate until `#karte` is gone. `.ergebnis h1` shows "Alles gewusst!" or "Runde geschafft".

## Gotchas

- A card rated "Nicht gewusst" and later "Gewusst" in the same round ends with `fach: 1` and `faellig: ds(1)`. It does not move up a box.
- Cards that are duplicates of each other appear once, and the rating is written to every copy.
- Flipping animates for 0.45 s. Wait at least 500 ms after `$('#karte').click()` before `bild()`, or the screenshot shows a half-turned card.
- With `nur=faellig` and nothing due, the start button is disabled and `#lern-tipp` is visible.
