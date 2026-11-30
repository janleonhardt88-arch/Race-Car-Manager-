# Race Car Manager: shared brief for feature work

You are adding features to an existing mobile web game. Read this fully first.

## Project
- Repo: the repository root (git branch `ccr-603551c1-u7sf7m`). Work directly in this checkout. Other packages are done one after another by other agents, never in parallel, so you own the tree while you work.
- Portrait mobile racing-team manager, plain HTML/CSS/JS, no bundler, no dependencies. Scripts are classic `<script>` tags sharing the global `RCM` namespace (see `index.html` for load order). A new JS file must be added to `index.html` AND to the `FILES` list in `sw.js` (bump the `rcm-vN` cache name by one).
- Files:
  - `js/data.js` static data (classes, tyres, specials, perks ...)
  - `js/track.js` procedural tracks; `js/sim.js` race simulation (pure, no DOM, also runs in node)
  - `js/game.js` state, economy, season flow, save/load (`RCM.Game`, state via `RCM.Game.state`)
  - `js/events.js` between-race story events
  - `js/sprites.js` art; `js/raceview.js` race screen (2D/3D camera, HUD, drive-yourself mode)
  - `js/ui.js` all menu screens (template strings, event delegation with `data-act` -> `ACTIONS`)
  - `js/i18n.js` translations; `js/audio.js` sound; `css/style.css`
  - `tools/` tests and build. `README.md` is German.
- Read the code you touch before changing it. Follow the existing style of each file (`sim.js`/`game.js` are ES5-style `var`/functions; `ui.js` uses ES6).

## Hard rules
1. **Languages:** every user-visible string goes through `T('English text', args...)` in ui.js / `t(...)` in raceview.js and game.js, and gets a German entry in the `DE` dictionary in `js/i18n.js` (key = exact English string, `{0}` placeholders). German must be natural, informal "du", no anglicisms where a normal German word exists. Race commentary lines live in `LINES` (sim.js) and `LINES_DE` (i18n.js).
2. **Old saves must keep loading.** New state fields need defaults in `load()` in game.js (see how `S.rd`, `S.trophies` are handled) and in `newGame()`.
3. **No `alert/confirm/prompt`** (they do nothing where the game is hosted). Use the in-page `ask(text, yesLabel, onYes, onNo)` / `modal(html, cls)` helpers in ui.js. No file downloads as the only way to do something. Wrap `localStorage` access in try/catch.
4. **Phone first:** 390 px wide portrait, touch targets at least ~44 px, no horizontal scrolling, text must not overflow buttons (German strings are longer).
5. **Do not break the simulation balance.** `sim.js` is tuned. If you change AI-affecting physics, re-run the balance test and report the numbers. Features for the driven car should be gated on `car.e.manual`.
6. Keep changes focused on your package. Do not refactor unrelated code, do not rename existing things, do not touch `art/` assets, do not add dependencies or network calls.
7. Do **not** push. Commit your work locally in one or a few commits with clear English messages, using the attribution lines your own session specifies. Never put an AI model name into code, comments or docs.

## How to test (required before you report)
- A static server must run on port 8765 for browser tests. Check with `curl -s -o /dev/null -w "%{http_code}" localhost:8765/index.html`; if not 200, start it from the repo root: `(python3 -m http.server 8765 >/dev/null 2>&1 &)`.
- Playwright + Chromium are preinstalled (`require('playwright')`, `chromium.launch()` with no options). Do not install anything.
- Existing tests, all must still pass with `NO ERRORS`:
  - `node tools/uitest.js <outdir>` basic menu + race flow
  - `node tools/featuretest.js <outdir>` specials, events, save backup
  - `node tools/drivetest.js <outdir>` drive-yourself mode
  - `node tools/simtest.js` headless balance + bot career (slow, about 2-3 minutes; run it in the background or with a long timeout; only required if you touched sim.js or game.js economy/season logic). It must end with a `LEGEND after N seasons` line.
- `tools/flow.js` has helpers (`newPhone`, `startRace`, `finishRace`). The intro video is skipped via sessionStorage in `newPhone`. `RCM.Game.debugJump(classIdx)` jumps to a class for testing; `RCM.RaceView.race()` returns the running race; `RCM.UI.show(name)` switches screens.
- Write a new test script `tools/<package>test.js` that exercises YOUR features end to end in the browser (German locale `de-DE`), takes screenshots into the given outdir, and prints `NO ERRORS` or the errors. Use `a scratch folder outside the repo` as outdir.
- **Look at your screenshots** (Read tool on the PNGs) and fix layout problems: clipped text, overlapping elements, unreadable contrast.
- Finally run `node tools/build.js` (builds `dist/`); it must succeed.

## Report back (this is all the reviewer sees)
1. What you built, per feature, and where the player finds it (screen/button).
2. Files changed, new state fields and their save migration.
3. Exact test commands run and their final output lines; paths of the screenshots worth looking at.
4. Anything you did not finish, simplified, or are unsure about. Be honest: an unfinished item reported clearly is fine, a hidden one is not.
