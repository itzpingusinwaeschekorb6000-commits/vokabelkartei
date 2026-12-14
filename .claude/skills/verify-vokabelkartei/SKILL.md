---
name: verify-vokabelkartei
description: Drive the real Vokabelkartei web app (the PWA in app/) in headless Chromium to prove a change works the way a user sees it. Use after changing anything in app/, before saying a feature works, or when asked to check the live GitHub Pages site.
---

# Verify Vokabelkartei

The app is a static PWA in `app/`, with no server code and no build step. A user touches four views in one page: `#kartei`, `#lernen`, `#abfrage` and `#neu`. Cards live in the browser's IndexedDB (`vokabelkartei`, stores `lektionen` and `karten`). The helper `fahre.mjs` starts its own file server, its own Chromium with a throwaway profile and a fresh browser context, so it never touches the user's browser or another run.

The UI text is German. Quote it exactly.

## Launch

You don't need a separate launch step, because `fahre.mjs` starts everything per run:

```
node .claude/skills/verify-vokabelkartei/fahre.mjs lauf <schritte.mjs> [--leer | --doppelt] [--breite 390 --hoehe 844] [--ziel '#neu'] [--url https://…/]
```

- It serves `app/` on a free port at 127.0.0.1. With `--url`, it drives that site instead, for example the live page `https://itzpingusinwaeschekorb6000-commits.github.io/vokabelkartei/`.
- Without `--leer`, it seeds the example lessons from `app/beispiel.json`: one Latin lesson ("Beispiel: Latein Lektion 1") and one English lesson ("Beispiel: Englisch Unit 1"), cards spread over boxes 1 to 5, with the cards of boxes 1 and 2 due today.
- `--doppelt` adds two extra copies of every example card, one of them in capitals, for checking how **Zwillinge** are counted and rated.
- The page is ready when `#status` is empty and `#lektionen` holds no "Kartei wird geladen". The helper waits for this before your steps run.

For a person to look at the app by hand, `npm start` serves it at `http://127.0.0.1:8765`. Don't drive that instance, because it uses the person's real browser data.

## Doctor

```
node .claude/skills/verify-vokabelkartei/fahre.mjs doctor
```

It checks for `chromium` on PATH, opens the app in a fresh instance and prints the title, the service-worker cache names from `app/sw.js`, the number of seeded lessons and every console error. Run it first, and again whenever a run looks wrong. It is healthy when it prints `doctor: gut` and exits with 0.

## Drive

A steps file is an ES module whose default export gets the page tools:

```js
export default async ({ js, bild, notiz, neuLaden, oeffne }) => {
  await js(async () => { await gehe('lernen'); $('#lern-form button[type=submit]').click(); await wait(60); });
  await bild('karte-vorn');
  notiz('erste Karte: ' + await js(() => wort()));
};
```

- `js(fn, ...args)` runs `fn` in the page and returns its JSON result.
- `beispiele/lernen.mjs` is a proven example. Copy it as the starting point for a new steps file.
- `bild(name)` saves a screenshot, `notiz(text)` writes to the log, `neuLaden()` reloads the page and `oeffne(pfad)` opens a path relative to the app.

Helpers available inside the page (from `test/harness.js`):

- `$` and `$$` query the DOM, `wait(ms)` pauses and `bis(fn)` polls until `fn` returns something truthy.
- `act('<data-act>')` clicks the visible button with that `data-act`. `type(el, text)` fills a field and fires `input`.
- `gehe('<view>')` switches the view, `ablegen([File])` drops files on the upload area and `los()` starts a learning round (direction "fd").
- `bew('gewusst' | 'nicht')` flips the current card and rates it. `wort()` returns the front word of the current card.
- `alle('karten' | 'lektionen')` reads IndexedDB directly, as a second view of the stored data. `K(id)` returns one card. `ds(n)` gives the date in n days as YYYY-MM-DD.

Prefer `data-act` names, ids (`#karte`, `#n-name`, `#einf-text`) and form field names (`dir`, `nur`, `anzahl`, `sprache`, `lek`) over text or positions. The feature map in `features/` has the recipe for each feature.

## Evidence

Each run writes to `${TMPDIR:-/tmp}/vk-verify/<timestamp>/` and prints that path at the end:

- the `*.png` screenshots from `bild()`
- `protokoll.txt` with the notes, console errors and the result
- `lektionen.json` and `karten.json`, the IndexedDB contents after the last step

A proof drives the real user path: the clicks, typing and files a person would use. Never prove a feature by calling app functions or by writing to IndexedDB yourself, except the seed. Capture the action and the state afterwards, and check side effects in `karten.json`, for example the new `fach` and `faellig` after a rating. The ChatGPT features end in a link to chatgpt.com. Stop at the copied prompt and the opened link, then paste a result line such as `1=r 2=f` as a user would.

A run fails when the steps throw or when the page logs a console error. The exit code is then 1, and the evidence is still written.

## Cleanup

`fahre.mjs` closes its browser context, stops the Chromium it started (by its own PID) and the server, and deletes its Chromium profile. It keeps the evidence folder. If a run is killed in the middle, remove only leftover `vk-verify-profil-*` folders in the temp dir, never `vk-verify/` itself. The test suite's own profiles are called `vk-test-*` and belong to `npm test`.

## Gotchas

- Run `npm test` for regressions. This skill is for proving one new behaviour from the user's side.
- `test/privat/` and the `echt` test need private photos that only exist on the owner's laptop. Never copy them into evidence that leaves the machine.
- The example cards' due dates depend on today's date. Compare with `ds(n)`, not with fixed dates.
- With `--url` against the live site, the service worker may serve the previous version for up to 3 seconds. Reload once if new code doesn't show up.
