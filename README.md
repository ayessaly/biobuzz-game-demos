# BIOBUZZ game demos

Unofficial, watch-only 3D study tool for the FTC 2026-27 game. Nobody drives: every demo plays the same way each time.

    npm install
    npm run dev       # local server
    npm test
    npm run tapes     # play the matches and penalty demos again and save them (after changing src/match, skills.json or the physics)
    npm run autosim   # run the real Java programs in autosim/opmodes, 200 times each (needs a JDK; about 2 minutes)
    npm run build     # dist/ is the site; dist/BIOBUZZ-all-demos.html is the same page as one file that opens with a double click

- `rules/rules.json`: every number from the Competition Manual, with page and version. A Team Update changes only this file.
- `src/rules`, `src/scoring`: points from events and from where things lie. No 3D.
- `src/scenarios`: tour, ways to score, recordings of real code. A `Scenario` (`src/state.ts`) is a pure function `stateAt(t)`.
- `src/match`: the game engine for four robots, the two matches, the penalty cases, and the files the page plays (`tape.ts`).
- `src/physics`: balls, HIVES, TIPS. `src/collision`: flat box checks.
- `src/scene`, `src/robots`, `src/cameras`, `src/ui`: picture, page and languages.
- `src/config`: team numbers, robots, how well the match robots play. Our assumptions are here, each marked as one.
- `autosim`: stand-in for the FTC SDK, robot simulation, programs. Results in `autosim/REPORT.md`.
- Add `?debug` to stop the loop and drive `window.viewer` by hand (used for screenshots).

## Publishing
GitHub Pages serves the branch `gh-pages`, which holds only the contents of `dist/` after `npm run build`. All paths are relative, so any repository name works.

## Without internet
On the first visit the browser saves the whole site (`scripts/sw.js`, file list written by `scripts/offline.mjs`). After that it opens from the saved copy. Every changed build gets a new version: the browser fetches it in the background when online, and the page offers "Update now" or switches at the next demo change.

## Credits
Unofficial, non-commercial study tool. Not made or endorsed by FIRST, goBILDA or REV Robotics. Field and game elements: FIRST. StarterBot: goBILDA. Control Hub, battery and switch: REV Robotics. The models are simplified copies and are not ours to license: see `LICENCES.md`. The Java programs in `autosim/opmodes` are drafts, tested only in the simulator.

## Robot page button
One press opens the Control Hub's own page (`http://192.168.43.1:8080/`) in a new tab and leaves the Wi-Fi help open in this one. Read in FTC SDK 12.0 (RobotServer, OnBotJava): the hub sends no CORS headers, so a browser lets another page open it but not read from it. We do not send code from this page: it could not see whether the upload worked. Not tried on a real hub.
