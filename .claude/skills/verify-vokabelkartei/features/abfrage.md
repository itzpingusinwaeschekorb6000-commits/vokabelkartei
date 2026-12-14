# Live quiz through ChatGPT

The app builds a prompt for ChatGPT's voice mode. The user copies it, has the spoken quiz in ChatGPT, and pastes back the result line (`1=r 2=f …`). The app then moves the cards in the box. The app itself never calls an AI.

## Sub-features

- `abfrage-auswahl`: the form with the fields `sprache`, `lek`, `dir` and `anzahl` (10, 15, 20 or 30).
- `abfrage-kopieren`: "Kopieren und ChatGPT öffnen" copies the prompt and opens chatgpt.com.
- `abfrage-ergebnis`: "Ergebnis einfügen" reads the result line.
- `abfrage-selbst`: "Selbst abhaken" lets the user mark right and wrong by hand.
- `abfrage-uebernehmen`: "in den Kasten übernehmen" writes the box changes.

## How to get to it (user POV)

- The "Live-Abfrage" tab.
- "Live-Abfrage" on the Kartei view.
- "Abfragen" in a lesson row.

## Driving it with fahre.mjs

- **Prepare.** Before clicking, stub the external parts in the page: `window.open = () => null`. Catch `a[target=_blank]` clicks with `preventDefault()` and record the `href`. Record copied text with a `copy` listener that reads `document.activeElement.value`.
- **Start.** Run `gehe('abfrage')`, then click `input[name=anzahl][value="10"]` and `input[name=dir][value=fd]`, then submit `#abfrage-form`. The heading reads "Gespräch mit 10 Wörtern".
- **Copy.** Run `act('g-kopieren')`. The copied text starts with "Du bist mein Vokabeltrainer", and the recorded link is `https://chatgpt.com/`.
- **Result.** Run `act('g-ergebnis')`, `type($('#einf-text'), '1=r 2=f')` and `$('#einf-form').requestSubmit()`. The check list shows word 1 as right and word 2 as wrong.
- **Apply.** Run `act('g-uebernehmen')`. In `karten.json`, word 1 has moved up a box and word 2 has `fach: 1`.

## Gotchas

- Never open the real chatgpt.com in a verification run.
- A result number is the word's position in the prompt list, not in the check list on screen. Both use the same order.
