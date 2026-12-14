# Sharing a lesson and backups

A lesson can be shared as a link (`#teilen=<code>`), with the words only and no learning progress. A backup is a JSON file of all lessons and cards. Both can be loaded into another device.

## Sub-features

- `teilen-link`: "Teilen" in a lesson row copies the link, or opens the share sheet on touch devices.
- `teilen-oeffnen`: opening a share link creates a draft in `#neu` and recognizes the user's own lesson with the same name.
- `teilen-einfuegen`: "Geteilte Lektion einfügen" accepts a pasted link or a whole message.
- `sicherung-speichern`: "Sicherung speichern" downloads `vokabelkartei-<date>.json`.
- `sicherung-laden`: "Sicherung laden" through a file input, or by pasting the JSON.

## How to get to it (user POV)

- The "Teilen" button in a lesson row on the Kartei view.
- The "Sichern und tauschen" panel at the bottom of the Kartei view.

## Driving it with fahre.mjs

- **Share.** Set `navigator.share = undefined` and record copies with a `copy` listener. Then run `act('l-teilen')`. The copied text matches `/#teilen=[\w-]+$/`.
- **Open the link.** `oeffne('?x' + link.slice(link.indexOf('#')))` opens it. `#neu .t-zeile` rows appear, and `#n-lek` preselects the existing lesson instead of `neu`.
- **Load a backup.** Run `act('einfuegen')`, paste the backup JSON into `#einf-text` and submit `#einf-form`. The toast reads "… aus der Sicherung geladen" or "Aus der Sicherung war schon alles da."

## Gotchas

- Lessons that are too big for a link (over 8000 characters) download as a file instead.
- Downloads don't land anywhere in headless Chromium. Check the backup's content by pasting it instead.
