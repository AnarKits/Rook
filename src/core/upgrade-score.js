'use strict';

/**
 * Scores an item with the player's stat weights and compares two items.
 *
 * Armour pieces are scored on their Armour / Evasion Rating / Energy Shield
 * totals and weapons on their Damage per Second when both items being compared
 * show those numbers. Otherwise both fall back to their modifier lines, so a
 * comparison never mixes the two methods.
 */

const { round, shortLabelForKey } = require('./text');
const { RESIST_CAP, ELEMENTS, CAPPED } = require('./stat-weights');

// Modifier lines already included in an armour piece's defence totals.
const LOCAL_DEFENCE_KEYS = new Set([
  '# to armour',
  '#% increased armour',
  '# to evasion rating',
  '#% increased evasion rating',
  '# to maximum energy shield',
  '#% increased energy shield',
  '#% increased armour and evasion',
  '#% increased armour and energy shield',
  '#% increased evasion and energy shield',
  '#% increased armour, evasion and energy shield',
]);

// Modifier lines already included in a weapon's damage per second.
const LOCAL_WEAPON_KEYS = new Set([
  'adds # to # physical damage',
  '#% increased physical damage',
  'adds # to # fire damage',
  'adds # to # cold damage',
  'adds # to # lightning damage',
  'adds # to # chaos damage',
  '#% increased attack speed',
]);

// The stats a comparison always spells out, named as the game names them.
const HEADLINE = [
  { key: '# to maximum life', label: 'maximum Life', unit: '' },
  { key: '# to maximum energy shield', label: 'maximum Energy Shield', unit: '' },
  { key: '# to maximum mana', label: 'maximum Mana', unit: '' },
  { key: '# to spirit', label: 'Spirit', unit: '' },
  { key: '#% to fire resistance', label: 'Fire Resistance', unit: '%' },
  { key: '#% to cold resistance', label: 'Cold Resistance', unit: '%' },
  { key: '#% to lightning resistance', label: 'Lightning Resistance', unit: '%' },
  { key: '#% to chaos resistance', label: 'Chaos Resistance', unit: '%' },
  { key: '# to strength', label: 'Strength', unit: '' },
  { key: '# to dexterity', label: 'Dexterity', unit: '' },
  { key: '# to intelligence', label: 'Intelligence', unit: '' },
  { key: '#% increased movement speed', label: 'Movement Speed', unit: '%' },
];

// A bow like Widowhail gives little of its own: it makes the worn quiver's Modifiers stronger.
const QUIVER_BOOST_KEY = '#% increased bonuses gained from equipped quiver';

/** How much stronger the item makes the worn quiver, in percent; 0 for anything else. */
function quiverBoost(item) {
  return item && Array.isArray(item.stats) ? sumStat(item, QUIVER_BOOST_KEY) : 0;
}

const isQuiver = (item) => Boolean(item && item.itemClass === 'Quivers');

const ATTRIBUTES = [['Str', '# to strength', 'Strength'], ['Dex', '# to dexterity', 'Dexterity'], ['Int', '# to intelligence', 'Intelligence']];

function hasDefences(item) {
  if (!item || item.local !== 'armour') return false;
  const d = item.defences || {};
  return d.armour > 0 || d.evasion > 0 || d.energyShield > 0;
}

function hasDps(item) {
  return Boolean(item && item.local === 'weapon' && item.weapon && item.weapon.dps > 0);
}

function sumStat(item, key) {
  let total = 0;
  if (!item) return 0;
  for (const s of item.stats) if (s.key === key) total += s.value;
  return total;
}

/**
 * How much of each Resistance still counts for an item in one slot: the room
 * left under the maximum once the item worn there is taken off. A build at
 * 79% Fire Resistance wearing gloves with +30% has room for 26% on gloves;
 * anything past that is worth nothing, on the worn pair and on a new pair
 * alike.
 *
 * @param {object} buildStats Path of Building's totals (FireResist, FireResistOverCap, ...)
 * @param {object|null} equipped the item worn in the slot
 * @returns {Record<string, number>|null} stat key -> points that still count; null when the totals are not known
 */
function resistRoom(buildStats, equipped) {
  const room = {};
  let known = false;
  for (const el of CAPPED) {
    const capped = buildStats ? buildStats[el.stat] : undefined;
    if (!Number.isFinite(capped)) continue;
    known = true;
    const over = Number.isFinite(buildStats[`${el.stat}OverCap`]) ? buildStats[`${el.stat}OverCap`] : 0;
    const without = capped + over - sumStat(equipped, el.key);
    room[el.key] = Math.max(0, round(RESIST_CAP - without, 1));
  }
  return known ? room : null;
}

/**
 * What the character is short of, seen from one slot: how far under each target it would be with the
 * slot empty. A point on an item in that slot counts extra until that much is made up, on the worn
 * piece and on a new one alike, so the difference between them is what the swap really changes.
 *
 * @param {Array<object>|null} needs from needsFor() (src/core/needs.js)
 * @param {object|null} equipped the item worn in the slot
 * @param {string|null} [itemClass] the class of item being judged; a need kept to one class is left out for any other
 * @returns {Record<string, {short: number, extra: number, label: string, unit: string, have: number, target: number}>|null}
 */
function needRoom(needs, equipped, itemClass) {
  if (!Array.isArray(needs) || !needs.length) return null;
  const room = {};
  for (const n of needs) {
    if (n.only && n.only !== itemClass) continue;
    room[n.key] = { short: round(n.target - (n.total - sumStat(equipped, n.key)), 1), extra: n.extra, label: n.label, unit: n.unit, have: n.have, target: n.target };
  }
  return room;
}

/** "41% of 75%"; or, where "of" would read oddly (a total under nought, a target of nought), "20% under the 0% wanted here". */
function gapWords(need) {
  const have = Math.round(need.have);
  const target = Math.round(need.target);
  return have < 0 || target <= 0 ? `${target - have}${need.unit} under the ${target}${need.unit} wanted here` : `${have}${need.unit} of ${target}${need.unit}`;
}

/** How many of an item's points of a stat go towards the gap. Under nought when the item itself opens one. */
function towardsGap(value, short) {
  return Math.min(value, short) - Math.min(0, short);
}

/**
 * @param {object} item parsed item
 * @param {Record<string, number>} weights
 * @param {{useDefences?: boolean, useDps?: boolean, room?: Record<string, number>|null, needs?: object|null}} [mode]
 *   room: from resistRoom(); Resistance past it is left out of the score
 *   needs: from needRoom(); points that close a gap count extra
 */
function scoreItem(item, weights, mode = {}) {
  const parts = [];
  let total = 0;
  if (!item) return { total: 0, parts };

  const add = (label, key, value, weight, of) => {
    if (!weight || (!value && !of)) return;
    const points = value * weight;
    total += points;
    const part = { label, key, value: round(value, 1), weight, points: round(points, 1) };
    if (of !== undefined) part.of = round(of, 1); // what the item has, when only some of it counts
    parts.push(part);
  };

  if (mode.useDefences) {
    add('Armour', '@armour', item.defences.armour, weights['@armour']);
    add('Evasion Rating', '@evasion', item.defences.evasion, weights['@evasion']);
    add('Energy Shield', '@energyShield', item.defences.energyShield, weights['@energyShield']);
  }
  if (mode.useDps) {
    add('Physical DPS', '@pdps', item.weapon.pdps, weights['@pdps']);
    add('Elemental DPS', '@edps', item.weapon.edps, weights['@edps']);
  }
  // Room left to craft on is worth something too, when the item says how
  // many Prefix and Suffix Modifiers it has (advanced copy, trade listings).
  if (item.affixes && item.affixes.known) {
    add('Empty Prefix Modifier', '@openPrefix', item.affixes.openPrefixes || 0, weights['@openPrefix']);
    add('Empty Suffix Modifier', '@openSuffix', item.affixes.openSuffixes || 0, weights['@openSuffix']);
  }

  const byKey = new Map();
  for (const stat of item.stats) {
    if (stat.key === QUIVER_BOOST_KEY) continue; // counted below, as the quiver it boosts
    if (mode.useDefences && LOCAL_DEFENCE_KEYS.has(stat.key)) continue;
    if (mode.useDps && LOCAL_WEAPON_KEYS.has(stat.key)) continue;
    byKey.set(stat.key, (byKey.get(stat.key) || 0) + stat.value);
  }
  for (const [key, value] of byKey) {
    const room = mode.room && Object.prototype.hasOwnProperty.call(mode.room, key) ? mode.room[key] : null;
    if (room !== null && value > room) add(shortLabelForKey(key), key, room, weights[key], value);
    else add(shortLabelForKey(key), key, value, weights[key]);
    // Needs before wants: each point that closes a gap counts extra, up to the gap and no further.
    const need = mode.needs && Object.prototype.hasOwnProperty.call(mode.needs, key) ? mode.needs[key] : null;
    if (need && weights[key] > 0) add(`${need.label} you are short of`, `@need:${key}`, towardsGap(value, need.short), need.extra);
  }

  // A quiver worn with such a bow: everything it gives is that much stronger.
  if (isQuiver(item) && mode.bowBoost > 0 && total > 0) {
    add('Made stronger by your bow', '@boostedByBow', mode.bowBoost, total / 100);
  }
  // Such a bow: the worn quiver's worth, made stronger, counts as the bow's own.
  const boost = quiverBoost(item);
  if (boost > 0 && mode.quiver) {
    const quiverScore = scoreItem(mode.quiver, weights, {}).total;
    if (quiverScore > 0) add(`Your quiver, ${round(boost, 0)}% stronger`, '@quiverBoost', boost, quiverScore / 100);
  }

  parts.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return { total: round(total, 1), parts };
}

/**
 * Compare a candidate with what is equipped.
 * @param {object} candidate
 * @param {object|null} equipped
 * @param {Record<string, number>} weights
 * @param {{stats?: object, level?: number, capResists?: boolean, quiver?: object|null, bowBoost?: number}} [build]
 *   capResists: stop counting Resistance past the maximum (needs the build's totals in stats)
 *   quiver: the quiver worn now; bowBoost: how much stronger the worn bow makes it (Widowhail), in percent
 */
function compareItems(candidate, equipped, weights, build = {}) {
  const weapon = candidate && candidate.local === 'weapon';
  const mode = {
    useDefences: hasDefences(candidate) && (!equipped || hasDefences(equipped)),
    useDps: hasDps(candidate) && (!equipped || hasDps(equipped)),
    room: build.capResists ? resistRoom(build.stats, equipped) : null,
    needs: needRoom(build.needs, equipped, candidate ? candidate.itemClass : null),
    quiver: weapon ? build.quiver || null : null,
    bowBoost: isQuiver(candidate) && build.bowBoost > 0 ? build.bowBoost : 0,
  };
  const a = scoreItem(candidate, weights, mode);
  const b = scoreItem(equipped, weights, mode);
  const delta = round(a.total - b.total, 1);
  const deltaPct = b.total > 0 ? round((delta / b.total) * 100, 0) : null;

  const headline = [];
  for (const h of HEADLINE) {
    if (mode.useDefences && LOCAL_DEFENCE_KEYS.has(h.key)) continue; // shown as a total below
    const to = sumStat(candidate, h.key);
    const from = sumStat(equipped, h.key);
    if (to !== from) headline.push({ ...h, from: round(from, 1), to: round(to, 1), diff: round(to - from, 1) });
  }
  if (mode.useDefences) {
    for (const [prop, label] of [['armour', 'Armour'], ['evasion', 'Evasion Rating'], ['energyShield', 'Energy Shield']]) {
      const to = candidate.defences[prop] || 0;
      const from = equipped ? equipped.defences[prop] || 0 : 0;
      if (to !== from) headline.push({ key: `@${prop}`, label, unit: '', from, to, diff: round(to - from, 1) });
    }
  }
  if (mode.useDps) {
    const to = round(candidate.weapon.dps, 1);
    const from = equipped ? round(equipped.weapon.dps, 1) : 0;
    if (to !== from) headline.push({ key: '@dps', label: 'Damage per Second', unit: '', from, to, diff: round(to - from, 1) });
  }

  // Say so when part of the candidate's Resistance is past the maximum and so counts for nothing.
  const notes = [];
  for (const part of a.parts) {
    if (part.of === undefined || !(part.weight > 0)) continue;
    notes.push(part.value > 0
      ? `Only ${part.value}% of its ${part.of}% ${part.label} counts: the rest would be over the maximum of ${RESIST_CAP}%.`
      : `Its ${part.of}% ${part.label} counts for nothing: you are at the maximum of ${RESIST_CAP}% without it.`);
  }

  // Say so when part of what the candidate gives counts extra because the character is short of it.
  for (const part of a.parts) {
    if (!String(part.key).startsWith('@need:') || !(part.points > 0)) continue;
    const need = mode.needs[part.key.slice(6)];
    // Only when it brings more of it than the piece worn: a piece with less is no help with the gap, and the
    // warning about what would drop says so.
    const key = part.key.slice(6);
    if (need.have < need.target && sumStat(candidate, key) > sumStat(equipped, key)) notes.push(`You are short of ${need.label} (${gapWords(need)}): this counts extra.`);
  }

  // A bow that takes its damage from the quiver: say what is gained or given up.
  if (weapon) {
    const mine = quiverBoost(candidate);
    const theirs = quiverBoost(equipped);
    const name = (item) => item.name || item.baseType || 'this bow';
    if (mine > 0 && !mode.quiver) notes.push(`${name(candidate)} makes your quiver ${round(mine, 0)}% stronger, and you wear no quiver, so it gives only its own small damage.`);
    else if (mine > 0) notes.push(`Most of what ${name(candidate)} gives is your quiver made ${round(mine, 0)}% stronger, counted here.`);
    if (theirs > 0 && mine === 0) notes.push(`You would give up ${name(equipped)}: your quiver would no longer be ${round(theirs, 0)}% stronger.`);
  }
  if (mode.bowBoost > 0) notes.push(`Your bow makes a quiver ${round(mode.bowBoost, 0)}% stronger, so both quivers are counted that much higher.`);

  const warnings = [];
  // Gates (docs/design.md): what would be switched off, or could not be worn, with the swap. A better score
  // does not make an upgrade of it. A Resistance lost is not a gate: it is a trade, weighed by the needs and warned of.
  const gates = [];
  const stats = build.stats || {};
  for (const el of ELEMENTS) {
    const capped = stats[el.stat];
    if (!Number.isFinite(capped)) continue;
    const over = Number.isFinite(stats[`${el.stat}OverCap`]) ? stats[`${el.stat}OverCap`] : 0;
    const diff = sumStat(candidate, el.key) - sumStat(equipped, el.key);
    const after = capped + over + diff;
    if (diff < 0 && after < RESIST_CAP) {
      warnings.push(`${el.label} Resistance would drop to about ${Math.round(after)}% (maximum ${RESIST_CAP}%).`);
    }
  }
  // An attribute the build's own gear and gems need: a swap that takes it under that switches something off.
  for (const [stat, key, label] of ATTRIBUTES) {
    const have = stats[stat];
    const required = stats[`Req${stat}`];
    if (!Number.isFinite(have) || !Number.isFinite(required)) continue;
    const diff = sumStat(candidate, key) - sumStat(equipped, key);
    if (diff < 0 && have >= required && have + diff < required) {
      warnings.push(`${label} would drop to ${Math.round(have + diff)}, and your gear and gems need ${Math.round(required)}.`);
      // (Not when the piece being replaced may itself be what needs it: the requirement would go with it.)
      const own = equipped && equipped.requirements ? equipped.requirements[stat.toLowerCase()] : null;
      if (!(Number.isFinite(own) && own >= required)) gates.push({ kind: 'attribute', same: warnings[warnings.length - 1], text: `${label} would drop to ${Math.round(have + diff)}, and your gear and gems need ${Math.round(required)}: something would switch off.` });
    }
  }
  // Spirit that skills have reserved: a piece that takes away more than is spare switches one of them off.
  {
    const spare = stats.SpiritUnreserved;
    // (A sceptre's own Spirit is a property of the weapon, not a Modifier line.)
    const spiritOf = (item) => sumStat(item, '# to spirit') + (item && item.defences && Number(item.defences.spirit) > 0 ? Number(item.defences.spirit) : 0);
    const diff = spiritOf(candidate) - spiritOf(equipped);
    if (Number.isFinite(spare) && diff < 0 && spare + diff < 0) {
      const text = `Your Spirit would be ${Math.round(-(spare + diff))} short of what your skills reserve: one of them would switch off.`;
      warnings.push(text);
      gates.push({ kind: 'spirit', same: text, text });
    }
  }
  // What the piece itself needs, against what the character would have with it on.
  for (const [stat, key, label] of ATTRIBUTES) {
    const required = candidate.requirements && candidate.requirements[stat.toLowerCase()];
    const have = stats[stat];
    if (!Number.isFinite(required) || !Number.isFinite(have)) continue;
    const withIt = have + sumStat(candidate, key) - sumStat(equipped, key);
    if (required > withIt) {
      const text = `It needs ${Math.round(required)} ${label}; with it on you would have ${Math.round(withIt)}.`;
      warnings.push(text);
      gates.push({ kind: 'wear', same: text, text });
    }
  }
  const needLevel = candidate.requirements && candidate.requirements.level;
  if (Number.isFinite(build.level) && needLevel > build.level) {
    warnings.push(`Requires Level ${needLevel}; you are level ${build.level}.`);
  }
  if (candidate.local === 'weapon' && !mode.useDps && !quiverBoost(candidate) && !quiverBoost(equipped)) {
    warnings.push('Weapon damage is compared by Modifier lines only. Copy your equipped weapon in game to compare real Damage per Second.');
  }
  if (candidate.flags && candidate.flags.unidentified) warnings.push('Unidentified: nothing to compare yet.');

  let verdict = 'sidegrade';
  const threshold = Math.max(5, Math.abs(b.total) * 0.05);
  if (delta >= threshold) verdict = gates.length ? 'gated' : 'upgrade';
  else if (delta <= -threshold) verdict = 'downgrade';

  return { mode, candidate: a, equipped: b, delta, deltaPct, headline, warnings, gates, notes, verdict };
}

/**
 * One swap, split for planning several together: `flat` is what it is worth in everything that adds
 * up piece by piece, and `deltas` what it changes in each stat that is counted against a shared total
 * (a Resistance with a maximum, a stat the character is short of). Two rings that each top up Fire
 * Resistance share one maximum and one gap, which only the totals can settle.
 *
 * @param {string[]} poolKeys the stats counted against a shared total
 * @returns {{flat: number, deltas: Record<string, number>}}
 */
function splitGain(candidate, equipped, weights, build, poolKeys) {
  const apart = { ...weights };
  const deltas = {};
  for (const key of poolKeys || []) {
    apart[key] = 0;
    const d = sumStat(candidate, key) - sumStat(equipped, key);
    if (d) deltas[key] = round(d, 2);
  }
  const flat = compareItems(candidate, equipped, apart, { ...(build || {}), capResists: false, needs: null }).delta;
  return { flat, deltas };
}

/**
 * Pick the equipped item a new item should be compared against.
 * Rings compare against the weaker of the two.
 */
function pickComparison(candidate, equippedBySlot, slotKeys, weights) {
  let best = null;
  for (const slot of slotKeys) {
    const equipped = equippedBySlot ? equippedBySlot[slot] || null : null;
    const mode = {
      useDefences: hasDefences(candidate) && (!equipped || hasDefences(equipped)),
      useDps: hasDps(candidate) && (!equipped || hasDps(equipped)),
    };
    const score = scoreItem(equipped, weights, mode).total;
    if (!best || score < best.score) best = { slot, equipped, score };
  }
  return best;
}

module.exports = { quiverBoost, QUIVER_BOOST_KEY, scoreItem, compareItems, pickComparison, resistRoom, needRoom, towardsGap, gapWords, splitGain, sumStat, hasDefences, hasDps, LOCAL_DEFENCE_KEYS, LOCAL_WEAPON_KEYS, HEADLINE };
