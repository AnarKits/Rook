'use strict';

/**
 * What a craft costs.
 *
 * Three questions, each answered from what the player has copied and a file of
 * orb prices that ships with the app (data/orb-prices.json), with Rook's
 * published prices for the league laid over it once he has read them (price-feed.js):
 *
 *   - what has been spent on this item so far (the orbs that must have been
 *     used between one copy of the item and the next);
 *   - what the next orb costs;
 *   - what it would cost to fill every empty Modifier once.
 *
 * Rook has no odds for which Modifier an orb gives, so he never says how many
 * tries a good result takes. "To finish" is one orb for each empty Modifier,
 * and nothing more is claimed for it.
 *
 * Nothing here is fetched by this file, and nothing is clicked: the count comes from reading
 * the item each time the player copies it.
 */

const { MAX_AFFIXES } = require('./item-parser');

const UNIT = 'Exalted Orb';
const DAY = 24 * 60 * 60 * 1000;
const OLD_AFTER_DAYS = 21;
const MAX_PRICE = 1000000;
const RANK = { Normal: 0, Magic: 1, Rare: 2 };
const MAGIC_MAX = MAX_AFFIXES.Magic.prefixes + MAX_AFFIXES.Magic.suffixes;
const RARE_MAX = MAX_AFFIXES.Rare.prefixes + MAX_AFFIXES.Rare.suffixes;
const JEWEL_RARE_MAX = 4;
// The player's exchange rate for the trade site is the price of a Chaos Orb.
const RATE_FOR = { 'Chaos Orb': 'chaos' };

const price = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 && n <= MAX_PRICE ? n : null;
};

/** The list of prices in a prices file, whatever state the file is in: a hand-edited file can hold anything. */
function pricesOf(file) {
  const prices = file && typeof file === 'object' ? file.prices : null;
  return prices && typeof prices === 'object' && !Array.isArray(prices) ? prices : {};
}

/** Problems with data/orb-prices.json, in words; an empty list when it is sound. */
function validateOrbPrices(file) {
  const problems = [];
  const prices = file && typeof file === 'object' ? file.prices : null;
  if (!prices || typeof prices !== 'object' || Array.isArray(prices)) return ['orb-prices.json needs a "prices" list.'];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(file.asOf || '')) || !Number.isFinite(Date.parse(file.asOf))) problems.push('"asOf" must be a date written as YYYY-MM-DD.');
  for (const [name, value] of Object.entries(prices)) {
    if (price(value) === null) problems.push(`The price of "${name}" must be a number above 0 and no more than ${MAX_PRICE}.`);
  }
  if (prices[UNIT] !== undefined && Number(prices[UNIT]) !== 1) problems.push(`"${UNIT}" is the unit and must be 1.`);
  return problems;
}

/**
 * The prices in use: the player's own figure for an orb, else the exchange
 * rate they set for the trade site, else the one shipped with the app.
 * Only orbs the shipped file prices are in the book.
 *
 * @param {object|null} file data/orb-prices.json
 * @param {{orbPrices?: object, rates?: object, league?: string}} settings
 * @param {number} now
 */
function priceBook(file, settings, now) {
  const shipped = pricesOf(file);
  const s = settings || {};
  const own = s.orbPrices && typeof s.orbPrices === 'object' ? s.orbPrices : {};
  const rates = s.rates || {};
  const each = {};
  const yours = [];
  const sound = {};
  for (const name of Object.keys(shipped)) {
    if (name === UNIT) continue;
    const theirs = price(shipped[name]);
    if (theirs === null) continue; // a price that is not sound is left out, and reported by validateOrbPrices
    sound[name] = theirs;
    const mine = RATE_FOR[name] ? price(rates[RATE_FOR[name]]) : price(own[name]);
    each[name] = mine || theirs;
    if (mine) yours.push(name);
  }
  each[UNIT] = 1;
  const at = file && typeof file === 'object' ? Date.parse(file.asOf) : NaN;
  const days = Number.isFinite(at) && Number.isFinite(now) ? Math.max(0, Math.floor((now - at) / DAY)) : null;
  const old = days !== null && days > OLD_AFTER_DAYS;
  const league = file && typeof file === 'object' && typeof file.league === 'string' ? file.league : null;
  const otherLeague = Boolean(league && s.league && league !== s.league);
  // Once every figure is the player's own, the age of the shipped file is beside the point.
  const priced = Object.keys(sound);
  const allYours = priced.length > 0 && priced.every((name) => yours.includes(name));
  return {
    asOf: file && typeof file === 'object' && typeof file.asOf === 'string' ? file.asOf : null,
    league,
    // 'published': laid over the shipped file from Rook's published price file for this league (src/core/price-feed.js)
    source: file && typeof file === 'object' && file.source === 'published' ? 'published' : 'shipped',
    days,
    old,
    otherLeague,
    stale: (old || otherLeague) && !allYours,
    allYours,
    each,
    shipped: sound,
    yours,
  };
}

/** Gear: what the Crafting coach works on. Flasks, charms, Waystones and the rest are not counted. */
function isGear(item) {
  return Boolean(item && item.family) && item.family !== 'flask' && item.family !== 'charm';
}

/** How many Modifiers a Rare of this kind holds. */
function rareMax(item) {
  return item && item.itemClass === 'Jewels' ? JEWEL_RARE_MAX : RARE_MAX;
}

/**
 * The orbs that take an item from one state to another along the ordinary
 * route: Transmutation, Augmentation, Regal, then Exalted.
 *
 * @param {{rarity: string, mods: number}} from
 * @param {{rarity: string, mods: number}} to
 * @param {{essence?: boolean, rareMax?: number}} [o] essence: the step from Magic to Rare was an Essence, not a Regal Orb
 * @returns {Array<{name: string, count: number}>|null} null when orbs do not do that
 */
function route(from, to, o = {}) {
  if (!from || !to || !(from.rarity in RANK) || !(to.rarity in RANK)) return null;
  if (!Number.isInteger(from.mods) || !Number.isInteger(to.mods)) return null;
  const most = Number.isInteger(o.rareMax) ? o.rareMax : RARE_MAX;
  let rank = RANK[from.rarity];
  let mods = from.mods;
  const goal = RANK[to.rarity];
  if (goal < rank || to.mods < mods) return null;
  const used = [];
  const add = (name, count = 1) => {
    if (count > 0) used.push({ name, count });
  };
  if (rank === RANK.Normal && goal > RANK.Normal) {
    add('Orb of Transmutation');
    rank = RANK.Magic;
    mods = 1;
    if (to.mods < mods) return null;
  }
  if (rank === RANK.Magic) {
    if (goal === RANK.Magic) {
      if (to.mods > MAGIC_MAX) return null;
      add('Orb of Augmentation', to.mods - mods);
      mods = to.mods;
    } else {
      if (to.mods < mods + 1) return null;
      // An Essence goes straight onto a Magic item; the ordinary route fills the Magic item first.
      if (!o.essence && mods < MAGIC_MAX && to.mods - mods >= 2) {
        add('Orb of Augmentation', MAGIC_MAX - mods);
        mods = MAGIC_MAX;
      }
      add(o.essence ? 'Essence' : 'Regal Orb');
      rank = RANK.Rare;
      mods += 1;
    }
  }
  if (rank === RANK.Rare) {
    if (to.mods > most) return null;
    add('Exalted Orb', to.mods - mods);
    mods = to.mods;
  }
  if (rank !== goal || mods !== to.mods) return null;
  return used;
}

/** How many Modifiers the item has, when the copy says so for certain. */
function modCount(item) {
  if (!item) return null;
  if (item.rarity === 'Normal') return 0;
  const a = item.affixes;
  return a && a.known && Number.isInteger(a.total) ? a.total : null;
}

/**
 * The state `route` works on, or null for an item whose Modifiers cannot be counted: a plain copy,
 * an unidentified item (identifying it is not crafting), anything that is not gear.
 */
function stateOf(item) {
  if (!item || !isGear(item) || (item.flags && item.flags.unidentified)) return null;
  const mods = modCount(item);
  if (mods === null || !(item.rarity in RANK)) return null;
  return { rarity: item.rarity, mods };
}

/**
 * One orb for each empty Modifier, from what the item is now.
 * @returns {Array<{name: string, count: number}>|null} null when the copy does not say enough
 */
function toFinish(item, o = {}) {
  const from = stateOf(item);
  if (!from) return null;
  const most = rareMax(item);
  if (from.rarity === 'Rare' && from.mods >= most) return [];
  return route(from, { rarity: 'Rare', mods: most }, { ...o, rareMax: most });
}

/**
 * The base type without a Magic item's affix names. The game writes a Magic item as one line,
 * "Hale Linen Wraps of the Drake", and the same gloves as "Linen Wraps" before and after.
 */
function baseOf(item) {
  let base = String(item.baseType || '');
  if (item.rarity !== 'Magic') return base;
  for (const group of item.mods || []) {
    if (group.kind !== 'explicit' || !group.name) continue;
    if (group.affix === 'prefix' && base.startsWith(`${group.name} `)) base = base.slice(group.name.length + 1);
    if (group.affix === 'suffix' && base.endsWith(` ${group.name}`)) base = base.slice(0, -(group.name.length + 1));
  }
  return base;
}

const lineSig = (line) => `${line.key}=${(line.values || []).join(',')}`;
const explicitGroups = (item) => (item.mods || []).filter((g) => g.kind === 'explicit');

/** What no crafting orb changes: the implicit Modifiers and their rolls. Two drops of one base often differ here. */
function fixedLines(item) {
  return (item.mods || [])
    .filter((g) => g.kind === 'implicit')
    .flatMap((g) => (g.lines || []).map(lineSig))
    .sort()
    .join('|');
}

/**
 * The same piece of gear, whatever has been done to it: its base, its class, its Item Level and its implicit
 * Modifiers do not change, and a Rare keeps its name.
 */
function sameThing(a, b) {
  if (!a || !b || !(a.rarity in RANK) || !(b.rarity in RANK)) return false;
  if (a.itemClass !== b.itemClass || a.itemLevel !== b.itemLevel) return false;
  if (a.rarity === 'Rare' && b.rarity === 'Rare' && (a.name || '') !== (b.name || '')) return false;
  if (fixedLines(a) !== fixedLines(b)) return false;
  const [one, other] = [baseOf(a), baseOf(b)];
  if (!one || !other) return false;
  if (one === other) return true;
  // A plain Ctrl+C copy of a Magic item does not name its affixes, so they cannot be taken off its name:
  // "Hale Linen Wraps of the Pupil" is still a pair of Linen Wraps.
  const [long, short] = one.length >= other.length ? [one, other] : [other, one];
  return (a.rarity === 'Magic' || b.rarity === 'Magic') && long.includes(short);
}

/**
 * What an item shows for each stat, added up. A plain Ctrl+C copy shows one line where two Modifiers
 * share a stat, so lines are compared by their totals, not one by one.
 */
function totals(item) {
  const sums = new Map();
  for (const group of explicitGroups(item)) {
    for (const line of group.lines || []) {
      const values = (line.values || []).map(Number);
      const had = sums.get(line.key);
      sums.set(line.key, had && had.length === values.length ? had.map((v, n) => v + values[n]) : values);
    }
  }
  return sums;
}

/**
 * Whether a copy that cannot be counted from (a plain Ctrl+C copy) is the item being counted: the same
 * rarity, and every stat the counted item had, at the same total. It may show more (see copyShowsMore).
 */
function sameCopy(counted, copy) {
  if (!sameThing(counted, copy) || counted.rarity !== copy.rarity) return false;
  const shown = totals(copy);
  for (const [key, values] of totals(counted)) {
    const theirs = shown.get(key);
    if (!theirs || theirs.length !== values.length || theirs.some((v, n) => Math.abs(v - values[n]) > 1e-9)) return false;
  }
  return true;
}

/** Whether such a copy shows a stat the counted item did not have: something was done to it since. */
function copyShowsMore(counted, copy) {
  const had = totals(counted);
  return [...totals(copy).keys()].some((key) => !had.has(key));
}

/** One Modifier by what it is: Prefix or Suffix, its name and tier, and what it says. */
const identity = (g) => `${g.affix || ''}|${g.name || ''}|${g.tier || ''}|${(g.lines || []).map((l) => l.key).join('+')}`;
/**
 * The same, with the numbers it rolled. The numbers matter: two drops of one base often share a Modifier by
 * name, and none of the orbs counted here changes a number that is already on the item. (A Divine Orb does;
 * after one, the count starts again.)
 */
const rolled = (g) => `${identity(g)}|${(g.lines || []).map(lineSig).join('+')}`;

/**
 * What was used between two copies, if the second is the first item worked on.
 *
 * The same item keeps its base, its Item Level, its implicit Modifiers and every Modifier it had. A Chaos Orb
 * is the one orb here that takes a Modifier away: one out, one in.
 *
 * A Normal item has no Modifier to be known by, so from a Normal item only the one step that can be told
 * for certain is counted (one Orb of Transmutation). From an item with Modifiers, several orbs between two
 * copies are counted along the ordinary route and marked `atLeast`: the route is likely, not known.
 *
 * @returns {{orbs: Array<{name: string, count: number}>, atLeast: boolean}|null}
 *   null when it is another item, or a change these orbs do not make
 */
function stepsBetween(before, after, o = {}) {
  if (!sameThing(before, after)) return null;
  const from = stateOf(before);
  const to = stateOf(after);
  if (!from || !to) return null;
  const had = explicitGroups(before);
  const has = explicitGroups(after);
  const hasRolled = has.map(rolled);
  const lost = had.filter((g) => !hasRolled.includes(rolled(g)));
  if (!lost.length) {
    const used = route(from, to, { ...o, rareMax: rareMax(after) });
    if (!used) return null;
    const orbs = used.reduce((n, orb) => n + orb.count, 0);
    // A white item has nothing to be known by. One step from it is counted only when the caller says the
    // player is crafting on it (o.fromNormal); more than one step never.
    if (from.rarity === 'Normal' && orbs > 0 && (orbs > 1 || !o.fromNormal)) return null;
    const onlyExalted = used.length === 1 && used[0].name === 'Exalted Orb';
    return { orbs: used, atLeast: orbs > 1 && !onlyExalted };
  }
  if (from.rarity === 'Rare' && to.rarity === 'Rare' && from.mods === to.mods && lost.length === 1) {
    // Gone, not rerolled: a Modifier of the same name with another number is some other orb's doing.
    const still = has.map(identity).includes(identity(lost[0]));
    return still ? null : { orbs: [{ name: 'Chaos Orb', count: 1 }], atLeast: true };
  }
  return null;
}

/** The total of a list of orbs, in Exalted Orbs, with the names of any that have no price. */
function costOf(orbs, book) {
  const each = (book && book.each) || {};
  let total = 0;
  const unpriced = [];
  const priced = [];
  for (const orb of orbs || []) {
    const one = price(each[orb.name]);
    if (one === null) {
      if (!unpriced.includes(orb.name)) unpriced.push(orb.name);
      priced.push({ name: orb.name, count: orb.count, each: null });
      continue;
    }
    total += one * orb.count;
    priced.push({ name: orb.name, count: orb.count, each: one });
  }
  // Rounded for tidiness, never down to nothing: a very small price is still a price.
  const rounded = Math.round(total * 1000) / 1000;
  return { total: total > 0 ? Math.max(rounded, 0.001) : 0, orbs: priced, unpriced };
}

/** An amount in words. Round, because the prices under it are rough. */
function sayAmount(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 'nothing';
  if (n < 1) return `less than 1 ${UNIT}`;
  const round = n < 10 ? Math.round(n * 2) / 2 : n < 100 ? Math.round(n) : Math.round(n / 10) * 10;
  return `about ${round} ${UNIT}${round === 1 ? '' : 's'}`;
}

/** "1 Regal Orb and 3 Exalted Orbs". */
function sayOrbs(orbs) {
  const parts = (orbs || []).map((o) => `${o.count} ${o.count === 1 ? o.name : plural(o.name)}`);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function plural(name) {
  if (/^Orb of /.test(name)) return name.replace(/^Orb of /, 'Orbs of ');
  return `${name}s`;
}

module.exports = { priceBook, route, toFinish, stepsBetween, costOf, sayAmount, sayOrbs, validateOrbPrices, pricesOf, modCount, baseOf, sameThing, sameCopy, copyShowsMore, stateOf, isGear, UNIT, RARE_MAX, RATE_FOR, MAX_PRICE };
