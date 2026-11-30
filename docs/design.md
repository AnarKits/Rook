# Rook: design goal, principles and engine

Accepted by Ryan on 29 November 2026 ("Yes, start work on those things"), after the research in
`docs/research/engine-design-research-2026-11-29.md` and the audit in `docs/audit-2026-11-27.md`.
This is the test every feature is held to. Change it only with his say.

## The goal

**Whenever the player looks, Rook names the single thing most worth fixing on the character they actually
have, one way to get it without trading, and one reason they can check on their own screen.**

Rook is a diagnostician, not a calculator. From 1.0 the game's Death Summary says what got through; Rook says
which piece to change, what to look for and where to get it.

## Principles

1. **Needs before weights.** What the character is short of comes before what scores well. A point past a cap is worth nothing.
2. **Gates before scores.** Nothing is called an upgrade if it would switch something off or could not be worn: an attribute a gem or item needs, Spirit that is reserved, a requirement of the piece itself. (A Resistance lost is not a gate: it is a trade, weighed by the needs and warned of. Tried as a gate in review of 0.31.0, it blocked gloves with far more Life over one point of Fire.)
3. **A direction and a fact, never a flourish.** The one line of reason is a fact about the player's own character that they can verify. Explanations make people accept advice whether or not it is right, so a wrong reason is worse than none.
4. **Say what was not counted.** Where Rook cannot read or rank something he says so. A size is given only when it is a sum (see the survival calculator); otherwise it is a direction, and called a judgement.
5. **Rook picks the moment, and waits to be looked at.** He speaks at a death, a new act, a copied item. He never acts for the player.
6. **Being overruled costs nothing.** "Not for me" makes him re-rank, not argue. The stat weights tab (Full preset) is where a player overrules him.
7. **A no-trade answer first, and data that carries its patch.** Every rule that names a gem, node, unique or act is data, generated where possible, and stamped with the game version it was made for.

## The engine: one picture of the character, read by every tool

Rook learns a thing once (a copied item, a death, a typed number, a build file) and every tool is the better
for it. The tools are Rook's own small versions of what the community's tools do, built only from what he may
lawfully use:

| Part | What it is | Source | State |
|---|---|---|---|
| Rook's book | One generated set of game data: Modifiers, gems, uniques, passive tree names, campaign rewards | Path of Building's data (MIT). poe2db and the wiki are read by hand and linked, never copied (CC BY-NC-SA) | crafting.json, gems.json and book.json (passives) exist; permanent rewards to add |
| Gates | Requirements, Spirit, Resistances checked before any verdict | The item and the character | started in 0.31.0 |
| Needs | Shortfalls by act, and what keeps killing the player | data/checklist.json, data/killers.json | built |
| Survival calculator | How much bigger a hit of each kind the character takes after a change. A sum, not a judgement, and only where it is exact: "about" when only the Resistance moves, "at least" when the pool moves the same way, nothing when it moves against | Resistance arithmetic; Life hedged "at least" | started in 0.31.0 |
| Baseline by skill type | Attacks from the weapon, spells from gem level, minions from minion levels and Spirit | data/gems.json tags | partly built (main-skill.js) |
| Scaling signals | "This gem, node or unique makes this stat count as damage or defence" (the Mana-stacking case) | Rules in data/signals.json, matched on wording from Path of Building's data (data/book.json) | built in 0.32.0 against tree 0.5; regenerate and re-check after Path of Building's 1.0 release |
| Price it | A link to the trade site with a search for items like the copied one, which the site runs itself | The trade site, in the player's browser; Rook sends no search for it | built in 0.33.0 |
| Daily prices | Rook's own published price file | poe.ninja economy data or GGG's currency-exchange feed, fetched on Rook's side | approved, not built |

Not built, on purpose: a full damage simulator (Path of Building and PoE Upgrade Checker do it; Rook points
players who want exact numbers there), crafting odds (the game does not publish them), campaign routes, build
choice, loot filters.

## Staying useful as the player improves

Rook changes jobs; he is not outgrown. Three stages, offered when he notices progress and never switched by himself:

1. **Teach** (today's Simple): one thing at a time, every term explained, every suggestion with its reason.
2. **Assist** (Standard): the answer without the lesson.
3. **Quiet**: he speaks only when something is wrong (a gate tripped, a Resistance about to drop, a clear upgrade copied). Built in 0.34.0 as a preset, with the offer of each next stage made once (`data/overlay-presets.json`, `offers`).

The durable core for experienced players is the engine: gates, the upgrade search, the crafting coach's next
step, pricing, the campaign's permanent rewards. Every league resets characters, every patch changes rules, and
the endgame is a new learning curve, so the job recurs. Success is a player who got through the wall, not one
who still needs Rook a year on. Rook collects no usage data.

## Order of work

Before the 1.0 patch notes (about 4 December): gates; the survival calculator; the baseline; the machinery for
Rook's book and scaling signals, tested on today's data. After the patch notes: the resistance penalty per
act, where the interludes' rewards went, the 1.0 data refresh. After launch (11 December): look at the Death
Summary before designing around it. After Path of Building's first 1.0 release: regenerate the book and switch
signals on by name.

## Open with Ryan

- An overlay that works as a toggleable HUD, with Rook inside it and not always on screen: to be tried on an experimental branch once he has said how Rook should get his attention when hidden.
- Whether Rook may read the game's own build planner file; whether a link out to Craft of Exile is wanted; whether the typed start should ask one question about unusual scaling.
