# Rook field notes — what Ryan's own PC has shown

Copied from the claude.ai Project "Rook" (doc "Rook field notes", last updated at 0.12.0) when the project moved to Claude Code on 25 Nov 2026. Later: on 22 Nov 2026 Ryan ran 0.17.0 and reported that crafting costs priced the cheap orbs far too high (fixed in 0.17.1) and that Widowhail was judged wrongly (fixed in 0.18.0).

Ryan's setup, from his rook.log: Windows, Path of Exile 2 through Steam (game in English), Path of Building (PoE2) builds in OneDrive\Documentos, Electron 45.4.1.

## Confirmed working on his PC
- Client.txt is found and followed; the saved Path of Building build is followed.
- Trade site sign-in holds between runs.
- Travel to Hideout (the POST to /api/trade2/whisper with the listing's hideout_token): accepted by the trade site every time, on 0.7.1 and 0.7.2.
- The summon key (Shift+Tab) puts the window away even when the mouse is not being caught.
- 0.7.3: the separate typing box fixed the freeze after typing.
- 0.9.0: the clipboard is read. Copied items and build codes are picked up, and a poe.ninja code shows totals.
- 0.10.0 (presets, notices, Inventory-shaped tiles): "the first fix went well".

## Problems found, and what was done
1. After typing in a text box the window froze and would not close (0.7.0). Fixed in 0.7.1, then 0.7.3.
2. After Travel to Hideout the window could not be clicked or closed (0.7.1). 0.7.2: the app reports the pointer position to the page about 12 times a second instead of relying on Windows forwarding mouse movement; the overlay re-asserts on-top and click-through whenever shown and on every area change.
3. On 0.7.2, after "keyboard mode" the window could not be clicked while Shift+Tab still worked. The overlay does not come back clickable from the hide / setFocusable / show cycle. 0.7.3: text is typed in a small separate window (src/renderer/prompt.html, askText in main.js). The overlay is never hidden, re-shown or focused. Confirmed fixed.
4. The clipboard was never read (0.8.0/0.8.1): since Electron 44 clipboard.readText() / writeText() return Promises, and Rook treated the promise as text ("[object Promise]", 16 characters). The automated tests used a fake clipboard that answered at once. 0.8.2: every read awaits the text. Confirmed working on 0.9.0.
5. 0.9.0: a copied poe.ninja code replaced his own build instead of being compared with it. Follow-up added "Compare it with mine" first.
6. 0.11.0 on a new, low-level character: "a significant lack of prepared upgrades for low levels", no levelling uniques suggested, nothing for empty slots. Causes: every search sent rarity "nonunique"; empty slots were skipped; signed out, a listing had to carry 2 or 3 of the build's stats. 0.12.0: uniques let in plus a cheapest-wearable-uniques search while levelling; empty slots searched and put first on the checklist; fewer stats asked for at low levels. What the live trade site returns for a level 5 to 20 character is still unknown.
7. 0.17.0: crafting cost said about 6 Exalted Orbs for Transmutation, Augmentation and Regal before any Exalted Orb was used: shipped prices were Transmutation 1, Augmentation 1, Regal 4. 0.17.1: 0.05, 0.05, 1.
8. 0.17.0: Widowhail (a bow that makes the quiver stronger) was judged by its own damage and level. 0.18.0 judges it by the worn quiver.

## Standing lessons
- Do not hide and re-show the overlay, or change whether it can take focus, while the game is running.
- Do not rely on setIgnoreMouseEvents(..., { forward: true }) alone to know where the pointer is.
- Check Electron's breaking-changes page for the installed major version before trusting an Electron API from memory; package.json asks for ^45.
- Test fakes must behave like the real Electron version in use (async where it is async).
- The sample build is level 39 with every armour slot filled, so it hid what a fresh character sees. Try new features against a level 5 character with half its slots empty.
- rook.log logs travel requests, typing box open/close and clipboard changes by kind; it does not log clicks.
