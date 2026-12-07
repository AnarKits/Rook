# Rook — notes for Claude Code

Rook is a Windows overlay for Path of Exile 2: a pixel-art crow at the edge of the screen with one docked window (Gear checker, Crafting coach, Settings, a first-run Getting started guide). It is for **new players in trade league**: the goal is to remove the learning curve, and a clean overlay that does not overwhelm a newcomer matters second only to "knows what to do next".

The owner is Ryan. He has a strong sense of product and economics but little coding experience: explain choices in plain words, lead with the answer, keep replies short, and do the work rather than handing him steps.

Version 0.35.2 (7 Dec 2026). Built in claude.ai over many sessions, in Claude Code since 25 Nov 2026; `docs/` holds the history.

## How to run, test and build

- Run: `npm install` once, then `npm start` (or double-click `start.bat`). Needs Node.js LTS.
- Tests: `npm test` (Node's built-in runner; about 317 tests, all must pass). Write the failing test first, then the fix.
- Preview in a browser: `npm run preview` writes `preview.html` (the app with sample data, no Electron). `node scripts/make-demo-fixtures.js` first if session state changed shape.
- Setup file: `npm run installer` on Windows (electron-builder makes `dist/win-unpacked`, then NSIS's `makensis` packs `dist/Rook-Setup-<version>.exe`; needs NSIS installed). Unsigned, so Windows SmartScreen warns.
- Crafting data: `node scripts/import-pob-crafting.js <path to a PathOfBuilding-PoE2 checkout>` rebuilds `data/crafting.json`, and `node scripts/import-pob-gems.js <the same path>` rebuilds `data/gems.json` (skills and their tags). `node scripts/import-pob-book.js <the same path> [tree version]` rebuilds `data/book.json` (the passive tree's keystones, notables and ascendancy nodes by number). Re-run all three after each game patch once Path of Building has caught up, then check `data/signals.json` still matches (its test names what each rule must find).
- The code lives at github.com/AnarKits/rook (public; Ryan's account, set up 28 Nov 2026). `main` is what players get: `update.bat` (with `scripts/update.ps1`) downloads `main` as a zip and copies it over the folder, so **only push to `main` what is ready for Ryan to run**, with the version bumped. Ryan asked for this so he need not download and unzip each release. Ryan ran the updater on his PC on 28 Nov 2026 and it worked. The folder is public: never commit anything of Ryan's that is private.
- Experiments: a branch named `experiment-…` is never merged to `main` until Ryan says so. A `try-….bat` on `main` fetches such a branch into a sibling folder and starts it (`scripts/update.ps1 -Branch … -Target …`); the two copies share settings (`%APPDATA%\Rook`). Give an experiment's `package.json` a version of its own (`0.35.0-pob.1`, …) and bump it with each push, or the fetch says "already the newest". The HUD experiment (Rook only on screen when called, `settings.presence`) was merged in 0.35.0 on Ryan's say. Open now: `experiment-pob`, fetched by `try-pob.bat` into `rook-pob` (Path of Building's engine run as a child process, for real damage and survival changes; Ryan approved the trial on 6 Dec 2026 and accepts a bigger download but not heavy memory use).
- Logs on a real install: tray menu "Open the data folder" → `rook.log`, `state.json` (in `%APPDATA%\Rook`).

## Layout

- `src/main/main.js` — Electron main process: the transparent full-screen overlay window, tray, hotkeys, clipboard reading, log watching, trade-site requests, settings sanitising, zoom (size on screen), commands from the page (`rook:invoke`).
- `src/main/preload.js` — the sandboxed bridge.
- `src/core/` — plain CommonJS, no Electron, fully tested. `session.js` is the centre (all state the page sees comes from `getState()`). Others: item-parser, text (stat keys), upgrade-score, needs (what the character is short of counts extra), fit (utility, tech, synergy on a listing; uniques listed after), checklist, checkup (the full check-up), keep-sell (what to do with a copied item that is not an upgrade), survival (how much bigger a hit is survived after a change: sums only), signals (wording on passives, gems and items that makes one stat count as another: the Mana-stacking case), main-skill (which skill levels and damage fit the build's main skill), resists, craft-plan (Crafting coach plans), craft-cost (orb prices), crafting-engine (old recipes, kept for tests), guide, trade-query, rate-limiter, crow-brain (notices), game-version, pob-import, slots, vendor-search.
- `src/renderer/` — the page: `overlay.html`, `css/overlay.css`, `js/*.js` classic scripts on `window.RookUI` (no build step). Elements are made with `h()` from `dom.js` (text nodes only, never innerHTML). Strict CSP.
- `src/renderer/js/demo*.js` — the browser preview's fake app.
- `data/` — JSON the app reads (presets, weights, checklist targets, orb prices, crafting data, crow lines…). Many players' tweaks live here.
- `test/` — `companion.test.js` (session and core), `shell.test.js` (main process against `fake-electron.js`), others.
- `installer/` — electron-builder config and the NSIS script.
- `docs/` — the project notes (see below).

## The design (read `docs/design.md` before building anything)

Ryan accepted a design goal, seven principles and an engine plan on 29 Nov 2026: **whenever the player looks, Rook names the single thing most worth fixing on the character they actually have, one way to get it without trading, and one reason they can check on their own screen.** Rook is a diagnostician, not a calculator: gates before scores, needs before weights, a size only when it is a sum. `docs/design.md` holds the engine's parts and the order of work; `docs/research/engine-design-research-2026-11-29.md` holds the evidence, including which sources Rook may ship (Path of Building's MIT data only) and which he may only read by hand and link (poe2db, the wiki, guide sites).

## Ryan's standing rules (do not break these)

- **Never** read the game's memory, or change game or Path of Building files. Rook reads: the game's `Client.txt` log, what the player copies (Ctrl+C / Ctrl+Alt+C), the build file Path of Building saves, and nothing else. (Reading the screen on a key press is within GGG's rules, but Ryan shelved it on 28 Nov 2026: keep cost and size down until it is plainly necessary. Do not build it unasked.)
- **Keys and clicks: one exception** (approved 28 Nov 2026; built in 0.27.0, `src/main/copy-key.js`; Ryan confirmed on 28 Nov 2026 that it and the typed start work over the live game). One Rook key may send the game's own copy key and then read the clipboard once: one press, one action, as GGG's macro rules allow and other overlays do. Nothing else is ever sent to the game.
- **Nothing on a timer** touches the game, the clipboard, the screen or the trade site. No live search, no background refresh. Clipboard watching ("By himself") was removed in 0.28.0; do not bring it back.
- GGG's rules as read on 28 Nov 2026 (pathofexile.com/developer/docs): separate programs are permitted, not encouraged; screen and clipboard may be read once per manual key press if the player knows what is done with it; a macro must be pressed by hand, do one fixed thing, and one action in the game. The trade search is not a documented address, so using it is outside the written terms (tolerated for every overlay, not permitted): never push it further. New applications for official access (which could read a character directly) are closed; apply if they reopen.
- The clipboard is written only when the player presses a Copy button (one opt-in exception: "Notice the same item copied twice").
- Stay within each resource's terms of service and stated wishes ("we are building off their hard work"). Rook's behaviour need not be original (Ryan, 28 Nov 2026): take good ideas from other overlays freely. What must differ is the concept: the others say what an item is worth, Rook says what to fix next and how; a borrowed idea gets that twist. The trade site stays as it was originally, and Rook stays under its request limits (`src/core/rate-limiter.js`).
- Sites contacted: pathofexile.com; github.com only by `update.bat`, when the player double-clicks it (never by Rook himself); pobb.in for a handed-over link only once a contact is set (`data/support.json`, empty for now — Ryan's email is private, never put it there without his say). Nothing is fetched from poe.ninja by a player's copy of Rook. Prices (approved 28 Nov 2026, not built yet) may come only from **Rook's own published price file**, made once a day on Rook's side from poe.ninja's economy data, as poe.ninja asks of tools; until that exists, orb prices ship in `data/orb-prices.json` and the player can edit them. A contact address for Rook (a mailbox of its own, never Ryan's private one) is to be set up by Ryan: it goes in `data/support.json` and switches on pobb.in.
- Craft of Exile's data is not used (no permission; Ryan chose not to ask). Path of Building's data (MIT) is shipped as `data/crafting.json` and credited. PoE2 Modifier weights are not public, so Rook shows what can roll and tiers, never odds.
- Licence: GPL-3.0 (Ryan's choice, 29 Nov 2026, because it keeps Rook and anything built from him free; `LICENSE`). Anything added to the repository must be compatible with it (MIT and OFL material is; credit it in the README).
- No paywall; donations voluntary. No loot-filter writing. No flask or charm tiles (a flask may be a checklist line).
- Keep costs at nothing until spending is plainly necessary: no paid services, certificates or hosting without Ryan's say.
- **Check it is Path of Exile 2 before suggesting it.** Many mechanics exist only in the first game (the stash API is one: PoE1 only). Before proposing or building on a game mechanic, confirm it against a current PoE2 source and say which; where Ryan's experience of the live game and a source disagree, say so and let him settle it.
- **For the new and overwhelmed player** (rules set 28 Nov 2026, Ryan: "go with your best judgement for what players want"):
  - One thing at a time: in Simple every screen has one next action and one main button; the rest is folded. Simple is the product; Standard and Full are extras.
  - A word budget: Rook says one sentence; a screen's first view fits without scrolling; a game term is explained the first time it appears.
  - Useful in one minute: his first real answer comes before any setup (no Path of Building, no sign-in).
  - A no-trade answer first (vendor, drop, craft), a trade answer second.
  - Say why, once: each recommendation carries one line of reason.
  - Scope test: build it only if it helps damage, Life, Resistances, movement speed or spending currency, or one of the new-player moments in `docs/audit-2026-11-27.md`. Music did not pass and was removed in 0.27.0. Stat weights stay; the owner wants them done properly.
  - No new switch without a reason a new player would give.
  - Proof before "done": finished means run on Windows over the live game by Ryan.
- Keep it modular: presets and looks are data files; advanced switches go under Settings, Advanced. Notices are quest-style marks, never spammy. Green means better, red worse (blue/orange option for colour-blind players).
- Rook does not correct a number on a guess; a count he cannot be sure of is hedged ("at least") or not shown. A missed count is acceptable; a false one is not. When he cannot give a number he still says what to do, and says it is a judgement.

## Lessons from Ryan's own PC (see docs/field-notes.md)

- Do not hide and re-show the overlay or change its focusability while the game runs (it stops being clickable). Text is typed in a separate small window (`prompt.html`).
- Since Electron 44, `clipboard.readText()` returns a Promise: await it. Test fakes must behave like the real Electron version (async where it is async).
- Check Electron's breaking-changes notes for the installed major version before trusting an API from memory.
- Try features against a low-level character with half its slots empty, not only the level 39 sample build.

## Working style that has worked

- Test first, verify before claiming anything works, and say plainly what has not been tried on Windows or the live game. **Ryan said on 29 Nov 2026 that every version up to 0.30.1 has been run on his PC** (he runs `update.bat` for each one), and asked that the notes stop saying otherwise: so in notes and replies, a version he has updated to counts as run on Windows over the live game. Say "not yet run on his PC" only of a version he has not been told about or has not confirmed, and do not repeat it in every reply. A particular feature he has not mentioned trying may still be worth asking about, once.
- After a sizeable change, Ryan likes an independent review ("Review then continue").
- Bump `package.json` version, add a "What changed in" section at the top of README's changelog, and update `docs/app-notes.md`.

## What's next

1. Follow `docs/design.md`, Order of work. Built so far: gates and the survival calculator (0.31.0); scaling signals and Rook's book of passives (0.32.0); the one next thing on Rook's card and "Price it" as a link the site runs (0.33.0); the Quiet stage with a once-only offer, and the Life flask in the check-up (0.34.0); the called-up overlay merged and the flask line trimmed (0.35.0). Ryan found Rook "underwhelming" in an Act 1 run (6 Dec 2026): he wants Rook heavier-duty (a real damage calculator, a way to read gear), no spoilers of what is ahead, and less bloat; ideas he approved pursuing: the engine's one-sentence damage and survival change on a copied item, "best of what you own", reading the game's own build file, a beginner's "what do I do with these orbs". The campaign's permanent rewards are already in `data/leveling.json` with their notice; Path of Building's `QuestRewards.lua` is a cross-check for the 1.0 refresh. **Next: the 1.0 data refresh** once patch notes are out (not out on 7 Dec; fan sites reported a 7 Dec target), then regenerate the book and re-check the signal rules after Path of Building's first 1.0 release. Not built, and why: the daily price file (poe.ninja's terms for tools need reading by hand in a browser first; they blocked automated reading). **The Path of Building engine experiment** (branch `experiment-pob`) must be proven on Ryan's PC before anything of it reaches `main`. **Also waiting on Ryan:** one question in the typed start about unusual scaling (yes or no); whether "Might sell" fires too often; a contact mailbox; two-factor on GitHub. Older, still open: the reworked windows from the design critique (one window width, four fixed tabs, the shorter Gear checker page, two-line listings, Rook's card and where he speaks, sizes up to 200%); whether the Build line names his real main skill and weapons with the wrong skill levels are gone; the new look and the new places over the live game (Settings, Window style; His window), size settings, the Crafting coach on real items, the twenty-minute checklist, and whether "needs before wants" ranks listings the way he would shop, and whether Utility, Tech and Synergy are named where he would name them. Fix what fails; tune `data/needs.json` and `data/fit.json`.
2. New-player ideas he may pick: keep/sell/salvage verdict on copied items; plain-language explanations of terms on hover; first-trade walkthrough; town recap; keyboard use; endgame primer after 1.0.
3. Path of Exile 2 1.0 launches 11 December 2026: the "1.0 data refresh" once patch notes are out (acts 5 and 6, interludes removed, penalty steps, base types, vendor words, orb prices, re-import crafting data). See "Recheck at 1.0" in `docs/app-notes.md`.
