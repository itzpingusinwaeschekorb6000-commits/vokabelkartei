# Vokabelkartei verification map

This folder is the maintained list of user-facing features and how to prove them. Read this index, then use the matching feature file as the recipe for `fahre.mjs lauf`.

| Feature | File | View |
|---|---|---|
| Card box overview and lesson editing | [kartei.md](kartei.md) | `#kartei` |
| Learning round with flip cards | [lernen.md](lernen.md) | `#lernen` |
| Adding vocabulary from photo, file or text | [hinzufuegen.md](hinzufuegen.md) | `#neu` |
| Live quiz through ChatGPT | [abfrage.md](abfrage.md) | `#abfrage` |
| Sharing a lesson and backups | [teilen-sichern.md](teilen-sichern.md) | `#kartei`, `#neu` |

## Baseline

- The example seed is on, unless a recipe says `--leer`.
- Desktop size is 1200×900. For phone layout, pass `--breite 390 --hoehe 844`.
- Every run starts from a fresh browser context. Nothing carries over between runs.

## Proof

- Take one screenshot after the action and read the stored state from `karten.json` or `lektionen.json`.
- Name the feature file and the entry point you used in a `notiz()`.
- If a precondition is missing from the seed, report the run as failed and add the reason to that feature's Gotchas. Don't weaken the journey.
