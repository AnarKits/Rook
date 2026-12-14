# Rook

A small pixel-art crow that sits on top of Path of Exile 2 and helps: a gear checker that finds upgrades on the trade site, and a crafting coach. He keeps to the edges of the screen, shows one thing at a time, and marks what needs you with a “!” or a “?”. Version 0.25.0.

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

## Licence

Rook is free software under the **GNU General Public License, version 3** (see `LICENSE`). You may use it, copy it, change it and share it. If you share a changed version, you must share its source under the same licence: Rook stays free, and so does anything built from him.

Copyright (C) 2026 AnarKits and the Rook contributors. Rook comes with no warranty.

What the licence does not cover:

- **Path of Exile 2 and everything from it** (names, Modifier and item data, the look of the game) belongs to Grinding Gear Games. This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
- **Path of Building's data** (`data/crafting.json`, `data/gems.json`) is under the MIT licence of the Path of Building community.
- **Path of Building's calculator** (`engine/pob/`, in this experiment only): the part of Path of Building Community's PoE2 program that does the sums, copied unchanged, under its MIT licence (`engine/pob/LICENSE.md`, which also covers the small Lua libraries inside it).
- **LuaJIT** (`engine/win/luajit.exe`), the program that runs it: Copyright (C) 2005-2026 Mike Pall, MIT licence (`engine/win/LuaJIT-COPYRIGHT.txt`). Built from its unchanged source; `engine/win/BUILD.md` says how.


- **Prices** in Rook's published price file are poe.ninja's, used as its API page allows.
- **Path of Building's data** (`data/crafting.json`, `data/gems.json`, `data/book.json`) is under the MIT licence of the Path of Building community.
- **The Alegreya typefaces** (`src/renderer/fonts/`) are under the SIL Open Font License 1.1 (`src/renderer/fonts/OFL.txt`).

## Getting Rook, and a newer Rook

**The setup file (the easy way).** On Rook's page on GitHub, open Releases (github.com/AnarKits/Rook/releases), download `Rook-Setup-<version>.exe` and run it. It installs Rook for your Windows account only (no administrator needed), with a desktop and Start Menu shortcut and an entry under "Installed apps" to remove him. Rook is not signed with a paid certificate, so Windows may say "Windows protected your PC": choose "More info", then "Run anyway".

An installed Rook looks at that page once each time he starts. If there is a newer version he says so, and Settings shows what changed with one button: "Install it and restart Rook". He fetches the setup file, checks it against the checksum published with it, closes, installs and comes back. Your settings are kept. "Skip this one" stays quiet until the version after, and the look can be switched off (Settings, About). The tray menu has "Check for a newer Rook" too.

**The source folder (as before).** Double-click `update.bat` in Rook's folder (close Rook first). It downloads the newest source from Rook's page on GitHub (github.com/AnarKits/rook), copies it over what is there, and starts Rook. Your settings live in `%APPDATA%\Rook` and are not touched; a file in `data\` that you changed by hand is replaced. It runs only when you double-click it: Rook never looks for updates by himself. New on 28 November 2026 and not yet run on a real PC.

The first time, download the source from that page (Code, Download ZIP), unzip it, and run `start.bat`.

## THIS IS AN EXPERIMENT (0.46.0-pob.13)

This copy of Rook is 0.35.0 plus one trial: **Path of Building's own numbers for an item you copy.** It is not the usual Rook; it lives in its own folder (`rook-pob`) and shares your settings.

- **What it does.** When your build came from Path of Building (your saved build file, or a build code) and you copy an item that fits a slot, the Compare tab gains one sentence a moment later, for example: "For your build: 9% more damage, 4% less survival (Path of Building's numbers)." Damage is your build's main skill; survival is how much of a beating the whole character takes before dying, with Life, Energy Shield, Resistances, Armour and Evasion all counted. Under 1% is "no real change". Nothing else in Rook changes.
- **How.** Rook carries his own copy of Path of Building's calculator (about 34 MB in the `engine` folder) and a small program that runs it, `luajit.exe`. It starts the first time it is needed and stops by itself after two minutes with nothing to do. It uses no internet, and it never reads or changes your own Path of Building.
- **When there is no sentence.** With numbers you typed in (no passive tree, no skills), with no build, for an item Path of Building cannot read, or whenever a number is not sound, Rook says nothing extra. He does not guess.
- **To try it:** double-click `try-pob.bat` (it fetches this experiment into `rook-pob` and starts it). Follow your saved build from Path of Building in the Gear checker, hover an item in the game, press **Ctrl+D**, and open the Compare tab. Look for the sentence that starts "For your build".
- **What to report back:**
  1. Does the sentence appear? If not, the reason is in `rook.log` (tray icon, Open the data folder): the lines that start "Path of Building engine".
  2. How long after copying does it appear? (The first copy should take about three seconds; later ones should be near instant.)
  3. Does Windows or your antivirus complain about `luajit.exe`?
  4. In Task Manager, how much memory does "luajit" use while you are copying items? (Expected: about 250 MB, and gone two minutes after the last copy.)
  5. Do the numbers look right against what Path of Building itself shows when you paste the same item there?
## What changed in 0.46.0

- **A cleaner listing.** Open a listing in the Gear checker and it now reads like one on the trade site: the item's own lines, any warning, one reason, then the way to buy. The game-style card with the name a second time is gone, and the stat-by-stat table and further reasons are behind one line at the bottom.
- **"Best value", "Biggest upgrade" and "Cheapest" now reorder the list when listings are priced in Divine or Chaos Orbs.** With no exchange rate set, Rook could not turn those prices into Exalted Orbs, so every order came out the same. He now uses his published prices (poe.ninja's figures) for your league when you have set no rate of your own, and says so under Exchange rates; a rate you put in is used instead.
- "Cheapest" puts a listing Rook cannot price last, and the bigger upgrade first between two at the same price.

## What changed in 0.45.0

- **Copy an orb and Rook says what it does and whether to use it or keep it.** One sentence each, before what it is worth: "Turns a Magic item into a Rare one, keeping its Modifiers and adding one. Use it on a Magic item whose two Modifiers you already like." It covers the crafting orbs, the quality items, essences, runes, soul cores, omens, shards and uncut gems.
  - The advice is a judgement for a first run through the campaign, not a rule. Every sentence is in `data/orbs.json` and can be changed there.
  - Checked against Path of Exile 2 at 1.0 on 11 December 2026 (the file says against what). Orbs that exist only in the first game have no entry.
  - No new switch or screen: it is the same small note that already showed the worth.

## What changed in 0.44.0

- **A slimmer Gear checker in Simple.** The Upgrades tab now opens with one thing to do: Rook's "Next" with its one gold button, the "Coming up" warning, and your gear. It fits the window without scrolling (it was more than half as tall again).
  - "More: 4 other goals, the full check-up, vendor search" holds the rest, with "What kills you".
  - A slot's search appears when you press its tile or Rook's Next button, not before; the first-trade steps appear with it, under the search button.
  - Only one gold button shows at a time.
  - Standard and Full are unchanged.

## What changed in 0.43.0

- **Prices now come from poe.ninja, by way of Rook's own page, league by league.** poe.ninja lets tools use its price data if they go through their own middleman rather than calling from players' PCs, say who they are, and keep the volume down. So a job on Rook's GitHub page reads poe.ninja once an hour and republishes one file; your copy of Rook reads only that file, once when he starts. Each league has its own list, and Rook uses only the list for the league you have chosen: a price from Standard is never shown for another league. Thanks to poe.ninja (poe.ninja/poe2/economy).
- **0.42.0's prices were unsound and are gone.** They were worked out from the game's raw Currency Exchange feed, and a check against poe.ninja showed some far off (a Regal Orb 17 times too cheap) where few people trade a pair directly.
- **Copy anything that stacks and Rook says what it is worth.** An orb, an essence, a rune, an omen, an uncut gem, a catalyst (about 590 things): "Worth about 12 Exalted Orbs each, about 36 Exalted Orbs for these 3. (poe.ninja, Standard, 2026-12-09.)" For cheap things: "About 100 of these make 1 Exalted Orb". When few are traded he says the figure is rough; when his file has no price for it in your league he says nothing about worth.
- **"Read what I'm wearing".** One button on the Gear checker, then hover each piece you wear in game and press the copy key on it, in any order: Rook puts each in its slot himself, with no clicks in between. (The game offers no way to read all gear in one go within its rules, so this is the quick version of it.)
- `docs/research/site-rules-2026-12-09.md`: what each Path of Exile 2 site and tool allows, with the pages that could not be read.

## What changed in 0.42.0

- **Orb prices from the game's own Currency Exchange.** Grinding Gear Games publish what is traded on the Currency Exchange, hour by hour. A job on Rook's page reads that every six hours and makes one small price file; Rook reads the file once when he starts. The Crafting coach then says "Costs use the Currency Exchange's prices from 9 December (Standard)". A price is what actually changed hands (Exalted Orbs paid, divided by orbs bought), your own figures still win, and with no file for your league the shipped prices are used as before. A player's copy never asks the game's feed itself, and nothing is taken from poe.ninja.
- **Less clutter** (from a pass over every screen):
  - Comparing an item in Simple shows the verdict, what it does to your survival and the button; the rest is under "The item, line by line".
  - "Quiet" is gone from "How much Rook shows": it was Standard with less talk. If you were on it you are on Standard, as quiet as before.
  - Sign-in and "Listings open in" live in one place (Gear checker, Trade site), not in Settings as well.
  - Rook's perch settings show only when he is always on screen.
  - The "Hide or show everything" key is gone (his own key puts him away); "Read what I just copied" is listed only with "Two keys".
  - Getting started links to the Path of Building page instead of repeating its seven steps.
  - The Crafting coach's foot in Simple is "Help" and "More".
  - The switch "List uniques after upgrades that fit" is gone; they are always listed after.
  - Old commands and settings from removed features were taken out.

## What changed in 0.41.0

- **A setup file, published with every version.** `Rook-Setup-<version>.exe` is now built on GitHub's own machines for each release and put on Rook's Releases page, with its checksum. No more unzipping a folder.
- **Rook tells you when there is a newer Rook, and installs it for you.** One look at his own page when he starts; a notice if there is one; in Settings, what changed and "Install it and restart Rook". Nothing is installed without that press. A copy run from the source folder is told to use `update.bat` instead.
- **"Skip this one"**, **"Check for a newer Rook"** (Settings, About, and the tray menu) and a switch for the look at start.
- **"Start Rook when Windows starts"** (Settings, About; installed copies only; off unless you switch it on).
- Removing Rook from "Installed apps" also removes the start-with-Windows entry.

## What changed in 0.40.0

- **Smoother scrolling.** Rook's window no longer redraws itself whole on every scrolled frame (a shadow effect was the cause), and it stopped re-measuring its tabs on every turn of the wheel.
- **Goals, not requirements.** The checklist is now "Goals before Act 3 is over", counted as "1 of 6 met", and a goal not yet met shows an open ring instead of a cross. Its "?" says these are goals for an ordinary build: one made around something else (Energy Shield with 1 Life, a large pool of effective health) can leave a line unmet on purpose.
- **"Still stuck? Copy a summary" is gone** from under "Copy vendor search".
- **The Crafting coach says a price once.** Costs are counted in Exalted Orbs, so "3 × Exalted Orb" no longer has "3 Exalted Orbs" beside it. Other orbs still show what they cost, and the total stays. (To hide every cost: Settings, Advanced, What is shown, Crafting costs.)

## What changed in 0.39.0

Ryan's list after trying 0.38.0.

- **Ctrl+C shows Rook an item.** Hover an item in game and press Ctrl+C. Rook answers by pressing the game's own copy-with-details key (Ctrl+Alt+C) once and reading the item, exactly as Ctrl+D did. In every other program Ctrl+C copies as it always has: Rook hands the press straight back. An install still on Ctrl+D is moved to Ctrl+C once; pick any other key in Settings, Advanced, Hotkeys, and it is kept.
- **Move the window, and resize it.** Hold the left mouse button on the top of Rook's window and drag to move it anywhere. Drag any corner to make it larger or smaller. It stays where you leave it. The ⇄ button (or Settings, Advanced, Window, "Put it back at the edge") returns it to the edge of the screen at its usual size.
- **A transparency slider.** Settings, Advanced, Window. It replaces Solid / See-through, and stops at 60% so the text stays readable.
- **A colour wheel.** Settings, "Colour scheme": press or drag on the ring and the windows take that colour as you go. It replaces the two window styles. "Rook's own bronze" puts it back. The button to press next stays ember, and better and worse keep their own colours.
- **"Your gear" stays open.** The picture of your slots and the slot's own section are on the Gear checker from the start, and no longer fold away when a slot has listings.
- **Settings in a new order.** "How much Rook shows" comes first, then "Size on screen". The window's options (when Rook is on screen, transparency, contrast, which edge, room at the edges) are together under Advanced, Window.
- **Choose the Modifiers you want** (Crafting coach, under the plan for the item you copied). Pick from the Prefixes and Suffixes that can still roll on that item, and Rook gives the surest way to each, in order, with the cost: an Essence where one guarantees it ("guaranteed, with Lesser Essence of the Body"), otherwise the orb that can roll it.
- **Why there is no percentage.** The game does not publish how likely each Modifier is in Path of Exile 2, and Rook's data only says whether one can roll. So for a random orb he gives what can be checked: "one of 10 Prefixes that can roll here", and that each try costs one orb. That is a count, not a chance, and he says so.

## What changed in 0.38.0

A tidier look: the how-to sentences are behind a small "?".

- **A "?" beside each feature.** The sentences that used to sit under buttons and settings ("Then at the vendor: Ctrl+F, Ctrl+V", what "Price it" opens, what each switch does) are now behind a small round "?" beside the thing they explain. Rest the pointer on it to read how that part of Rook is used; click it to keep it open, click anywhere else to put it away. It is on the gear search, the vendor search, "Price it", the buy buttons on a listing, the "What kills you" question, the Crafting coach's plan, the exchange rates, and every row and switch in Settings.
- **What stays in view:** Rook's verdicts, the one line of reason with each, results, and warnings. Only "how to use this" moved.
- **A fault put right.** Since 0.35.0 a lost bracket in the style sheet left the newer parts unstyled (the "Next:" card, the lines about how your build scales, the build you follow). They are drawn as intended again, and a test now counts the brackets.

## What changed in 0.37.0

The first part of the 1.0 refresh, from GGG's patch notes (posted 7 December 2026).

- **Six acts, no Interludes.** Rook's campaign now runs Act 1 to Act 6 and then maps. The Interludes, their areas and their rewards are gone from his lists, so he no longer tells you about a reward that does not exist.
- **Acts 5 and 6 are estimates for now.** The patch notes do not say what a character should have there or where the Resistance penalty steps fall, so Rook goes by your level, as he did in the Interludes, and words it as a reading ("Around level 60"). These will be checked in game.
- **He says when his data is older than the game.** From the release on 11 December, a line under the Build line reads "Rook's game data is from before 1.0: some passives, gems and modifiers may be missing or changed." It goes away once his lists are refreshed from a Path of Building made for 1.0.
- **The Death Recap.** Where Rook asks what keeps killing you, he now points at the game's new Death Recap.
- Still to come when Path of Building has its 1.0 release: the new passive tree, gems, base items and craftable modifiers; and, once seen in game, the new areas' rewards.

## What changed in 0.36.0

- **Rook reads the build you follow in game.** Since patch 0.5 the game has its own Build Planner, and guide sites (and Path of Building) can hand you a build file for it. Press **Use the build I follow in game** (Getting started, step 2; or Gear checker, Build), pick the file, and Rook knows the build you are following: its skills, its planned passives, and what its author wrote about each gear slot. No Path of Building needed.
- **What he does with it.** He names the build ("Following: Archmage Spark Stormweaver, by …"), takes its main damage skill and sets the stat weights for it, and spots a build that scales off something unusual: for a Mana-stacking plan, Mana counts as damage and he says which gem and passive make it so. In the Gear checker each slot shows the author's own note: "From the build you follow: …".
- **It is the plan, not your character.** Rook never takes Life, Resistances or any number from the file, and never says you have a passive or skill because the plan lists it: he says "the build you follow". Where the plan later takes something that would make a stat worthless (Chaos Inoculation, say), he tells you and leaves your weights alone, because he cannot know when you take it. Weights you set by hand are never changed. If you also use Path of Building, that still says what your character has, and the build file only adds the slot notes.
- **Read only, and only when you ask.** Rook looks in Documents, My Games, Path of Exile 2, BuildPlanner when you press the button, reads the one file you pick, once, and never changes or writes anything there. If the file is newer than Rook's data he says so and leaves out what he does not know.
- Not yet run on a real PC over the live game.

## What changed in 0.35.2

- **A two-handed weapon is compared with your main hand.** Copying a bow (or any two-hander) while your off hand was empty could have Rook weigh it against the empty off hand, which made anything look like a gain. He now weighs it against the weapon you hold. Only a character already holding two-handers in both hands has one weighed for the off hand.

## What changed in 0.35.1

- New: `try-pob.bat`. It fetches an experiment into its own folder (`rook-pob`, beside Rook's; your usual Rook is not changed): **Path of Building's own calculator inside Rook.** With a build imported from Path of Building, copy an item and the Compare tab adds one sentence such as "For your build: 9% more damage, 4% less survival (Path of Building's numbers)". It is a bigger download (about 40 MB). The calculator is a small helper program (`luajit.exe`) that starts when you copy an item and stops after two minutes with nothing asked. What to tell us: does the sentence appear, how long after copying, does Windows or antivirus complain about `luajit.exe`, and how much memory "luajit" uses in Task Manager.

## What changed in 0.35.0

- **Rook is only on screen when you call him.** The experiment is now the real thing. **Shift+Tab** brings Rook and his window up as you left them (the same window, tab and slot); **Shift+Tab again** puts everything away, and nothing of his is on screen. While put away he shows himself for a few seconds when he has something to say (an item you copied, a question after several deaths); rest the pointer on him then and the overlay comes up. To have him perched all the time as before: Settings, Window, "Rook on screen: Always".
- **The one next thing follows you between windows.** If the thing most worth doing is in the other window (a craft under way while you are in the Gear checker, say), a "Next:" line at the top says so, with a button to go there.
- **Less about flasks.** The Life flask line in the check-up shows only when your flask is behind what your level allows, in one sentence. A flask that is fine, unknown or Unique takes no room.
- `try-hud.bat` is gone (its experiment is in). If you have a `rook-hud` folder beside Rook's, you can delete it.

## What changed in 0.34.0

- **Rook grows quieter as you get better, when you say so.** There is a fourth choice under "How much Rook shows": **Quiet**, for players who know the game. He shows what Standard shows, and speaks only when it matters: a clear upgrade, a piece that would switch something off, a question after several deaths. Everything else waits until you look.
- **He offers the next stage once, and never switches by himself.** On Simple, after you have shown him forty items and finished your first trade (or put the walkthrough away), he asks: "You seem to have the hang of this: want to see the numbers too?" with a button for Standard. On Standard, after a hundred and fifty items, he asks whether to say less, with a button for Quiet. The item you copied still gets its own answer first. Say nothing and nothing changes; he does not ask again, but the offer waits in Settings under "How much Rook shows" until you take it or say no thanks. The numbers are in `data/overlay-presets.json`.
- **How much he says is part of a stage.** Change his loudness by hand (or hush him) and Settings shows "Custom", as it does for any other switch a stage sets.
- **Your Life flask is in the check-up.** If your build file shows a Life flask a tier or more behind what your level allows, Rook says so: "Yours is a Medium Life Flask; from level 23 you can use a Giant one." The fix costs gold at a vendor, not orbs. A Magic flask is read by the size in its name; a Unique one is not judged. Without a build file he does not judge it.

Choosing a stage sets how much Rook says of his own accord; a loudness you set yourself under Settings, Advanced is kept until you choose a stage again.

## What changed in 0.33.0

- **Rook always has one answer to "what now?"** His card opens with it: "Next: Fill your empty Off Hand. Anything worn there is a gain, and cheap at a low level." with a button that takes you there. It follows what has happened: with no character yet it is "Tell Rook about your character"; a craft under way comes first; then the fix for what you have said keeps killing you; otherwise the checklist's next step; then an upgrade a search already found; and with nothing to fix, how to put him to use. From typed numbers, with nothing failing, he asks to be shown the gear he has not seen, and does not say all is well. He does not claim an upgrade over a piece he has never seen.
- **"Price it on the trade site."** When Rook's verdict on a copied item is "Might sell: price it first" (or it is a Unique), a button opens the trade site with a search for items like it: a Unique by its name, anything else by its type and its own Modifiers at four fifths of their rolls, with one of them allowed to be missing when there are three or more, and Uniques left out. The site runs the search in your browser; Rook sends no search of his own for it (the first time, he fetches the site's list of stat names, as his other searches do), and shows no price. What they are listed for is a guide, not a promise.

## What changed in 0.32.0

**Rook recognises how your build scales when it is not the obvious way.** This is the third part of his engine, and the Mana-stacking build is what it was built against.

- From a Path of Building file Rook now reads your passives and every gem you use, not only your gear and totals. Your passives are numbers in the file; a new data file, "Rook's book", turns them into names and wording.
- He looks for wording that makes one stat count as another, on your passives, your gems and the items you wear. Eight rules to begin with:
  - Mana as damage (the Archmage gem; "Spell Damage per 100 maximum Mana"), for a build of spells only: Archmage does nothing for a bow
  - Mana that takes hits before Life: all of each hit (Mind Over Matter), Elemental damage only, or a small share, each said and weighed for what it is
  - Life and Chaos Resistance that do nothing (Chaos Inoculation). Rook then stops asking for either, and no longer offers Chaos as what might be killing you
  - no Mana at all (Blood Magic), which makes the Mana rules void
  - an attribute as damage ("Spell Damage per 10 Strength"), for the kind of build the wording names
  - Energy Shield that becomes Mana (Eldritch Battery): worth exactly what Mana is to you
- When one is found he weighs gear accordingly in every search and comparison, and says so in one line under the Build line, naming what does it: "Maximum Mana counts as damage for you (Archmage and Arcane Intensity)."
- It is a direction, not a size. Rook cannot say whether 40 Mana beats 12% Spell Damage, only that Mana now counts, and the note on the weights calls it a judgement. For exact figures there is Path of Building itself.
- If you have set stat weights by hand, or follow a guide's, Rook says what he found and that he has left your weights as they are.
- Passives you have given to one weapon set only are left out, since they are on half the time at most.
- A build saved for another version of the passive tree than Rook's book is for is not guessed at: "Your passives were not read", and the gems still count.
- The rules are in `data/signals.json` and can be edited. They were checked against today's game data and will be regenerated after 1.0, when the passive tree is rebuilt.

Typed-in characters get signals only from the items they have shown Rook, for now.

## What changed in 0.31.0

The first two parts of Rook's new engine (the design is in `docs/design.md`).

- **How much bigger a hit you would survive.** When an item changes a Resistance, Rook now says what that is worth as a sum of your own figures: "You would survive a Fire hit about 28% bigger." It is on the Compare tab and in a listing's detail. This one is arithmetic, not a judgement: at 41% Fire Resistance 59% of a hit gets through, at 54% it is 46%, and 59 divided by 46 is 1.28. When the same piece also adds Life it says "at least"; when it takes Life, Energy Shield or Strength away, Rook says nothing of the size, because the two pull against each other and that is not a sum he can do. Life itself is hedged ("at least 8% more Life"), because increases elsewhere on your character multiply what an item adds. Armour, Evasion and Energy Shield are given no size: Rook only knows their formulas second-hand, and a wrong size is worse than none.
- **"What keeps killing you?" says what one more point is worth.** "One more point lets you survive a Fire hit about 1.7% bigger." It grows the nearer you are to the maximum, which is why the last points matter most.
- **Gates: nothing is called an upgrade if it would switch something off.** A piece that scores higher but would
  - drop an attribute under what your gear and gems need,
  - leave your Spirit short of what your skills reserve, or
  - need more Strength, Dexterity or Intelligence than you would have with it on

  now gets "Scores higher than your Gloves, but do not wear it yet", with the reason, and "Do not wear it yet" under "what to do with it". In a search such a listing is no longer offered as an upgrade: it is marked "Not yet" and listed after the ones you can wear. A Resistance lost is not treated this way: that is a trade, which Rook weighs and warns about as before.

The research behind the design is in `docs/research/`.

Also new: `try-hud.bat`. It fetches an experiment (Rook as an overlay you call up and put away with one key, with nothing on screen in between) into its own folder beside this one, and starts it. Your usual Rook and `update.bat` are not touched.

## What changed in 0.30.2

No change to Rook himself: the notes are put right. **Every version up to this one has been run on the owner's PC, on Windows over the live game** (confirmed 29 November 2026). Each version's notes below said, truthfully on the day they were written, that it had not yet been run there; those lines now say that it since has.

## What changed in 0.30.1

Rook has a licence: the GNU General Public License, version 3 (the `LICENSE` file). No change to how Rook works.

## What changed in 0.30.0

**What do I do with this?** When you show Rook an item that is not simply an upgrade to put on, he now says what to do with it. On the Compare tab, under the verdict:

- **Keep it for level N.** Better than what you wear, but you cannot wear it yet.
- **Might sell: price it first.** Not for you, but two or more of its Modifiers are top rolls (Tier 1 or 2), so another build may want it. Rook says plainly that this is a rule of thumb: he does not know prices and never shows one. A Unique always gets "Price it before you get rid of it".
- **Not for you**, with the use that costs nothing: disenchant a Rare for Regal Shards or a Magic item for Transmutation Shards (ten make the orb), take one with quality or a socket to the Salvage Bench, or sell it for gold.
- With typed numbers and a slot he has not seen, he says so instead of guessing, and still tells you if it looks worth pricing.

The note beside Rook adds "Keep it for level N" or "Might sell: price it first" when that is the answer; otherwise it stays as short as before. Only a tier the game itself states counts as a top roll, so Rook needs the Modifier detail that his copy key (Ctrl+D) asks the game for; without it he says he cannot tell. He says nothing about the piece you already wear, or a slot you told him to keep.

The thresholds are in `data/keep-sell.json`. The vendor facts are from early access guides and will be rechecked at 1.0.

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Checked by tests and in the browser preview. Not yet run on Windows or over the live game.

## What changed in 0.29.0

For the player who keeps dying and does not know why.

- **What keeps killing you?** Under the checklist: "Dying a lot? What kills you:" with Fire, Cold, Lightning, Chaos, Big hits and Not sure. Pick one and Rook says what it means for your own numbers ("Your Fire Resistance is 41%, so 59% of every Fire hit gets through. At 75% only a quarter would."), and counts the fix for more in every search and in the vendor search until you press "It has stopped". For Big hits the answer is Life, and Rook says plainly that this one is a judgement. After three deaths in one area Rook asks, once.
- **Ask other players.** "Still stuck? Copy a summary to ask other players" puts a few lines on the clipboard: class, level, where you are, Life, Resistances, weapon, what kills you and what Rook's checklist says is wrong, ending in "My question:". Nothing about your account or your PC is in it. Paste it on the forum, Reddit or Discord.
- **A shorter Gear checker in Simple.** The checklist shows the one next thing, with the rest behind "4 more things to look at after this". The slot's own section waits until you pick a slot. The sign-in note is left to the first-trade walkthrough. The first view went from 287 words to 207 (it was 328 before 0.28.0).
- The kinds of damage, what Rook says for each, and how many deaths before he asks are in `data/killers.json`.

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Checked in the browser preview and by tests. Not yet run on Windows or over the live game. The game's own Death Summary arrives with 1.0 on 11 December; Rook does not read it, so you tell him what it shows.

## What changed in 0.28.0

Three things for the new player, and the one key becomes the way.

- **Game words explained.** The first time a word like Resistance, Modifier, Exalted Orb or Instant Buyout shows in one of Rook's windows it has a dotted underline: rest the pointer on it for one plain sentence. Twenty-nine words so far, in `data/glossary.json`, which you can edit.
- **Your first trade, one step at a time.** The "New to trading?" box is now a walkthrough that shows only the step to do next and ticks each one itself: sign in (or skip), search for one piece, go to the seller (what Travel and Whisper each do), put it on and show Rook. It stays until you press "Done: my first trade" or put it away.
- **Fewer words.** Rook says one sentence at a time now (57 of his 75 lines were shortened), and the paragraphs in Getting started, the Gear checker, the Crafting coach and the top of Settings were trimmed. Honest measure: 6 to 20% fewer words on each screen, not the half aimed for; most of what is left is labels and numbers.
- **Ctrl+D is how you show Rook an item.** Ryan ran the one-key copy over the live game on 28 November and it works, so it is the default for every install. "Two keys" (the game's copy key, then Rook's) stays as the fallback in Settings, Advanced, Game and build.
- **Rook no longer watches the clipboard.** The "By himself" way, which looked at the clipboard several times a second, is removed: the game's makers allow one read for each key you press. An install that used it moves to the one key.

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Checked in the browser preview and by tests. Not yet run on Windows or over the live game.

## What changed in 0.27.0

Two things from the audit, and one thing gone.

- **Start without Path of Building.** Open your character sheet in game, type five numbers (level, Life, Fire, Cold and Lightning Resistance), say whether you fight with a weapon, spells or minions, and the checklist works. It is step 2 of Getting started and the first thing under Build in the Gear checker. Path of Building is still there for those who want Rook to read their gear and skills too.
  - Rook only knows what you have shown him. A slot he has not seen says "not seen", never "empty", and the weapon and boots lines ask to be shown the item instead of failing. To show him one: hover it in game, copy it, and choose "I'm wearing this" on the Compare tab.
  - The numbers belong to the act you typed them in, so when the next act takes more Resistance, Rook takes more too. If a Resistance shows a second figure in brackets, type that one. Type them again when your gear changes.
  - An item you copy for a slot Rook has not seen is not called an upgrade: he asks whether it is what you wear.
- **One key to show Rook an item (a trial, off by default).** Settings, Advanced, Game and build: "One key". Hover an item and press Ctrl+D: Rook presses the game's own copy key for you, once, and reads the item. One press, one action (a held key counts once), only when the game is the window in front, and the key cannot be one with Shift or the game's own copy key: this is what the game's makers allow for macros. It is the only thing Rook ever sends to the game. Windows only, and **never yet run on a real PC**: if nothing happens, switch back to "When I press his key" and tell me what `rook.log` says.
- **Music is gone.** The Spotify controls on Rook's card, their settings and their sign-in are removed; Rook no longer contacts Spotify at all, and a saved Spotify sign-in from an older version is deleted at start-up.
- Getting started now says "a couple of minutes", and telling Rook about your character comes before choosing how much he shows.

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Not seen on Windows or over the live game. The typed start was checked in the browser preview; the one-key copy only by tests against a stand-in for Windows.

## What changed in 0.26.0

The fixes from the design critique: twenty-two flaws, all answered (one in part, one declined, both named below).

- **One window, four names.** Every window is the same width, and the head always reads Gear checker, Crafting coach, Settings, Start, in the same size and place; only the gold mark moves. A page that is not one of the four (Path of Building, step by step) has a "Back to" row at its top instead of taking over the head.
- **One type scale.** Four sizes (13.5, 15, 16, 20) instead of a dozen; nothing smaller for running text. Buttons are at least 32 px tall.
- **One look for each thing.** One style for "chosen", one for a tag, one for a link. Gold marks where you are, ember what to do next. Stat changes on a listing are plain text unless they are a loss.
- **A shorter Gear checker.** What Rook knows is one line with Build and Trade site buttons. The checklist shows the next thing to fix and at most three more. Once a slot has listings, the slots fold away behind "All slots" and the search options behind "Search and filter options".
- **Listings in two lines.** Name and price; then the verdict in words ("Clear upgrade", "Upgrade", "Small upgrade") and what changes. The percentage is still there on hover and in Standard and Full. Travel and Whisper are the same button in the same place, each with a line saying what it does.
- **Compare leads with the answer.** Verdict, then "I'm wearing this", then the table; the item's own text is folded at the foot.
- **Rook stays off the stash.** Perched low, he speaks beside himself instead of above. His card lists his windows first, two by two, then the newest two notes, then the song on one line. His greeting asks for one thing.
- **Sizes that work.** Named sizes (Auto, Larger, Large, For a TV) in Settings and in the first-run guide. At 150% and 200% the window grows with the size, the four names still fit, and what Rook says never lies over his window.
- **Small things.** The slot name is never covered by its badge; rarity is no longer an underline; an empty slot is marked red, not green; a fold's + sits beside its name; the price graph uses the window's own gold; the Crafting coach says how to use an orb; "You are short of Life" shows only on a listing that brings more Life; Path of Building help ticks a finished step the way Getting started does.

In part: Settings, Advanced is still a fold of folds, with its mark moved beside its name. Declined: a fixed window height (a short page in a tall empty window covered more of the game than it saved in steadiness); the frame was made heavier instead.

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Not seen on Windows or over the live game: checked in the browser preview over real screenshots, at 100%, 150% and 200%.

## What changed in 0.25.0

A polish pass on the stone and bronze windows: type and finish.

- **A typeface of his own.** Titles, section headings, the pages of a window and item names are now set in Alegreya, with its drawn small capitals for names, the way the game sets its own. The font ships with Rook, so it looks the same on every PC instead of falling back to whatever serif Windows has. Body text stays in the system's sans, which reads best small over a game. (Alegreya and Alegreya SC are by Huerta Tipografica, under the SIL Open Font License; the licence is in `src/renderer/fonts/OFL.txt`.)
- **The frame.** A dark line outside the bronze one, a little light from the top, and a rule under the head that is brightest in the middle and fades to both ends.
- **Section headings** carry a thin rule out to the edge, so a long page (Settings) reads as parts.
- **Buttons** look cut and lit from above; the one to press next keeps its ember and gains a highlight.
- **Slot tiles** are sunk, like the cells of the game's Inventory.
- **The listing mark** (nothing cheaper is better) is gold instead of teal, to match.
- The Crafting coach and Getting started windows are 440 wide, so the four names in the head fit in small capitals.

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: The feather teal style is unchanged. Not seen on Windows: the pictures are from the browser preview.

## What changed in 0.24.0

- **Upgrades fit your main skill.** Rook used to choose damage weights by the kind of weapon alone, so a bow build was told that "+ to Level of all Melee Skills" was worth as much as "+ to Level of all Projectile Skills", and weapons with the wrong one came up as upgrades. He now reads the main skill from your Path of Building file (the one chosen in its Main Skill box) and gives no weight to a Modifier that raises skills of another kind: Melee levels for Lightning Arrow, Fire or Lightning spell levels for Ice Nova, and so on. For a spell of one element, "increased damage" of another element goes the same way. The Gear checker's Build line shows the skill he is going by, and the Stat weights tab says what was put to nothing and why. If it is the wrong skill, choose the right one in Path of Building and save.
  - With no main skill in the file, a bow or crossbow still rules out Melee levels, and a mace or quarterstaff Projectile levels.
  - A weight you set by hand is yours and is left alone.
  - The list of skills and their kinds is `data/gems.json`, made from Path of Building's own gem list by `scripts/import-pob-gems.js` (re-make it after each game patch, with the crafting data).
- **New places by default.** The window opens beside the Inventory, and Rook sits at the lower left, under the stash and above the Life globe, so neither covers the stash or the Inventory. An install that never moved them from the old places is moved once; if you had chosen your own, they stay. Both can be changed as before (Settings, His window; drag Rook).

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Not tried on Windows or against the live game. The main skill is read the way Path of Building's own code writes it, but has not yet met a real saved build.

## What changed in 0.23.1

- **A place for the window beside the Inventory.** Settings, His window, Opens on: "Beside Inventory". The game opens its Inventory down the right of the screen and its stash down the left; Rook's window used to sit on top of one of them. In the new place it sits in the room between the two, against the Inventory's edge, so you can see the stash, Rook and the Inventory at once while you hover and copy items. The room was measured on full-size screenshots of the game (each of the game's two windows is about 61% of the screen's height wide), and it follows the screen's size. On a screen with no such room it opens at the left edge as before. (It became the default in 0.24.0.)

## What changed in 0.23.0

A first pass at the look and the way round, after a design review of every window.

- **Stone and bronze.** Rook's windows are now dark stone with bronze edges and warm, parchment-coloured text, so they sit beside the game's own windows instead of looking like another program. Nothing of the game's art or type is used. The original teal is still there: Settings, Window style, "Feather teal". All text was measured again on the new colours and is 5 to 1 or better against its background.
- **One press to another window.** The head of the window is now a row: Gear checker, Crafting, Settings (and Start until Getting started is done). The window showing has its full name and a gold line under it. The list that used to drop from the title is gone.
- **The checklist steps aside for the listings.** Once the slot you are looking at has listings, the checklist folds to one line (how many pass, and the next step) so the listings are not a screen's scroll away. "Show" opens it again and "Hide" puts it away; Rook remembers which you chose.
- The Crafting coach and Getting started windows are a little wider, to fit the new head.

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Not tried on Windows or over the live game: how the new colours read against the game itself is the thing to look at.

## What changed in 0.22.0

- **The full check-up.** Under the checklist there is now one line, "The full check-up", that says how much more there is to fix; press it for the rest of what your Path of Building file says your build still needs. The short checklist stays as it was, so a new player still reads one next step.
  - **Attributes:** Strength, Dexterity or Intelligence under what your gear and gems require.
  - **Spirit:** more reserved than you have.
  - **Mana:** a main skill that costs more than you have to spend.
  - **Chance to hit:** for a build that attacks.
  - **Chaos Resistance:** from the point in the campaign where it starts to matter.
  - **Gear you can wear:** anything in your build that needs a higher level than you are.
  - **Weakest side:** the kind of damage you stand up to least, by Path of Building's own figure. This one is told, never judged.

  A line whose number your file does not carry says "Not known yet". Spirit you are short of and Chaos Resistance under its target also count extra in the Gear checker's scores, like the other gaps.
- **Utility, Tech, Synergy.** A listing that brings more than a higher score says so with a word on its row and a sentence when you open it.
  - **Utility** is something that makes any character easier to play: Movement Speed, Spirit, Rarity of Items found.
  - **Tech** changes what your skills do, not only how hard they hit: skill levels, another projectile, leech.
  - **Synergy** is a piece that works with your character in particular: it adds a good part of something you are short of, carries two or more of your build's damage stats that your worn piece has none of, or pairs with the bow or quiver you wear. The same stats rolled a little higher are a better roll, not a synergy.

  The lists of utility and tech stats are in `data/fit.json`.
- **Uniques are checked, and do not jump the queue.** A unique is still searched for, scored on its ordinary stats and shown. Where an upgrade on the list is marked Utility, Tech or Synergy, uniques are listed after it, take none of the labels ("Best value" and the rest), and are not picked over it by "Best buys for a budget" or its table. Sorting the list by price still shows the cheapest first, unique or not. With nothing of that kind on the list a unique is ranked by its score as before. The switch is "List uniques after upgrades that fit your build", in Settings beside "Include uniques in searches".

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Not tried on Windows or against the live trade site. The tests (282) pass. The check-up's two targets (90% to hit, Chaos Resistance of 0% after the acts) are estimates to tune.

## What changed in 0.21.0

The Gear checker shops the way an experienced player does: what you are short of comes first.

- **Needs before wants.** A stat you are short of counts extra until the gap is closed, then counts as usual. The gaps are the checklist's own: Fire, Cold and Lightning Resistance and Life under what this part of the campaign asks for, an attribute below what your gear and gems require, and boots slower than they should be. A ring with the Fire Resistance you lack now beats a ring with a little more Life, and Rook says why on the listing: "You are short of Fire Resistance (41% of 75%), so what this adds towards it counts extra." It counts the same way on what you wear, so the difference between two pieces is what the swap really changes. The switch is "Count what you are short of first", on the Stat weights tab, beside the one for the Resistance maximum.
- **A warning when a swap would switch something off.** If a new piece would take Strength, Dexterity or Intelligence under what your gear and gems need, the comparison says so.
- **Weights from your own build.** Where your Path of Building file says it, the starting weights follow your character, each with a note: Accuracy weighted down once you hit nearly every time and up while you miss a lot; Critical Damage Bonus weighted by how often you land a Critical Hit; Armour or Evasion Rating weighted down when your build stands on the other. Rook still does not read your passive tree or skill gems, so damage weights are still chosen by weapon.
- **Best buys for a budget counts the pieces together.** Two rings that each bring 36% Fire Resistance to a character 34% short close the gap once, not twice. The plan now values the whole set, picks one of them and spends the rest elsewhere, and says where the set leaves you: "Together these take your Fire Resistance from 41% to 75%: the 75% you want here."
- **A search for the gap itself.** Signed out, the first search for a slot asks for the very stat you are short of, cheapest first, with a floor so scraps do not come back; the three price bands follow as before. That is one more search for a slot searched by hand, none more for "Check every slot", and still one stat group in every search. Signed in, the trade site is asked with the stat weighted as it is worth while the gap is open.
- **Two new data files to tune.** `data/needs.json` (how much a gap counts) and the `fromBuild` part of `data/weight-presets.json` (the thresholds for the weights above).

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Not tried on Windows or against the live trade site: any of the above. The tests (272) pass, including a level 6 character with two items on.

## What changed in 0.20.1

A review pass (code, accessibility, wording), made on 26 November 2026 after the move to Claude Code. Nothing new to learn; things that were wrong are put right.

- **"Best buys for a budget" opens again.** The page had stopped drawing ("This window could not be drawn"): two pieces of the Gear checker shared one name, and the wrong one answered. A test now refuses that mistake in any page.
- **The Crafting coach no longer counts from a plain Ctrl+C copy.** A plain copy lists lines, not Modifiers: one Modifier can be two lines. Rook could call a Rare with five Modifiers "full", or tell you to fill slots that were not empty. For a Magic or Rare item he now asks for the detailed copy (Ctrl+Alt+C). A plain base is planned as before.
- **The Chaos Orb step no longer gives odds.** It said "2 times in 6"; Rook has no odds, so it says only that the orb removes one Modifier at random.
- **Spotify stays signed in.** Two requests at the same moment (the look at what is playing, and a button press) could each renew the sign-in, and Spotify then refused both: "Spotify has forgotten Rook". Now one renewal is shared. A sign-in renewed just before quitting is saved, a stray request to Rook's sign-in address no longer cancels the sign-in, and disconnecting during a renewal stays disconnected.
- **Two hotkeys on one key.** Rook says so in those words, and the first keeps working, instead of blaming another program.
- **Easier to read.** Dimmed rows in the Guide tab, the "key" badge on gear tiles and an item's base line were under the contrast guideline; they pass now. High contrast reaches three greys it missed. The scrollbar can be seen. A link that cannot be pressed yet looks it. A notice about a problem stays up longer the more there is to read. A pointer resting on a Modifier with the dot says "Your build wants this Modifier".
- **Wording.** The Leveling buddy is no longer promised in Settings, the installer or this page. Text no longer points to a button that does not exist ("Read the clipboard again"), to the Stat weights tab without saying where to switch it on, or to a pobb.in link while this copy of Rook cannot read one. "1 hours ago" is "an hour ago". Error messages say what to do next.
- **Tidied.** The unused Leveling buddy page file is gone from the source.

**Since run on the owner's PC over the live game (confirmed 29 November 2026).** As written at the time: Not tried on Windows or the live game: any of the above. The tests (260) pass, and each page was opened in the browser preview.

## What changed in 0.20.0

- **Size on screen.** Settings now has "Size on screen": Auto, or 90% to 200%. Everything Rook draws grows or shrinks together (his window, his card, his line and Rook himself), by the window's own zoom, so nothing is laid out differently, only bigger. Auto goes by the screen: 100% up to 1080p, 115% on 1440p and ultra-wides 1440 tall, 150% on 4K at 100% Windows scaling. On a TV across the room, 150% to 200% is the setting to try. The typing box and the pointer are converted to the new size.
- **On a wide screen.** "Whole screen" (as before), "Middle 21:9" or "Middle 16:9": on an ultra-wide, Rook, his window and the places he may perch keep to an area of that shape in the middle, near where you are looking, instead of the far edges. A screen no wider than the area is unchanged. If the game itself shows black bars, "Whole screen" with a slim strip (Advanced) puts him in the bars.
- **Window background and contrast.** "See-through" lets the game show behind his window and card. "High contrast" makes the grey text and the edges brighter and thicker, for a sofa or a bright room.
- **Design review.** The Gear checker's "Next" (the one thing to do, with its "Find a fix" button) now comes first in the checklist, above the lines. Every page was checked at 1920×1080, 3440×1440 and 3840×2160; all text meets the contrast guideline. (A second review found three places that did not: fixed in 0.20.1.)

## What changed in 0.19.0

- **The Leveling buddy is gone.** Its page, its rewards list and its remarks (rewards in this area, rewards walked past, flask tiers, "this area is above your level") are taken out. Rook still reads the game's log for your act and level: the Resistance correction and the checklist need them.
- **The Crafting coach is rebuilt around one plan.** Copy an item and it says exactly what to do with it, in order: each orb, what it does, what it costs, and the total. A plain (white) base gets the path to a full Rare, through an Essence when one guarantees a Modifier among the best your build can have on it; a Magic item with nothing your build wants is "start again on another base"; a Rare with room is filled with Exalted Orbs, and it says how many Prefix and Suffix Modifiers are left; a full Rare is "finished", or, with two or more useless Modifiers, a Chaos Orb is offered as the gamble it is. "Copy the item again after each orb" and the plan follows along. Craft or buy weighs the whole plan against the cheapest better item for sale. The recipe list is gone from the page.
- **What to craft next.** The second view picks the piece you wear that gives your build the least (or the slot with the biggest upgrade found), names the best plain base of the same kind you can wear, and gives the plan for building one, with its cost. Or buy one instead, one press away.
- **The detail, for players who want it.** Switched on in Standard and Full, or with "Show the detail" on the page: Prefix and Suffix room, each Modifier's tier ("Tier 6 of 9"), and everything that can still roll on the item at its Item Level, the ones your build wants first, with the Item Level the best tier needs. Path of Exile 2's data does not say how likely each Modifier is (Path of Building and RePoE both carry the game's own 1-or-0 weights), so Rook shows what can roll, not odds. For odds, "Open Craft of Exile".
- **Where the data comes from.** `data/crafting.json` is made from Path of Building (PoE2)'s own data files by `scripts/import-pob-crafting.js`. Re-make it after each game patch, once Path of Building has caught up: `node scripts/import-pob-crafting.js <path to a PathOfBuilding-PoE2 checkout>`.

## What changed in 0.18.1

- **Getting started moves out of the way once it is done.** After you press Finish (or "Don't open this on start"), it leaves Rook's window list and lives in Settings, Advanced, Set-up help.
- **Path of Building, step by step.** A help page of its own, longer than the guide's step: install the PoE2 version, let your characters be seen, import your character (exact capitals and the # with its numbers; Passive Tree and Jewels, then Items and Skills), check the class, level and selected item set, set the resistance penalty on the Configuration tab, save it into Documents, Path of Building (PoE2), Builds, point Rook at it, and keep it current. It also says what Rook reads from the file (level, class, Ascendancy, the selected item set, Path of Building's totals, the resistance penalty; not the passive tree or skill gems) and what to do when something does not match the game. It opens from Getting started, from the Gear checker's saved-build list, and from Settings (Path of Building, and Advanced, Set-up help).

## What changed in 0.18.0

- **A setup file.** `Rook-Setup-0.18.0.exe` installs Rook like any other Windows program, with Start menu and desktop shortcuts. No Node.js and no command window. See "Run it on Windows".
- **Getting started.** A new install opens on a step-by-step guide: let Rook find the game's log, choose how much he shows, copy a first item, set up Path of Building (install it, let your characters be seen, import your character, set the resistance penalty, save, point Rook at the file, keep it up to date), and, if you like, sign in to the trade site and connect Spotify. Each step ticks itself when Rook can see it is done. It reopens on each start until it is finished or you choose "Don't open this on start", and until it is finished it is in the window list as Getting started; after that it is in Settings, Advanced, Set-up help. An install that was already set up before 0.18.0 is not sent through it.
- **Widowhail, and any bow that makes your quiver stronger.** Widowhail has almost no damage of its own: it makes everything on your quiver 150 to 250% stronger. Rook used to judge it by its own damage and its level 1, so a plain bow looked like an upgrade over it and the checklist said it had fallen behind. Now such a bow is counted as its own damage plus your worn quiver made that much stronger; giving it up says so; a quiver worn with it counts for that much more; and the checklist judges it by the quiver you wear (and asks for one if you wear none), counting the quiver's damage Modifiers on the Damage line. A bow like it with no quiver on is worth only its own damage, and Rook says why.
- **Spotify on Rook's card:** play, pause and skip are drawn symbols now, not words, with play and pause as the large button in the middle. A bar under the song shows how far along it is, with the time so far and the song's length. It moves on by itself between Rook's checks with Spotify (every five seconds while the card is open) and stops when you pause.

## What changed in 0.17.1

- **The cheap orbs were priced far too high.** `orb-prices.json` had an Orb of Transmutation and an Orb of Augmentation at 1 Exalted Orb each and a Regal Orb at 4, so a white item taken to Rare read as about 6 Exalted Orbs spent before a single Exalted Orb was used. Ryan caught it on a Crude Bow. The shipped prices are now 0.05 for Transmutation and Augmentation and 1 for a Regal Orb, dated 22 November 2026. Public price pages still disagree by many times on these cheap orbs; the in-game Currency Exchange is the one to trust, and "Change prices" is where to put it.
- **"Change prices" now goes below half an Exalted Orb.** The − button stepped by 0.5 and 0 means "go back to Rook's price", so a cheap orb could not be set below 0.5 with the buttons. Below 1 it now steps by 0.05, and below 0.1 by 0.01. Typing a number works as before.

## What changed in 0.17.0

A second independent review, of the 0.15.1 fixes and of 0.16.0, and two small things that did not need the 1.0 patch notes. As before, two reviewers who had not seen the code written read one release each; every finding below was run again before it was fixed, and each fix has a test.

**New**

- **Builds from before 1.0 are called out, after 1.0.** The passive tree is rebuilt on release, so every build file saved before it stops describing a real character. From the release on, a build, guide or next build that Rook took before it carries one line saying so and asking for it to be saved again. For a build file Rook follows, he goes by when the file itself was last saved. The release time is in `data/game-version.json` (11 December 2026); change it there if the release moves. A code pasted in after the release cannot be dated, so it is not flagged.
- **The crafting count outlasts a restart.** It is saved with Rook's other state and picked up when you copy the item again, for up to a week.

**Fixed: Resistances**

- **One character's progress was passed to the next.** After playing an endgame character, a new character's build was judged at the endgame penalty until its first level-up. A build for another class, or one more than twenty levels below the level the game's log last gave, is now taken for another character. What a character had reached before the log named it is carried to its name instead of being left for the next one, and a record is only believed at a level that part of the campaign is played at.
- **Learning the character's name no longer drops the penalty** when you then walk back to an earlier act.
- **A penalty step no longer throws away your searches** when your weights came from a guide (every act change did). It re-ranks them.
- **A guide taken by Rook 0.14.0 to 0.15.0** is no longer compared as if its penalty were known: a line under the table says the two columns may not be on the same footing.
- Smaller: Acts 5 and 6 are judged by level until they have targets of their own; the loss on leaving Act 4 is no longer skipped in the warning; redone weights are saved.

**Fixed: crafting costs**

- **A white item is only counted from while a recipe is running on it.** Copying a white item and then a blue one of the same base, two drops with nothing crafted, still read as one Orb of Transmutation spent.
- **A search you stopped early** is no longer "Nothing better is for sale".
- A plain Ctrl+C copy that shows more than was counted makes the count "at least"; one that adds up two Modifiers of the same stat is still recognised as the same item.

**Fixed: staged guides**

- **Adding a fourth build no longer fails with "Something went wrong".** Rook keeps three and says so.
- **A Unique ring on the other finger is recognised.** The next build's Unique worn in Ring 1 instead of Ring 2 was labelled "for this build only" and listed as still to get.
- **The checklist and the label on the slot now use one rule for Rares.** The checklist scored a Rare with the weights of the build being played, so a bow could show as "in hand" for a wand build.
- **The notice that the level is reached is no longer lost** if you close Rook, or have him silent, before the next town.
- **The advice at the switch** speaks of key pieces only when some are missing.
- "Price it" says when a listing in a currency with no rate set may be cheaper, and can be asked again. A slot the next build leaves empty says so. "Forget this guide" reads "Forget all these builds" when there is a plan. A damaged list of guides in the state file no longer stops Rook starting.

Left as it is, knowingly: Rook's clipboard offer ("Compare it with mine") still takes a copied build as the guide for now, not as the next build; use the button on the Guide tab for that.

## What changed in 0.16.0

The first part of the plan's third release: more than one guide, and help with the switch between them. This is where new players waste the most currency, on gear for a build they are about to leave.

- **A build after this one.** On the Guide tab, under your guide, "Add the next build from the clipboard" takes a second Path of Building code as the build you will switch to (levelling build now, mapping build later). Your guide for now, its kept pieces, its searches and your stat weights are left as they are. Up to three builds are kept in order.
- **The level it takes over at.** It starts at 65 ("from maps onward") and you set it with the stepper.
- **A label on every worn item.** Each slot now says what its item is worth to the next build: "A key piece of your next build.", "Your next build can use this too.", or "For this build only: your next build wears Threadbare Promise here." For Uniques this is exact. For Rares it is a judgement: the same kind of weapon (for a weapon) with at least half of the stats the next build's piece has.
- **Spending advice by distance.** Far from the switch: "upgrade freely until then". Within five levels: "buy only what it can also use", and a slot whose item is for this build only says "think twice before buying for this slot". At or past the level: how many of the next build's pieces are ready.
- **A switch checklist.** The next build's pieces, which you have, and which are still to get. "Price it" beside a missing Unique runs one search for it by name (started by you, under the same request limits as every other search) and shows what it is listed from; a line sums what has been priced. A Rare cannot be bought again as the same item, so Rares are not priced: they show whether yours does as well.
- **Rook suggests; "Switch now" decides.** When you reach the level, he says so once, as a mark that waits for town like his other notices. The switch itself is the button. "Go back to the build before this one" undoes it.

Limits: Rook sees gear only. He can say the next build's pieces are ready, not that its passive tree and skills are. A build file saved before 0.16.0 with one guide loads as that one guide.

Not in this release: gem advice (the other half of release 3). Its prices have no source Rook may fetch, and 1.0 changes support gems, so it is best built against the 1.0 patch notes.

## What changed in 0.15.1

Fixes from an independent review of 0.14.0 and 0.15.0. Two reviewers who had not seen the code being written read one release each and ran what they found. I ran each finding again before changing anything; all of those below were real.

**Resistances (0.14.0)**

- **The penalty no longer goes down when you walk back into an earlier act.** Rook took the penalty from the area you were standing in. An endgame character passing through Act 1 was shown 60% more Resistance than it had; a levelling character going back for a reward was told its Resistances were fine. He now goes by the furthest part of the campaign he has seen the character in, remembers it between sessions, and for a character far above the level of where it stands, goes by its level. The checklist's targets follow the same rule.
- **A build saved by an older Rook is not corrected on a guess.** Versions before 0.14.0 did not keep the build file's penalty setting. Assuming the default corrected some builds twice. Such a build is now shown as its file has it, with one line asking you to import it again. A build file Rook follows is read again at start, so it puts itself right.
- **Suggested stat weights follow the penalty.** They were worked out once, at import, so a Resistance that fell short two acts later was not weighted up. They are now redone when the penalty changes, unless you set weights by hand.
- **A guide keeps its own penalty setting across a restart**, so the "You / Guide" Resistances no longer shift after closing Rook. A line under that table says when the guide's Resistances have been moved to your point in the campaign.
- **The warning before a loss now covers the step after Act 4**, and its wording owns up to what is a reading: "Around level 54, the campaign takes another 10% from each". In Act 1 it no longer says "another". When Rook has only your level to go on, the note says "going by your level you have lost about 20%".
- **The Damage line counts Modifiers.** It counted kinds of Modifier, so a weapon with two "increased Physical Damage" Modifiers, or a wand and a focus with Spell Damage each, counted as one and failed.
- Smaller: an empty penalty setting in a build file is read as the default, not as 0; a Resistance maximum above 75% is kept; the minion wording speaks of minions.

**Crafting costs (0.15.0)**

- **Rook was too ready to call two items the same item.** Identifying an item was counted as orbs spent. A white item followed by any other item of its base and Item Level was counted as a craft, as was a Waystone. A count could show under a different Rare of the same base, or under a Unique. Now: an unidentified item, and anything that is not gear, is never counted; a Rare must keep its name; implicit Modifiers must match; a plain Ctrl+C copy must show the same lines; and from a white item only the one step that can be told for certain (one Orb of Transmutation) is counted.
- **Several orbs between two copies are hedged.** If you use two or three orbs before copying again, Rook counts the usual route and says "at least". More Exalted Orbs on a Rare are still counted plainly. A Rare whose number changed (a Divine Orb) is no longer taken for a Chaos Orb.
- **A search that failed is not "Nothing better is for sale".** A failed search, or one stopped part way that had found nothing better, now reads "did not finish".
- **No cost of going on when the coach says to stop.** When his advice names no orb ("More Exalted Orbs won't fix that"), the lines under it no longer say what filling the item costs.
- **Jewels** fill to four Modifiers, not six.
- **Your own prices survive a broken prices file.** One start with an unreadable `orb-prices.json` used to wipe them. A prices list that is not a list, or a recipe with no rules, no longer stops Rook.
- Wording: "of them yours" counts only the prices on show; the buying line no longer says "more"; an over-full Rare is not told to copy with Ctrl+Alt+C; a very small price is "less than 1 Exalted Orb", not "nothing".

Left as they are, knowingly: Greater and Perfect orbs, omens and Orbs of Alchemy are not counted (the count restarts, or misses them); two Chaos Orbs between copies count as one; the levels of the later penalty steps, the damage targets and the shipped prices are still estimates.

## What changed in 0.15.0

The Crafting coach now says what a craft costs, and whether buying is cheaper. Both were the last unbuilt part of the plan's second release.

- **Spent so far.** Each time you copy the item you are crafting on, Rook works out which orbs must have been used since the last copy (a Normal item that is now Magic took an Orb of Transmutation; a Rare with one more Modifier took an Exalted Orb) and keeps a running total: "Spent so far: about 1 Exalted Orb (1 Orb of Transmutation, 1 Orb of Augmentation and 1 Regal Orb)." He never watches you use an orb; he only reads the item when you copy it. A Chaos Orb shows as one Modifier swapped for another, so he counts one and says "at least". He knows the item by its base type, its Item Level and the Modifiers it already had, numbers included, so another drop of the same base is not mistaken for it. Anything else done to the item (a Divine Orb, an Orb of Annulment) starts the count again, and so does "Start the count again" if he ever gets it wrong. The count lasts until you close Rook.
- **The next orb, and filling it.** "The next orb costs about 4 Exalted Orbs. Filling every empty Modifier costs about 7 Exalted Orbs more." That is one orb for each empty Modifier, counted from what the item is now. Rook has no figures for which Modifier an orb gives, so he does not say how many tries a good item takes: the plan's "usually 6 more; if unlucky, 15" is not built, because nothing he is allowed to use would make it true.
- **Craft or buy.** When the coach would have you go on, he sets the cost of going on against the cheapest listing from his last search of that slot that beats what you wear, and gives the answer first: "Buying is cheaper. An upgrade for your gloves is listed from 2 Exalted Orbs. Filling this one costs about 3 Exalted Orbs more, and what it rolls is chance." If he has not searched that slot, a button does it (one ordinary search, started by you). What you have already spent is left out of the comparison on purpose: it is gone whichever way you go. The same price either way goes to buying, because what you buy is certain.
- **Orb prices ship with Rook, dated, and are yours to change.** They are in `data/orb-prices.json`, in Exalted Orbs. I read them by hand from several public price pages between 13 and 21 November 2026. Those pages disagreed by up to six times for the same orb (a Regal Orb at 1, 4 and 6 Exalted Orbs), so each figure is a round number from the middle and every amount Rook shows is rounded and says "about". "Change prices", under the costs, lets you put in what the Currency Exchange shows; your figure always wins, and 0 goes back to Rook's. A Chaos Orb's price is your Chaos Orb exchange rate, the same one the Gear checker uses. Rook fetches no prices from anywhere.
- **When the prices are old.** After three weeks, or once your league is not the one the prices were read in, the costs say so. On 11 December every price here will be wrong.
- **A mistake in `orb-prices.json` does not stop Rook.** He starts without the crafting costs, or with the prices that are sound, and the coach says what is wrong with the file.
- **A switch.** Settings, What to show, "Crafting costs" turns all of this off. It is on in every preset.

Not built from the plan: the price check for a copied item. The game has had its own since 0.5.0 (Shift+Alt+click), so Rook's would only repeat it.

## What changed in 0.14.0

One correction that matters to anyone levelling, and one new line on the checklist.

- **Resistances are now the ones the game shows you.** Path of Building works out Fire, Cold and Lightning Resistance with the campaign's penalty already taken off, and unless you change its setting it takes off the full endgame amount: 60%. A character in Act 3 has only lost 20% so far, so the totals in a build file were 40% lower than the ones on your character sheet, and Rook was judging you by them. He told levelling players they were short of Resistance they had, and searched for Resistance they did not need. Rook now reads which penalty your build file was worked out with, works out which one you have met (from the act the game's log says you are in, else from your level), and puts the difference back. The checklist, Resistance past the maximum, the bars under your gear and the comparison of a copied item all use the corrected totals. When he has corrected anything, one line under the checklist says by how much. Chaos Resistance has no penalty and is left alone.
- **A warning before the next loss.** The campaign takes Resistance away in steps. When the next step would put a Resistance that passes today under the target, the checklist says so in one line ("Coming up. Act 4 takes another 10% from each: Cold would then be under 75%."). It says nothing when the step would cost you no pass.
- **A Damage line.** The checklist had four lines about staying alive and one about the weapon's level. It now also counts the Modifiers on your weapon that add damage for the way your build deals it (attacks, spells or minions) and asks for one to three of them depending on the act. For spells and minions it counts the Off Hand too. A weapon you marked as a key piece passes.
- **A caster's weapon is no longer called outdated.** A wand, staff or sceptre gives nothing by its level, so the Weapon line now passes for spell and minion builds and points to the Damage line instead.
- **Vendor search.** When the Damage line fails, the search asks for your kind of weapon.

What is estimated, not taken from an official source: the levels at which the three later steps of the penalty arrive between Act 4 and the endgame (levels 54, 60 and 65), and the number of damage Modifiers asked for in each act. Both are in `data/checklist.json` and can be changed there. Both will need looking at again when the game's 1.0 release changes the campaign.

The trade site row in "Whose work Rook builds on" below is now decided: searches stay inside Rook, under the site's request limits.

## What changed in 0.13.3

Rook now keeps to the terms and stated wishes of the sites and tools he builds on. A review of the design against current sources (21 November 2026) found three places where he did not; this release fixes them, and corrects one set of numbers.

- **poe.ninja: nothing is fetched from it any more.** poe.ninja's API page says its build and Path of Building pages are for its own use, not for other tools. Rook used to fetch a build from a poe.ninja link. Now, when you copy such a link, he says so and asks for the build's code instead: on the character's page on poe.ninja, copy the Path of Building code (not the link). A code is read from the clipboard; Rook contacts nobody.
- **pobb.in: asked the way it wants to be asked.** pobb.in publishes two addresses for tools (`/<id>/raw` and `/u/<user>/<id>/raw`) and asks every tool to send its name and a way to reach its author. Rook now uses those addresses and sends both. Until a contact is set in `data/support.json` ("contact"), he fetches nothing from pobb.in either and asks for the code. That contact is yours to choose, and is sent only to pobb.in.
- **The clipboard: one read for one key press, for new installs.** Grinding Gear Games' developer page says a tool may read the clipboard "once per manual key press". Rook used to look at the clipboard four times a second. A new install now reads it only when you press Rook's key: copy an item in game, then press **Alt+Shift+C** (changeable under Hotkeys). **Your existing install is left as it was** and still reads a copy by itself; the switch is in Settings, Advanced, Game and build, "Rook reads a copy". Rook's instructions name whichever keys apply.
- **Boots.** Movement speed targets on the checklist were about one stage late. They are now 10% in Act 1, 15% in Act 2, 20% in Act 3 and 25% from Act 4 on, following the item levels at which each can first be found (from 2026 levelling guides, not official figures). Expect the Movement speed line to fail where it passed before.

See "Whose work Rook builds on" below for the full list, including the one that is still open: the trade site.

## What changed in 0.13.2

Fixes from a code review of everything written since 0.10.0. Two independent reviewers read the code; I then ran each of their findings and fixed the ones that proved real.

Things you could have run into:

- **Swords, axes, daggers and claws.** A build from Path of Building wearing one of these left Rook not knowing what the Main Hand was, so he could not tell whether the Off Hand was free. The checklist then stayed on "fill your empty Off Hand" for good, with a search that could not run. He now knows these weapons by name, the Off Hand follows a type you pick for the Main Hand, and until the type is known the Off Hand is not called empty.
- **Stopping a search.** A search you stopped was shown as finished, and Rook said nothing was listed. Now what was read before the stop is kept and labelled as such, an earlier result is left alone if nothing was read, and he says nothing.
- **"Check every slot" stopping early.** One slot with nothing to search by (an Off Hand, with weapon-heavy weights) ended the whole run with "failed unexpectedly". That slot now says why and the rest carry on.
- **Typing lost.** Text typed into a field (a vendor search of your own, a budget, a filter) was thrown away if anything redrew the window while the typing box was open: an area change, a copied item, a search step. The window now waits for the box.
- **"I do not use this slot" and "Keep this item"** carried over to a different build, and could hide a slot that had an item in it. They are cleared when you change build, and an item in a slot overrides "not used".
- **Prices between whole numbers.** With a budget, a signed-out search read three price bands with gaps between them, so a listing at 1.5 Divine Orbs was never read. The bands now meet.
- **The trade site link** for a slot left uniques out and ignored the attribute limit and the low-level rule, so the page did not show what Rook showed. It now asks the same question.
- **The attribute limit** was switched off for the rest of a session by any refused search, whatever the real cause. It is now given up only when the search works without it.
- **Vendor search.** A term asked for because you are short of it (maximum Energy Shield) could be dropped in favour of a wider one that then fell off the end; the wider term now takes its place. A stat with a comma in its wording produced a term that matched nothing.
- **Uniques you can wear now** ignored "Hide Corrupted", "Instant Buyout only" and the word filter.
- **Silent** did not stop a waiting "!" from showing in town.
- **Guide weights** were replaced by weights from your own gear when you switched "Stop counting Resistance past the maximum".
- You can keep vendor searches of your own before importing a build.

Hardening (no way to reach these from the app's own buttons):

- Values coming from the page are checked more tightly: slot names, item types, stat names, and saved vendor searches. The log file's place can no longer be set by a settings message, only by the file dialog.
- A settings file edited by hand is put right when it is read.
- Fetching a guide gives up after 15 seconds.
- The page's content policy also forbids a changed base address and form posts.

Two places where the README said more than was true, now corrected in the text (the behaviour is unchanged):

- **The clipboard.** "Notice the same item copied twice" (off unless you switch it on) empties the clipboard after reading an item. That is a write to the clipboard without a Copy button.
- **The sign-in window.** If you sign in through Steam, Epic or another service, that service's page loads in Rook's sign-in window. So pathofexile.com is not the only site that window can show.

Found and left as they are: a waiting "!" is not checked again before it shows, so it can describe something you have since fixed; the first failing checklist line is announced once each time Rook starts, not once ever; the "Find a fix" slot for Life and Resistances is a sensible slot, not necessarily the best one for that stat.

## What changed in 0.13.1

Fixes from a design review of 0.13.0: an accessibility check (WCAG 2.1 AA), a critique of the Upgrades tab, and a pass over the wording.

- **Green and red are further apart.** To a player with the commonest kind of colour blindness the old green and red were nearly the same khaki. They are still green and red, now a lighter green and a deeper red, which that player can tell apart by brightness. Every gain and loss also keeps its + or − sign, so the colour is never the only cue.
- **Blue and orange, if you want them.** Settings, "Colours for better and worse": one switch changes every gain and loss to blue and orange, which stay apart for every common kind of colour blindness.
- **A shorter checklist.** Lines that already pass are gathered into one ("Already fine: Movement speed"), and only the line that is your next step is in the warning colour. Four red lines at once read as four emergencies; there is one next step.
- **The next step says what to do.** "Next: fill your empty Off Hand", "raise your Fire and Lightning Resistance", "get more Life", "replace your weapon", "get faster boots", in place of the line's title in lower case.
- **Slot names are written as the game writes them** ("Find a fix: Off Hand"), and a searched slot with nothing better says "no better" where it said "none".
- **A slot not in use stays readable.** Its name was faded below what can be read comfortably; now only its picture is dimmed.
- **Nothing is smaller than 11 pixels**, and only the gear tiles' labels are that small; the rest of the small print went up to 12.
- **Small links and buttons that stand alone are at least 24 pixels tall.**

Looked at and left alone: text contrast (every other piece of text is 5.2 to 1 or better against its background; 4.5 is the standard), keyboard focus (visible on every control), names for buttons and fields (none missing), movement (already stops for players who ask their system to reduce motion).

Known and not fixed: in the app Rook is worked with the mouse only. The overlay never takes the keyboard, so that your keys always reach the game; the cost is that a player who cannot use a mouse cannot use Rook. In blue-and-orange mode a loss is close in colour to a unique item's name.

## What changed in 0.13.0

**A vendor search written from your build.** The vendor window has a search box that lights up items matching what you type. Rook now writes that search for you.

How to use it:

1. In the Gear checker, under the checklist, press **Copy vendor search**. The line above the button says what it will light up.
2. At a vendor press **Ctrl+F**, then **Ctrl+V**.
3. Rest the pointer on a lit item and press **Ctrl+C**. Rook tells you whether it beats what you wear, as he does for any copied item.

What goes into the search, in this order, up to eight terms:

| Term | When |
|---|---|
| What goes in an empty slot (quiver, focus, shield, ring, amulet, belt, weapon) | A slot you could use is empty |
| Your kind of weapon | The Weapon line of the checklist fails |
| The Resistances you are short of, and only those | The Resistances line fails |
| Maximum Life (and Energy Shield for a build that leans on it) | The Life line fails |
| Movement speed | The Movement speed line fails |
| Your kind of weapon | Always |
| The stats your build weighs most | Room left |

The button also appears where a trade search finds nothing at a low level. Settings, Advanced, **Vendor search** shows the string itself, why each term is in it, and what was left out; there you can also keep up to five searches of your own, each with its own Copy button.

What to know:

- **It lights up candidates, not upgrades.** The search matches words on an item. It cannot compare a number with your gear; step 3 does that.
- **Rook copies, you paste.** He puts the text on the clipboard when you press the button. He does not type into the game.
- **The game's search box takes 250 characters** since update 0.5.0 (it was 50). Rook's string is well under that, and stops at eight terms so it does not light up half the shop.
- **Helmets, body armour, gloves and boots have no single word** in their names, so an empty armour slot is not searched for by name: those pieces light up through Life, Resistances or movement speed on them.
- **None of the terms has been tried in game.** They are in `data/vendor-search.json`; if one lights up the wrong things (the file notes where I had to guess, such as maces and shields), it is a one-line change there.

Also: the checklist now records which Resistances are short, which the vendor search uses.

## What changed in 0.12.0

For a new, low-level character: more to buy, empty slots treated as the first thing to fix, and slots you cannot use left alone.

**Uniques are no longer left out.** Every search used to tell the trade site "no uniques". Now they come back with everything else, and while you level (up to level 65) a full search for one slot adds a second, small search: the cheapest uniques of that kind you can wear at your level. What Rook can and cannot say about them:

- He scores a unique by its ordinary stats (Life, Resistances, damage and so on), like any other item. One that wins on those shows in the list as an upgrade.
- The Modifiers only a unique has are **not counted**, for or against. So a unique that loses on ordinary stats is not called a loss: it is listed under "Uniques you can wear now", cheapest first, with "unique" where the gain would be, and a note to read its Modifiers before you decide.
- Rook has no list of "good levelling uniques". He shows what is for sale that you can wear; he does not recommend one over another. A guide build is the way to get named recommendations (its uniques are already searched for by name).

Settings, Advanced: "Include uniques in searches" turns both off.

**Empty slots.** A slot with nothing in it is now searched like any other, and anything found for it is an upgrade.

- The checklist has a new first line, **Every slot filled**. While a slot is empty it is the next step, and "Find a fix" opens that slot and searches.
- The tile for an empty slot is marked "empty"; "Check every slot" includes it.
- An empty Off Hand is searched for what goes beside your weapon: a quiver beside a bow, a focus beside a wand, a shield beside any other one-handed weapon. You can change the type under "Change". An empty Main Hand takes the kind of weapon your guide uses; without a guide Rook asks you to pick.
- When Rook is not signed in, a search for an empty slot asks for one of your stats on a listing, not two or three, so more comes back.

**Slots you do not use.**

- With a weapon that takes both hands in the Main Hand (crossbow, quarterstaff, two-handed mace, sword or axe, staff, talisman), the Off Hand is marked "not in use" and left out of searches, the checklist and the starting hint. A bow is the exception: its Off Hand takes a quiver.
- **Rook cannot see your passive tree.** He never reads the game's memory, and a Path of Building code does not tell him which notables change what you may wear. So for a passive that frees a slot (two-handed weapon with an Off Hand) or needs one empty, there is one click: on an empty slot, "tell Rook you do not use it"; on a slot marked not in use, "I do use this slot". He remembers it.

**Low levels.**

- Not signed in, a search asked listings to carry two or three of your stats. Gear for the first acts has one or two Modifiers, so almost nothing came back. Up to level 15 it now asks for one, and up to level 35 for two.
- When a search still finds nothing at level 20 or under, Rook says why (few players list gear that low: it sells for too little) and points to a vendor in town and the Crafting coach, instead of telling you to raise your budget.

## What changed in 0.11.0

**Green is better, red is worse.** Everywhere Rook shows a change to your character, a gain is green and a loss is red: the verdict on a copied item, each stat that changes, listings, his own line of text about an upgrade or a downgrade, and the comparison with a guide (green where you are ahead, red where you are behind).

**The checklist.** The Upgrades tab now opens with four lines for the part of the campaign you are in, each a pass or a fail:

| Line | What it checks |
|---|---|
| Resistances | Fire, Cold and Lightning, each against a target |
| Life | Life (with Energy Shield, for a build that has more of it than Life) |
| Weapon | How far its level requirement has fallen behind your level |
| Movement speed | On your boots |

Under them is **one next step**: the first line that fails, why it matters in a sentence, and a "Find a fix" button that opens the right slot and runs the search. Once listings are back it names the best find and its price. Back in town, the first failing line is also one of Rook's "!" notices, once for each part of the campaign.

The targets are in `data/checklist.json`. They are my estimates for patch 0.5.5 (for example 75% Resistances and 1,200 Life by Act 3) and are meant to be tuned: change a number, restart Rook. Resistances and Life come from Path of Building's totals for your build, so the check is as current as that file; Rook says so when the file is older than your character. A weapon or other piece you keep as a key piece is never called outdated.

**What an item changes, in plain words.** A copied item and every listing now say what they change on you, most first: "+34 maximum Life, +13% Fire Resistance". The Compare tab adds where each Resistance would stand with the item on ("Fire Resistance: 41% now, 54% with this on (maximum 75%)").

**Rolls within their range.** Copy an item with Ctrl+Alt+C and each Modifier shows where its value sits in the range it could have rolled: "58 of 50 to 59, high". Useful for judging a unique.

**Modifiers that do nothing for your build.** A Modifier that only helps another way of dealing damage is dimmed and says so: "For attacks only: does nothing for a build that uses spells." It goes by whether your build is set to Attacks, Spells or Minions, and by the words on the Modifier, so treat it as a hint.

**Fixed.** Opening the Compare tab for an item in a slot you keep (a key piece) could fail to draw. It draws now.

**Not in this release.** The plan's crafting costs, "craft or buy", and the price check for a copied item are next. They need orb prices from poe.ninja and a search for similar items, which I want to build and check on their own.

## What changed in 0.10.0

This release is about a cleaner overlay for someone new to the game and to trading. It opens in a new **Simple** set-up. If you want everything back as it was, open Settings and pick **Full**.

**The nest is gone.** Bond levels, errands, shinies and tricks are removed, with their page and Rook's remarks about them. His six looks stay, all available from the start, under Settings as "Rook's look". (Looks are listed in `data/looks.json`, so more can be added later without changing the program.)

**Presets.** Settings now opens on one choice of how much Rook shows:

| Preset | For | What you see |
|---|---|---|
| Simple (the default) | New players | Marks for notices, no values, no price graph, no Stat weights tab, no recipe list |
| Standard | Players who know trade | Adds item values, the graph, best buys for a budget, recipes and the full reward list; every note as a line of text |
| Full | Players who tune their own weights | Everything, including the Stat weights tab |

Every single switch is under **Advanced**, where a new group, "What is shown", has one switch for each part. Change one by hand and you are on **Custom**; picking a preset again asks before replacing your set-up. Presets are in `data/overlay-presets.json`.

**“!” and “?” marks.** When Rook has something for you, a mark shows above his head and the words wait on his card (rest the pointer on him). “!” is something to act on: a piece of your guide you can now wear, rewards you walked past, a better flask. “?” is a question: is this copied build yours or a guide to compare with? The rules that keep it quiet:

- one notice at a time, the most important first;
- only in town or a hideout; anything noticed out in the field waits;
- one new notice each time you come back to town (stay in town and the next comes after ten minutes);
- each subject is raised once;
- "Not now" on a question means it is not asked again.

An answer to something you just did (copying an item, running a search) still comes at once as a short line of text. So does the one line about the area you are in. In Simple nothing else is shown as text.

**Leveling buddy, one line.** Walking into an area with a permanent reward gets one line: "Here: defeat the King in the Mists. It's worth +30 to Spirit." An area with nothing to miss gets nothing. If you move on to the next act without a reward from an area Rook saw you enter, he tells you once, in town, and lists them under "Walked past". The full list by act and the flask advice are behind "Show all rewards" in Standard and Full.

**Gear checker.**

- **The gear tiles sit where they sit in the game's Inventory**: weapons down the sides, helmet over body armour over belt, a ring either side, gloves and boots at the foot.
- **New to trading?** A three-step card explains what trade is, how to sign in, and how to buy one item. It goes away after your first search, or when you put it away.
- **Only what you can wear.** Searches now leave out listings that need more Strength, Dexterity or Intelligence than your build has, as well as a higher level. The attributes come from Path of Building's totals for your build. If the trade site refuses the limit, Rook searches by level only and says so. Switch under Advanced.

**Crafting coach, item first.** Copy any item and the coach answers with a verdict (Worth crafting, Not worth it, Finished: wear it), the one next thing to do, how much room it has ("Room for 3 more: 2 Prefixes, 1 Suffix"), and when to stop. Picking a recipe yourself is still there in Standard and Full.

**What to know.**

- Settings from an earlier version start on Simple, whatever they were. Your league, hotkeys, perch, build, guide and sign-in are untouched. Anything saved by the nest is ignored.
- Rook only calls a reward "walked past" if he saw the character enter its area, so rewards from before you installed him are never listed.
- The attribute limit compares listings with your attributes as they are now. An item that would change them (by replacing a piece that gives Strength, say) is not allowed for.
- The coach's "Not worth it" for a low Item Level uses a simple rule: more than 10 below your character's level.
- Costs for crafting and a price check for copied items are planned for later releases, not in this one.

## What changed in 0.9.0

**Your build against a guide, side by side.** Copying someone else's Path of Building code no longer has to replace your own build.

- **Two choices when a code is copied.** If Rook already has your build, he offers "Compare it with mine" first and "It is my build" second. The first keeps your build exactly as it is and takes the copied one as the guide. (A copied poe.ninja or pobb.in link is always treated as a guide.)
- **Totals, yours against the guide's.** The Guide tab opens with a table of the totals Path of Building worked out for each build: damage per second, effective hit pool, Life, Energy Shield, Mana, Spirit, Armour, Evasion, each Resistance and each Attribute, with the gap. A total is listed only when both builds were saved with it.
- **Slot by slot, biggest gap first.** For each slot: what you wear, what the guide wears, each item's value by your stat weights, and the stats that part them ("maximum Life: 38 against 142"). The slot where you are furthest behind is at the top, with a button to go looking.
- The breakpoints by act and the key pieces from 0.8.0 follow below that.

**If your build was replaced by a copied one.** Open the Gear checker, press Change next to Build, and pick your own saved file again (or copy your own code and choose "It is my build").

**What to know.** The totals are Path of Building's own numbers, read from each build as it was saved; Rook does not recalculate them. A build exported without them (some sites leave them out) gets the slot comparison only. The slot comparison uses your stat weights, so it is as good as they are.

## What changed in 0.8.2

**Rook reads the clipboard again.** Since Electron 44, asking for the clipboard's text hands back a promise of the text, not the text itself, and Rook runs on Electron 45. So this never worked on a real install, in any version before this one. Rook was treating the promise as the text, so every copy looked like 16 characters of nothing he knew: no item was compared, no build code or link was noticed, and the Guide tab said "not a build Rook can read". He now waits for the text, and still reads it the old way on an Electron that answers at once. This covers copied items, build codes, build links, pasted stat weights and the pasted Spotify Client ID.

## What changed in 0.8.1

**Finding out why a copy is not noticed.** Rook now writes a line to `rook.log` every time the clipboard changes, saying what kind of thing it holds and how long it is (never the text itself). If a copy goes unanswered, that log says whether Rook saw it and what he took it for.

- **A copied build link is offered as a guide.** Copy a poe.ninja or pobb.in build link and Rook's card offers "Take it as my guide". He fetches nothing until you press it. Before this, a link was only read when you pressed the button on the Guide tab.
- **Items from a game not set to English are named as such.** Rook reads item text only as the English game writes it. An item copied in another language used to be ignored in silence; now he says so.
- "Check the clipboard now" (Compare tab and Crafting coach) says the same things on request.

## What changed in 0.8.0

**A build guide to gear towards.** The Gear checker has a new tab, Guide. Copy a build link from poe.ninja (the Path of Building link of a character you want to copy), a pobb.in link, or a Path of Building code, and press "Take the guide from the clipboard". Rook then shows:

- **Breakpoints through the campaign.** Each of the guide's pieces sits under the part of the campaign where you are first high enough to wear it: by the end of Act 1, Act 2 and so on. Each piece says Worn, Can wear now, or the level it needs.
- **Key pieces.** Every unique in the guide is marked as a key piece, with its own modifiers listed, because those are often what the build runs on.
- **What to go for next.** A key piece you can already wear comes first; after that, the slot where your gear is furthest behind the guide's.

**Key pieces are not "upgraded" away.** A slot is kept when the guide wears a unique there and you are high enough to wear it, or when you are wearing a unique yourself. For a kept slot:

- An item you copy with higher numbers is not called an upgrade. Rook says which unique you keep there and which of its modifiers you would lose.
- "Find upgrades" becomes a search for that unique by name, cheapest first (or for better copies of it, once you wear it).
- Rook tells you when a level you gain makes one of the guide's pieces wearable.

You have the last word: every slot has "Keep this item" and "Look for any upgrade instead".

**Stat weights from the guide.** Taking a guide sets your stat weights from its finished build, unless you have set weights by hand. "Use the guide's stat weights" does it on request.

**What to know.**

- A shared build is one finished character, not a record of how it was levelled. So the breakpoints say when each of its pieces becomes wearable. Until then, wear whatever scores best; a slot waiting for a higher-level unique stays open to ordinary upgrades.
- The level at the end of each act is approximate and written for patch 0.5.5. It lives in `data/leveling.json` under `stages` and can be changed there.
- Rook treats every unique as a key piece. He cannot tell which unique modifiers a build truly depends on; that would take Path of Building's own calculations. If a unique in the guide is only there for its numbers, let the slot go with "Look for any upgrade instead".
- **A new site is contacted, on request only.** When you give Rook a build link, he fetches that one build from poe.ninja or pobb.in. Nothing is sent with the request: no cookie, no account. A build code needs no fetch at all.
- The sample guide in the preview is invented, its uniques included.

## What changed in 0.7.3

Typing no longer goes through the overlay at all. This is the fix for Rook's window not taking clicks after you typed in one of its text boxes.

- **What was wrong.** To let you type, Rook used to hide the overlay, make it able to take the keyboard, show it, and then do the same in reverse afterwards. On your PC it came back from that unable to be clicked. Shift+Tab still worked because that never needed the mouse.
- **Now.** Click a text box and a small box of its own opens right over it, already holding what the field held. Type, then press Enter to keep it or Esc to drop it; clicking anywhere else keeps it too. The build-code box works the same way (Ctrl+V, then Ctrl+Enter), and so does choosing a hotkey. The overlay itself is never hidden, re-shown or handed the keyboard, so there is nothing for it to come back from.
- `rook.log` now notes each time the typing box opens and closes, so a log from a bad session shows more.

## What changed in 0.7.2

A fix for Rook's window not taking clicks, and not closing, after Travel to Hideout.

- **The likely cause.** Rook's overlay lets clicks through to the game, and relied on Windows still telling it where the pointer was so it could catch clicks over its own window. That stops now and then, and a game reload (which is what travelling is) is one of the times. From then on the window was on screen but every click went through it.
- **Now.** The app itself reads where the pointer is a dozen times a second and tells the page, so catching clicks no longer depends on Windows passing mouse movement on. Whenever the overlay is shown again, and whenever the game log shows you arriving somewhere, Rook puts himself back on top and works out afresh what is under the pointer. A mouse press whose release the game swallowed can no longer jam it.
- I could not reproduce this on Windows, so this is a fix for the most likely cause, not a confirmed one. If it happens again, `rook.log` (tray icon, Open the data folder) from that session would tell me more.

## What changed in 0.7.1

A fix for the window freezing after typing in one of Rook's text boxes, and not closing.

- **What went wrong.** After typing, the text box kept hold of the page even though the keyboard had gone back to the game. Rook took that to mean you were still typing, so he stopped redrawing the window and refused to put it away. A second fault made it worse: giving the keyboard back hides and shows the overlay for an instant, and that swallowed the very click meant to close the window.
- **Now.** Closing the window, the summon key and Escape always end typing first and always work. A click on a button or the close cross lands before the keyboard is handed back. A box that has lost the keyboard ends typing by itself within a second. Clicking a switch no longer leaves the window unable to redraw.
- **Hotkeys while typing.** While a text box has the keyboard, Rook lets go of his hotkeys in Windows and answers the summon key himself, so Shift+Tab can be chosen as a hotkey and still puts Rook away mid-typing.

## What changed in 0.7.0

- **Travel to Hideout is one press.** It used to open the listing in a window where you pressed the site's button yourself. Now the button takes you to the seller of the listing you pressed it on. Every Instant Buyout row in the results has its own "Travel" button, and In Person rows have "Whisper".
  - How: Rook asks the trade site for that listing again (its travel token only lasts a few minutes and is only given to a signed-in account), then sends the same request the site's own Travel to Hideout button sends. One press, one request. The game does the travelling; Rook still sends nothing to the game.
  - This is a change to one of Rook's earlier promises ("never presses anything on the trade site"). The promise now reads: only this, only when you press it.
- **Streamlined.**
  - Settings is eight headings that open and close (Rook, His window, Hotkeys, Music, Game and build, Trade site, The nest, About) instead of one long page. It remembers which you had open.
  - Rook's card lists his windows one line each, so the card is shorter.
  - A listing's main action is on its row; you no longer have to open the listing first.

## What changed in 0.6.0

- **One key brings Rook up and puts him away.** Shift+Tab (change it in Settings, Hotkeys) opens Rook's card and the window you last had open, exactly as you left it: same page, same tab, same slot. Press it again and both are gone. Nothing is closed for good; it waits in the background. The old "open Rook's card" key (Alt+Shift+R) is replaced by this one.
  - While Rook runs, Shift+Tab is his in every program, and **Steam's overlay uses Shift+Tab by default**. If you play through Steam, change one of the two (Steam: Settings, In Game; Rook: Settings, Hotkeys).
- **Spotify on Rook's card.** What is playing, with Back, Play or Pause, and Next. See "Music" below for the one-time setup.
- **A donation button, if you want one.** Put the address of your donation page in `data/support.json` and a "Support Rook" button appears in Settings and at the foot of his card. While the address is empty there is no button anywhere. Nothing in Rook is behind a payment, and nothing checks whether anyone has given.

### Music

Rook steers the Spotify that is already playing (on this PC, a phone, a speaker) through Spotify's Web API. He plays nothing himself.

1. Settings, Music, "Open the dashboard". Sign in to Spotify's developer dashboard and create an app. Any name. Tick "Web API".
2. Under Redirect URIs add exactly `http://127.0.0.1:43917/callback`.
3. Copy the app's Client ID, then press "Paste the Client ID" in Rook, then "Connect to Spotify". Your browser opens Spotify's own page; allow Rook there.

Things to know:

- **Each person makes their own app.** Spotify limits a new app to a handful of accounts that its owner lists, so one Client ID cannot be shipped for everyone. If you share Rook with others, each of them does the three steps once. Lifting that limit means applying to Spotify for extended access.
- **Premium.** Spotify only lets Premium accounts be steered from another app, and asks that the app's owner has Premium.
- No password and no secret pass through Rook. He keeps one refresh token in `spotify.json` in his data folder, encrypted by Windows for your account, and "Disconnect Spotify" forgets it.
- He asks Spotify what is playing only while his card is open (every five seconds), and talks to `accounts.spotify.com` and `api.spotify.com` only.

## What changed in 0.5.0

Three things were asked for: a game around the crow, quieter alerts, and windows that stay out of the way of play.

**Rook keeps out of the middle of the screen.**

- The middle of the screen is the game's: the character stands there and nearly every click lands there. Rook and everything he shows keep to a strip down the left edge and a strip down the right (a quarter of the screen each by default; a fifth or a third in Settings).
- **One window, docked.** His window opens in the strip away from him, stops short of the bottom of the screen where the game keeps its globes and skills, and cannot be dragged over the middle. The ⇄ button in its corner moves it to the other edge (Rook swaps sides so he never sits on it). The window's title is a list of his other windows, and each one comes back where you left it.
- **Put away when you leave town.** When the game log shows you walking out of a town or hideout, Rook closes his window and the trade window. His card offers it back ("Back to where you were"). The Leveling buddy stays, since it is about the area you walk into. This can be switched off.
- **He perches only in a strip.** Drag him and the two strips light up; dropped over the middle, he flies to the nearest spot in one.
- **A stray click goes to the game.** Rook only takes a click once the pointer has rested on him: almost at once in town, after about half a second anywhere else. Until then the click is the game's. His line of text never takes a click at all.

**Quieter alerts.**

- The speech bubble with buttons is gone. What Rook has to say is a **short line of text beside him** for a few seconds. It cannot be clicked, stays inside his strip, and fades when the pointer comes near. Or choose **only a mark on him** and read nothing until you ask.
- Anything a note offers to do (Compare, Import it, Show listings) waits on **Rook's card**: rest the pointer on him, or press Alt+Shift+R. The card also lists his windows. A small ember mark on him means something is waiting there.
- **He stays on his perch.** Flying over to an item you copied is now a choice in Settings, off by default. When it is on he points briefly and goes home, and takes no clicks while away.
- What he volunteers waits until you are in town or a hideout, as before; news from his game always waits.

**The nest: Rook's game.**

- **Trust and bond levels.** Rook earns trust from what he sees you do: areas entered, levels gained, items checked, upgrades found and put on, permanent rewards picked up, recipes finished. Trust adds up to twelve bond levels, from Stranger to Crow-sworn.
- **Tricks and plumage.** Levels teach him tricks (he does them when asked, and now and then by himself) and grow new plumage you can choose.
- **Shinies.** Eighteen small things he carries home, each for a first or a tenth: a brass button for bringing him a build, a wax seal for putting on an upgrade. Each says how it is found. He can keep one beside him on his perch.
- **Errands.** Three small goals at a time ("Check 5 items", "Put on an upgrade"). They never run out of time, and any of them can be swapped for another.
- **The rules.** Nothing expires, nothing is taken away, dying costs nothing, and there is nothing to keep up day by day. "Keep score" in Settings switches all of it off.
- The game counts only what Rook already read (the clipboard, the game log, your build, searches you ran). It adds nothing that touches the game.

## What changed in 0.4.0

This version takes the lessons from the project's research notes (the Lokupoe lookup tool and its list of known limits, and poe2db as the database) and builds them into Rook.

- **Resistance past the maximum counts for nothing.** Rook reads your Resistance totals from your build. A point that would take you over 75% is no longer scored, on what you wear or on a listing, and a listing says so ("Only 26% of its 31% Fire Resistance counts"). A Resistance you are already at the maximum for is left out of the search as well. It is a switch on the Stat weights tab, on by default.
- **Where your build stands, and where to start.** Under your gear: each Resistance and how far short or over it is, and one suggestion for where to look first. Open what you wear in a slot to see where its value comes from, stat by stat.
- **Best buys for a budget.** Say what you have to spend in all, and after "Check every slot" Rook picks the set of listings, one for each slot at most, that gains the most for that money. Three modest upgrades often beat the one grand one.
- **Budgets that fit the economy.** The budget steps were built for a Divine Orb worth about a hundred Exalted Orbs. Late in a league it is worth several hundred, so the steps now follow whatever rate you set. Rook also carries a dated reading of the rates (from the project notes: 11 November 2026, Forbidden Rites) that you can start from with one press. He never applies it himself.
- **Stat weights: find, undo, keep, share.** A box to find a stat, Undo for the last change, weights remembered for each build so switching builds and back loses nothing, and Copy and Paste to back them up or hand them to a friend. Stats that turn up on listings but have no weight are listed, ready to switch on.
- **Look it up.** Every item has links to its base type and to everything its item class can roll, on poe2db. They open in your browser.
- **Prices on copied items.** An item copied from a Merchant's Tab or a priced stash carries its price in a note; Rook reads it and says what the upgrade costs.
- **Ready for 1.0.** A button fetches the trade site's stat list afresh (Settings), Rook says when your league has gone from the site's list, and there is a short list below of what to do on the day.
- **Try a sample build** from the first screen, to look around before bringing your own.

## What changed in 0.3.0

- **Listings open on the trade site properly.** The trade site now writes the search itself into its links, and Rook's links were still in the old form, so they opened the wrong page. Rook now builds links the site's way. Every listing has its own link that opens that one listing, not the whole search.
- **Travel to Hideout.** An Instant Buyout listing has a Travel to Hideout button. It opens that listing on the trade site in a window of Rook's own, signed in with him, with the site's hideout button in front of you. An In Person listing has Copy whisper instead. (Why it is two presses and not one is under "Buying" below.)
- **Path of Building and Rook stay in step by themselves.** Rook can follow the file Path of Building saves: press Ctrl+S there and Rook reads the build again. Nothing to copy. If you do copy a build code, Rook notices it on the clipboard and offers to import it. And any listing can be copied as an item Path of Building reads with Ctrl+V.
- **Importing a build says what went wrong.** When the clipboard does not hold a build code, Rook says what it does hold (an item, a link from the Share button, other text, nothing) and what to press instead. Codes that arrive wrapped over several lines or in quotes now import.
- **The gear checker is rearranged** around things you already know from the game: your gear in the shape of the Inventory, items that read like their descriptions in game, and the trade site's own names on the buttons. See "How the windows are arranged".

Earlier, in 0.2.0: the overlay stopped taking the keyboard from the game, the sign-in window and signed-out searches arrived, the value-against-price graph replaced the old lists, and Rook became pixel art.

## Run it on Windows

**The easy way: the setup file.** Run `Rook-Setup-0.25.0.exe` and follow it. It puts Rook in your user folder (no administrator needed), adds him to the Start menu and the desktop, and starts him at the end. Nothing else to install: no Node.js, no command window. To remove him, use Windows' Apps list ("Installed apps"), like any other program.

Windows may warn that the file is from an unknown publisher, because it is not signed (signing costs money every year). Press "More info", then "Run anyway". That is normal for small free tools; it does not mean anything is wrong with the file.

Rook opens on **Getting started** the first time: a few steps that find the game, choose how much Rook shows, and set up Path of Building so he can read your build. It ticks each step off by itself where it can.

The `data` files you can edit by hand (orb prices and the rest) are in Rook's install folder, under `resources\app\data` (by default `%LOCALAPPDATA%\Programs\Rook\resources\app\data`). Your settings live in `%APPDATA%\Rook`, apart from the program, so they survive updates and reinstalls.

**From the zip, the old way.** For anyone who would rather run the source:

1. Install Node.js (the LTS version) from nodejs.org.
2. Unzip it. If you have 0.2.0, the quickest way is to unzip into the same place as before, so the new `rook-overlay` folder lands on the old one, and say yes to replacing files: that keeps the Electron download you already have. Unzipping somewhere new works too; the first start then downloads Electron again (a minute or two). Your settings live elsewhere (`%APPDATA%\Rook`) and carry over either way.
3. Double-click `start.bat`. Rook appears in the lower right of your screen and in the system tray.

From a terminal the same thing is `npm install`, then `npm start`.

**Making the setup file.** `npm run installer` builds `dist\Rook-Setup-<version>.exe` with electron-builder (settings in `installer/electron-builder.json`). On Windows it runs as it is; on Linux it needs Wine.

Set the game to **Windowed Fullscreen** (Options, Graphics). In exclusive fullscreen nothing can draw over the game.

## Use it

| To do this | Do this |
|---|---|
| Bring Rook up (his card and your last window), or put him away | Shift+Tab |
| Open Rook's card only | Rest the pointer on him |
| Move him | Rest the pointer on him, then drag. He keeps to the edges |
| Switch windows | Click the window's title |
| Move the window to the other edge | Its ⇄ button |
| Ask about an item | Hover it in game and press Ctrl+Alt+C (Ctrl+C also works, without Prefix and Suffix details) |
| Close a window | Its × button |
| Quit | Tray icon, Quit Rook |

Everything in Rook's windows works with the mouse alone: numbers have − and + buttons (hold one to keep going), and choices are rows of buttons. The few text fields borrow the keyboard only while you are typing in them; a line across the top of the screen says so, and Enter, Esc or a click in the game hands it back.

### Gear checker

The top of the window says what Rook knows in two sentences: which **build** he has and where it came from, and whether you are **signed in** on the trade site and in which league. Each has "Change" beside it, which opens the controls for it.

1. **Give him your build.** Easiest: under Build, pick your build from "Follow a saved build". Rook lists what Path of Building has saved, newest first. From then on, saving in Path of Building updates Rook. Otherwise: in Path of Building choose Import/Export Build, Generate, Copy (not Share, which copies a link), and Rook offers to import it. No Path of Building? Copy each item you wear in game and choose "I'm wearing this" on the Compare tab. Or try the sample build first.
2. **Pick a slot.** Your gear is laid out like the Inventory. Each slot shows its picture, and once searched, the best upgrade found for it. An empty slot is marked "empty" and is searched like any other; a slot you cannot use (the Off Hand beside a two-handed weapon) or have told Rook you do not use is struck through and left alone. Underneath are your Resistances against the maximum, and a suggestion for where to start: the lowest-value piece of armour or jewellery, or once you have searched, the best find so far. Click what you wear in a slot to see the item and where its value comes from.
3. **Find upgrades.** The search is written as a sentence ("Up to 20 Exalted Orbs. Instant Buyout and In Person listings."); "Change" beside it opens the budget and the rest. The graph shows every listing found: price along the bottom, value up the side, a line across at what you wear now. The teal dots joined by a line are the ones where nothing cheaper is stronger, so walking that line from left to right is the whole decision. Hover a dot for details, click it to open the listing in the list underneath.
4. **Open a listing** for what it changes on your character, the item itself, and the buttons to buy it or try it in Path of Building.
5. **Check every slot** (under your gear) runs one small search per slot. **Best buys for a budget** then shows two things: what to buy with a sum to spend in all (one listing for each slot at most, the most gain the money covers), and slot by slot, the biggest upgrade within each budget step.

"Value" is each stat on an item times its weight, added up. The **Stat weights** tab shows the weights, named as the game names the stats. Elemental Resistances and Attributes are linked so one number moves all three (unlink them to set one alone), and you can say what an empty Prefix or Suffix Modifier is worth to you, so items with room to craft score higher. Find a stat with the box at the top; Undo takes back the last change. Weights you set by hand are kept when your build updates, and remembered for each build, so they are there when you come back to it. "Copy these weights" puts them on the clipboard as text; "Paste weights" takes them back, on this PC or another.

**Resistance and the maximum.** With "Stop counting Resistance past the maximum" on, Rook uses the Resistance totals in your build. If you are at 79% Fire Resistance wearing gloves with +30%, only 26% matters on any pair of gloves, so that is all a pair is credited with. It needs a build from Path of Building, which carries those totals; without one, every point counts.

**Exchange rates.** Prices in Divine Orbs or Chaos Orbs go on the graph once you set what those are worth in Exalted Orbs (the gear checker asks when it needs it). Rook never sets rates himself. He carries one dated reading you can start from with a press, and says when it is from another league or more than three weeks old. A Divine Orb has been worth anything from 65 to over 700 Exalted Orbs within a single league, so check the Currency Exchange in game. To change the reading that ships with Rook, edit `data/rates-snapshot.json`.

**Looking things up.** Under any item, "On poe2db" links to its base type (or the Unique itself) and to the Modifiers its item class can roll. The page opens in your own browser; Rook does not read it.

**Open this search on the trade site** shows the search on the site itself, with every listing. Rook sends nothing for that: the link carries the search.

### Buying: Travel to Hideout and whispers

- **Instant Buyout listing: Travel to Hideout.** One press, on the listing's row ("Travel") or in its details. Rook asks the trade site to take your signed-in account to that seller, exactly as the site's own button does, and the game moves your character. The game has to be running and Rook signed in. If the site refuses (seller offline, item sold) Rook shows its words. "Show on the trade site" still opens the listing itself.
- **In Person listing: Copy whisper.** Rook copies the trade site's own whisper for that listing. In game press Enter, Ctrl+V, Enter.
- **Copy for Path of Building** copies the listing as an item. In Path of Building open Items and press Ctrl+V to see what it does to your real numbers before you buy.

**Why Travel to Hideout is two presses.** The travel is something the trade site does for a signed-in account, and it is the site's button that does it. Rook could only do it himself by imitating that button's request, which Grinding Gear Games does not publish and which acts on your account and your character. Rook does not do that, and he does not press buttons on the site for you either. He gets you to the right listing, signed in, with the button in front of you.

**Where the listing opens.** By default in a window of Rook's own that shows pathofexile.com and nothing else (links that lead elsewhere open in your browser) and shares Rook's sign-in, so the hideout button works there once you have signed in with Rook. If you would sooner use your own browser, where you may already be signed in, switch "Listings open in" to "My browser" (under Trade site, or in Settings).

### Path of Building and Rook

- **Follow a saved build.** Rook looks in `Documents\Path of Building (PoE2)\Builds` (or the folder you chose in Path of Building's options) and reads the build file you pick. He checks it every couple of seconds; when you save in Path of Building, he reads it again and a note beside him says so. He only ever reads the file. If your gear changed, old search results are cleared; weights you set and items you told him you wear are kept. If Path of Building is the portable kind that keeps builds beside the program, use "Choose a file".
- **A copied build code is offered.** Copy a code in Path of Building and Rook says so, with an Import it button, and the gear checker shows the same offer. Nothing is imported until you say yes.
- **Your second weapon set.** If the second weapon set is the active one in Path of Building, those are the weapons Rook checks.

### Crafting coach

Copy an item with Ctrl+Alt+C and Rook suggests a recipe for it, or pick one. Copy the item again after every orb and he gives the next step. Advice comes from the item's actual state, so it stays right if you skip or repeat a step. The top of the window always shows the last item Rook read.

## How the windows are arranged

You asked for the windows to feel more familiar. These are the rules the gear checker now follows, and where each one shows:

- **Use what the player already knows.** People spend far more time in the game and on the trade site than in Rook, so he borrows their shapes: gear sits where the Inventory puts it, an item is set out like its description in game (name on a plaque in its rarity colour, properties, a rule, Modifiers), and buttons carry the trade site's words (Travel to Hideout, Instant Buyout, In Person).
- **One next step at a time.** Only one thing in a view wears the ember colour: Import it, then Find upgrades, then Travel to Hideout or Copy whisper on the listing you opened.
- **Say the state; fold the controls.** What Rook knows and what the search will be are plain sentences. The fields behind them open on "Change" and close on "Done". The three settings that used to sit across the top are gone from view until wanted.
- **Show where things stand.** Each slot carries the best upgrade found for it. The build line says where the build came from and when it was last read. A search says which step it is on and how many listings it has.
- **Recognise, don't recall.** Slots are pictures in fixed places, not a row of words; the same actions sit in the same order on every listing.
- **Say what went wrong where it went wrong.** A failed import stays beside the import buttons with the way out next to it, instead of passing by in a notice.
- **Answer every press.** Each listing button leaves a line under it saying what happened and what to do next.

The pictures on the slots are Rook's own pixel drawings (`src/renderer/js/icons.js`), not the game's art.

## Signing in on the trade site

**Why.** Signed out, the trade site refuses any search that ranks listings by stat weights, and it only lets a signed-in account travel to a seller's hideout.

**How it works.** "Sign in" opens the official login page (`https://www.pathofexile.com/login`) in its own window. The window's title always shows which site it is on. If you sign in through Steam, Epic or another service, that service's own sign-in page is shown in the same window, so for that moment the window is on their site, not pathofexile.com. You type your details into those pages, not into Rook; Rook never sees your password. When the site has signed you in, the window closes.

**What is kept.** The session cookie the site sets, in Rook's own data folder on your PC (`%APPDATA%\Rook`), exactly as a browser keeps it. It is only ever sent back to `pathofexile.com`. "Sign out" (under Trade site, in Settings, or on the tray icon) deletes it and closes Rook's trade window.

**What you should know before you do.** There is no official way for a home-made tool to sign you in: Grinding Gear Games' developer documentation says it cannot take on new applications for its OAuth sign-in at the moment. The same documentation says only the APIs listed there are supported for third-party tools, and that working out and using the website's other endpoints is against the Terms of Use. The trade search Rook uses is the one the trade website itself uses, the same one the well-known price-check overlays and Path of Building call, and it is not on that list. Rook keeps to the site's request limits, only searches when you press a button, and stops asking for a kind of search the site has refused. That is care, not permission, and whether to use the trade features, signed in or not, is your call. Opening a listing or a search on the site, and following your saved build, send no requests from Rook at all.

**You do not have to sign in.** Without it Rook still finds upgrades: it asks for listings that carry your most important stats at three price levels and scores them itself. Listings still open on the site, and with "Listings open in" set to "My browser" they open wherever you are already signed in. The Compare tab, the crafting coach and the leveling buddy never touch the trade site.

## What Rook reads, and what he never does

He contacts one site, pathofexile.com, and one other only if you ask: pobb.in for the one build you hand him a pobb.in link to as a guide (once this copy of Rook has a contact to send with the request). He fetches nothing from poe.ninja. The sign-in window is the one place another site can appear: the sign-in service you pick on the official login page. Database pages on poe2db.tw and the donation page open in your browser when you press their buttons; Rook does not fetch them.

He reads five things:

- **The clipboard**, a few times a second, looking for item text that the game's own Ctrl+C or Ctrl+Alt+C put there, or a build code that Path of Building's Copy button put there. Anything else on the clipboard is ignored and never stored. A build code is only looked at closely enough to offer it; it is kept until you answer and never written to disk unless you import it. (With "Notice the same item copied twice" switched on in Settings, he also empties the clipboard after reading an item. It is off unless you turn it on.)
- **Client.txt**, the log the game writes (area changes, level-ups, deaths, reward lines).
- **The build file Path of Building saves**, if you choose to follow one. Read only.
- **A build file of the game's own Build Planner** (`.build`, in Documents, My Games, Path of Exile 2, BuildPlanner), only the one you pick, once, when you pick it. Read only; the folder is looked in only when you press the button.
- **The official trade site**, only when you start a search.

He writes to the clipboard only when you press a button that says Copy (a whisper, an item, a link, or the vendor search). There is one exception, and it is off unless you switch it on: "Notice the same item copied twice" (Settings, Copying items) empties the clipboard after Rook has read an item from it.

He never sends key presses or mouse clicks to the game, never reads the game's memory, and never changes game files or Path of Building's files. On the trade site he does one thing for you, and only when you press Travel to Hideout: he sends the one request that the site's own button sends, once per press. He never buys anything and never repeats a request on his own.

## Whose work Rook builds on

Rook stands on other people's work. The rule: keep to each one's terms and stated wishes, use what they publish for tools before anything else, and where they are silent, ask. Read on 21 November 2026.

| Whose | What Rook does | What they ask | Where Rook stands |
|---|---|---|---|
| Grinding Gear Games: the game | Reads the log file and the clipboard; shows an overlay. Reads no memory, changes no files. Sends nothing to the game, except in the one-key way (off unless switched on): one press of Rook's key sends the game's own copy key once, only when the game is the window in front | Tools apart from the game are permitted, not encouraged. The player must know what is done with the data. The clipboard may be read once for each manual key press. Public tools carry a notice that they are not affiliated | Within it for a new install. An existing install still watches the clipboard until switched (Settings) |
| Grinding Gear Games: the trade site | Searches it, reads listings, and sends the Travel to Hideout request, through your signed-in session, one request for each press | The developer page says working out and using website addresses beyond the documented ones is against the Terms of Use. New applications for official access are not being processed | **Outside the written terms.** Other overlays do the same and no action against them is on record, but that is tolerance, not permission. The alternative that stays inside the terms is to open a filled-in search on the site in your own browser, which Rook can already do ("Open this search on the trade site"). Decided 21 November 2026: Rook keeps searching inside the app, as established overlays do, and stays under the site's request limits: he reads the limits the site sends with every answer, keeps one request under them, waits out any "retry after", and remembers a refused kind of search so he does not ask it twice. The key-press rule above is about game inputs and clipboard reads; the developer page sets no such rule for requests to the site |
| poe.ninja | Nothing | Only its economy data is open to tools, through a tool's own server, not from each player's computer. Build pages are for its own use | Within it. Orb prices ship with Rook and are set by hand until there is a server of Rook's own |
| pobb.in | Fetches one build when you hand over a link and press the button | Use `/<id>/raw`; send the tool's name and a contact | Within it, once a contact is set. Until then nothing is fetched |
| Path of Building | Reads the build file it saves, and codes it copies. Changes nothing. Ships a copy of its Modifier, base and Essence data as `data/crafting.json` (made by `scripts/import-pob-crafting.js`), of its skill gem names and tags as `data/gems.json` (made by `scripts/import-pob-gems.js`), and of the names and wording of the passive tree's keystones, notables and ascendancy nodes as `data/book.json` (made by `scripts/import-pob-book.js`) | MIT licence. The game data in it is Grinding Gear Games', mined from the game's own files, as every build planner and crafting tool does | Within it. Credited here; nothing is fetched |
| Alegreya and Alegreya SC (Huerta Tipografica) | The typeface of Rook's titles and item names in the stone and bronze style; ships in `src/renderer/fonts/` | SIL Open Font License 1.1 (`src/renderer/fonts/OFL.txt`) | Within it. Credited here; nothing is fetched |
| poe2db | Opens its pages in your browser. Reads nothing from them | No terms found | Within it |
| Craft of Exile | Opens it in your browser from the Crafting coach ("Open Craft of Exile"). Uses nothing of its data | States no terms for reuse of its data | Within it. Its odds, collected from players' crafts, would need its author's permission |

## What has been checked, and what has not

Checked here, on Linux, before you got this:

- 155 automated tests pass (`npm test`). New in 0.13.3: which build links are fetched and how, the contact rule, the clipboard read on a key press, boots targets. New in 0.13.2: one test for each fix from the code review. New in 0.13.0: the vendor search (how a stat becomes a term, the order of terms, a wider term swallowing a narrower one, the length limit, the player's own strings). New in 0.12.0: uniques let into searches and the extra search for wearable ones, empty slots searched (and what an empty Off Hand takes), the Off Hand not in use beside a two-handed weapon, the player's say on a slot, the new checklist line, and fewer stats asked for at low levels. New in 0.11.0: the checklist (which part of the campaign, each line, the next step, its one notice), roll ranges, Modifiers marked as doing nothing for the build, and Resistance totals on a copied item. New in 0.10.0: presets and a change by hand becoming Custom, looks from the data file, notices rationed (one a visit, weightiest first, each subject once, a question waved away), rewards walked past, the coach's verdict, and the wearable-only limit on searches. The nest's tests went with the nest. From 0.7.3: the typing box (the overlay left alone while it is up, only the box listened to, Enter, Esc and clicking away, hotkeys let go and taken up again). From 0.7.0: travel asks for the listing again and then sends one request, sends nothing when there is no token or the listing is gone, and puts the site's refusals into words. From 0.6.0: the Spotify sign-in (PKCE, an answer that is not Rook's refused, tokens never shown to the page, only Spotify's two hosts contacted, renewal after an hour, Spotify's refusals put into words), the summon key, and the donation link accepted only as an https address. From 0.5.0: the game (trust, levels, shinies found once, errands that make room and give way, nothing counted twice, nothing lost on death, a damaged save put right), its news waiting for town, the window and the trade window put away on leaving town, the edge strips on common screen sizes, the window staying inside its strip, and Rook snapping to a strip. From 0.4.0: Resistance past the maximum (on worn gear, on listings, and left out of searches), where a build stands and where to start, best buys for a budget (including never buying one listing for both Ring slots), budget steps at different rates, the rate snapshot being offered and never applied unasked, undo, copy and paste of weights, weights kept for each build, prices in item notes, database links that can only ever point at poe2db, and fetching the stat list afresh. From 0.3.0: trade links are packed and unpacked the way the trade site's links are; a listing's own link holds its seller, price, item type and a few of its stats; whispers and item text for Path of Building; what the clipboard holds (item, build code, link, other); wrapped and quoted build codes; finding and listing saved builds; reading a followed build again only once it is whole; keeping hand-set weights across an update; the trade window (official site only, shared sign-in, put away on arrival); and that the page cannot make Rook read a file he did not list himself.
- The overlay page was loaded in Chrome exactly as the app loads it, with a stand-in for the app behind it: no page errors, buttons never ask for the keyboard, the paste box asks for it and gives it back. In 0.5.0 the same walk checked that Rook takes no clicks until the pointer has rested on him, that his line of text never takes one, and that the window, the line and the card stay inside the edge strips.
- The interface was looked at in Chrome at desktop and phone sizes (`npm run preview` builds that page).

Not checked, because it needs a Windows PC with the game, Path of Building and a trade site account. These are the things to tell me about:

- **29 November 2026.** Everything below was written before it had been tried; the owner has since run every version up to 0.30.2 on his PC over the live game.
- **New in 0.16.0.** Whether "Price it" finds a Unique by name on the live trade site (the same search form Rook uses for a guide's Unique, also untried live). Whether the labels on Rares ("can use this too" / "for this build only") agree with your own judgement on a real pair of builds.
- **New in 0.15.1.** Whether Rook's Resistances still match your character sheet after you walk back into an earlier act and after you restart him.
- **New in 0.15.0.** Whether the count of orbs keeps up with a real craft: copy the item with Ctrl+Alt+C after each orb and see that "Spent so far" names the orb you used. Whether a Magic item is still taken for the same item once it turns Rare (its name changes; Rook goes by its base type and Item Level). Whether "Buying is cheaper" agrees with what you would have done.
- **New in 0.14.0.** Whether the Resistances on the checklist match your character sheet in each act.
- **New in 0.13.3.** Whether Alt+Shift+C registers on your PC and reads an item after you copy it (the same mechanism as Shift+Tab, which works for you). Whether poe.ninja's character page offers the build's code to copy, as it did when you tested 0.9.0. Whether pobb.in accepts the request once a contact is set.
- **New in 0.13.0.** Everything about the vendor search in the game itself: whether the string pastes whole, whether each term lights up what it should and nothing else, and whether a group such as `(fire|lightning) resistance` works in the game's search box (guides show groups like it, I have not tried one).
- **New in 0.12.0.** Whether the trade site accepts a search for uniques by rarity with no stats asked for (it is the same form Rook already uses to find a guide's unique by name, also untried). What actually comes back for a level 5 to 20 character, signed in and not: this is the thing you noticed, and I could only test it against an invented market. Whether "quiver", "focus" and "shield" are the right guesses for your empty Off Hand. The uniques in the preview are invented.
- **New in 0.10.0.** Whether the trade site accepts a limit on Strength, Dexterity and Intelligence in a search (Rook falls back to level only if it does not). Whether the “!” and “?” marks are easy to see over the game. Whether rewards are called "walked past" at the right moment.
- **New in 0.6.0.** Whether Windows lets Rook take Shift+Tab while the game or Steam is in front.
- **From 0.5.0.** Whether clicks really pass through Rook until he wakes (in the app this depends on Windows handing the page pointer movement while the window lets clicks through, which the earlier versions already relied on). Whether the strips suit your screen and the game's own HUD: the window stops a fifth of the way up from the bottom, and I could not check that against the 1.0 interface. Whether "put away when you leave town" fires at the right moments; it depends on the game log naming towns and hideouts the way it does today.
- **From 0.4.0.** Whether your Resistances under the gear match what the game shows (they come from Path of Building's totals). Whether an item copied from a Merchant's Tab shows its price (Rook expects the game's note line, "Note: ~b/o 12 exalted"). Whether the poe2db links land on the right pages: the page names were checked for Gloves, Quarterstaves, Rings and one base type, and the rest follow the same pattern. The rate reading is from the project notes; on the day I checked, trackers put a Divine Orb anywhere from about 590 to 735 Exalted Orbs, so set your own from the Currency Exchange.
- **Whether listings now open on the right page.** The link format was taken from Path of Building's current source, which reads and writes the same links; no link from Rook has been opened on the live site. If a link opens the wrong thing, send me the link: every page Rook opens on the trade site is noted in `rook.log` (tray icon, Open the data folder).
- **Whether one listing comes up, or several.** A listing's link asks for that seller, that price and a few of the item's stats. If the seller has near-identical items at the same price you will see more than one.
- **Travel to Hideout.** The request is the one the trade site's page sends, as other overlays for the game use it, but it is not a published interface and I could not try it: whether it works, what the site answers when it refuses, and whether listings Rook fetches carry a travel token for your signed-in account all need checking on your PC. If it fails, send me the words Rook shows.
- **Whispers.** Rook copies the whisper the site sends with each In Person listing. If the button says there is none for a listing that should have one, tell me.
- **Following your saved build.** The folder is the one Path of Building's source uses. If your builds are not found, "Choose a file" works for any location; tell me where yours were.
- **Pasting a listing into Path of Building.** The text follows the layout Path of Building uses for items it takes from the trade site. Rook reads it back correctly; Path of Building itself has not been tried.
- **If importing a code still fails**, the message now says what Rook found. Send me that message. `rook.log` also records the length and kind of what was on the clipboard, never the text itself.
- From 0.2.0 and still unconfirmed: live trade searches, the sign-in window against the live site, and the exact names of the site's listing options.
- Only the English game client is supported.

## If something is wrong

- **Nothing shows over the game:** switch the game to Windowed Fullscreen.
- **Nothing happens on Ctrl+Alt+C:** the pointer must be over the item with its description showing, and the game must have the keyboard (click once in the game). Then use "Check the clipboard now" in the Crafting coach. Copying the same unchanged item twice looks like one copy; "Read the clipboard again" repeats the answer.
- **"The clipboard holds a link to a build":** Path of Building's Share button copies a link. Press Generate, then Copy. Better, follow your saved build and skip the clipboard.
- **The build line says the file is not there any more:** it was renamed, moved or deleted in Path of Building. Rook keeps the build he last read. Choose the build again under Build, Change.
- **A listing opens but the site asks you to log in:** sign in with Rook (he opens his sign-in window for you) and the listing comes back afterwards. Or set "Listings open in" to "My browser".
- **The trade window is in the way:** it is an ordinary window; move it or close it. It comes back with the next listing.
- **Rook's buttons do not respond to clicks:** right-click the tray icon and untick "Never take the keyboard from the game". Rook then takes the keyboard when clicked and hands it back as soon as the pointer leaves his windows. Tell me if you needed this.
- **A search says the trade site asked for a pause:** wait the time it gives. Rook does not retry on its own.
- **A hotkey does nothing:** another program has it. Change it in Settings (press Change, then the new keys).
- **Rook cannot find Client.txt:** Settings, Choose Client.txt. It is in the game folder under `logs`.
- **Anything else:** `rook.log` in the data folder (tray icon, Open the data folder) records what Rook read and any errors, and the tray menu has Developer tools.

## On the day 1.0 arrives (11 December 2026)

The research notes list what a new release can break. For Rook:

1. **Fetch the stat list again** (Settings, Trade site data). Stat ids can change with a release, and Rook keeps the old list for a week otherwise.
2. **Pick the new league** (Trade site, Change). Rook says so if the league you had is gone from the site's list.
3. **Set the exchange rates again.** A new league starts with a Divine Orb worth a small fraction of what it is worth now. The reading that ships with Rook will be wrong; he will tell you it is from another league. The same goes for the orb prices in the Crafting coach ("Change prices").
4. **Lower your budgets** to match.
5. **Tell me what the trade site does.** The form of its links and the weighted search are as Path of Building's code had them in November 2026. Rook uses the same weighted search Path of Building does (the notes had assumed a newer kind; I checked and kept the one Path of Building sends).
6. **The vendor search terms need a look** (`data/vendor-search.json`): 1.0 adds base types and two weapon classes, and may change item wording.
7. **The campaign data needs a pass from me**: `data/leveling.json` covers Acts 1 to 4 (since 0.37.0 the Interludes are removed; Acts 5 and 6 have no rewards listed yet). poe2db already lists quests for the later acts, which is where the update will come from.

## Limits and what comes next

- **Travelling in one press.** Not included, for the reasons under "Buying". If you want it anyway, say so and I will set out what it would take and what it risks.
- **Build links for your own build.** A link is only read as a guide (the Guide tab). For your own character, Rook follows the saved file or reads a copied code.
- **Sending things into Path of Building.** Path of Building has no way for another program to hand it an item, so that direction is copy and Ctrl+V.
- **Spotting loot on the ground by himself.** Not included. Without reading game memory (not allowed) it would mean reading the screen, which is unsettled ground with the game's rules. He can fly to an item when you hover it and copy it (Settings, "Fly over to an upgrade").
- **Following the game window.** He covers the primary display and stays visible when you Alt+Tab; put him away with his own key or the tray menu.
- **Exchange rates and orb prices are set by hand.** poe.ninja asks desktop apps not to call it directly from players' machines, so nothing is fetched. Rook ships a dated reading of each as a starting point.
- **Crafting costs count orbs, not luck.** "Filling every empty Modifier" is one orb for each; how many tries a good roll takes is not something Rook knows.
- **Best buys add up gains one by one.** Each listing's gain is worked out against what you wear now. Two picks that both top up the same Resistance can overshoot the maximum between them; Rook says so when that happens, but does not re-score the set as a whole.
- **Listings are fetched, not pasted.** The earlier lookup tool could not call the trade site, so you pasted results into it. Rook searches for himself, so there is no paste box; an item you copy on the trade site or in game is still read and compared.
- **Weights are a starting guess,** not a damage simulation. Path of Building's own trade search uses its full calculation engine; Rook's angle is doing it from inside the game, with the graph and the slot-by-budget table.
- **Game data is for patch 0.5.5.** Version 1.0 arrives on 11 December 2026 with two more acts. The campaign rewards (`data/leveling.json`) and crafting recipes (`data/recipes.json`) will need a pass then.

## Change what he knows and says

Everything game-specific is plain JSON in `data/`:

| File | What it holds |
|---|---|
| `recipes.json` | Crafting coach recipes, as rules checked top to bottom |
| `leveling.json` | Permanent rewards by area, Flask levels |
| `crow-lines.json` | Everything Rook says, in two tones |
| `weight-presets.json` | Starting stat weights, which stats are linked, and a typical roll for each stat |
| `trade-stats-seed.json` | Common trade stat ids and their wording, used until the live list is downloaded |
| `rates-snapshot.json` | The dated reading of exchange rates Rook can offer as a starting point |
| `game-version.json` | The releases that leave saved builds out of date (1.0 on 11 December 2026). Change the time here if a release moves |
| `crafting.json` | Which Modifiers can roll on which base, at what Item Level, in which tiers, and what each Essence guarantees. Made from Path of Building's data by `scripts/import-pob-crafting.js`; not for editing by hand |
| `orb-prices.json` | What one of each crafting orb costs in Exalted Orbs, with the date they were read. Change a number here, or in the Crafting coach under "Change prices" |
| `sample-build.xml` | The made-up build behind "try a sample build" |
| `looks.json` | Rook's looks: a name and the colours each one changes |
| `checklist.json` | The checklist's targets for each part of the campaign |
| `vendor-search.json` | The words the vendor search uses for each kind of item, and how long it may be |
| `overlay-presets.json` | The Simple, Standard and Full presets: what each shows |

Each file starts with an "about" note describing its format. Restart Rook after editing. His drawings are in `src/renderer/js/crow-sprite.js` and the slot pictures in `src/renderer/js/icons.js`, one letter per pixel.

## Layout

```
src/core/      all the logic, no Electron: parsers, scoring, trade, coach, session
src/main/      the Electron shell: window, keyboard handling, sign-in, the trade window,
               tray, clipboard, the game's log, Path of Building's saved builds
src/renderer/  the page: Rook, his line and card, the docked window and its five pages
data/          game data and Rook's lines
scripts/       builds the preview page and its sample data
test/          the tests
```

`src/core/session.js` is the place to start reading: everything flows through it. When and how Rook speaks is `src/core/crow-brain.js`; where things may be drawn is `src/renderer/js/layout.js`. Trade links are made in `src/core/trade-client.js`; saved builds are found and followed in `src/main/build-watcher.js`.

## Credits

In the experiment 0.37.0-pob.4, the "For your build" sentence is worked out by Path of Building Community's PoE2 calculator (github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2, MIT), run by LuaJIT (luajit.org, Mike Pall, MIT). Both ship unchanged in `engine/`.


File and request formats were worked out with the help of open-source projects that already handle them: Exiled Exchange 2 and Awakened PoE Trade (item text, log lines, trade requests) and Path of Building (build codes, saved builds, the form of trade site links, item text). The value-against-price graph, shared weights and the worth of an empty Modifier are ideas from arevtur. The Resistance maximum, best buys for a budget, the value breakdown and the weights tools come from the project's own earlier lookup tool. Database links go to poe2db.tw. No code from any of them is included. Trade stat ids and stat wording come from the trade site's own stat list.
