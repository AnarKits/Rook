# How engine/win/luajit.exe was built

`luajit.exe` is LuaJIT (https://luajit.org, Copyright (C) 2005-2026 Mike Pall, MIT licence: `LuaJIT-COPYRIGHT.txt` beside
it), built from its unchanged source at the commit Path of Building (PoE2) itself pins in its `Dockerfile` and in its
SimpleGraphic vcpkg port:

    2460b3ff93a1c955de3d62cfc825de7d68dc272e   (20 July 2026)

The commit matters: Path of Building's code uses syntax LuaJIT gained in 2026 (`x += 1`, `continue`, `|a| -> b`,
`a?.[b]`). An older LuaJIT cannot read it, and the newest one (28 Nov 2026) no longer accepts the `#@` first line of
Path of Building's files. `engine/VERSION.json` records the commit the bundled Path of Building asks for.

Built on Ubuntu 24.04 with `gcc-mingw-w64-x86-64` (GCC 13-win32), 6 December 2026:

    git clone https://github.com/LuaJIT/LuaJIT && cd LuaJIT
    git fetch --depth 1 origin 2460b3ff93a1c955de3d62cfc825de7d68dc272e && git checkout FETCH_HEAD
    make HOST_CC=gcc CROSS=x86_64-w64-mingw32- TARGET_SYS=Windows BUILDMODE=static
    cp src/luajit.exe <rook>/engine/win/luajit.exe

`BUILDMODE=static` puts everything in the one file (no `lua51.dll`). It is 64-bit, 572,260 bytes, and needs only
`KERNEL32.dll` and `msvcrt.dll`, which are part of Windows.

    sha256  35f2fd1b30a7d7bd7f3d9b15804d93ba9baa8111b34a1bb2561d7f1f7b45250c

It is not signed. Windows SmartScreen does not check programs another program starts, but an antivirus may ask about it.

## Was it run?

Yes, under Wine 9.0 on the build machine (not on real Windows): the whole engine, through `src/main/pob-engine.js`,
with this exact file. It started Path of Building 0.23.1 in about 3 s, read the test build, gave the same answers as the
Linux build of the same commit for gloves, a bow and a ring, stayed at about 240 MB, and exited when idle.

    export XDG_RUNTIME_DIR=/run/user/0 WINEPREFIX=/some/empty/folder WINEDEBUG=-all WINEDLLOVERRIDES="mscoree,mshtml="
    wine engine/win/luajit.exe -e "print(jit.version, jit.os, jit.arch)"      ->  LuaJIT 2.1.1784580905  Windows  x64

**Not yet run on a real Windows PC.** That is what the experiment asks Ryan to do.

## To build it on Windows instead

With Visual Studio's "x64 Native Tools" prompt, in LuaJIT's `src` folder: `msvcbuild.bat static`.
