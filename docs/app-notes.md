# Rook app — v0.35.0-pob.1 (2026-12-06, the experiment-pob branch; main is 0.35.0)

# Rook app — v0.36.0 (2026-12-07)

Copied from the claude.ai Project "Rook" (doc "Rook app notes") when the project moved to Claude Code on 25 Nov 2026. Keep this file current from now on.

0.20.0 was delivered as Rook-Setup-0.20.0.exe (installer, no Node.js needed) and rook-overlay-0.20.0.zip (source; unzip, run start.bat). 0.20.1 to 0.30.2 are source only (the setup file has not been built for them) and reach Ryan through update.bat; he has run every one of them on his PC over the live game (confirmed 29 Nov 2026).
Preview with sample data: https://claude.ai/artifact/F16NuBo1j1QqFRLQx2vhXy (opens on Getting started as a new install would; the sample market and its uniques are invented).
Design plan: the claude.ai doc "Rook design priorities: removing the learning curve", https://claude.ai/artifact/4ksfhx7cP4datge6DePybu. Its "Build order" covers 0.14.0 to 0.17.0. Open suggestion cards from its research review still wait for Ryan.
Test checklist for Ryan: the claude.ai doc "Rook 0.17.0: twenty-minute test", https://claude.ai/artifact/WaX6S2QejopazEQ57ctKzG.
Reviews: design review (fixes in 0.13.1); code review of 0.12 to 0.13.1 (0.13.2); research review of the design doc (0.13.3, 0.14.0); independent code review of 0.14.0 and 0.15.0 (0.15.1); second independent review, of the 0.15.1 fixes and 0.16.0 (0.17.0); design and accessibility review at three screen sizes (0.20.0). Code, accessibility and wording review of 0.20.0 in Claude Code (0.20.1); that review read the main process, watchers, Spotify, the trade client and the craft plan closely, and session.js only in part. Not yet run: a security scan and the open source and trademark check.
Form: a pixel-art crow (Rook) over the game, with one docked window: Gear checker (Upgrades / Compare / Guide / Stat weights), Crafting coach, Settings; Getting started in the window list only until it is finished; "Path of Building, step by step" (page `pob`) never in the list. The Leveling buddy was removed in 0.19.0.
Ryan's own PC has confirmed things up to 0.10.0, and he has run 0.11.0 on a new character (see field-notes.md). On 22 Nov 2026 he ran 0.17.0 (rook.log: starts, follows big.xml, reads items, crafted a Crude Bow white to Rare with the crafting count running). 0.12.0 to 0.20.0 are otherwise not confirmed by him. The setup file has never been run on Windows. Untested work is the biggest risk.

## Ryan's direction (Nov 2026)
- Goal: remove the learning curve for a new player in trade league. A clean overlay that does not overwhelm a newcomer comes second only to "knows what to do next".
- Stay within the terms of service and stated wishes of the sites and tools Rook builds on; where established overlays do the same thing, keep Rook's original behaviour (applied to the trade site).
- Keep it modular: presets and looks are data files; advanced players get their switches in an Advanced submenu.
- Notices as quest-style marks, never spammy. Green for an upgrade, red for a downgrade.
- No flask or charm tiles. No loot-filter writing. Holiday themes later. No paywall; donations voluntary.
- Keep building; his tests come with a full campaign run. His pattern: build, then an independent review, then carry on ("Review then continue").
- 22 Nov: easy install and a first-run guide (0.18.x). Getting started hides in Advanced once done (0.18.1).
- 22 Nov: Leveling buddy removed; Crafting coach rebuilt around one plan with costs, an advanced detail view, and an "Open Craft of Exile" link (0.19.0).
- 22 Nov: Modifier weights exist only as community estimates (Craft of Exile from trade listings; poe2db / Krakenbul's Prohibited Library spreadsheets from recombinators). Ryan chose not to ask for permission: no weights for now.
- 22 Nov: size and style adjustments for ultra-wide monitors and TVs (0.20.0).
- 25 Nov: moved to Claude Code.

## 0.46.0 (14 Dec 2026): a cleaner listing, and the order buttons

Ryan, playing 1.0 with the overlay: an open listing was cluttered (name and price, the changes, then a game-style card repeating the name), and the three order buttons made no difference.

- Open listing (`listingDetail` in `panel-gear.js`): `UI.itemCard(item, { bare: true })` gives the Modifiers with no plaque, frame or poe2db links; then gates and warnings, the survival lines, **one** reason (`.listing-why`), the buy button with two links, the seller line, and a fold holding the other reasons and the stat table.
- The order buttons: the sort code was sound in the preview, so the likely cause on his PC was listings priced in Divine or Chaos Orbs with no rate set (their cost was null, so all three orders fell back to the same one; he mentioned the Exchange rates box, which only shows above listings in that case). **Not confirmed on his PC.** `session._rates()` now gives the rates in force: the player's own, else the published price of that currency for the chosen league (every currency in `CURRENCY_NAMES`), never another league's. `getState().trade.rates = { used, from, made, league }`. Listings are re-ranked when the price file arrives or the league changes.
- The shipped rate snapshot ("Start from these") still shows only when a rate is neither set nor published.

## 0.45.0 (11 Dec 2026): what a copied orb does, and whether to use it

Ryan asked what beginners need (GGG is running a contest for beginner-guide videos); the first gap was "what is this orb, and should I use it or keep it?".

- `data/orbs.json`: about 30 entries, each `does` (one sentence) and `advice` (one sentence); `better` is added for Greater/Perfect kinds; `has` marks a family (essences, runes, soul cores, omens). Rook's own words; effects checked on 11 Dec 2026 against the item wording listed on poe2db (read by hand, nothing shipped from it), the 1.0 patch notes and current guides. Not confirmed word for word: the Uncut Spirit and Support Gems; ten shards to an orb (guides only). Note for later: Orb of Alchemy works on a Normal **or Magic** item now; the 1.0 notes changed none of the basic orbs.
- `src/core/orb-help.js` (`orbHelp(data, name)`), used in `session.onClipboardText` for an item with no gear slot: the help is said first, the worth after. With no price the help stands alone; with no entry the note is as before.
- The corrupted essences work on Rare items, so the essence family says "Most turn a Magic item…".
- Recheck with the rest of the 1.0 data when Ryan has seen the orbs in game.

## 0.44.0 (9 Dec 2026): the slimmer Gear checker in Simple

- Ryan said yes to the mock-up. `src/renderer/js/gear-slim.js` (pure decisions: which slot is open, which button is the main one), `panel-gear.js`, `test/gear-slim.test.js`. Simple's first view: 1240 px before, 712 px (no scroll) after at 1920x1080; one `.btn-primary` in every state checked. Standard and Full byte-identical.
- Left: Simple with gear but no build can show two gold buttons ("Add a build" and the slot's); after a search the walkthrough sits between "Search again" and the listings.
- Decided the same day: PoE Overlay II's ideas skipped; reading sites through an embedded browser dropped; the mailbox later. **Own weights:** Craft of Exile's methods are out (recombinator experiments are manual; bulk trade reading breaks the trade-site limit). The sound way for Rook is an opt-in tally of what orbs actually rolled, seen by the coach between two copies of an item (unbiased, unlike listings); it needs an opt-in, somewhere to send it (possible cost) and many players. Not built; raise it when Rook has users. Until then the coach gives counts, and asking the Prohibited Library is the free route.

## 0.43.0 (9 Dec 2026): poe.ninja prices by league, worth of a stack, the gear sweep

- **Why the source changed.** Ryan pasted poe.ninja's API page: economy endpoints are for others' use if a desktop app goes through its own middleman, names itself with a contact, and keeps volume reasonable. A test job on GitHub (branches `probe-…`, workflow `probe.yml`, not on `main`) showed poe.ninja answers GitHub's machines, and that 0.42.0's sums from GGG's raw feed were wrong where a pair is thin (Regal 0.167 against 2.89 Exalted; Alchemy 6.4 against 1.6). So `price-feed.js` now reads poe.ninja's exchange overview (`readOverview`: `primaryValue` × `core.rates.exalted`), `makeFile` keeps one list per league with a `thin` list (under five of the item's own worth traded), `overlay` feeds the coach as before (`source: 'published'`), and `worthOf(published, league, name, level)` prices a stackable. File format 2; a 0.42.0 copy ignores it and keeps its shipped prices. `scripts/make-prices.js`: leagues endpoint, 14 categories per league, 1.5 s apart, up to 6 leagues, stops at 403/429; `prices.yml` hourly. Contact in the User-Agent is Rook's issues page until there is a mailbox.
- **Worth of a stack**: `session._worth(item, text)` in `onClipboardText` for anything with no gear slot; stack size and an uncut gem's level are read from the copied text. `state` does not carry it yet (only Rook's spoken line): a place on the card is a next step, as are unique-item prices (poe.ninja's stash item overview) for the keep/sell verdict.
- **Gear sweep** (`work-sweep`): see the README; `session.sweep`, commands `sweep.start`/`sweep.stop`.
- **Research**: `docs/research/site-rules-2026-12-09.md` (a subagent's reading of each site's terms; quotes came through a summariser, so check wording in a browser before quoting publicly). PoE Overlay II's features were reviewed; worth taking, in order: what moves this item's value, waystone warnings against the character (endgame), optional campaign objectives filter, a session recap, open prefix/suffix count for the coach.
- Not run on Windows.

## 0.42.0 (9 Dec 2026): Currency Exchange prices, a clutter pass, the rules in tiers

- **Prices.** GGG's developer docs list a public Currency Exchange API (`web.poecdn.com/api/currency-exchange/poe2/<hour>`: hourly digests of every pair traded, per league; never the running hour; about 700 KB an hour). `scripts/make-prices.js` (run by `.github/workflows/prices.yml` every six hours, 12 hours read, 2 s apart, stops at any refusal) writes `prices.json` to the `prices` branch; `src/core/price-feed.js` holds the sums (`digest`, `makeFile`) and `overlay`, which lays a published file over `data/orb-prices.json` for `settings.league`. `main.js` reads it once, 6 s after boot; `session.setPublishedPrices`. Private leagues and orbs with under 20 traded are left out. The ids for the eight orbs follow GGG's naming and one live hour looked right (Divine near 900 Exalted in Standard); **Ryan should check one price against the game.** poe.ninja still refuses automated reading (403) and is not used. GGG's general rule asks API apps for a registered client id in the User-Agent and registration is closed: the feed is marked public and needs no sign-in, so this was read as allowed; a judgement.
- **Not yet:** the feed has some 500 tradeable things (essences, runes, omens, uncut gems); pricing those needs a map from GGG's item ids to names.
- **Clutter pass** (audit by a subagent, fixes on `work-declutter`): see the README. Left: `open.trade` and `clipboard.recheck` (shell tests enter by them), `state.leveling` and `levelingNotices` (tests and crow-brain read them), session methods behind removed commands, demo leftovers. In Settings a "?" on a heading that is its fold's only section is dropped (Hotkeys, Vendor search): to fix.
- **Rules.** CLAUDE.md's rules are now three tiers (hard limits, product principles, current preferences). Loosened on Ryan's say: the timer limit covers the game, clipboard, screen and trade site only; a labelled estimate is not a false number; "Your gear open", no loot filters, no flask tiles and not asking Craft of Exile are preferences, not limits; two modes is the direction.
- Not run on Windows or GitHub yet: the Prices job, and the read at start.

## 0.41.0 (9 Dec 2026): a proper application: setup file, update offer

Ryan: "I would like it to feel like a proper computer application… an installer, automatically check for updates and offer to install those".

- `src/core/update-check.js` reads GitHub's "latest release" answer: version, a few lines of notes, and the setup file, accepted only by its exact name from Rook's own releases address. `src/main/updater.js` does the one request at start (8 s after boot, `settings.updates`) or on "Check now", and on the player's press fetches the `.sha256` and the setup file, checks size and SHA-256, runs it with `/S` and quits. No dependency added (no electron-updater). `test/update.test.js`.
- `installer/rook.nsi`: waits for Rook.exe to come free (up to 15 s), starts Rook after a silent install, removes the Run entry on uninstall.
- `.github/workflows/release.yml`: started by hand on GitHub (Actions, Release, Run workflow) or by a tag `vX.Y.Z`; the cloud session could not push a tag (403), so Ryan presses the button for each release. It runs the tests on Windows, builds the setup file, writes the checksum and publishes the release with the README's "What changed" (`scripts/release-notes.js`). **A release is what installed players are offered: tag only what Ryan should run.**
- Settings: the offer at the top when there is one; About has "Check for a newer Rook", the switch for the look at start, and "Start Rook when Windows starts" (`app.setLoginItemSettings`, packaged copies only). `settings.updates`, `skipVersion`, `startWithWindows`.
- Not run on Windows yet: the whole path (the build on GitHub, the silent install over a running Rook, start with Windows). The first real proof is the update from 0.41.0 to whatever comes next.
- Not done, by choice: code signing (costs money: Ryan's say), so SmartScreen warns on the setup file.

## 0.40.0 (9 Dec 2026): smoother scrolling, goals not requirements

- **Scrolling** (Ryan: "quick scrolling looks choppy, low framerate"). Two causes found by reading, neither measured on his PC: `filter: drop-shadow` on the clipped `.panel` (every scrolled frame drew the whole window through the filter) is removed, and the scroll listener, which called `fitNav` (a layout read and write) on every event, now only toggles `has-more`, once per frame. `.panel-body` is its own layer (`will-change: scroll-position; contain: layout paint style`). If it is still choppy over the game, the next suspects are the see-through background and the size of the Gear checker page.
- **Goals** (Ryan: "they should be goals not requirements considering some builds have ehp goals or do 1hp energy shield builds"). Wording only, in `panel-gear.js` (`goalsTitle`): "Goals before Act 3 is over", "N of M met", an open ring for not yet, a "?" that says so. The core still calls them lines that pass or fail, and Rook's card and notices are unchanged. Not done: letting the player switch a goal off, or a different set for an Energy Shield or 1-Life build (worth offering).
- The "Still stuck? Copy a summary" row is removed from the page (the `help.copy` command remains).
- Coach: a step's cost is not shown when the step is itself Exalted Orbs.
- Asked again, answered no for now: checking the Currency Exchange at intervals. Nothing on a timer may touch the game or a site from a player's copy; the approved route is still Rook's own daily price file.

## 0.39.0 (9 Dec 2026): Ryan's list after 0.38.0

His words: "Your gear" should stay open by default; windows resizable by the corners; a transparency slider; a colour wheel replacing the window style options; windows moved by holding the left button; the Crafting coach to let you select the mods you want and give the probability and the most reliable method; Ctrl+C as the copy method; "How much Rook shows" above "Size on screen"; the Window options as their own tab in Advanced.

- **Ctrl+C** (`src/main/copy-key.js`, `main.js` `copyAccelerator`, `handBackCopy`). `hotkeys.copyRead` defaults to `Ctrl+C`; `CopyKey.safeKey` allows exactly Ctrl+C (the game is sent Ctrl+Alt+C, another key, so Rook does not hear himself). A registered key is Rook's in every program, so when the helper answers `notgame` and the key is Ctrl+C, main.js unregisters it, asks the helper to `pass` (plain `^c`, once), and registers it again on `passed` (or after 1.5 s). If the helper cannot do it the key stays unregistered and a notice says so: copying elsewhere must not break. The helper is started at launch when the key is Ctrl+C (`warm()`), so the first copy elsewhere is not kept waiting. One-time move: `settings.copyKeyC = 1`. This replaces two older statements: "Rook never listens for Ctrl+C" and "the keys never land in another program". Clipboard watching was NOT brought back. **Not run on Windows:** the hand-back is new and is the thing to check first (copy text in a browser and in Path of Building with Rook running).
- **Window moved and sized by hand** (`panels.js` `grips`, `place`; `layout.js` `boxRect`, `boxOf`, `resizeRect`; `settings.windowBox` as fractions of the screen). A press on the head that travels 4 px or more is a drag; the tabs and tools keep their clicks. Four corner handles. A free window has a fixed height and its page scrolls inside. Setting `dock` clears the box. This sets aside "never over the middle" for a window the player put there himself.
- **Transparency** `settings.opacity` (40 to 100, default 98) drives `--panel-alpha`; `surface-glass` is now only a class for "below 95" so the card follows. `surface` is kept in the settings file but no longer offered (glass carried over as 80 once).
- **Colour wheel** `settings.tint` (hue or null). `src/renderer/js/theme.js` turns one hue into the custom properties, set on the root element by `UI.applyLook` (also called live while dragging). The style sheet's fixed bronze `rgba(196, 158, 98, a)` became `rgba(var(--edge-rgb), a)`. The feather skin is no longer offered (it carried over as hue 183); `skin-exile` is always on. The chart takes the hue too.
- `UI.slider` and `UI.colourWheel` in `controls.js`: pointer only, tell `onInput` as they move and `onChange` once on release.
- Gear checker: the slot's section is always drawn and the doll no longer collapses to "All slots" when a slot has listings.
- **The Modifiers you want** (`src/core/craft-wanted.js`: `contextFor`, `routeFor`, `wantedFor`; `session.craftWanted(picks)`, command `craft.wanted`; `panel-coach.js` `wantedBlock`; `test/craft-wanted.test.js`). Picks live in the page (`panel.local.wanted`), limited to the open Prefix and Suffix room. Routes use only what `planFor` already models: Transmutation, Augmentation, Regal, Exalted, and Lesser/plain/Greater Essences on a Magic item. **No odds**: Path of Building's weights for PoE2 are 0 or 1, so a random route says "one of N that can roll here" (both sides counted when both are open) and a test asserts no percentage appears. Ryan asked for a probability; this is what can be said truthfully, and he has been asked whether he wants an estimate labelled as one. Left out because unconfirmed for 1.0: the Omens of Sinistral and Dextral Exaltation, Chaos Orbs, Perfect and the special Essences. Resting on Rook's existing rule and not checked against an outside source: a Magic item holds one Prefix and one Suffix. An Essence is offered only when its Modifier's level is at or under the Item Level (may miss one, never promises one falsely).
- Checked in the preview with Playwright (drag, corner resize, back to the edge, wheel, slider). Not run on Ryan's PC.

## 0.38.0 (9 Dec 2026): the "?" marks, and a lost brace found

Ryan asked for a small question mark beside the major features that shows on hover how to use that part, instead of the sentences under everything, and a pass to make it cleaner.

- `UI.help(text, about)` in `controls.js`: a `span.howto` (role button, focusable) and one shared `.howto-bubble` on the body (fixed, never takes the pointer). Hover or focus shows it; a click pins it; a press elsewhere, a scroll, Escape or the mark being redrawn away hides it. The mark stops its own click, so it can sit inside a switch or a heading. (The class is `howto` because `.help` is the coach's help box.)
- `UI.heading(text, help, cls)` is a section title with a mark; it sets `data-title`, which Settings' grouping into folds reads instead of the heading's text.
- `UI.fieldRow` and `UI.toggle` now put their hint behind the mark, so every Settings row and switch changed at once. `terms.js` skips `.howto`.
- Moved behind marks: the gear search ("Your gear", Find upgrades, Keep this item), the vendor search, Price it, a listing's buy buttons and Copy for Path of Building, the killer question, exchange rates, uniques, Best buys' table, the stat weights' buttons, the Guide tab's headings, the coach's plan ("To use an orb") and Craft of Exile, Settings' section sentences. Left in view: verdicts, reasons, results, warnings, empty states, and the Getting started guide (it is a guide).
- **Found on the way:** the 0.35.0 merge lost the closing brace of the `.hud-mode` hiding rule in `overlay.css`, so every rule after it (the 0.32.0 to 0.36.0 additions: `.signals-said`, `.card-now`, `.panel-now`, `.followed-*`) was read as nested inside it and never applied. Hiding still worked, which is why it went unseen. `test/style.test.js` now fails on an unclosed rule or a rule opened inside another.
- Checked in the preview with Playwright only (the bubble's place, a mark inside a switch not flipping it, the folds still gathering). Not yet run on Ryan's PC: worth asking whether the bubble shows over the live game.

## 0.37.0 (9 Dec 2026): the 1.0 refresh, part one (from the patch notes)

- Patch notes: pathofexile.com/forum/view-thread/4023062 points to pathofexile2.com/community/post/683 (a page drawn by script; read with Playwright). They say: Acts 5 and 6 (24 areas), Interludes removed, "Added the new Death Recap UI", 120+ new base types. They do NOT say: the Resistance penalty schedule over six acts, the new areas' codes or rewards.
- `data/leveling.json`: `acts` and `stages` are act1..act6, endgame (act5 level 60, act6 level 66: estimates from Ryan's reading that maps start in the late 60s); the seven `P*` interlude zones and their rewards are removed (20 rewards left). An old interlude area code still parses as `interludeN` and is then judged by level.
- `data/checklist.json`: rows `act5`, `act6` take the place of `interludes` (same figures); `penaltyByLevel: ["act5","act6"]` names the stages where `penaltySteps` (by character level) apply; `resists.js` reads that list instead of the word "interludes".
- `state.dataStale` (`_dataStale()`): `book.madeAt` / `gems.made` older than a reset in `data/game-version.json` that has happened. **Only re-run the import scripts from a Path of Building made for 1.0**, or the dates will say the lists are fresh when they are not.
- The Death Recap is named where Rook asks what kills the player (its existence is from the patch notes; that it names the damage is from press coverage of ExileCon, not yet seen by Ryan).
- To confirm in game after 11 Dec: the penalty after each act; Act 5 and 6 area codes (`G5_…`, `G6_…` assumed, as the parser already reads them) and their permanent rewards; levels at the end of Acts 5 and 6. 327 tests.

## 0.36.0 (7 Dec 2026): the game's own build files (branch `work-0.36`, not on `main` yet)

- **What.** Rook reads a `.build` file of the game's Build Planner (Documents, My Games, Path of Exile 2, BuildPlanner) as "the build you follow": a plan, never the character. Ryan approved reading them on 6 Dec 2026.
- **Format** (GGG's page pathofexile.com/developer/docs/game#buildplanner, "Version 1 (Experimental)", fetched 7 Dec 2026): `name` (the only required field), `author`, `link`, `description`, `ascendancy`; `passives`, `skills` and `support_skills` entries are a bare id string or an object (`id`, `level_interval`, `additional_text`; passives also `weapon_set` 0 to 2); `inventory_slots` entries have `inventory_id`, `slot_x`/`slot_y` (default 0), `level_interval`, `unique_name`, `additional_text`. Markup is `<tag>{text}`, nested; tags r b i u s m l, colour names, `rgb(r, g, b)`. From Path of Building's exporter (`src/Modules/BuildExportPoE2.lua`, MIT), not from GGG's page: `ascendancy` is the tree's `internalId` ("Ranger1"), a passive's id is the tree's `stringId`, a gem's id is its `gameId`, and the slot ids (`src/Data/InventorySlots.lua`: Weapon1, Offhand1, Helm1, BodyArmour1, Gloves1, Boots1, Amulet1, Ring1, Ring2, Belt1; flasks and charms are Flask1 with slot_x 0 to 4). Rook's own reading, on no source: a `level_interval` given as one number means "from that level on"; `unique_name` is the unique's name as shown.
- **Data.** `scripts/import-pob-gems.js` adds `ids` (gem gameId → name, 967) to `data/gems.json`; `scripts/import-pob-book.js` adds `ids` (stringId → node number, the 1421 nodes of the book), `small` (the 3493 small nodes' stringIds, so an id the tree lacks can be told from a small node) and `ascendancies` (internal id → name and class, 23) to `data/book.json`. Both regenerated from the same Path of Building checkout; the old parts of both files are unchanged (checked). book.json went from 213 KB to 307 KB.
- **Code.** `src/core/build-plan.js` (pure): `parseBuildPlan` (2 MB limit, JSON only, every value type-checked, lists and strings cut, markup stripped, unknown ids counted), `cleanPlan` (the same checks on what a state file holds), `planMain` (the damage skill with the most supports; auras, heralds and other persistent skills passed over; a judgement, and said as one), `planNote` (the slot's note for the character's level), `planStale`. `src/main/plan-files.js`: finds the folder under `app.getPath('documents')`, lists `.build` files (two folders deep, 200 at most), reads one. Commands `plan.files`, `plan.use` (only a listed path), `plan.pick` (file dialog), `plan.forget`. Nothing watches the folder; nothing writes to it.
- **Session.** `importPlan` / `forgetPlan`; the plan is saved in state.json (names and node numbers, about 2 KB); `getState().plan` and `slots[].planNote`. The plan "leads" only without a Path of Building build (a typed build or none): then `_mainSkill()` comes from it, `_resetWeights` takes its style unless a style is asked for, and `_signalSources()` adds its gems and passives, marked planned. Signals from the plan alone are said as "In the build you follow: …". **A rule that lowers a weight (`zero`, `fold`: Chaos Inoculation, Eldritch Battery) is not applied from a plan**: it is said as "Later in the build you follow: …" and the weights are left alone, because the file says the end of the build and Rook cannot tell when a passive is taken. Hand-set weights and a guide's are not touched. With a Path of Building build the plan only adds slot notes.
- **Page.** `UI.planPicker` (controls.js) in Getting started's character step and the Gear checker's Build area; the Build line names the plan; `planNoteLine` under the worn item. No new setting.
- **Preview.** `make-demo-fixtures.js` now gives the session `data/gems.json` (it never did, so the preview had no main skill) and records both fixture files; `plan.*` in demo.js.
- **Not done / open.** Passives' `level_interval` is not used (a raise from a passive planned for level 60 applies at level 5; it only ever raises). A guide (Path of Building code) and a plan are separate things still; the plan is not yet a source for the Guide tab. `link` is ignored. Not run on Windows; no real file from Maxroll, Mobalytics or poe.ninja has been read yet, only two made from the schema (`test/fixtures/*.build`). 326 tests.

## 0.35.2 (7 Dec 2026): two-handers against the main hand

- `candidateSlots(itemClass, equipped)`: with the worn gear given, a two-handed class drops `weapon2` unless a two-hander is already worn there (PoE2's Giant's Blood case). Both callers in `session.js` pass `_equippedMap()` when there is a build. Found by the engine experiment's review.
- 1.0 patch notes: still not on pathofexile.com on 7 Dec (fan sites report a 7 Dec target). 317 tests.

## 0.35.1 (6 Dec 2026): try-pob.bat

- `try-pob.bat` on `main` fetches `experiment-pob` (0.35.0-pob.1) into `..\rook-pob`. That branch carries Path of Building's engine (`engine/pob`, 34 MB, MIT), a `luajit.exe` built from the LuaJIT commit Path of Building pins (`engine/win/BUILD.md`), `src/main/pob-engine.js` (child process, started on a copy, stopped after 120 s idle, about 250 MB while up) and `src/core/engine-verdict.js` (the one sentence). Run under Wine and on Linux; not yet on Windows.

## 0.35.0 (6 Dec 2026): the called-up overlay is in; the flask line trimmed

- Ryan, 6 Dec 2026: "transfer the ideas from the experimental branch over to the main branch". `experiment-hud` is merged; `try-hud.bat` removed. The "Next:" line (`state.whatNow`) is drawn at the top of the Gear checker or Crafting coach when `hud-mode` is on and the next thing opens the other window (`render()` in `panels.js`, class `panel-now`); where it lives in the window showing, the page already leads with it.
- Check-up line `flask` is pushed only when the flask is behind (no pass or unknown line).
- Experiment under way on `experiment-pob`: Path of Building's engine as a child process. Not on `main` until it has run on Ryan's PC.

## 0.35.0-pob.1 (6 Dec 2026, branch `experiment-pob` only): Path of Building's numbers for a copied item

- One visible thing: on the Compare tab, "For your build: 9% more damage, 4% less survival (Path of Building's numbers)." (`comparison.engine`, drawn in `panel-gear.js`.) Only for a build from a file or a code; never for typed numbers or the sample.
- `engine/pob/`: Path of Building 0.23.1's calculation code and data, made by `node scripts/bundle-pob-engine.js <checkout>` (1,003 files, 34 MB, no pictures, newest tree only). `engine/VERSION.json` says which. Re-run it after each Path of Building release; the LuaJIT build must follow the commit Path of Building pins (its source uses LuaJIT's 2026 syntax).
- `engine/win/luajit.exe`: LuaJIT at that commit, cross-built with mingw (`engine/win/BUILD.md`), 572 KB, needs only KERNEL32 and msvcrt. Run under Wine here with the whole engine; **not yet run on real Windows.**
- `engine/driver.lua` (Lua side: JSON lines; `load`, `compare`), `src/main/pob-engine.js` (keeper: starts on first need, one question at a time, time limits, one restart after a crash, idle stop from `data/engine.json`, never throws; also `askAfterCopy`, and `pob-build.xml` in the data folder so a build code's XML survives a restart), `src/core/engine-verdict.js` (the sentence), session: `engineRequest()`, `setEngineVerdict()`, `engineBuild()`, `restoreEngineBuild()`.
- Figures: damage is PoB's `FullDPS` when the build has one, else `CombinedDPS`; survival is `TotalEHP`. Both must be sound or nothing is shown. The build must have passives and at least one skill group.
- What the player says they wear (`overrides`) is put on inside the engine as well (as `itemTextForPob` text), so the baseline is the character Rook knows.
- Slot: the one Rook compared with, except a two-handed weapon Rook weighed against the off hand goes in the main hand (the sentence then says "in place of your Main Hand"), and a one-hander beside a two-hander is not asked. **Found on the way, not fixed here:** Rook's own `pickComparison` weighs a copied bow against an empty Off Hand when a bow is worn.
- The game's advanced copy text (`+8(7-10)%`) is read correctly by Path of Building (it keeps the range and the roll's place in it; the value used is 8). Tested.
- Measured on Linux (same on the Windows program under Wine): start 2.4 to 3.2 s; build read 0.5 s; a comparison about 10 ms; resident memory about 250 MB while running, flat over 300 comparisons; the process exits on idle. Nothing is written to disk by the engine (checked with strace in the spike, and by the test that lists `engine/` before and after).
- Not carried by the installer yet beyond `"engine/**"` in `installer/electron-builder.json` (not built).

### How the called-up overlay works (first built as experiment 0.31.0-hud.1, 29 Nov 2026)


Ryan: the overlay should work like Overwolf's, one key combination to open it and the same to hide it, with what was open kept. `settings.presence` is `call` (default on this branch) or `always`. The page puts `hud-mode` on the root from the setting, `hud-open` when the overlay is up (`UI.setHud`, set by `UI.summon` and by any `UI.openPanel`), and `hud-peek` while a line of Rook's is showing (crow.js `_show` / `_removeLine`). CSS hides the crow, card, window and notices when `hud-mode` and neither of the other two. The overlay's window is never hidden. `UI.summon` in this mode opens the last window (or the Gear checker) without the card, and on the second press closes everything. Not merged to `main`; fetched by `try-hud.bat`. Bump the `-hud.N` version with every push.

## 0.34.0 (30 Nov 2026): the Quiet stage, a once-only offer, the Life flask

- `data/overlay-presets.json`: a `quiet` preset (Standard's `show`, `alerts: answers`, `chattiness: quiet`), `chattiness: normal` on the other three, and `offers` (`from`, `to`, `copies`, `firstTrade`). `_presetSets(id, voice)` sets chattiness only when the player picks a stage (`applyPreset`), not when settings are read at start-up.
- `Session.copies` (saved) counts items shown, ever. `_stageOffer()` returns the stage to offer when the player is on `from`, has shown `copies` items and (where asked) has `settings.tradeIntro === false`; `onClipboardText` makes the offer only when Rook has nothing of his own to say about the item and no craft is under way, and after the item's own event (the plain note still shows). `_stageOffered(to)` records `settings.offered` (asked once) and `settings.offerPending` only when the brain really spoke (not at silent); `state.stageOffer` (`_pendingOffer()`) shows it in Settings until a preset is applied or `dismissNotice('stage:…')`. An offer with `line: "more"` uses crow line `stageOfferMore` (same category `stageOffer`). Crow event `stageOffer` (kind ask, button action `preset-<id>`, handled in `UI.handleAction`).
- Check-up line `flask`: the build file's Life flask (`build.other`, by base type name) against `data/leveling.json` `flasks` for the level; unknown without a file or with a name not in the list. The tier is matched anywhere in the name (Magic flasks); a Unique flask is not judged.
- Review fixes before release: `chattiness` is governed by presets (`_governed`, `_presetFor`; `hush()` too), so loudness changed by hand makes the preset `custom`; `preset-` actions accept digits and hyphens.
- 316 tests.

## 0.33.0 (29 Nov 2026): the one next thing, and Price it

- `Session._whatNow()` gives `state.whatNow {kind, text, why, button, open}`: `start` (no build), `killer` (a kind picked, counted and not at its maximum), `checklist` (the checklist's next, else the check-up's), `upgrade` (a search has found one), `none`. One sentence each. Rook's card shows it first (`.card-now`) with a button that opens the place.
- `Session.itemSearchUrl()`: for the item last copied, a trade-site link with the search packed into it (`trade.queryUrl`), no search request made by Rook. A Unique by name and base; otherwise category from the item class, up to six explicit Modifiers resolved through the stat index with `min` at 0.8 of the roll, group type `count` with all but one wanted. Command `item.price` opens it as `trade.browse` does. On the Compare tab the button shows with the `price` verdict.
- After review: `whatNow` gains `craft` (a craft under way) and `show` (typed numbers, nothing failing, gear not seen); "better than you wear" is said only of a slot with something seen in it; "Nothing needs fixing" is not said over lines Rook cannot judge, nor beside a killer he has words on; with the guide put away "Start" opens the Gear checker. Price it: an unidentified item is refused; two lines on one stat are one figure; a site "total" stat is floored on the item's whole total, implicit included; fractured, desecrated and crafted Modifiers are left out; with one or two Modifiers all are wanted; Uniques are filtered out of a Rare's search; the error beside the button belongs to the copy it happened on. Known and left: the link carries the query, not the sort (the site's own order applies, as for `trade.browse`).
- 314 tests.

## 0.32.0 (29 Nov 2026): scaling signals and Rook's book

- `scripts/import-pob-book.js` makes `data/book.json` from Path of Building's `src/TreeData/<version>/tree.json`: keystones, notables and ascendancy nodes by node number, with name and stat lines (tree 0_5: 33, 984 and 404; 208 KB). Run on the checkout at commit 601768b (10 Nov 2026).
- `src/core/pob-import.js` now returns `tree: {version, nodes}` (the active Spec) and `gems` (every enabled gem in every enabled group of the active skill set).
- `data/signals.json`: rules with `match` (regex on a passive's or an item line's wording), `gems` (names), and what they do: `raise`, `attribute`, `zero`, `fold`, `say`. `src/core/signals.js`: `findSignals(sources, rules)`, `applySignals(weights, hits, rules)` (zero wins over raise; folds last). Session: `_signalSources()` (gems, then passives by the book when the tree versions match, then worn items' lines), `_signals(weights)`, applied in `_resetWeights` on top of the suggestion, said in `weightNotes` and on `state.build.signals {list, unread}`; the page shows them under the Build line. Hand-set weights are the player's and are not touched.
- `test/signals.test.js` holds the acceptance test (Archmage, Eldritch Battery, Mind Over Matter, Arcane Intensity) and checks that every rule still matches something in the book: when the book is regenerated for 1.0 and a rule matches nothing, that test says which.
- The weights in the rules are judgements (a point of Life is 1), not sums.
- After review: rules are anchored to the whole line; `styles` binds a rule to attack, spell or minion builds (Archmage and "Spell Damage per…" are for spells; the style is the one the weights were suggested for, and an unknown style means the rule is passed over); `cancels` voids other rules (no Mana); `fold` sets a stat to exactly the other's weight; Mana-before-Life is three rules by how much is taken; `state.build.signals.applied` says whether the weights in use carry the signals (hand-set and guide weights do not), and the page says so; with Chaos Inoculation (the `no-life` signal, or Life of 1) the check-up passes Chaos and the killer says Chaos cannot hurt; `readTree` leaves out passives listed under `WeaponSet1/2`, `readGems` skips groups marked `removed`. Known misses, accepted: Rathpith Globe, Pillar of the Caged God, Facebreaker, Beidat's nodes, Ghostwrithe, jewels and granted passives.
- 312 tests.

## 0.31.0 (29 Nov 2026): the engine begins: gates and the survival calculator

Ryan accepted the design in `docs/design.md` (goal, seven principles, the engine's parts) after the research in `docs/research/engine-design-research-2026-11-29.md`.

- `src/core/survival.js`: `hitChange(before, after)` is (100 - before) / (100 - after) - 1 with the 75% maximum; `pointWorth(res)`; `survivalLines({stats, diffs, maxChanged})` gives sentences for Fire, Cold, Lightning and Chaos where a Resistance changes, and a hedged Life line from 3%. Nothing for an element whose maximum either piece changes. Session: `_survival(headline, candidate, equipped)` puts them on `lastComparison.survival` and on each listing point; the killer sentence gains what one more point is worth.
- Gates in `compareItems` (`gates: [{kind: attribute|spirit|wear, text, same}]`): an attribute under `Req…`, Spirit short of `SpiritUnreserved`, the piece's own attribute requirement unmet. With a gate an upgrade's verdict is `gated`. `rankListings`: a gated listing is not `upgrade`. keep-sell: kind `gated`. Crow line `gated`. Page: the verdict line, "Not yet" on a listing row, the gate first in a listing's detail.
- After review: a Resistance lost is no longer a gate (it blocked gloves with +136 Life over one point of Fire); a Resistance sentence is "about" only when the pool does not move, "at least" when Life, Energy Shield and Strength move the same way, and not said when they move against it; no Life line for Energy Shield characters or when Strength goes the other way; no Chaos line for Life 1 (Chaos Inoculation), and the killer says so; a figure above 75% is sized from itself; "to all Resistances" lines make nothing sized; the wear gate says what you would have with it on; a sceptre's own Spirit counts; an attribute requirement that may come from the piece replaced is not a gate; only a listing that scores higher carries gates; every gate is shown in a listing's detail.
- 307 tests.

## 0.30.2 (29 Nov 2026): the notes put right

Ryan: all versions have been run on his PC; the notes kept saying they had not. Every version to 0.30.1 is confirmed run on Windows over the live game (29 Nov 2026). The README's per-version "not yet run" lines now say so. From here on a version he has updated to counts as run; see CLAUDE.md, Working style.

## 0.30.1 (29 Nov 2026): licence

GPL-3.0-only: `LICENSE` (the FSF text, unchanged), `license` in package.json, a Licence section in the README naming what it does not cover (GGG's material, Path of Building's MIT data, the OFL fonts). Ryan chose it over MIT because it keeps forks free, which fits "no paywall". No code change.

## 0.30.0 (28 Nov 2026): what to do with a copied item

- `src/core/keep-sell.js` `whatToDo({item, comparison, unseen, mods, slotLabel, level, config})` gives `{kind: wear|later|price|leave|unknown, title, why, what}`: upgrade is wear (or later, when `requirements.level` is above the character's); a Unique, or `sellAt` or more Modifiers at tier `topTiers` or better in a family of at least `minTiers` tiers, is price; otherwise leave, with the free use by rarity, quality and sockets. Tiers come from `readMods` in craft-plan (Tier 1 is best); unread tiers are said to be unread. `data/keep-sell.json` holds the three thresholds.
- Session: `_modTiers(item)` (crafting data prepared once), `_whatToDo()`, `state.lastWhat`, `lastUnseen`; the note beside Rook gains the title for price and later. No verdict to wear a weapon judged against an empty Off Hand. Page: a box under the verdict on the Compare tab (not shown for wear).
- PoE2 facts used (early access guides, read 28 Nov 2026; recheck at 1.0): disenchanting Magic gives Transmutation Shards and Rare gives Regal Shards, ten to the orb; the Salvage Bench takes quality and sockets.
- After review: nothing is said about the piece already worn, a slot kept on purpose, or while the Crafting coach is working; only a tier the game itself stated counts as a top roll (`stated`), and "No top rolls" is said only when every Modifier was read; `lastUnseen` is cleared wherever the comparison is; the crow says `later` ("keep it for level N") instead of "put it on"; the box is not shown for a slot he has not seen, where the page already says so.
- 302 tests.

## 0.29.0 (28 Nov 2026): what keeps killing you, ask for help, a shorter Simple page

- **Killer.** `data/killers.json` (kinds: id, label, focus stat, name, say, unknown; askAfter, lifeBoost, cap). `Session.setKiller(kind|null)`, saved as `killer: {kind, at}`; `state.killer = {kinds, picked}` from `_killerView()`, whose sentence is filled with the player's own figure ({have}, {takes} = 100 - have) or the `unknown` line when Rook has no figure; at the maximum it says the fix is elsewhere. In `_needs()`: an element gets `focus {stat, target: cap}` (needs.js takes the larger of that and the act's figure), Chaos gets `targets.chaos = cap`, Big hits gets the act's Life times `lifeBoost`. Deaths are counted by area (`areaDeaths`); at `askAfter` in one area, with a build and no killer set, the crow says `killerAsk` once. Command `killer.set`.
- **Help summary.** `Session.helpSummary()` (throws without a build): about ten lines, no paths or names beyond the class. Command `help.copy` writes it to the clipboard on the press.
- **Simple page.** In panel-gear.js: with a next step and Simple (`!shows(state, 'scores')`), the other checklist lines and "Already fine" wait behind a link; the slot's section waits for `l.slotPicked` (set by a tile, "Find a fix", the start hint) unless the slot has listings or a search running; the signed-out note is not shown while the first-trade walkthrough is.
- After review: `picked.counted` and `picked.inVendor` say whether the fix really is a need just now and whether the vendor search asks for it, and the page claims only that; `extra` (the judgement sentence) and `shield` (Energy Shield builds) in the data; weights are suggested again when the kind changes, with a true reason in the note (`focus` in stat-weights); a Resistance is shown rounded down, so 74.5% is not "the maximum"; deaths count towards the question only once the log has named the character, the question replaces the passing remark, and is not asked again in a place where it was answered; the kind is dropped with the build; the summary says "about Act 3, going by level" when the act is a guess, lists the check-up's failures, and does not say "nothing wrong" over lines Rook cannot judge; `open-killer` opens the checklist itself; a window opened with a slot named counts as a slot picked.
- 297 tests.

## 0.28.0 (28 Nov 2026): game words, first trade, fewer words, one key by default

Ryan confirmed 0.27.0 over the live game (typed start, Ctrl+D, update.bat). The code now lives at github.com/AnarKits/rook; `main` is what `update.bat` fetches, work goes on a `work-*` branch until it is ready.

- **Glossary.** `data/glossary.json` (`terms`: term, also, exact, say) reaches the page as `state.glossary`. `src/renderer/js/terms.js` (`compile`, `find`, tested in `test/terms.test.js`) and `UI.markTerms(body, glossary)`, called at the end of `render()` in panels.js: the first hit of each term in a window body is wrapped in `<abbr class="term" title>`. Skipped inside buttons, links, inputs, headings, item names and anything with a title of its own.
- **First trade.** `tradeIntro(state, panel)` in panel-gear.js: four steps, the current one shown; done when signed in (or `l.tradeNoSignIn`), when any search has listings, when a Travel or Whisper succeeded (`l.tradeWent`, set in `note`/`say`), and by the last button (`settings.tradeIntro = false`).
- **Wording pass.** Strings only, in the panels, controls, checklist, upgrade-score, craft-plan, crow-lines and the Simple preset's blurb. Measured in Simple (words in the window body): start 184 to 153, gear 328 to 287, compare 124 to 109, coach 112 to 105, settings 183 to 153. Halving needs folding, not trimming.
- **Clipboard.** `clipboardMode` is `one` (default) or `key`; `watch` is gone and a saved `watch` loads as `one`. Off Windows main falls back to `key`. Nothing starts `ClipboardWatcher`'s timer any more; `check()` is called once per press.
- After review: words are not marked inside an SVG (the price graph lost its axis text), table headers or field labels, and a sentence can have more than one marked; only Travel and Whisper complete the walkthrough's third step; every install from before 0.28.0 is moved to the one key once (`settings.oneKey = 1`), since an old saved default looks the same as a choice; texts that said the one key had to be switched on, or that Rook notices a copy by himself, were corrected.
- 294 tests.

## 0.27.0 (28 Nov 2026): typed start, one-key copy, music removed

Ryan confirmed on 28 Nov that everything to 0.26.0 works over the live game. An audit (`docs/audit-2026-11-27.md`) and a review of GGG's rules followed; the rule changes are in CLAUDE.md. Built from them:

- **Typed start.** `Session.typeBuild({level, life, fire, cold, lightning, style})` makes a build with `typed: {at}`, source kind `typed`, no gear, and `config.resistancePenalty` set to the game's penalty at that moment (so `inGameResists` takes more off in later acts). `_emptySlots()` is empty and the checklist gets `empty: null, unseen: true` for it: no "slots" line, and weapon, damage and boots are `pass: null` with "show him" wording until an item is copied and marked worn (`equip.fromLast`). Page: `UI.typedForm` (controls.js; draft kept on `UI.typedDraft`), `characterStep` (panel-start.js), the top of the Build section and the slot notes (panel-gear.js). Command `build.type`. Preview: scene `typed` in the fixtures.
- **One-key copy.** `src/main/copy-key.js`: a PowerShell helper started on the first press; for each "copy" line it sends `^%c` with SendKeys once if the foreground window's title starts with "Path of Exile 2" and answers `sent`, after which main reads the clipboard once (150 ms later). `clipboardMode: 'one'`, hotkey `copyRead` (Ctrl+D). Refused off Windows. Unproven: the title, SendKeys while Ctrl+D is held, and whether the game takes synthetic keys at all.
- **Music removed** (spotify.js, its commands, card block, settings, tests). `spotify.json` in the data folder is deleted at start-up.
- Shelved by Ryan: screen reading (cost and size). Not doing: stash features (the stash API is PoE1 only, and new players have little stash).
- After review: a copied item for an unseen slot is never compared with nothing (`unseen` verdict, crow line `unseen`); the typed numbers are anchored to an act only once the log names it (`_penalty()`), and a figure past the maximum is kept as `…OverCap`; no Path of Building wording for typed builds. Copy key: one send per press (pending and held-key guards), `CopyKey.safeKey` (no Shift, not C), exact window title, the read after it is not forced (nothing new copied means nothing judged), the foreground title is logged when it is not the game, three helper deaths in a row tell the player and stop.
- 292 tests.

## 0.26.0 (27 Nov 2026): the design critique, fixed

Ryan asked for flaws in the design, got twenty-two, and said "Fix all of it". What changed is in the README. For whoever works on this next:

- `panels.js`: `WINDOW_WIDTH` (664) is the one width; a panel's own `width` is ignored. The head is drawn by `drawNav` from `UI.windows()` (`short || label`); `fitNav` adds `is-tight` when four names would clip (200% on 1080p). A page outside the list gets `.page-head` with a way back (`panel.local.from`).
- `layout.js`: `strips()` takes `{ room, frame, scale }` and widens the strip with the size on screen (cap 46% of the screen). `beside()` puts a short box level with Rook when he is perched in the lowest 40% at an edge; a tall box (his card) still opens upward.
- `crow.js`: `_clearOfWindow()` narrows what he says until it ends short of the window. The card's order is windows (hidden while a window is open), two notes, music, support.
- `panel-gear.js`: `gainSay()` words the verdict; `searchAndResults()` holds the fold (`l.open.tune`); `l.dollOpen` brings the slots back; `l.checkAll` shows the whole checklist. Chart colours follow the skin (`CHART`).
- `checklist.js`: each line has `problem`, two or three words, for the short list.
- `overlay.css`: the two blocks at the end ("after the design critique") override much of what is above them. A tidy-up that folds them into the earlier rules is owed.
- Declined: fixed window height. In part: Advanced is still folds within a fold.
- 287 tests. (Since run on Ryan's PC.)

## 0.25.0 (27 Nov 2026): type and finish
Ryan: "a run on the design flair of the windows themselves, maybe check font". Found: every serif was a system fallback (Palatino Linotype on Windows, something else elsewhere), so titles differed by PC and "small capitals" could only be faked. Done, all under :root.skin-exile at the end of overlay.css:
- src/renderer/fonts/: Alegreya, Alegreya Italic (variable weight), Alegreya SC Regular and Medium as woff2, cut down with pyftsubset to Basic Latin, Latin-1 and the punctuation Rook uses (about 136 KB in all); OFL.txt beside them. From github.com/google/fonts (ofl/alegreya, ofl/alegreyasc). overlay.html's CSP gained font-src 'self'. scripts/build-preview.js inlines the fonts into preview.html as data URIs.
- --serif becomes Alegreya first; --caps (Alegreya SC) is used for .panel-tab, .tab, .section-title, .slot-title, .item-name and the rarity-coloured names in listings and plans. --gold, --bronze-edge.
- Frame (inset double line, top light), head rule (.panel-head::after), section rule (::after on a section title that stands alone in .panel-body or .tab-page), buttons (gradients, inset highlight), tiles (inset shadow), .box and .check-fold grounds, .key-frontier in ember.
- Coach and Getting started are 440 wide (four small-capital names in the head).
Left for later: the pixel icons on the slot tiles and Rook's sprite still carry teal in places; the typing box (prompt.html, prompt.css) is still in the old colours; Settings could be three tabs.

## 0.24.0 (27 Nov 2026): the main skill; new default places
Ryan, from his own play: "the upgrades are suggesting weapons that have plus to a skill that isn't really a fit for your main damage skill gems." Cause: data/weight-presets.json gives every attack build 60 for both "# to level of all melee skills" and "...projectile skills" (and every spell build 50 for each element's spell levels); nothing knew the skill.
- pob-import.js readMainSkill(): <Build mainSocketGroup="N"> picks the Nth <Skill> of the active <SkillSet> under <Skills> (older files: directly under Skills); mainActiveSkill picks among its enabled gems that are not supports (gemId or skillId containing "Support"). build.mainSkill = {name, gemId} or null. Checked against PathOfBuilding-PoE2 src/Classes/SkillsTab.lua (Save) and Modules/Build.lua on 27 Nov 2026.
- data/gems.json (395 skills, 567 support names) from src/Data/Gems.lua by scripts/import-pob-gems.js: name -> {type, tags}. main.js readGems() (optional file).
- src/core/main-skill.js: mainSkillOf(main, gems) adds type and tags; fitToSkill(weights, skill, weaponClass, notes) puts to 0 every "# to level of all X skills" whose words (fire spell -> fire, spell) the skill's tags lack, and for a Spell with an element tag "#% increased E damage" of an element it lacks, with one note naming the skill. Without a skill: BY_WEAPON (Bows, Crossbows lack melee; maces and Quarterstaves lack projectile). Called from suggestWeights (not for a guide's totals). session._mainSkill(); getState().build.mainSkill {name, known, type}; panel-gear.js shows it on the Build line.
- _applyBuild with hand-set weights: a weight still at the style's suggested figure that the fit puts to 0 goes to 0; one the player changed is kept.
- fit.js needs weight > 0 for tech, so "skill levels" is no longer named for the wrong kind either.
- Limits: one main skill only (a build that deals damage with two kinds of skill should weight the second by hand); skills granted by items are not gems in the file; a guide's weights are not fitted. Not run on a real saved build yet.
- Defaults (Ryan: "Yes make those defaults"): dock 'inventory', perch {0.045, 0.745}, settings.placement 2. An install whose saved dock is 'auto' or missing and whose perch is the old 0.9, 0.78 or missing is moved once; any other keeps its places.

## 0.23.1 (27 Nov 2026): beside the Inventory
Ryan asked whether screenshots from the web could be used. Six full-size (1920x1080) screenshots from a PC Gamer tips article were looked at (stash and Inventory open; a vendor; a flask tooltip; the plain HUD); most other sites turn an automated browser away, and their blocks were left alone. Measured on them: the Inventory is the right 663 px of 1920x1080 (x 1257 to 1920), the stash the left 663 px, so 594 px stay free between them; the Life globe and flasks fill the bottom-left corner below y 860, the Mana globe and skills the bottom-right; a vendor's window floats at x 285 to 970. The game's windows are near-black stone with gold title plates, which the stone and bronze skin sits well beside.
- Found: with the defaults (window on the edge away from Rook, Rook at 0.9, 0.78) the window covers most of the stash and Rook stands on the bottom rows of the Inventory, the very place items are hovered.
- layout.js: INVENTORY = 663 / 1080 (of the screen's height); dockSide passes 'inventory' through; dockRect({side: 'inventory'}) puts the window's right edge at the Inventory's left edge, at most the strip's width and the room between, returns side 'left' with beside: true, and falls back to the left edge where there is under 300 px between. settings.dock 'inventory' (main.js sanitiseSettings; Settings "Opens on: Beside Inventory"). Not the default.
- Proposed to Ryan (done in 0.24.0): make "Beside Inventory" the default for the window, and move Rook's default perch to the left edge at about 0.045, 0.745 (under the stash's grid, above the Life globe: free in every screenshot). Mock-ups of both placements over the real screenshot were sent to him.

## 0.23.0 (27 Nov 2026): first pass of the facelift
Ryan: "run through the design... easier to use, better to look at for a facelift, and maybe start cleaning up the menus and placement of the windows to make it fit with Path of Exile 2 better." Every window was screenshotted in the preview at 1920x1080 and reviewed. Done:
- settings.skin 'exile' | 'feather' (SKINS in session.js; main.js passes it; app.js sets :root.skin-exile unless 'feather'). overlay.css: the hard-coded rgba(14, 23, 28, a) and #0a1114 became rgba(var(--ink-rgb), a) and var(--well), with --spine-a, --spine-b and --scroll, so a skin is a block of variables. The :root.skin-exile block is at the end of the file. Contrast measured: lowest text pair 5.07 (rust on hover). Settings: "Window style" segmented, under Rook's look.
- panels.js: the title dropdown (showSwitch, .panel-switch) is replaced by drawNav(): a <nav class="panel-nav"> of .panel-tab buttons from UI.windows(), redrawn on every render; a page not in the list (pob) shows its title as the lit tab. WINDOWS in crow.js have `short` names. Coach and Getting started are 400 wide.
- panel-gear.js checklistFold(): folded to .check-fold when results exist for the slot in view (panel.local.checkFold remembers a choice).
Found in the review and NOT done (for Ryan to choose):
- Placement against the game's own screen. Path of Exile 2 opens Inventory on the right and the stash, vendors and character sheets on the left; Rook's window docks on the edge away from Rook, so it covers one of them. Options: (a) default the window to the left and Rook to the left too, above the Life globe, leaving the Inventory clear for copying items; (b) a narrow "trading" width that fits the strip between the two game windows; (c) leave it. Needs his eyes on the live game: nothing was moved on a guess.
- The Gear checker is still one long page (build, checklist, vendor, slots, slot, listings). Next step would be to make the slot picture smaller once a slot is chosen, or to move the listings into a tab of their own.
- Settings is a long scroll with seven sections before Advanced; grouping into three tabs (Rook, Gear checker, Advanced) would shorten it.
- Rook's card repeats the window list that the head of the window now shows; it could lose it while a window is open.
- The slot tiles' pixel icons and the crow keep the old palette's teal in places (icons.js, looks.json); a bronze pass of the icons would finish the skin.

## 0.22.0 (27 Nov 2026): the full check-up; utility, tech, synergy; uniques after
Ryan: "set it up to check everything a build needs for a comprehensive setup, also I want the uniques to be checked but not to outweigh upgrades if the upgrades have utility, tech, or synergy combos."
- src/core/checkup.js checkup(): lines attributes, spirit, mana, accuracy, chaos, wearable, maxhit, in the checklist's own line shape. Session._checklist() attaches it as result.checkup; panel-gear.js checkupLines() draws it folded under the checklist card (panel.local.checkup). Targets in data/checklist.json `checkup` (hitChance 90; chaos null in the acts, 0 after: both estimates). maxhit has pass null and told true: it is never judged.
- needs.js: Chaos Resistance (targets.chaos, from the check-up's table) and Spirit (SpiritUnreserved under 0) are needs too.
- src/core/fit.js fitReasons(candidate, equipped, {data, signature, gaps, quiver, bowBoost}) and data/fit.json (utility and tech as regular expressions on stat keys; combo 2). Synergy: closes a gap (from the comparison's @need parts), `combo` or more of session._signature() (the style's weighted damage stats) with more than the worn piece, or the bow and quiver pairing.
- price-matrix.js rankListings: deal.unique, deal.fits, deal.after. With build.uniquesAfterFit every unique upgrade ahead of the last non-unique upgrade that has fits is moved to just after it, with a note; highlightDeals skips `after` deals; session._planFor leaves them out of the plan. settings.uniquesAfterFit (default true; toggle in Settings beside "Include uniques in searches"; main.js sanitiseSettings passes it).
- An independent review found the rule did not reach the page and that Synergy fired on nearly every upgrade; fixed with tests: panel-gear.js sorted() keeps `after` deals last when ordering by worth; buildMatrix, markFrontier and _start() skip them; a combination needs two signature stats the worn piece has none of (not a weapon's own damage lines, not an empty slot); a gap counts as a reason only when the piece brings half of it or more (GAP_SHARE), and is named once, not as utility too; utility and tech are named only for a stat with weight; the leech pattern no longer matches "slower"; maxhit names ties together, tells nothing when every side is even, and leaves the elemental sides out when Path of Building's penalty is not the character's (`elementalShifted`); the hit chance and Chaos lines say "Rook's rule of thumb" and "by Path of Building's reckoning"; "20% under the 0% wanted here" for a gap from under nought.
- Known and left: the check-up's totals (ReqStr, SpiritUnreserved, ManaCost, ManaUnreserved, HitChance, the MaximumHitTaken five) are all in PathOfBuilding-PoE2's BuildDisplayStats.lua, but no shipped sample build carries them, so those lines have run only on made-up totals. Whether Path of Building's Str still counts an item whose own requirement is unmet is not known. A guide's key unique that is not yet locked to its slot can be listed after like any other unique. "Craft or buy" still takes the cheapest better listing, unique or not. Uniques go after the last upgrade with a reason, however poor its value.
- This is my reading of Ryan's sentence: uniques stay in searches and on the list, and lose only their place and labels to upgrades Rook can give a reason for. If he meant something else (for instance that a unique's own lines should be weighed), this is the place to change.

## 0.21.0 (26 Nov 2026): needs before wants
Ryan: "is that the best we can do algorithmically?" then "go all out". Four parts, all behind settings.needsFirst (default true; the toggle is on the Stat weights tab; main.js sanitiseSettings passes it):
- src/core/needs.js needsFor({stats, targets, weights, config, bootsSpeed}): one entry for every stat with a target (Resistances and Life from data/checklist.json's row for session._stage().id; Str/Dex/Int against Path of Building's ReqStr/ReqDex/ReqInt; movement speed on boots), with have, total (past a maximum counted), target, short and extra. extra = weight x (factor - 1), and for attributes at least attributeRate - weight. data/needs.json: factor 2.5, attributeRate 3, searchFloor 0.4. A stat weighted 0 makes no need; Life is left out for a build with more Energy Shield than Life.
- upgrade-score.js: needRoom(needs, equipped) gives each need as the slot sees it (short with the slot empty); scoreItem adds a part "@need:<key>" worth extra x towardsGap(value, short), on the worn item and the candidate alike; compareItems takes build.needs, adds the "You are short of..." note and the attribute warning; splitGain() splits a swap into what adds up piece by piece and what moves a shared total.
- price-matrix.js planJoint(dealsBySlot, budget, {pools, split}): sets of purchases valued together (poolWorth: weight up to the maximum, extra up to the target), found by starting from planPurchases' answer and from nothing and making the best single change until none helps. session._planFor builds the pools (Resistances with a maximum when capResists is on, plus every need) and writes the notes from plan.totals; the old "a little overstated" note is gone. plan.gain is the set's worth together.
- stat-weights.js fromTotals(): HitChance, CritChance, Armour and Evasion from the build file adjust the suggested weights by data/weight-presets.json `fromBuild`, each with a note. suggestWeights({needsAware}) no longer weights a short Resistance up by 1.75 as well (it was counted twice). Stat names checked against PathOfBuilding-PoE2's BuildDisplayStats.lua on 26 Nov 2026 (Str, ReqStr, HitChance, CritChance, Armour, Evasion are all written to the file).
- trade-query.js planPasses({needs, typical, floor}): signed out and not quick, a first pass {needKeys, mins, minCount: 1} for the stats that are short; buildSearchBody puts each filter's min in the one count group. session._searchWeights adds the extra to a short stat's weight (signed in the site ranks with it). One more search and at most one more fetch per slot searched by hand, signed out; none for "Check every slot".
- State: getState().needs (what is short now) and trade.plan.totals.
- Three older tests set needsFirst false to keep testing the Resistance maximum, the three price bands and "where to start" on their own.
- An independent review of this feature found ten defects, all fixed with tests: a guide's piece was scored as if worn (`_wornScore(item, slotKey)` now scores it as the slot sees it; guide.js passes the slot); listings were not re-ranked when a target moved without the penalty moving; the weights note claimed "counts extra" where nothing was short (suggestWeights now takes `short`, and `others` for a guide's totals); a Resistance gap was claimed from totals whose penalty is unknown (dropped then); the gap search replaced the slot's link and count; slow boots counted as a need on every slot (the need is `only: 'Boots'`); the gap search's floor was above what low-level gear rolls (scaled by level / 45, never under 0.15); the toggle's hint when off; a plan note when the result passes a target below the maximum; a non-boolean needsFirst. Also: a CritChance of 0 is not a reading; Life and attribute totals in plan notes say "about"; a refused gap search no longer fails the whole search.
- Known and left: signed in, minScore is worked out with the boosted weight on all of the worn piece's stat, so a listing with less of that stat and more of others can be an upgrade to Rook yet be filtered out by the site (the Resistance maximum has the same blind spot). Switching needsFirst while weights come from a guide empties the search results, as capResists does. A quiver's bow boost multiplies a total that includes the need bonus. The planner missed the true best set in about 1.4% of 3,000 random markets (never worse than the old answer, never over budget).
Estimates to tune by play: the factor, the attribute rate, the fromBuild thresholds. Not done: reading the passive tree or skill gems (damage weights are still by weapon); Energy Shield builds get no Life or Energy Shield need.

## 0.20.1 (26 Nov 2026): review pass in Claude Code
First session in Claude Code. Three reviews of 0.20.0: code (main process, watchers, Spotify, trade client, craft plan), accessibility (the page, contrast computed), wording (every user-facing string). Fixed, each code fix test-first:
- panel-gear.js declared `planSection` twice (budget planner and the guide's next build); the later replaced the earlier, so "Best buys for a budget" threw on `state.guide.switch`. The first is now `budgetPlan`. test/shell.test.js has a test that fails on any top-level function declared twice in a page script. Confirmed in the browser preview before and after.
- craft-plan.js planFor counted lines of a plain Ctrl+C copy as Modifiers (the older crafting-engine.js guards with `facts.advanced`; the 0.19.0 planner did not). Magic and Rare items that are not an advanced copy now get kind 'cannot', headline "Rook needs the detailed copy.", detail null.
- craft-plan.js: the Chaos Orb check no longer says "N times in M" (odds Rook does not have); "Neither Modifier" is "Its one Modifier" when there is one.
- spotify.js: `_renew()` shares one token renewal between concurrent asks (Spotify rotates refresh tokens under PKCE); a renewal's answer is dropped if the player disconnected meanwhile; `expects(state)`. main.js: the callback listener answers 400 and keeps waiting when the state is not the pending one; spotify.json is flushed on quit (`spotifyStore`).
- main.js registerHotkeys: a key wanted by two of Rook's hotkeys is registered once, and the notice says so.
- CSS: .piece.is-worn and .vs.is-same opacity 0.62 -> 0.8; .tile-key #c27032 at 11px; .item-base opacity removed; three hard-coded greys use var(--lichen); scrollbar #567680; .link:disabled. panels.js: notice time grows with length (8 to 20 s); wanted Modifier has a title. Settings radio groups are named.
- Wording: see the README's 0.20.1 section. `src/renderer/js/panel-leveling.js` deleted (nothing loaded it).
- An independent review of this change set then found, and these were fixed too: the plain-copy guard caught orbs, gems and jewels (now Magic and Rare gear only, after the base is known, and it names the player's own copy keys via `o.copyKeys`); "Craft or buy?" was still priced from the line count when there was no plan (market is null then); a refused old renewal could wipe a fresh Spotify sign-in; two pobb.in mentions and two Leveling buddy passages in the README were left.
Found and left for Ryan to decide:
- Control edges (text fields, steppers, switches) are 1.6 to 1 against the window in the normal look; High contrast fixes them. Brightening them for everyone changes the look.
- See-through: coloured text falls under 4.5 to 1 over a bright scene at 0.8 opacity; 0.88 passes over light grey.
- Stand-alone text links outside rows are about 21 px tall (24 is the newer guideline).
- Keyboard use, when built: panels.js render() clears the body on every state change, so focus is lost; restore it by index.
- Still in the tree but never shown: the Leveling buddy's notices (crow-brain.js, behind levelingNotices), its 'open-leveling' action, its lines in data/crow-lines.json, and the `leveling` block in getState().
- "unique"/"Unique", "modifiers"/"Modifiers" and straight/curly apostrophes are mixed in about twenty strings.
Not done: the full security scan plugin (needs Ryan's go-ahead: it is long); nothing here was run on Windows or against the live game.

## 0.20.0 (22 Nov 2026): size on screen, wide screens, look
- Settings (top level, "Size on screen" section): uiScale 'auto' | 0.9 | 1 | 1.15 | 1.3 | 1.5 | 1.75 | 2 (UI_SCALES in session.js); frame 'full' | '21:9' | '16:9'; surface 'solid' | 'glass'; contrast 'normal' | 'high'. Bad values refused, hand-edited files cleaned on load; main.js sanitiseSettings passes them.
- main.js: `zoom`, autoScale(display) (height ≥2000 -> 1.5, ≥1400 -> 1.15, else 1), applyLook() sets webContents.setZoomFactor and sends {type:'display', autoScale, zoom, width, height}; called on page load, uiScale change and display-metrics-changed. cursorInWindow divides by zoom; askText multiplies the field rect by zoom. Fake Electron has setZoomFactor and getDisplayMatching (record.display).
- layout.js: FRAME, frameOf(screen, frame); strips/dockRect/snapPerch/beside accept room as a string or {room, frame}. panels.js, crow.js (this.room is {room, frame}; perch zones at the area's edges) and demo-world pass both. The preview applies the size as CSS zoom.
- CSS: :root.surface-glass; :root.contrast-high; .size-choices.
- Review findings: 4K at 100% scaling had small text (fixed by Auto 150%); ultra-wide put the window and Rook about 3,000 px apart (fixed by the middle area); Gear checker's "Next" moved above the checklist. All text passes contrast; a few text links are 21–22 px tall.

## 0.19.0 (22 Nov 2026): Crafting coach rebuilt, Leveling buddy removed
- data/crafting.json made by scripts/import-pob-crafting.js from a PathOfBuilding-PoE2 checkout (ModItem.lua, Essence.lua, Bases/*.lua). PoB is MIT; item data (c) GGG. PoE2 Modifier weights are not public (PoB2 and RePoE carry only 1/0); Rook shows what can roll and tiers, never odds.
- src/core/craft-plan.js: planFor (kinds build | improve | finished | restart | cannot | unknown; steps with orb, does, each, count, check; total), detailFor, baseForSlot; "wanted" = worth ≥ 30% of the best that can roll; Essence used when its Modifier is worth ≥ 60% of the best.
- Session `_craftPlan()` (memo `_craftMemo`; `_plan()`/`_planMemo` belong to the budget planner), `_nextCraft()`, `_priceList()`; state.coach.plan, next, spent, prices.
- Page: "The item you copied" | "What to craft next"; steps with costs and total; craft or buy; "Show the detail" (show.craftDetail: off in Simple); "Open Craft of Exile".
- Leveling buddy page removed; its notices behind settings.levelingNotices (false, not in UI); data/leveling.json stages still feed the Resistance penalty.
- Not checked live: plans on real copied items, Essence naming, the base pick.

## 0.18.x and earlier, in brief
- 0.18.1: Getting started leaves the window list once setupDone; "Path of Building, step by step" help page.
- 0.18.0: Widowhail judged by the worn quiver; Spotify symbols and progress bar; Windows setup file (built with makensis; unsigned); Getting started guide.
- 0.17.1: cheap orb prices fixed. 0.17.0: game-version staleness lines; crafting count saved; second review fixes.
- 0.16.0: staged guides. 0.15.1: first review. 0.15.0: orb prices, craft cost. 0.14.0: Resistances as the game shows them (penalty steps and damage targets are ESTIMATES).
- 0.13.x: vendor search, poe.ninja links recognised never fetched, pobb.in needs a contact, clipboard 'key' | 'watch', design review colours. 0.12.0 uniques in searches. 0.11.0 checklist. 0.10.0 presets, looks. Earlier: compare a copied build, Guide tab, Travel to Hideout, Spotify, donation button.

## Decisions on data sources
- Trade site: DECIDED by Ryan (21 Nov): keep searching inside Rook as before and stay under the site's request limits. Outside GGG's written terms; recorded in the README.
- Orb prices: shipped in a dated file, editable by hand and in the coach. Nothing fetched.
- poe.ninja: nothing fetched. pobb.in: only with a contact; `contact` in data/support.json is empty; Ryan's email is private.
- Clipboard: new installs read on Rook's key (Alt+Shift+C); Ryan's install stays on 'watch' until he switches.
- Craft of Exile: linked out only; its data not used. Path of Building's data shipped as crafting.json (MIT, credited).

## New-player ideas offered on 22 Nov (none built yet; Ryan to choose)
- Keep, sell or salvage: a one-line verdict on any copied item that is not an upgrade.
- Plain-language explanations of each orb and term on hover (Prefix, Suffix, tier, Essence, Exalted Orb...).
- A first-trade walkthrough: what happens after "Travel", how to buy from a merchant.
- A session recap in town: what changed, what was spent, the next goal.
- Keyboard use of Rook's window (it is mouse-only today).
- After the campaign: a short endgame primer (waystones, atlas), once 1.0's facts are out.

## Still open
- Life targets are unverified and look high late.
- Orb prices: Ryan's Currency Exchange figures would beat the shipped guesses.
- The setup file: first run on Windows; SmartScreen; settings carrying over. The zoom-based size: untried on Windows.
- PoB help wording checked against PoB2 itself.
- 1.0 (11 Dec 2026, Pacific time): acts 5 and 6, interludes removed, passive tree rebuilt, Shadow and Duelist, supports rebalanced, new economy. Patch notes not out on 22 Nov 2026.

## Next, in order
1. Ryan runs update.bat for 0.30.0, tries the size settings, the Crafting coach on real items, and the twenty-minute test; fix what fails.
2. Whichever new-player ideas Ryan picks.
3. The "1.0 data refresh" once GGG publishes the 1.0 patch notes; re-run scripts/import-pob-crafting.js once Path of Building has its 1.0 data.
4. Gem advice against the 1.0 facts.
5. Small things: Life targets; the clipboard offer for a next build; a trade stat id for the extra-arrow Modifier; prune the switched-off Leveling buddy code.
6. From Ryan, not blocking: a contact for pobb.in; the campaign play test; the suggestion cards in the design doc.

## Recheck at 1.0 (11 Dec 2026)
- data/game-version.json time; stat list, league, rates, orb-prices.json; trade link form, weighted search, category ids, travel request, unique searches, attribute limit.
- data/crafting.json (re-import from PoB 1.0 data); orb behaviour in craft-plan.js (Essence rules, Rare limits 3/3).
- Acts 5 and 6 and interludes in data/leveling.json and data/checklist.json; the stage order behind session._stage(); DEFAULT_SWITCH_LEVEL 65; base types; weapon classes in src/core/slots.js.
- Path of Building's `resistancePenalty` list and default; the wording in Getting started and "Path of Building, step by step".
- data/vendor-search.json words; copied item text format; town and hideout area codes; HUD position; Inventory layout; Widowhail's stat wording.
