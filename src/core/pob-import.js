'use strict';

/**
 * Imports a build from Path of Building (the PoE 2 version).
 *
 * A PoB build code is the build's XML, zlib-compressed, then base64 encoded
 * with "+" and "/" swapped for "-" and "_". Inside, the parts this app uses:
 *
 *   <PathOfBuilding2>
 *     <Build level="92" className="Monk" ascendClassName="Invoker">
 *       <PlayerStat stat="Life" value="2500"/> ...
 *     </Build>
 *     <Items activeItemSet="1">
 *       <Item id="1"> ...item text... </Item>
 *       <ItemSet id="1"><Slot name="Helmet" itemId="1"/> ...</ItemSet>
 *     </Items>
 *   </PathOfBuilding2>
 */

const zlib = require('zlib');
const { parseXml, child, children } = require('./xml-lite');
const { parseModLine } = require('./text');
const { emptyItem, finalizeItem } = require('./item-parser');
const { SLOT_BY_POB, inferClass } = require('./slots');

const MAX_CODE_LENGTH = 4 * 1024 * 1024;
const MAX_XML_BYTES = 32 * 1024 * 1024;

const FLAG_LINES = {
  'corrupted': 'corrupted',
  'twice corrupted': 'corrupted',
  'mirrored': 'mirrored',
  'sanctified': 'sanctified',
};

function decodePobCode(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error('Paste a Path of Building code first.');
  }
  const text = input.trim().replace(/^["'`]+|["'`]+$/g, '');
  if (text.length > MAX_CODE_LENGTH) throw new Error('That is too long to be a build code.');
  if (text.startsWith('<')) return text; // raw XML pasted directly
  if (/^https?:\/\//i.test(text)) {
    throw new Error('That is a link to a build, not the build itself. In Path of Building press Generate and then Copy (not Share), or choose your saved build file instead.');
  }
  const b64 = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]+=*$/.test(b64)) throw new Error('That does not look like a Path of Building code.');
  const buf = Buffer.from(b64, 'base64');
  const opts = { maxOutputLength: MAX_XML_BYTES };
  let xml;
  try {
    xml = zlib.inflateSync(buf, opts).toString('utf8');
  } catch (_) {
    try {
      xml = zlib.inflateRawSync(buf, opts).toString('utf8');
    } catch (__) {
      throw new Error('That code could not be unpacked. Copy it again from Path of Building: Import/Export Build, Generate, then Copy.');
    }
  }
  return xml;
}

function encodePobCode(xml) {
  return zlib.deflateSync(Buffer.from(xml, 'utf8')).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
}

function titleCase(word) {
  const w = String(word || '').toLowerCase();
  return w ? w[0].toUpperCase() + w.slice(1) : w;
}

/** Split leading "{tag}" blocks off a PoB mod line. */
function readTags(line) {
  const tags = {};
  let rest = line;
  for (;;) {
    const m = rest.match(/^\{([^}]*)\}/);
    if (!m) break;
    rest = rest.slice(m[0].length);
    const [name, value] = m[1].split(':');
    tags[name.trim().toLowerCase()] = value === undefined ? true : value.trim();
  }
  return { tags, text: rest.trim() };
}

/** "+(10-20) to maximum Life" with range 0.5 -> "+15 to maximum Life". */
function applyRange(text, range) {
  const r = Number.isFinite(range) ? range : 0.5;
  return text.replace(/(^|[^\d.])\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, (whole, before, a, b) => {
    const lo = Number(a);
    const hi = Number(b);
    const v = lo + r * (hi - lo);
    const isInt = Number.isInteger(lo) && Number.isInteger(hi);
    return before + String(isInt ? Math.round(v) : Math.round(v * 100) / 100);
  });
}

/**
 * Parse the item text PoB stores inside <Item>.
 * @param {string} raw
 * @param {{slotName?: string}} [opts]
 */
function parsePobItem(raw, opts = {}) {
  const lines = String(raw || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;

  const item = emptyItem('pob');
  let i = 0;
  const rarity = lines[0].match(/^Rarity: (.+)$/i);
  if (rarity) {
    item.rarity = titleCase(rarity[1]);
    if (item.rarity === 'Relic') item.rarity = 'Unique';
    i = 1;
  }
  if (i >= lines.length) return null;
  if (item.rarity === 'Rare' || item.rarity === 'Unique') {
    item.name = lines[i++];
    item.baseType = i < lines.length && !/^[A-Za-z ]+: /.test(lines[i]) ? lines[i++] : item.name;
  } else {
    item.name = lines[i++];
    item.baseType = item.name;
  }

  // Header lines run up to "Implicits: N". Modifier lines come after it; a
  // line in braces before it belongs to a variant of a Unique's base and is
  // not one of the item's modifiers.
  let implicitCount = null;
  let selectedVariant = opts.variant ? String(opts.variant) : null;
  const early = [];
  const body = [];
  for (; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(/^([A-Za-z][A-Za-z ]*): ?(.*)$/);
    if (implicitCount === null && m && !line.startsWith('{')) {
      const key = m[1];
      const value = m[2];
      if (key === 'Implicits') {
        implicitCount = Number(value) || 0;
      } else if (key === 'Item Level') {
        item.itemLevel = Number(value) || null;
      } else if (key === 'Quality') {
        item.quality = Number(value) || 0;
      } else if (key === 'LevelReq') {
        item.requirements.level = Number(value) || 0;
      } else if (key === 'Sockets') {
        item.sockets = value.split(/\s+/).filter(Boolean).length;
      } else if (key === 'Armour') {
        item.defences.armour = Number(value) || 0;
      } else if (key === 'Evasion') {
        item.defences.evasion = Number(value) || 0;
      } else if (key === 'Energy Shield') {
        item.defences.energyShield = Number(value) || 0;
      } else if (key === 'Spirit') {
        item.defences.spirit = Number(value) || 0;
      } else if (key === 'Selected Variant') {
        selectedVariant = value.trim();
      }
      continue; // every other "Key: value" header line is not needed here
    }
    if (implicitCount === null && /^Requires Class /.test(line)) continue;
    (implicitCount === null ? early : body).push(line);
  }
  // No "Implicits:" line at all (item text written by hand): every line is a modifier.
  if (implicitCount === null) body.push(...early);

  let implicitsLeft = implicitCount || 0;
  for (const line of body) {
    const flag = FLAG_LINES[line.toLowerCase()];
    if (flag) {
      item.flags[flag] = true;
      continue;
    }
    const { tags, text } = readTags(line);
    const countsAsImplicit = implicitsLeft > 0;
    if (countsAsImplicit) implicitsLeft -= 1;
    if (!text || tags.disabled) continue;
    if (tags.variant && selectedVariant && !String(tags.variant).split(',').map((v) => v.trim()).includes(selectedVariant)) continue;

    const parsed = parseModLine(applyRange(text, tags.range !== undefined ? Number(tags.range) : 0.5));
    if (!parsed.key) continue;

    let kind = 'explicit';
    if (tags.rune) kind = 'rune';
    else if (tags.enchant) kind = 'enchant';
    else if (countsAsImplicit) kind = 'implicit';

    const group = {
      kind,
      affix: tags.prefix ? 'prefix' : tags.suffix ? 'suffix' : null,
      name: null,
      tier: null,
      tags: typeof tags.tags === 'string' ? tags.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
      lines: [parsed],
    };
    for (const f of ['fractured', 'desecrated', 'crafted', 'mutated']) if (tags[f]) group[f] = true;
    item.mods.push(group);
  }

  item.itemClass = inferClass(item.baseType, opts.slotName);
  return finalizeItem(item);
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Parse PoB build XML into the character, its stats and its equipped items. */
function parsePobXml(xml) {
  const doc = parseXml(xml);
  const root = doc.children.find((c) => /^PathOfBuilding/.test(c.name));
  if (!root) throw new Error('That is not a Path of Building build (no PathOfBuilding section found).');

  const warnings = [];
  const game = root.name === 'PathOfBuilding2' ? 'poe2' : 'poe1';
  if (game !== 'poe2') warnings.push('This code comes from the Path of Exile 1 version of Path of Building. Item checks are tuned for Path of Exile 2.');

  const buildNode = child(root, 'Build');
  const character = {
    level: buildNode ? toNumber(buildNode.attrs.level) : null,
    className: buildNode ? buildNode.attrs.className || null : null,
    ascendancy: buildNode ? buildNode.attrs.ascendClassName || null : null,
  };
  if (character.ascendancy === 'None') character.ascendancy = null;

  const stats = {};
  for (const node of children(buildNode, 'PlayerStat')) {
    const value = toNumber(node.attrs.value);
    if (node.attrs.stat && value !== null) stats[node.attrs.stat] = value;
  }

  // Settings from the Configuration tab that change what the totals mean. The Resistance penalty stands at the
  // endgame figure unless the player moved it, and a setting left alone is not written to the file at all.
  const config = { resistancePenalty: -60 };
  const configNode = child(root, 'Config');
  const inputs = [];
  const gather = (node) => { for (const c of (node && node.children) || []) { if (c.name === 'Input') inputs.push(c); else if (c.name === 'ConfigSet') gather(c); } };
  if (configNode) {
    const active = configNode.attrs.activeConfigSet;
    const sets = children(configNode, 'ConfigSet');
    gather(sets.find((s) => active && s.attrs.id === active) || sets[0] || null);
    for (const c of children(configNode, 'Input')) inputs.push(c); // older files keep the settings directly under Config
  }
  for (const input of inputs) {
    if (input.attrs.name === 'resistancePenalty') {
      const raw = input.attrs.number;
      const value = typeof raw === 'string' && raw.trim() !== '' ? toNumber(raw) : null;
      if (value !== null && value <= 0 && value >= -60) config.resistancePenalty = value;
    }
  }

  const itemsNode = child(root, 'Items');
  const rawById = {};
  const variantById = {};
  for (const node of children(itemsNode, 'Item')) {
    if (!node.attrs.id) continue;
    rawById[node.attrs.id] = node.text;
    if (node.attrs.variant) variantById[node.attrs.id] = node.attrs.variant;
  }
  const sets = children(itemsNode, 'ItemSet');
  const activeId = itemsNode ? itemsNode.attrs.activeItemSet : null;
  const activeSet = sets.find((s) => s.attrs.id === activeId) || sets[0] || null;

  const equipped = {};
  const other = {};
  if (activeSet) {
    // With the second weapon set active, the weapons in use are the "Swap" ones.
    const secondSet = String(activeSet.attrs.useSecondWeaponSet || (itemsNode && itemsNode.attrs.useSecondWeaponSet) || '') === 'true';
    const swapOf = { 'Weapon 1 Swap': 'Weapon 1', 'Weapon 2 Swap': 'Weapon 2' };
    for (const slotNode of children(activeSet, 'Slot')) {
      const slotName = slotNode.attrs.name;
      const itemId = slotNode.attrs.itemId;
      if (!slotName || !itemId || itemId === '0' || rawById[itemId] === undefined) continue;
      let item = null;
      try {
        item = parsePobItem(rawById[itemId], { slotName: swapOf[slotName] || slotName, variant: variantById[itemId] });
      } catch (err) {
        warnings.push(`Could not read the item in ${slotName}.`);
      }
      if (!item) continue;
      const inUse = secondSet ? (swapOf[slotName] ? swapOf[slotName] : /^Weapon [12]$/.test(slotName) ? null : slotName) : slotName;
      const gearSlot = inUse ? SLOT_BY_POB[inUse] : null;
      if (gearSlot) equipped[gearSlot.key] = item;
      else other[slotName] = item;
    }
    if (secondSet) warnings.push('Your second weapon set is the active one in Path of Building, so Rook checks those weapons.');
  } else {
    warnings.push('The build has no item set, so there is nothing to compare against yet.');
  }

  if (!Object.keys(equipped).length && activeSet) {
    warnings.push('No equipped items were found in the active item set.');
  }

  return {
    game,
    character,
    stats,
    config,
    mainSkill: readMainSkill(root, buildNode),
    // For telling how the build scales (src/core/signals.js): the passives taken, and every gem in use.
    tree: readTree(root),
    gems: readGems(root),
    itemSet: activeSet ? { id: activeSet.attrs.id || null, title: activeSet.attrs.title || null } : null,
    equipped,
    other,
    warnings,
  };
}

/**
 * The skill Path of Building works the build's damage out for: the group chosen in its "Main Skill" box
 * (Build mainSocketGroup, counted from 1) and the skill chosen within it (Skill mainActiveSkill).
 * A support gem is not a skill. Null when the file names none: nothing is guessed.
 * @returns {{name: string, gemId: string|null}|null}
 */
function readMainSkill(root, buildNode) {
  const skillsNode = child(root, 'Skills');
  if (!skillsNode || !buildNode) return null;
  const sets = children(skillsNode, 'SkillSet');
  const set = sets.find((s) => skillsNode.attrs.activeSkillSet && s.attrs.id === skillsNode.attrs.activeSkillSet) || sets[0] || skillsNode; // older files keep the groups directly under Skills
  const groups = children(set, 'Skill');
  const index = toNumber(buildNode.attrs.mainSocketGroup);
  const group = Number.isInteger(index) && index >= 1 ? groups[index - 1] : null;
  if (!group || group.attrs.enabled === 'false') return null;
  const isSupport = (gem) => /Support/i.test(`${gem.attrs.gemId || ''} ${gem.attrs.skillId || ''}`);
  const active = children(group, 'Gem').filter((gem) => gem.attrs.nameSpec && gem.attrs.enabled !== 'false' && !isSupport(gem));
  if (!active.length) return null;
  const which = toNumber(group.attrs.mainActiveSkill);
  const gem = (Number.isInteger(which) && which >= 1 && active[which - 1]) || active[0];
  return { name: String(gem.attrs.nameSpec).trim().slice(0, 80), gemId: gem.attrs.gemId ? String(gem.attrs.gemId).slice(0, 120) : null };
}

/**
 * The passive tree in use: its game version and the numbers of the passives taken. Path of Building keeps
 * several trees in one file; the one chosen there is the one read. Null when the file has none.
 * @returns {{version: string|null, nodes: string[]}|null}
 */
function readTree(root) {
  const treeNode = child(root, 'Tree');
  if (!treeNode) return null;
  const specs = children(treeNode, 'Spec');
  if (!specs.length) return null;
  const active = toNumber(treeNode.attrs.activeSpec);
  const spec = (Number.isInteger(active) && active >= 1 && specs[active - 1]) || specs[0];
  // Passives given to one weapon set only are on for half the time at most: left out (missed, not guessed).
  const perSet = new Set();
  for (const part of spec.children || []) {
    if (part && /^WeaponSet\d$/.test(part.name || '')) for (const n of String((part.attrs && part.attrs.nodes) || '').split(',')) perSet.add(n.trim());
  }
  const nodes = String(spec.attrs.nodes || '').split(',').map((n) => n.trim()).filter((n) => /^\d{1,9}$/.test(n) && !perSet.has(n)).slice(0, 2000);
  const version = typeof spec.attrs.treeVersion === 'string' && /^[0-9_]{1,12}$/.test(spec.attrs.treeVersion) ? spec.attrs.treeVersion : null;
  return { version, nodes };
}

/** Every gem that is switched on, in every skill group that is, by name: supports and persistent buffs included. */
function readGems(root) {
  const skillsNode = child(root, 'Skills');
  if (!skillsNode) return [];
  const sets = children(skillsNode, 'SkillSet');
  const set = sets.find((s) => skillsNode.attrs.activeSkillSet && s.attrs.id === skillsNode.attrs.activeSkillSet) || sets[0] || skillsNode;
  const names = [];
  for (const group of children(set, 'Skill')) {
    // (A group marked removed is one Path of Building keeps for an item no longer worn.)
    if (group.attrs.enabled === 'false' || group.attrs.removed === 'true') continue;
    for (const gem of children(group, 'Gem')) {
      if (gem.attrs.enabled === 'false' || !gem.attrs.nameSpec) continue;
      const name = String(gem.attrs.nameSpec).trim().slice(0, 80);
      if (name && !names.includes(name)) names.push(name);
    }
  }
  return names.slice(0, 200);
}

function importBuild(codeOrXml) {
  return parsePobXml(decodePobCode(codeOrXml));
}

/**
 * Read a build straight from the XML file Path of Building saves
 * (Documents\Path of Building (PoE2)\Builds\*.xml). It is the same XML that
 * is packed inside a build code.
 */
function importBuildXml(xml) {
  const text = String(xml || '').replace(/^\uFEFF/, '');
  if (!text.trim()) throw new Error('That build file is empty.');
  return parsePobXml(text);
}

module.exports = { decodePobCode, encodePobCode, parsePobItem, parsePobXml, importBuild, importBuildXml, applyRange, readTags };
