# Rook — notes for Claude Code

Rook is a Windows overlay for Path of Exile 2: a pixel-art crow at the edge of the screen with one docked window (Gear checker, Crafting coach, Settings, a first-run Getting started guide). It is for **new players in trade league**: the goal is to remove the learning curve, and a clean overlay that does not overwhelm a newcomer matters second only to "knows what to do next".

The owner is Ryan. He has a strong sense of product and economics but little coding experience: explain choices in plain words, lead with the answer, keep replies short, and do the work rather than handing him steps.

Version 0.45.0 (11 Dec 2026). Built in claude.ai over many sessions, in Claude Code since 25 Nov 2026; `docs/` holds the history.

## How to run, test and build

- Run: `npm install` once, then `npm start` (or double-click `start.bat`). Needs Node.js LTS.
- Tests: `npm test` (Node's built-in runner; about 375 tests, all must pass). Write the failing test first, then the fix.
- Preview in a browser: `npm run preview` writes `preview.html` (the app with sample data, no Electron). `node scripts/make-demo-fixtures.js` first if session state changed shape.
- Setup file: `npm run installer` on Windows (electron-builder makes `dist/win-unpacked`, then NSIS's `makensis` packs `dist/Rook-Setup-<version>.exe`; needs NSIS installed). Unsigned, so Windows SmartScreen warns (signing costs money: Ryan's say).
- Releases: GitHub builds the setup file and publishes it as a release of the version in `package.json` (`.github/workflows/release.yml`) when **Ryan presses "Run workflow"** (github.com/AnarKits/Rook, Actions, Release) or a tag `vX.Y.Z` is pushed. Claude Code's cloud sessions cannot push tags (refused, 9 Dec 2026), so after pushing a version to `main`, ask Ryan to press it. Installed copies of Rook are offered the latest release, so **tag only what is ready for Ryan and players to run**, after `main` is pushed.
- Crafting data: `node scripts/import-pob-crafting.js <path to a PathOfBuilding-PoE2 checkout>` rebuilds `data/crafting.json`, and `node scripts/import-pob-gems.js <the same path>` rebuilds `data/gems.json` (skills and their tags). `node scripts/import-pob-book.js <the same path> [tree version]` rebuilds `data/book.json` (the passive tree's keystones, notables and ascendancy nodes by number). Re-run all three after each game patch once Path of Building has caught up, then check `data/signals.json` still matches (its test names what each rule must find).
- The code lives at github.com/AnarKits/rook (public; Ryan's account, set up 28 Nov 2026). `main` is what players get: `update.bat` (with `scripts/update.ps1`) downloads `main` as a zip and copies it over the folder, so **only push to `main` what is ready for Ryan to run**, with the version bumped. Ryan asked for this so he need not download and unzip each release. Ryan ran the updater on his PC on 28 Nov 2026 and it worked. The folder is public: never commit anything of Ryan's that is private.
- Experiments: a branch named `experiment-…` is never merged to `main` until Ryan says so. A `try-….bat` on `main` fetches such a branch into a sibling folder and starts it (`scripts/update.ps1 -Branch … -Target …`); the two copies share settings (`%APPDATA%\Rook`). Give an experiment's `package.json` a version of its own (`0.35.0-pob.1`, …) and bump it with each push, or the fetch says "already the newest". The HUD experiment (Rook only on screen when called, `settings.presence`) was merged in 0.35.0 on Ryan's say. Open now: `experiment-pob`, fetched by `try-pob.bat` into `rook-pob` (Path of Building's engine run as a child process, for real damage and survival changes; Ryan approved the trial on 6 Dec 2026 and accepts a bigger download but not heavy memory use).
- Logs on a real install: tray menu "Open the data folder" → `rook.log`, `state.json` (in `%APPDATA%\Rook`).

## Layout

- `src/main/main.js` — Electron main process: the transparent full-screen overlay window, tray, hotkeys, clipboard reading, log watching, trade-site requests, settings sanitising, zoom (size on screen), commands from the page (`rook:invoke`).
- `src/main/preload.js` — the sandboxed bridge.
- `src/core/` — plain CommonJS, no Electron, fully tested. `session.js` is the centre (all state the page sees comes from `getState()`). Others: item-parser, text (stat keys), upgrade-score, needs (what the character is short of counts extra), fit (utility, tech, synergy on a listing; uniques listed after), checklist, checkup (the full check-up), keep-sell (what to do with a copied item that is not an upgrade), survival (how much bigger a hit is survived after a change: sums only), signals (wording on passives, gems and items that makes one stat count as another: the Mana-stacking case), main-skill (which skill levels and damage fit the build's main skill), resists, craft-plan (Crafting coach plans), craft-wanted (the surest way to the Modifiers the player picks: counts, never odds), craft-cost (orb prices), orb-help (what a copied orb does and whether a new player should use it: wording in `data/orbs.json`), price-feed (poe.ninja's figures made into Rook's price file, league by league; laid over the shipped orb prices, and the worth of anything that stacks), crafting-engine (old recipes, kept for tests), guide, trade-query, rate-limiter, crow-brain (notices), game-version, pob-import, build-plan (the game's own `.build` files, read as the build followed), slots, vendor-search.
- `src/renderer/` — the page: `overlay.html`, `css/overlay.css`, `js/*.js` classic scripts on `window.RookUI` (no build step). Elements are made with `h()` from `dom.js` (text nodes only, never innerHTML). Strict CSP. How-to text goes behind a "?" (`UI.help`, or the hint of `UI.fieldRow`, `UI.toggle`, `UI.heading`), not in a sentence under the control (Ryan, 9 Dec 2026); verdicts, reasons and warnings stay in view.
- `src/renderer/js/demo*.js` — the browser preview's fake app.
- `data/` — JSON the app reads (presets, weights, checklist targets, orb prices, crafting data, crow lines…). Many players' tweaks live here.
- `test/` — `companion.test.js` (session and core), `shell.test.js` (main process against `fake-electron.js`), others.
- `installer/` — electron-builder config and the NSIS script.
- `docs/` — the project notes (see below).

## The design (read `docs/design.md` before building anything)

Ryan accepted a design goal, seven principles and an engine plan on 29 Nov 2026: **whenever the player looks, Rook names the single thing most worth fixing on the character they actually have, one way to get it without trading, and one reason they can check on their own screen.** Rook is a diagnostician, not a calculator: gates before scores, needs before weights, a size only when it is a sum. `docs/design.md` holds the engine's parts and the order of work; `docs/research/engine-design-research-2026-11-29.md` holds the evidence, including which sources Rook may ship (Path of Building's MIT data only) and which he may only read by hand and link (poe2db, the wiki, guide sites).

## Ryan's rules, in three tiers

Reorganised on 9 Dec 2026 at Ryan's request ("make sure you didn't lock in any preferences as law, I'm open to pushback"). The tier says how firmly a rule holds. When a new instruction arrives, put it in the tier it belongs to; most things Ryan says about a screen are tier 3.

### 1. Hard limits (never broken; changed only by Ryan, in words)

- **Never** read the game's memory, or change game or Path of Building files. Rook reads: the game's `Client.txt` log, what the player copies (Ctrl+C / Ctrl+Alt+C), the build file Path of Building saves, a build file of the game's own Build Planner (`.build`, in Documents\My Games\Path of Exile 2\BuildPlanner: only the one the player picks, read once, never written; approved 6 Dec 2026), and nothing else. A `.build` file is a plan, not the character: no number is taken from it, and its passives and skills are worded as "the build you follow".
- **One key, one action.** One Rook key may send the game's own copy key and then read the clipboard once (approved 28 Nov 2026; `src/main/copy-key.js`), as GGG's macro rules allow and other overlays do. Nothing else is ever sent to the game. Since 0.39.0 that key is Ctrl+C by default: in the game Rook answers it with the game's Ctrl+Alt+C; with any other program in front he hands the press back as a plain Ctrl+C, once.
- **Nothing on a timer touches the game, the clipboard, the screen or the trade site.** No live search, no clipboard watching (removed in 0.28.0; do not bring it back). This limit is about those four things only: reading Rook's own published files (a newer version, the price file) once when he starts is not covered by it.
- **GGG's rules** as read on 28 Nov 2026 (pathofexile.com/developer/docs): separate programs are permitted, not encouraged; screen and clipboard may be read once per manual key press if the player knows what is done with it; a macro must be pressed by hand, do one fixed thing, and one action in the game. The trade search is not a documented address, so using it is outside the written terms (tolerated for every overlay, not permitted): never push it further, and stay under its request limits (`src/core/rate-limiter.js`). New applications for official access are closed; apply if they reopen.
- **Each source's terms and stated wishes** ("we are building off their hard work"). Path of Building's data (MIT) is shipped and credited. Craft of Exile's data is not used without permission. poe.ninja's terms (poe.ninja/docs/api, pasted by Ryan on 9 Dec 2026; in full in `docs/research/site-rules-2026-12-09.md`): only its economy endpoints are for others' use; a desktop app must not call from players' PCs but go through its own middleman, name itself with a contact, keep volume reasonable (PoE2 data moves about hourly) and not replicate the site. So: **never from a player's copy**; Rook's job on GitHub reads it hourly and republishes one file.
- **Private stays private.** The repository is public: never commit anything of Ryan's that is private, and never put his email anywhere (a contact address for Rook must be a mailbox of its own).
- **No false numbers.** Rook does not correct a number on a guess; a count he cannot be sure of is hedged ("at least") or not shown. A missed count is acceptable; a false one is not. An **estimate is allowed when it says it is one** and says what it rests on (loosened 9 Dec 2026: "never odds" was hardening this further than Ryan meant). When he cannot give a number he still says what to do, and says it is a judgement.
- **The clipboard is written only when the player presses a Copy button** (one opt-in exception: "Notice the same item copied twice").
- **Licence: GPL-3.0** (Ryan's choice, 29 Nov 2026). Anything added must be compatible with it (MIT and OFL material is; credit it in the README). No paywall; donations voluntary.
- **No spending without Ryan's say**: no paid services, certificates or hosting.
- **Check it is Path of Exile 2 before suggesting it.** Many mechanics exist only in the first game. Confirm against a current PoE2 source and say which; where Ryan's experience of the live game and a source disagree, say so and let him settle it.
- **`main` and releases are what players get**: only what is ready for Ryan to run, with the version bumped. An `experiment-…` branch is never merged until Ryan says so.

Sites contacted, and by whom:
- pathofexile.com (the trade site and sign-in), on the player's press.
- github.com: `update.bat` when the player double-clicks it; Rook himself for his own releases, one look when he starts and on "Check for a newer Rook", sending his version and nothing else, switchable off; the setup file is fetched and run only on the player's press, after its checksum matches (`src/main/updater.js`).
- raw.githubusercontent.com: Rook's own price file, once when he starts (`src/core/price-feed.js`). Nothing about the player is sent.
- poe.ninja (economy endpoints only): **only by Rook's job on GitHub** (`.github/workflows/prices.yml`, hourly), never by a player's copy.
- pobb.in for a handed-over link, only once a contact is set (`data/support.json`, empty for now).

### 2. Product principles (hold unless there is a reason; say the reason when bending one)

- **The concept:** the other overlays say what an item is worth; Rook says what to fix next and how. Good ideas may be borrowed freely (Ryan, 28 Nov 2026); a borrowed idea gets that twist.
- **For the new and overwhelmed player** (28 Nov 2026):
  - One thing at a time: in Simple every screen has one next action and one main button; the rest is folded. Simple is the product.
  - A word budget: Rook says one sentence; a screen's first view fits without scrolling; a game term is explained the first time it appears.
  - Useful in one minute: his first real answer comes before any setup.
  - A no-trade answer first (vendor, drop, craft), a trade answer second.
  - Say why, once: each recommendation carries one line of reason.
  - Scope test: build it only if it helps damage, Life, Resistances, movement speed or spending currency, or one of the new-player moments in `docs/audit-2026-11-27.md`.
  - **No new switch without a reason a new player would give.** This one has slipped (the audit of 9 Dec 2026 found the clutter it is meant to prevent): when Ryan asks for a control, build it, and say in the same reply if it adds a switch a newcomer would not miss, and what could be removed to make room.
- **Proof before "done":** finished means run on Windows over the live game by Ryan. Each version's reply ends with a short "try these" list (five lines at most) of what could not be proven here. A version Ryan has updated to counts as run (his word, 29 Nov 2026), but a feature on a try-list stays unproven until he says he tried it. Do not stack several versions of unproven work in a day when it can be helped.
- How-to text goes behind a "?"; verdicts, reasons and warnings stay in view (9 Dec 2026).
- Notices are quest-style marks, never spammy. Green means better, red worse (blue/orange option for colour-blind players).
- Keep it modular: presets and looks are data files; advanced switches go under Settings, Advanced.
- Prices are in Exalted Orbs, from Rook's published file (poe.ninja's figures) where it has them, **always the chosen league's own list and never another league's** (Ryan, 9 Dec 2026), and the player's own figure always wins. A thinly traded price is said to be rough.

### 3. Current preferences (Ryan's taste as of the date given; his to change in a sentence, and fair to question)

- The checklist's lines are goals, not requirements; never worded as failures (9 Dec 2026).
- "Your gear" on the Gear checker stays open (9 Dec 2026).
- The window may be dragged anywhere and resized by its corners, has a transparency slider, and takes its colour from a colour wheel (9 Dec 2026). Docked at an edge is only where it starts.
- How much Rook shows: three choices now (Simple, Standard, Full; Quiet was removed in 0.42.0). **Direction agreed 9 Dec 2026: two, Simple and Everything.** Stat weights stay, under Everything.
- No flask or charm tiles (a flask may be a checklist line). No loot-filter writing. Both are choices of their day, not limits: loot filters are a real new-player pain and may be reopened, after checking whether writing one counts as changing a game file (hard limit 1) and what GGG says.
- Reading the screen on a key press is within GGG's rules but shelved (28 Nov 2026) for cost and size. Do not build it unasked.
- Craft of Exile has not been asked for permission (Ryan's choice at the time). Asking is free and would give real odds; raise it when odds matter.
- Code signing is not bought, so Windows SmartScreen warns on the setup file.
- Music was removed in 0.27.0 (it failed the scope test).

## Lessons from Ryan's own PC (see docs/field-notes.md)

- Do not hide and re-show the overlay or change its focusability while the game runs (it stops being clickable). Text is typed in a separate small window (`prompt.html`).
- Since Electron 44, `clipboard.readText()` returns a Promise: await it. Test fakes must behave like the real Electron version (async where it is async).
- Check Electron's breaking-changes notes for the installed major version before trusting an API from memory.
- Try features against a low-level character with half its slots empty, not only the level 39 sample build.

## Working style that has worked

- Test first, verify before claiming anything works, and say plainly what has not been tried on Windows or the live game. **Ryan said on 29 Nov 2026 that every version up to 0.30.1 has been run on his PC** (he runs `update.bat` for each one), and asked that the notes stop saying otherwise: so in notes and replies, a version he has updated to counts as run on Windows over the live game. Say "not yet run on his PC" only of a version he has not been told about or has not confirmed, and do not repeat it in every reply. A particular feature he has not mentioned trying may still be worth asking about, once.
- After a sizeable change, Ryan likes an independent review ("Review then continue").
- Bump `package.json` version, add a "What changed in" section at the top of README's changelog, and update `docs/app-notes.md`.

## This branch is an experiment (`experiment-pob`, 0.35.0-pob.1)

Path of Building's own calculator runs beside Rook as a helper program and adds one sentence to the Compare tab ("For your build: 9% more damage, 4% less survival (Path of Building's numbers)."). Do not merge to `main` until Ryan says so. The parts: `engine/pob/` (Path of Building's Lua code and data, MIT, made by `node scripts/bundle-pob-engine.js <checkout>`; never edit it by hand), `engine/win/luajit.exe` (LuaJIT at the commit Path of Building pins; `engine/win/BUILD.md`), `engine/driver.lua`, `src/main/pob-engine.js` (the keeper: starts on first need, stops when idle, never throws), `src/core/engine-verdict.js` (the sentence; nothing is shown unless both numbers are sound), `data/engine.json`. Tests: `test/pob-engine.test.js`; the real engine runs only with `ROOK_LUAJIT=/path/to/luajit npm test`. Details and measurements: `docs/app-notes.md`, "0.35.0-pob.1". Waiting on Ryan's PC: does the sentence appear, how soon, does Windows or antivirus object to `luajit.exe`, and how much memory it takes.

## What's next

1. Follow `docs/design.md`, Order of work. Built so far: gates and the survival calculator (0.31.0); scaling signals and Rook's book of passives (0.32.0); the one next thing on Rook's card and "Price it" as a link the site runs (0.33.0); the Quiet stage with a once-only offer, and the Life flask in the check-up (0.34.0); the called-up overlay merged and the flask line trimmed (0.35.0); reading the game's own build files as the build followed (0.36.0, `src/core/build-plan.js`). Ryan found Rook "underwhelming" in an Act 1 run (6 Dec 2026): he wants Rook heavier-duty (a real damage calculator, a way to read gear), no spoilers of what is ahead, and less bloat; ideas he approved pursuing: the engine's one-sentence damage and survival change on a copied item, "best of what you own", reading the game's own build file, a beginner's "what do I do with these orbs". The campaign's permanent rewards are already in `data/leveling.json` with their notice; Path of Building's `QuestRewards.lua` is a cross-check for the 1.0 refresh. **The 1.0 data refresh, part one, is done (0.37.0, from the patch notes of 7 Dec):** six acts, the Interludes removed, Acts 5 and 6 judged by level as estimates, a line when Rook's lists are older than the game, the Death Recap named. **Part two waits** on Path of Building's first 1.0 release (re-run the three import scripts ONLY from that, then re-check the signal rules and re-bundle the engine on `experiment-pob`) and on what Ryan sees in game after 11 Dec (the Resistance penalty after each act, Act 5 and 6 area codes and rewards, levels at the end of each). The price file is built (0.43.0) from poe.ninja through Rook's hourly job on GitHub; the league id poe.ninja uses must match the one the player picks (check at 1.0). Next with it: unique-item prices for the keep/sell verdict, and the worth of a stack shown on the card, not only spoken. To test anything on GitHub's machines, push a branch named `probe-…` carrying a `probe.yml` workflow (kept off `main`) and read its log with `gh api`. **The Path of Building engine experiment** (branch `experiment-pob`) must be proven on Ryan's PC before anything of it reaches `main`. **Beginner gaps (11 Dec 2026, after Ryan's question about GGG's beginner-guide contest):** the orb sentence is built (0.45.0); next in order: "what do I do with this uncut gem" naming a skill or support for the build, then a plain-words pass over game terms. **Clutter (audit of 9 Dec 2026):** the small fixes went into 0.42.0 and the slimmer Gear checker first view in Simple into 0.44.0 (`gear-slim.js`); still to do: one "next" answer shared by the coach and the card, one name for each "follow a build" thing, one control for how much Rook talks, fewer ways to place the window, and two modes instead of three. **Also waiting on Ryan:** one question in the typed start about unusual scaling (yes or no); whether "Might sell" fires too often; a contact mailbox; two-factor on GitHub. Older, still open: the reworked windows from the design critique (one window width, four fixed tabs, the shorter Gear checker page, two-line listings, Rook's card and where he speaks, sizes up to 200%); whether the Build line names his real main skill and weapons with the wrong skill levels are gone; the new look and the new places over the live game (Settings, Window style; His window), size settings, the Crafting coach on real items, the twenty-minute checklist, and whether "needs before wants" ranks listings the way he would shop, and whether Utility, Tech and Synergy are named where he would name them. Fix what fails; tune `data/needs.json` and `data/fit.json`.
2. New-player ideas he may pick: keep/sell/salvage verdict on copied items; plain-language explanations of terms on hover; first-trade walkthrough; town recap; keyboard use; endgame primer after 1.0.
3. Path of Exile 2 1.0 launches 11 December 2026: the "1.0 data refresh" once patch notes are out (acts 5 and 6, interludes removed, penalty steps, base types, vendor words, orb prices, re-import crafting data). See "Recheck at 1.0" in `docs/app-notes.md`.
