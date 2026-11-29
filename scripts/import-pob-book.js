'use strict';

/**
 * Builds data/book.json, "Rook's book": the names and wording of the passive tree's keystones, notables and
 * ascendancy nodes, from Path of Building (PoE2)'s own tree data. A saved build lists its passives as numbers;
 * the book turns them into names and text, so Rook can tell how a build scales (src/core/signals.js): a
 * keystone that takes damage from Mana before Life, one that sets Life to 1, a notable that gives Spell
 * Damage per 100 maximum Mana.
 *
 * Path of Building Community is MIT-licensed; the game data in it is (c) Grinding Gear Games.
 * Rook reads the copy it ships with and fetches nothing.
 *
 *   node scripts/import-pob-book.js <path to a PathOfBuilding-PoE2 checkout> [tree version, e.g. 0_5]
 *
 * Re-run it after each game patch, once Path of Building has caught up. Without a version the newest
 * numbered folder under src/TreeData is used.
 */

const fs = require('fs');
const path = require('path');

const given = process.argv[2];
if (!given) {
  console.error('Usage: node scripts/import-pob-book.js <path to a PathOfBuilding-PoE2 checkout> [tree version]');
  process.exit(1);
}
const treeRoot = path.join(given, 'src', 'TreeData');
const versions = fs.readdirSync(treeRoot).filter((v) => /^\d+_\d+$/.test(v) && fs.existsSync(path.join(treeRoot, v, 'tree.json')))
  .sort((a, b) => { const [a1, a2] = a.split('_').map(Number); const [b1, b2] = b.split('_').map(Number); return a1 - b1 || a2 - b2; });
const version = process.argv[3] || versions[versions.length - 1];
if (!version || !versions.includes(version)) {
  console.error(`No tree.json for "${version}" under ${treeRoot}. Found: ${versions.join(', ') || 'none'}.`);
  process.exit(1);
}

const tree = JSON.parse(fs.readFileSync(path.join(treeRoot, version, 'tree.json'), 'utf8'));
const nodes = {};
const count = { keystone: 0, notable: 0, ascendancy: 0 };
for (const [id, node] of Object.entries(tree.nodes || {})) {
  if (!node || typeof node.name !== 'string' || !Array.isArray(node.stats) || !node.stats.length) continue;
  const kind = node.isKeystone ? 'keystone' : node.ascendancyName ? 'ascendancy' : node.isNotable ? 'notable' : null;
  if (!kind) continue; // the small nodes between them say nothing about how a build scales
  count[kind] += 1;
  nodes[id] = { name: node.name, kind, ...(node.ascendancyName ? { of: node.ascendancyName } : {}), stats: node.stats.map((s) => String(s).replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean) };
}

const out = {
  about: 'Rook\'s book: the passive tree\'s keystones, notables and ascendancy nodes by their number in a saved build, with their name and wording. Made by scripts/import-pob-book.js from Path of Building (PoE2)\'s tree data (MIT; game data (c) Grinding Gear Games). "treeVersion" is the game version the names belong to: a build saved for another tree is not read with it.',
  from: 'Path of Building Community (PoE2)',
  treeVersion: version,
  madeAt: new Date().toISOString().slice(0, 10),
  count,
  nodes,
};
const target = path.join(__dirname, '..', 'data', 'book.json');
fs.writeFileSync(target, `${JSON.stringify(out)}\n`);
console.log(`Wrote ${target}: tree ${version}, ${count.keystone} keystones, ${count.notable} notables, ${count.ascendancy} ascendancy nodes (${Math.round(fs.statSync(target).size / 1024)} KB).`);
