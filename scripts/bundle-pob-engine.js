'use strict';
// Copies the part of Path of Building (PoE2) that calculates into engine/pob/:
// its Lua code and data, without pictures, older passive trees, the exporter or
// any of its Windows programs. Run after each Path of Building release that
// follows a game patch:
//
//   node scripts/bundle-pob-engine.js <path to a PathOfBuilding-PoE2 checkout>
//
// The checkout is only read. engine/pob/ is replaced whole.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'engine', 'pob');
// The LuaJIT commit Path of Building pins (its Dockerfile); engine/win/luajit.exe is built from it.
const LUAJIT_COMMIT = /git checkout ([0-9a-f]{40})/;
const PICTURE = /\.(zst|dds|png|jpg|jpeg|tga|webp|ttf|otf)$/i;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function copyTree(from, to, keep) {
  let files = 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) {
      const sub = copyTree(src, dst, keep);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile() && (!keep || keep(src))) {
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(src, dst);
      files += 1;
      bytes += fs.statSync(src).size;
    }
  }
  return { files, bytes };
}

function newestTree(treeData) {
  const versions = fs.readdirSync(treeData).filter((name) => /^\d+_\d+$/.test(name) && fs.existsSync(path.join(treeData, name, 'tree.lua')));
  versions.sort((a, b) => {
    const [a1, a2] = a.split('_').map(Number);
    const [b1, b2] = b.split('_').map(Number);
    return a1 - b1 || a2 - b2;
  });
  return versions.pop();
}

function main() {
  const pob = process.argv[2] && path.resolve(process.argv[2]);
  if (!pob) fail('usage: node scripts/bundle-pob-engine.js <path to a PathOfBuilding-PoE2 checkout>');
  const src = path.join(pob, 'src');
  for (const need of ['src/HeadlessWrapper.lua', 'src/Launch.lua', 'src/Modules/Calcs.lua', 'runtime/lua/dkjson.lua', 'manifest.xml', 'LICENSE.md']) {
    if (!fs.existsSync(path.join(pob, need))) fail(`That does not look like a PathOfBuilding-PoE2 checkout: ${need} is missing.`);
  }
  const manifest = fs.readFileSync(path.join(pob, 'manifest.xml'), 'utf8');
  if (!/PathOfBuilding-PoE2/i.test(manifest)) fail('That is Path of Building for the first game. Rook needs PathOfBuilding-PoE2.');
  const version = (/<Version number="([^"]+)"/.exec(manifest) || [])[1] || null;
  const tree = newestTree(path.join(src, 'TreeData'));
  if (!tree) fail('No passive tree found in src/TreeData.');
  const docker = fs.existsSync(path.join(pob, 'Dockerfile')) ? fs.readFileSync(path.join(pob, 'Dockerfile'), 'utf8') : '';
  const luajit = (LUAJIT_COMMIT.exec(docker) || [])[1] || null;

  fs.rmSync(OUT, { recursive: true, force: true });
  const notPicture = (file) => !PICTURE.test(file);
  let total = { files: 0, bytes: 0 };
  const add = (part) => { total = { files: total.files + part.files, bytes: total.bytes + part.bytes }; };

  // The top-level Lua files (Launch, HeadlessWrapper, the stand-in for the window…), not the updater.
  fs.mkdirSync(path.join(OUT, 'src'), { recursive: true });
  for (const name of fs.readdirSync(src)) {
    if (/\.lua$/.test(name) && !/^Update|^LaunchInstall|^LaunchServer/.test(name)) {
      fs.copyFileSync(path.join(src, name), path.join(OUT, 'src', name));
      add({ files: 1, bytes: fs.statSync(path.join(src, name)).size });
    }
  }
  add(copyTree(path.join(src, 'Classes'), path.join(OUT, 'src', 'Classes'), notPicture));
  add(copyTree(path.join(src, 'Modules'), path.join(OUT, 'src', 'Modules'), notPicture));
  add(copyTree(path.join(src, 'Data'), path.join(OUT, 'src', 'Data'), notPicture));
  // The newest passive tree only, and only its numbers.
  fs.mkdirSync(path.join(OUT, 'src', 'TreeData', tree), { recursive: true });
  fs.copyFileSync(path.join(src, 'TreeData', tree, 'tree.lua'), path.join(OUT, 'src', 'TreeData', tree, 'tree.lua'));
  add({ files: 1, bytes: fs.statSync(path.join(src, 'TreeData', tree, 'tree.lua')).size });
  if (fs.existsSync(path.join(src, 'TreeData', 'legion'))) add(copyTree(path.join(src, 'TreeData', 'legion'), path.join(OUT, 'src', 'TreeData', 'legion'), notPicture));
  // The plain-Lua libraries Path of Building ships beside its program (JSON, XML, base64, sha1).
  add(copyTree(path.join(pob, 'runtime', 'lua'), path.join(OUT, 'runtime', 'lua'), (file) => /\.lua$/.test(file) && !/lua-profiler/.test(file)));
  for (const name of ['manifest.xml', 'LICENSE.md']) {
    fs.copyFileSync(path.join(pob, name), path.join(OUT, name));
    add({ files: 1, bytes: fs.statSync(path.join(pob, name)).size });
  }

  const info = {
    pathOfBuilding: version,
    passiveTree: tree,
    luajitCommit: luajit,
    bundled: new Date().toISOString().slice(0, 10),
    files: total.files,
    megabytes: Math.round(total.bytes / 1e5) / 10,
    source: 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2 (MIT)',
  };
  fs.writeFileSync(path.join(ROOT, 'engine', 'VERSION.json'), `${JSON.stringify(info, null, 2)}\n`);
  console.log(`engine/pob: Path of Building ${version}, tree ${tree}, ${info.files} files, ${info.megabytes} MB. LuaJIT commit ${luajit}.`);
}

main();
