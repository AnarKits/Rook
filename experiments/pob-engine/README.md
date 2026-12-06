# Experiment: Path of Building's engine inside Rook

A spike (6 Dec 2026), not part of Rook. Question: can Rook ask Path of Building (PoE2)
"what are this build's damage and defences, and what do they become with this item
instead of that one?" without a window, from Node. **Answer: yes on Linux, run here;
Windows not yet tried.**

## What is here

- `driver.lua` — runs inside LuaJIT, in a private copy of Path of Building's `src`
  folder. Starts PoB through its own `HeadlessWrapper.lua`, then answers one JSON
  line per request on stdin/stdout (`load`, `compare`, `equip`, `stats`, `new`,
  `skills`, `save`, `ping`, `quit`). PoB's own chatter goes to stderr.
- `pob-bridge.js` — starts that as one long-lived child process and gives promises
  (`load(xml)`, `compare(itemText, slot?)`, `equip(...)`). Also turns a build code
  into XML with Node's zlib (headless PoB cannot unzip).
- `demo.js` — makes a sample build, loads it, swaps gloves, prints numbers and times.

Nothing of Path of Building is committed. Nothing is fetched, nothing runs on a timer,
and the player's own Path of Building folder is never read or written.

## How to run it (Linux, as done here)

    # 1. LuaJIT at the commit Path of Building itself pins (its Dockerfile and its
    #    SimpleGraphic vcpkg port): 2460b3ff93a1c955de3d62cfc825de7d68dc272e (20 Jul 2026).
    git clone https://github.com/LuaJIT/LuaJIT && cd LuaJIT
    git fetch --depth 1 origin 2460b3ff93a1c955de3d62cfc825de7d68dc272e && git checkout FETCH_HEAD
    make            # gives src/luajit

    # 2. A PathOfBuilding-PoE2 checkout (needs src/ and runtime/lua/).
    # 3. From Rook's folder:
    node experiments/pob-engine/demo.js /path/to/LuaJIT/src/luajit /path/to/PathOfBuilding-PoE2

The LuaJIT version matters. PoB's source now uses LuaJIT's 2026 syntax additions
(`x += 1`, `continue`, `|a| -> expr`, `a?.[b]`). Ubuntu's packaged LuaJIT (2023) stops
at `Modules/Main.lua:340: '=' expected near '+'`; LuaJIT's newest commit (28 Nov 2026)
stops at the `#@` first line of PoB's files. The pinned commit runs it.

## What would be bundled (not committed here)

From a PathOfBuilding-PoE2 checkout, 1,008 files, 34 MB on disk, 4.6 MB zipped:

- `src/*.lua` (Launch, HeadlessWrapper, `_SimpleGraphic.def.lua`, GameVersions…)
- `src/Classes/`, `src/Modules/`
- `src/Data/` without its images (`*.dds.zst`, `*.png`, `*.jpg`: 28 MB not needed)
- `src/TreeData/<newest>/tree.lua` only (the rest of TreeData is 350 MB of pictures
  and older trees), and `src/TreeData/legion/`
- `runtime/lua/` (dkjson, xml, base64, sha1, sha2)
- `manifest.xml` (version number), `LICENSE.md`
- one `luajit.exe` (see below)

Not needed: `src/Export`, `src/Assets`, every DLL in `runtime/` (SimpleGraphic, curl,
zlib, lua-utf8: the driver stands in for lua-utf8; curl is already skipped by the
wrapper; unzip is done in Node).

## Windows (not tried)

`runtime/` has no `luajit.exe`; its `lua51.dll` is LuaJIT at the same pinned commit but
needs a host program. Cross-built here from that commit:

    make HOST_CC=gcc CROSS=x86_64-w64-mingw32- TARGET_SYS=Windows BUILDMODE=static

gives one `luajit.exe`, 572 KB, importing only `KERNEL32.dll` and `msvcrt.dll` (both part
of Windows). It was **not run**: Wine would not start in the build container.

## Known rough edges

- `eval` in the driver (off unless `ROOK_POB_EVAL=1`) exists only so the demo can pick
  passives; it would not ship.
- Memory: about 280 MB after start, about 430 MB after the demo. Start it only when
  asked, stop it when idle.
- A build with no passives and no skills loads and gives numbers, but damage is the
  bare default attack and Life lacks the tree: only the *change* in flat Life and
  Resistances is trustworthy there.
- The game's advanced copy text is read, but an implicit or unique line such as
  `+8(7-10)%` came back as the range `+(7-10)%`, not the rolled 8. Needs a look.
