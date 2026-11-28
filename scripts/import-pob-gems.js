'use strict';

/**
 * Builds data/gems.json from Path of Building (PoE2)'s own gem list: each skill gem's name, its
 * kind (Attack, Spell, Minion...) and its tags (projectile, melee, fire, cold...). Rook uses it for
 * one thing: to tell which "+ to Level of all ... Skills" Modifiers, and which kinds of damage, fit
 * the skill a build deals its damage with (src/core/main-skill.js).
 *
 * Path of Building Community is MIT-licensed; the game data in it is (c) Grinding Gear Games.
 * Rook reads the copy it ships with and fetches nothing.
 *
 *   node scripts/import-pob-gems.js <path to a PathOfBuilding-PoE2 checkout, or to its src/Data/Gems.lua>
 *
 * Re-run it after each game patch, once Path of Building has caught up.
 */

const fs = require('fs');
const path = require('path');

const given = process.argv[2];
if (!given) {
  console.error('Usage: node scripts/import-pob-gems.js <path to a PathOfBuilding-PoE2 checkout or to Gems.lua>');
  process.exit(1);
}
const file = fs.statSync(given).isDirectory() ? path.join(given, 'src', 'Data', 'Gems.lua') : given;
const src = fs.readFileSync(file, 'utf8');

const gems = {};
const supports = [];
// Each gem is one block: ["Metadata/..."] = { name = "...", tags = { a = true, ... }, gemType = "...", ... },
for (const block of src.split(/\n\t\["/).slice(1)) {
  const name = (block.match(/\n\t\tname = "([^"]+)"/) || [])[1];
  const type = (block.match(/\n\t\tgemType = "([^"]+)"/) || [])[1];
  const tagBlock = (block.match(/\n\t\ttags = \{([^}]*)\}/) || [])[1] || '';
  const tags = [...tagBlock.matchAll(/([a-z_]+) = true/g)].map((m) => m[1]);
  if (!name || !type) continue;
  if (type === 'Support' || tags.includes('support')) {
    if (!supports.includes(name)) supports.push(name);
    continue;
  }
  if (!tags.includes('grants_active_skill')) continue;
  const keep = tags.filter((t) => !['grants_active_skill', 'strength', 'dexterity', 'intelligence'].includes(t)).sort();
  // The same skill can be listed more than once (variants): their tags are put together.
  gems[name] = { type: gems[name] ? gems[name].type : type, tags: [...new Set([...(gems[name] ? gems[name].tags : []), ...keep])].sort() };
}

const out = {
  about: 'Skill gems by name, with their kind and tags, from Path of Building (PoE2) src/Data/Gems.lua. Made by scripts/import-pob-gems.js; do not edit by hand. Used to tell which skill-level Modifiers and kinds of damage fit a build’s main skill. Path of Building Community is MIT-licensed; gem data (c) Grinding Gear Games.',
  source: 'PathOfBuildingCommunity/PathOfBuilding-PoE2, src/Data/Gems.lua',
  made: new Date().toISOString().slice(0, 10),
  gems: Object.fromEntries(Object.entries(gems).sort(([a], [b]) => a.localeCompare(b))),
  supports: supports.sort(),
};
const target = path.join(__dirname, '..', 'data', 'gems.json');
fs.writeFileSync(target, `${JSON.stringify(out)}\n`);
console.log(`wrote ${target}: ${Object.keys(out.gems).length} skills, ${out.supports.length} supports`);
