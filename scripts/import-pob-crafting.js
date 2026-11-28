'use strict';

/**
 * Builds data/crafting.json from Path of Building (PoE2)'s own data files: which Modifiers can
 * roll on which base, at what Item Level, how likely each is (its weight), its tiers, and what
 * each Essence guarantees.
 *
 * Path of Building Community is MIT-licensed; the game data in it is (c) Grinding Gear Games,
 * mined from the game's own files. Rook reads the copy it ships with and fetches nothing.
 *
 *   node scripts/import-pob-crafting.js <path to a PathOfBuilding-PoE2 checkout>
 *
 * Re-run it after each game patch, once Path of Building has caught up.
 */

const fs = require('fs');
const path = require('path');
const { parseModLine } = require('../src/core/text');

// ------------------------------------------------------------- a small Lua table reader

function luaTable(src, start) {
  let i = start;
  const ws = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src.startsWith('--', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
      return;
    }
  };
  const str = () => {
    const q = src[i++];
    let out = '';
    while (src[i] !== q) {
      if (src[i] === '\\') { i++; const c = src[i++]; out += c === 'n' ? '\n' : c === 't' ? '\t' : c; continue; }
      out += src[i++];
    }
    i++;
    return out;
  };
  const value = () => {
    ws();
    const c = src[i];
    if (c === '{') return table();
    if (c === '"' || c === "'") return str();
    const m = /^(-?\d+(?:\.\d+)?(?:e-?\d+)?|true|false|nil)/.exec(src.slice(i, i + 40));
    if (!m) throw new Error(`Unexpected Lua at ${i}: ${src.slice(i, i + 30)}`);
    i += m[0].length;
    return m[0] === 'true' ? true : m[0] === 'false' ? false : m[0] === 'nil' ? null : Number(m[0]);
  };
  const table = () => {
    i++; // {
    const list = [];
    const keyed = {};
    let hasKeys = false;
    for (;;) {
      ws();
      if (src[i] === '}') { i++; break; }
      let key = null;
      if (src[i] === '[') {
        i++;
        key = value();
        ws(); i++; // ]
        ws(); i++; // =
      } else {
        const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/.exec(src.slice(i, i + 80));
        if (m) { key = m[1]; i += m[0].length; }
      }
      const v = value();
      if (key === null) list.push(v);
      else { keyed[key] = v; hasKeys = true; }
      ws();
      if (src[i] === ',' || src[i] === ';') i++;
    }
    if (!hasKeys) return list;
    if (list.length) keyed._list = list;
    return keyed;
  };
  i = start;
  ws();
  const v = value();
  return { value: v, end: i };
}

function readReturnTable(file) {
  const src = fs.readFileSync(file, 'utf8');
  return luaTable(src, src.indexOf('return {') + 'return '.length).value;
}

function readBases(dir) {
  const bases = {};
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.lua'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const re = /itemBases\["((?:[^"\\]|\\.)*)"\]\s*=\s*/g;
    let m;
    while ((m = re.exec(src))) {
      const { value, end } = luaTable(src, re.lastIndex);
      re.lastIndex = end;
      bases[m[1]] = value;
    }
  }
  return bases;
}

// ------------------------------------------------------------- the conversion

/** "+(5-8) to Strength" -> the same line with each range at its middle, so it reads like a copied item. */
const midLine = (text) => String(text).replace(/\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, (_, a, b) => String((Number(a) + Number(b)) / 2));

function main() {
  const root = process.argv[2];
  if (!root) {
    console.error('Usage: node scripts/import-pob-crafting.js <PathOfBuilding-PoE2 checkout>');
    process.exit(1);
  }
  const data = path.join(root, 'src', 'Data');
  const modItem = readReturnTable(path.join(data, 'ModItem.lua'));
  const essenceData = readReturnTable(path.join(data, 'Essence.lua'));
  const rawBases = readBases(path.join(data, 'Bases'));

  // Only equipment that can be crafted on.
  const SKIP_TYPES = new Set(['Flask', 'Charm', 'Jewel', 'Fishing Rod', 'Incursion Limb', 'Life Flask', 'Mana Flask']);
  const bases = {};
  for (const [name, b] of Object.entries(rawBases)) {
    if (!b || !b.type || SKIP_TYPES.has(b.type) || b.hidden) continue;
    const tags = Object.keys(b.tags || {}).filter((t) => b.tags[t]);
    const out = { type: b.type, tags, level: (b.req && b.req.level) || 1 };
    if (b.subType) out.subType = b.subType;
    if (b.implicit) out.implicit = b.implicit;
    if (b.weapon) out.weapon = { min: b.weapon.PhysicalMin || 0, max: b.weapon.PhysicalMax || 0, aps: b.weapon.AttackRateBase || 0, crit: b.weapon.CritChanceBase || 0 };
    if (b.armour) {
      out.defences = {};
      for (const [k, v] of Object.entries(b.armour)) {
        if (/^Armour/.test(k)) out.defences.armour = v;
        else if (/^Evasion/.test(k)) out.defences.evasion = v;
        else if (/^EnergyShield/.test(k)) out.defences.energyShield = v;
      }
    }
    bases[name] = out;
  }

  // Modifiers an Essence guarantees are kept even though no orb rolls them.
  const essenceMods = new Set();
  for (const e of Object.values(essenceData)) for (const id of Object.values((e && e.mods) || {})) essenceMods.add(id);

  const mods = {};
  for (const [id, m] of Object.entries(modItem)) {
    if (!m || (m.type !== 'Prefix' && m.type !== 'Suffix')) continue;
    const lines = (m._list || []).filter((t) => typeof t === 'string');
    if (!lines.length) continue;
    const keys = Array.isArray(m.weightKey) ? m.weightKey : [];
    const vals = Array.isArray(m.weightVal) ? m.weightVal : [];
    // The first tag the base has decides; a weight of 0 there means it never rolls on that base.
    const weights = keys.map((k, n) => [k, vals[n] || 0]);
    // From Desecration or the like, never rolled by an orb: left out, unless an Essence brings it.
    if (!weights.some(([, w]) => w > 0) && !essenceMods.has(id)) continue;
    const parsed = lines.map((t) => {
      const p = parseModLine(midLine(t));
      return { text: t, key: p.key, value: p.value };
    });
    mods[id] = {
      type: m.type.toLowerCase(),
      name: m.affix || '',
      lines: parsed,
      level: m.level || 1,
      group: m.group || id,
      weights,
      tags: Array.isArray(m.modTags) ? m.modTags : [],
      local: /^Local/.test(id) || undefined,
    };
  }

  // What each Essence guarantees, by the item class it goes on, when an orb-rollable version of it exists.
  const essences = [];
  for (const [, e] of Object.entries(essenceData)) {
    if (!e || !e.name || !e.mods) continue;
    if (/^Perfect /.test(e.name)) continue; // a Perfect Essence works on Rare items, differently: left to the advanced player
    essences.push({ name: e.name, kind: e.type || null, level: e.tierLevel || 1, mods: e.mods });
  }

  const out = {
    about: 'Which Modifiers roll on which base, at what Item Level, how likely each is (its weight), and what each Essence guarantees. Made by scripts/import-pob-crafting.js from Path of Building (PoE2)\'s data files: Path of Building Community is MIT-licensed, and the game data in it is (c) Grinding Gear Games. Re-made after each game patch. Nothing is fetched.',
    source: { from: 'PathOfBuildingCommunity/PathOfBuilding-PoE2', made: new Date().toISOString().slice(0, 10) },
    bases,
    mods,
    essences,
  };
  const file = path.join(__dirname, '..', 'data', 'crafting.json');
  fs.writeFileSync(file, `${JSON.stringify(out)}\n`);
  console.log(`Wrote ${file}: ${Object.keys(bases).length} bases, ${Object.keys(mods).length} Modifiers, ${essences.length} Essences.`);
}

if (require.main === module) main();
module.exports = { luaTable, readReturnTable, readBases, midLine };
