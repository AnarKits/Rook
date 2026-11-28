'use strict';

/**
 * Text helpers shared by every parser.
 *
 * The whole app agrees on one "canonical key" for a modifier line so that an
 * item copied in game, an item exported from Path of Building and a listing
 * returned by the trade site can all be scored with the same weights:
 *
 *   "+142(130-149) to maximum Life"   -> key "# to maximum life",      value 142
 *   "+33% to Fire Resistance (rune)"  -> key "#% to fire resistance",  value 33
 *   "Adds 5 to 82 Lightning Damage"   -> key "adds # to # lightning damage", value 43.5
 *   "12% reduced Movement Speed"      -> key "#% increased movement speed",  value -12
 */

const TRAILING_MARKERS = /\s*\((implicit|rune|enchant|fractured|crafted|desecrated|augmented|unmet|mutated|unscalable)\)\s*$/i;
const ROLL_RANGE = /(-?\d+(?:\.\d+)?)\(-?\d+(?:\.\d+)?-{1,2}\d+(?:\.\d+)?\)/g;
const ROLL_DETAIL = /(-?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g;
const NUMBER = /[+-]?\d+(?:\.\d+)?/g;

/** Trade-site markup: "[Key|Shown]" -> "Shown", "[Word]" -> "Word". */
function stripMarkup(s) {
  return String(s)
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]|]+)\]/g, '$1');
}

/** Remove "(implicit)", "(rune)" and similar tags from the end of a line. */
function stripMarkers(line) {
  const markers = [];
  let text = String(line).trim();
  for (;;) {
    const m = text.match(TRAILING_MARKERS);
    if (!m) break;
    markers.push(m[1].toLowerCase());
    text = text.slice(0, m.index).trimEnd();
  }
  return { text, markers };
}

/** Canonical key for text that already uses "#" placeholders (trade stat text). */
function canonicalKey(text) {
  let key = stripMarkup(text)
    .replace(NUMBER, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  key = key.replace(/^\+#/, '#').replace(/^[+-](?=#)/, '');
  let inverted = false;
  if (/(^|[^a-z])reduced([^a-z]|$)/.test(key)) {
    key = key.replace(/(^|[^a-z])reduced([^a-z]|$)/, '$1increased$2');
    inverted = true;
  }
  return { key, inverted };
}

/**
 * Parse one modifier line as shown on an item.
 * @returns {{text:string, key:string, values:number[], value:number, markers:string[]}}
 */
function parseModLine(rawLine) {
  const { text: unmarked, markers } = stripMarkers(stripMarkup(rawLine));
  // "+58(50-59)": the value rolled and the range it could have rolled in, as the game's detailed copy gives them.
  const rolls = [];
  for (const m of unmarked.matchAll(ROLL_DETAIL)) {
    const value = Number(m[1]);
    const a = Number(m[2]);
    const b = Number(m[3]);
    if ([value, a, b].every(Number.isFinite) && a !== b) rolls.push({ value, min: Math.min(a, b), max: Math.max(a, b) });
  }
  const text = unmarked.replace(ROLL_RANGE, '$1').replace(/\s+/g, ' ').trim();
  const values = (text.match(NUMBER) || []).map(Number);
  const { key, inverted } = canonicalKey(text);

  let value;
  if (values.length === 0) value = 1; // a modifier with no number: present or not
  else if (values.length >= 2 && /# to #/.test(key)) value = (values[0] + values[1]) / 2;
  else value = values[0];
  if (inverted) value = -value;

  return { text, key, values, value, markers, rolls };
}

/**
 * Which way of dealing damage a modifier belongs to, when it belongs to only
 * one: 'attack', 'spell' or 'minion'. Null for everything else (Life,
 * Resistances, a weapon's own damage).
 */
function styleOf(text) {
  const t = String(text || '');
  const attack = /\battacks?\b|\bmelee\b|\baccuracy\b/i.test(t);
  const spell = /\bspells?\b|\bcast speed\b/i.test(t);
  const minion = /\bminions?\b/i.test(t);
  if (minion) return 'minion'; // "Minions have increased Attack Speed" is about minions
  if (attack === spell) return null;
  return attack ? 'attack' : 'spell';
}

/**
 * Split composite stats into the single stats people actually weigh.
 * "+8% to all Elemental Resistances" counts as fire, cold and lightning.
 */
const COMPOSITES = {
  '#% to all elemental resistances': ['#% to fire resistance', '#% to cold resistance', '#% to lightning resistance'],
  '#% to fire and cold resistances': ['#% to fire resistance', '#% to cold resistance'],
  '#% to fire and lightning resistances': ['#% to fire resistance', '#% to lightning resistance'],
  '#% to cold and lightning resistances': ['#% to cold resistance', '#% to lightning resistance'],
  '#% to fire and chaos resistances': ['#% to fire resistance', '#% to chaos resistance'],
  '#% to cold and chaos resistances': ['#% to cold resistance', '#% to chaos resistance'],
  '#% to lightning and chaos resistances': ['#% to lightning resistance', '#% to chaos resistance'],
  '# to all attributes': ['# to strength', '# to dexterity', '# to intelligence'],
  '# to strength and dexterity': ['# to strength', '# to dexterity'],
  '# to strength and intelligence': ['# to strength', '# to intelligence'],
  '# to dexterity and intelligence': ['# to dexterity', '# to intelligence'],
};

function expandStat(stat) {
  const parts = COMPOSITES[stat.key];
  if (!parts) return [stat];
  return parts.map((key) => ({ ...stat, key, composite: stat.key }));
}

function expandStats(stats) {
  const out = [];
  for (const s of stats) out.push(...expandStat(s));
  return out;
}

// ------------------------------------------------------------------ labels
//
// What a stat is called on screen. The wording is the game's own: it comes
// from the trade site's stat list (and the built-in copy of its common
// entries), registered here at start-up. Anything not in that list falls back
// to capitalising the words the game capitalises.

const KNOWN_LABELS = new Map();

const TOTAL_LABELS = {
  '@armour': 'Armour',
  '@evasion': 'Evasion Rating',
  '@energyShield': 'Energy Shield',
  '@pdps': 'Physical DPS',
  '@edps': 'Elemental DPS',
  '@openPrefix': 'Empty Prefix Modifier',
  '@openSuffix': 'Empty Suffix Modifier',
};

// Words the game leaves in lower case inside a stat line.
const LOWER_WORDS = new Set([
  'to', 'of', 'and', 'or', 'per', 'with', 'for', 'in', 'on', 'as', 'the', 'a', 'an', 'by', 'from', 'at', 'when', 'while', 'if', 'your', 'you',
  'increased', 'reduced', 'more', 'less', 'maximum', 'minimum', 'all', 'total', 'additional', 'chance', 'gained', 'found', 'have', 'has', 'deal', 'deals',
  'is', 'are', 'not', 'against', 'during', 'second', 'seconds', 'enemy', 'enemies', 'killed', 'slain', 'recently', 'also', 'that', 'this', 'it', 'its', 'can', 'cannot', 'be',
]);

/** Remember how stats are worded. @param {Record<string, string>|Iterable<[string, string]>} labels */
function registerLabels(labels) {
  if (!labels) return;
  const entries = typeof labels[Symbol.iterator] === 'function' ? labels : Object.entries(labels);
  for (const [key, text] of entries) {
    if (key && typeof text === 'string' && text) KNOWN_LABELS.set(key, text);
  }
}

function fallbackLabel(key) {
  const words = key.split(' ');
  return words
    .map((word, i) => {
      if (!/[a-z]/.test(word)) return word; // "#", "#%"
      const bare = word.replace(/[^a-z]/g, '');
      if (i > 0 && LOWER_WORDS.has(bare)) return word;
      if (i === 0 && (bare === 'increased' || bare === 'reduced')) return word;
      return word.replace(/[a-z]/, (c) => c.toUpperCase());
    })
    .join(' ');
}

/**
 * The stat as the game words it, with "#" where the number goes:
 * "+# to maximum Life", "#% increased Attack Speed", "+#% to Fire Resistance".
 */
function labelForKey(key) {
  if (!key) return '';
  if (TOTAL_LABELS[key]) return TOTAL_LABELS[key];
  const text = KNOWN_LABELS.get(key) || fallbackLabel(key);
  // On an item these read "+42 to maximum Life" and "+30% to Fire Resistance".
  return /^#%? to /.test(text) ? `+${text}` : text;
}

/** A short name for tables: "+# to maximum Life" -> "maximum Life". */
function shortLabelForKey(key) {
  return labelForKey(key)
    .replace(/^\+?#%? (to |increased )?/, '')
    .replace(/^Adds # to # /, '')
    .trim();
}

function round(n, places = 1) {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

module.exports = {
  stripMarkup,
  stripMarkers,
  canonicalKey,
  parseModLine,
  expandStat,
  expandStats,
  labelForKey,
  shortLabelForKey,
  registerLabels,
  round,
  COMPOSITES,
  styleOf,
};
