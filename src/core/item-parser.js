'use strict';

/**
 * Parses the text Path of Exile 2 puts on the clipboard when you hover an
 * item and press Ctrl+C (plain) or Ctrl+Alt+C (advanced, with prefix / suffix
 * and tier information).
 *
 * The parser never needs game data files: everything it reports comes from
 * the text itself.
 */

const { parseModLine, expandStats } = require('./text');
const { classInfo } = require('./slots');

const SEPARATOR = /^-{4,}\s*$/;
const HEADER = /^\{\s*(.+?)\s*\}$/;
const HEADER_PARTS =
  /^(?:(Fractured|Desecrated|Crafted|Mutated)\s+)?([A-Za-z]+)\s+Modifier(?:\s+"([^"]*)")?(?:\s+\((?:Tier|Rank):\s*(\d+)\))?(?:\s+[—–-]\s+(.*))?$/;

const FLAGS = {
  'corrupted': 'corrupted',
  'twice corrupted': 'corrupted',
  'mirrored': 'mirrored',
  'unidentified': 'unidentified',
  'sanctified': 'sanctified',
  'unmodifiable': 'unmodifiable',
  'fractured item': 'fractured',
};

const HELP_TEXT = /^(place into|right click|shift click|can be socketed|can be used in|travel to|used automatically|this item can be|take this item)/i;

/** "Corrupted", "Fractured Item", "Unidentified (Tier 4)" and the like. */
function flagFor(line) {
  const lower = line.toLowerCase();
  if (FLAGS[lower]) return FLAGS[lower];
  if (/^unidentified\b/.test(lower)) return 'unidentified';
  return null;
}

const MAX_AFFIXES = {
  Normal: { prefixes: 0, suffixes: 0 },
  Magic: { prefixes: 1, suffixes: 1 },
  Rare: { prefixes: 3, suffixes: 3 },
};

function looksLikeItem(text) {
  if (typeof text !== 'string') return false;
  const t = text.replace(/\r/g, '');
  return /^\s*Item Class: /.test(t) && /\nRarity: /.test(t);
}

function splitSections(text) {
  const sections = [];
  let current = [];
  for (const rawLine of text.replace(/\r/g, '').split('\n')) {
    const line = rawLine.trim();
    if (SEPARATOR.test(line)) {
      sections.push(current);
      current = [];
    } else if (line !== '') {
      current.push(line);
    }
  }
  sections.push(current);
  return sections;
}

function firstNumber(value) {
  const m = String(value).match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** "36-61" or "27-36 (fire), 9-13 (cold)" -> sum of the average of each range. */
function averageDamage(value) {
  let total = 0;
  for (const m of String(value).matchAll(/(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)/g)) {
    total += (Number(m[1]) + Number(m[2])) / 2;
  }
  return total;
}

function parseRequirements(value, into) {
  // "Level 51, 103 (augmented) Dex"
  for (const part of String(value).split(',')) {
    const p = part.replace(/\((augmented|unmet)\)/gi, '').trim();
    let m;
    if ((m = p.match(/^Level\s+(\d+)/i))) into.level = Number(m[1]);
    else if ((m = p.match(/^(\d+)\s+(Str|Dex|Int)/i))) into[m[2].toLowerCase()] = Number(m[1]);
  }
}

function parseHeader(inner) {
  const m = inner.match(HEADER_PARTS);
  if (!m) return { kind: 'explicit', affix: null, name: null, tier: null, tags: [] };
  const qualifier = (m[1] || '').toLowerCase();
  const type = m[2].toLowerCase();
  const group = {
    kind: 'explicit',
    affix: null,
    name: m[3] || null,
    tier: m[4] ? Number(m[4]) : null,
    tags: m[5] ? m[5].split(/\s+[—–-]\s+/)[0].split(',').map((t) => t.trim()).filter(Boolean) : [],
  };
  if (type === 'prefix' || type === 'suffix') group.affix = type;
  else if (type === 'implicit') group.kind = 'implicit';
  else if (type === 'enchant' || type === 'enchantment') group.kind = 'enchant';
  else if (type === 'rune' || type === 'augment') group.kind = 'rune';
  else if (type === 'unique') group.unique = true;
  if (qualifier) group[qualifier] = true;
  return group;
}

function kindFromMarkers(markers) {
  if (markers.includes('implicit')) return 'implicit';
  if (markers.includes('rune')) return 'rune';
  if (markers.includes('enchant')) return 'enchant';
  return 'explicit';
}

function applyMarkers(group, markers) {
  for (const flag of ['fractured', 'desecrated', 'crafted', 'mutated']) {
    if (markers.includes(flag)) group[flag] = true;
  }
}

function setProperty(item, key, value) {
  item.properties[key] = value;
  switch (key) {
    case 'Quality':
      item.quality = firstNumber(value) || 0;
      break;
    case 'Armour':
      item.defences.armour = firstNumber(value) || 0;
      break;
    case 'Evasion Rating':
    case 'Evasion':
      item.defences.evasion = firstNumber(value) || 0;
      break;
    case 'Energy Shield':
      item.defences.energyShield = firstNumber(value) || 0;
      break;
    case 'Spirit':
      item.defences.spirit = firstNumber(value) || 0;
      break;
    case 'Block chance':
      item.defences.block = firstNumber(value) || 0;
      break;
    case 'Attacks per Second':
      item.weapon.aps = firstNumber(value) || 0;
      break;
    case 'Critical Hit Chance':
      item.weapon.crit = firstNumber(value) || 0;
      break;
    case 'Physical Damage':
      item.weapon.physical = averageDamage(value);
      break;
    case 'Elemental Damage':
    case 'Fire Damage':
    case 'Cold Damage':
    case 'Lightning Damage':
      item.weapon.elemental += averageDamage(value);
      break;
    case 'Chaos Damage':
      item.weapon.chaos += averageDamage(value);
      break;
    default:
      break;
  }
}

/** Work out affix counts, open slots, flattened stats and weapon DPS. */
function finalizeItem(item) {
  const stats = [];
  item.mods.forEach((group, index) => {
    for (const line of group.lines) {
      stats.push({
        key: line.key,
        value: line.value,
        values: line.values,
        text: line.text,
        kind: group.kind,
        affix: group.affix,
        tier: group.tier,
        group: index,
      });
    }
  });
  item.stats = expandStats(stats);

  const explicit = item.mods.filter((g) => g.kind === 'explicit');
  const known = explicit.every((g) => g.affix);
  const max = item.itemClass === 'Jewels' && item.rarity === 'Rare'
    ? { prefixes: 2, suffixes: 2 }
    : MAX_AFFIXES[item.rarity] || null;
  const prefixes = known ? explicit.filter((g) => g.affix === 'prefix').length : null;
  const suffixes = known ? explicit.filter((g) => g.affix === 'suffix').length : null;
  item.affixes = {
    known,
    total: explicit.length,
    prefixes,
    suffixes,
    maxPrefixes: max ? max.prefixes : null,
    maxSuffixes: max ? max.suffixes : null,
    openPrefixes: known && max ? Math.max(0, max.prefixes - prefixes) : null,
    openSuffixes: known && max ? Math.max(0, max.suffixes - suffixes) : null,
    open: max ? Math.max(0, max.prefixes + max.suffixes - explicit.length) : null,
  };

  const w = item.weapon;
  if (w.aps > 0 && (w.physical || w.elemental || w.chaos)) {
    w.pdps = w.physical * w.aps;
    w.edps = w.elemental * w.aps;
    w.dps = (w.physical + w.elemental + w.chaos) * w.aps;
  }

  const info = classInfo(item.itemClass);
  item.family = info ? info.family : null;
  item.category = info ? info.category : null;
  item.local = info ? info.local : null;
  return item;
}

function emptyItem(source) {
  return {
    source,
    itemClass: null,
    rarity: null,
    name: null,
    baseType: null,
    itemLevel: null,
    quality: 0,
    requirements: {},
    properties: {},
    propertyLines: [],
    defences: { armour: 0, evasion: 0, energyShield: 0, spirit: 0, block: 0 },
    weapon: { aps: 0, crit: 0, physical: 0, elemental: 0, chaos: 0, pdps: 0, edps: 0, dps: 0 },
    sockets: 0,
    mods: [],
    stats: [],
    flags: {},
    note: null,
    advanced: false,
  };
}

function parseItemText(text) {
  if (!looksLikeItem(text)) return null;
  const sections = splitSections(text);
  const header = sections.shift() || [];
  const item = emptyItem('clipboard');

  const nameLines = [];
  for (const line of header) {
    let m;
    if ((m = line.match(/^Item Class: (.+)$/))) item.itemClass = m[1].trim();
    else if ((m = line.match(/^Rarity: (.+)$/))) item.rarity = m[1].trim();
    else nameLines.push(line);
  }
  if (nameLines.length >= 2) {
    item.name = nameLines[0];
    item.baseType = nameLines[nameLines.length - 1];
  } else if (nameLines.length === 1) {
    item.name = nameLines[0];
    item.baseType = nameLines[0];
  }

  let pastItemLevel = false;
  for (const section of sections) {
    let group = null; // the advanced header currently collecting lines
    let inRequirements = false;

    const isFlavour = pastItemLevel && item.rarity === 'Unique' &&
      !section.some((l) => HEADER.test(l) || /\d/.test(l) || flagFor(l));
    if (isFlavour) continue;

    for (const line of section) {
      const flag = flagFor(line);
      if (flag) {
        item.flags[flag] = true;
        continue;
      }
      let m;
      if ((m = line.match(/^Note: (.+)$/))) {
        item.note = m[1];
        continue;
      }
      if ((m = line.match(/^Item Level: (\d+)/))) {
        item.itemLevel = Number(m[1]);
        pastItemLevel = true;
        continue;
      }

      if (!pastItemLevel) {
        if (/^Requirements:\s*$/.test(line)) {
          inRequirements = true;
        } else if ((m = line.match(/^Requires: (.+)$/))) {
          parseRequirements(m[1], item.requirements);
        } else if ((m = line.match(/^Sockets: (.+)$/))) {
          item.sockets = m[1].trim().split(/\s+/).filter(Boolean).length;
        } else if ((m = line.match(/^([A-Z][A-Za-z' ]*?): (.+)$/))) {
          if (inRequirements) {
            const key = m[1].toLowerCase() === 'level' ? 'level' : m[1].slice(0, 3).toLowerCase();
            item.requirements[key] = firstNumber(m[2]);
          } else {
            setProperty(item, m[1], m[2]);
          }
        } else {
          item.propertyLines.push(line);
        }
        continue;
      }

      // --- modifier territory ---
      if ((m = line.match(HEADER))) {
        group = { ...parseHeader(m[1]), lines: [] };
        item.mods.push(group);
        item.advanced = true;
        continue;
      }
      if (/^Grants Skill: /.test(line) || HELP_TEXT.test(line)) continue;
      // Modifier lines never end in a full stop; the game's help text does.
      if (!group && /\.$/.test(line)) continue;

      const parsed = parseModLine(line);
      if (!parsed.key) continue;
      if (group) {
        applyMarkers(group, parsed.markers);
        group.lines.push(parsed);
      } else {
        const single = {
          kind: kindFromMarkers(parsed.markers),
          affix: null,
          name: null,
          tier: null,
          tags: [],
          lines: [parsed],
        };
        applyMarkers(single, parsed.markers);
        item.mods.push(single);
      }
    }
  }

  item.mods = item.mods.filter((g) => g.lines.length > 0);
  return finalizeItem(item);
}

/** One-line description used in logs and speech bubbles. */
function describeItem(item) {
  if (!item) return '';
  const name = item.name && item.name !== item.baseType ? `${item.name}, ${item.baseType}` : item.baseType || item.name || 'item';
  return `${name} (${item.rarity || 'unknown'})`;
}

module.exports = { looksLikeItem, parseItemText, finalizeItem, emptyItem, describeItem, MAX_AFFIXES };
