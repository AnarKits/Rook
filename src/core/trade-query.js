'use strict';

/**
 * Builds search requests for the official Path of Exile 2 trade site.
 *
 * Two kinds of search, because the site treats them differently:
 *
 *   weighted  One "weighted sum" group: every wanted stat gets a weight, the
 *             site adds up weight x value for each listing and only returns
 *             listings whose total beats a minimum. The site only accepts
 *             this from a signed-in account; signed out it answers "Query is
 *             too complex", however small the group is.
 *
 *   plain     One "count" group: listings that carry at least a couple of the
 *             stats that matter most. The site accepts this from anyone. It
 *             cannot rank by weights, so Rook fetches a spread of prices and
 *             scores the listings itself.
 *
 * Either way a search is a single stat group. The site's complexity limit is
 * about the number of groups, so nothing here ever sends more than one.
 */

const WEIGHTED_FILTERS = 12; // stats in a weighted group to start with
const MIN_WEIGHTED_FILTERS = 3; // never shrink a refused search below this
const PLAIN_FILTERS = 6; // stats in a signed-out "count" group

// Stats that only ever roll on the weapon itself. Asking for them on a ring
// or a pair of gloves would spend a place in the search on nothing.
const WEAPON_ONLY = new Set([
  'adds # to # physical damage',
  'adds # to # fire damage',
  'adds # to # cold damage',
  'adds # to # lightning damage',
  'adds # to # chaos damage',
  '#% increased physical damage',
  '#% to critical hit chance',
]);

/** Whether a stat can be on this kind of item at all (only the certain cases are ruled out). */
function statFits(key, category) {
  if (!category) return true;
  if (WEAPON_ONLY.has(key) && !category.startsWith('weapon.')) return false;
  if (key === '#% increased movement speed' && category !== 'armour.boots') return false;
  return true;
}

/**
 * Turn weights into trade stat filters, most important first.
 *
 * A search has room for only a few stats, so they are ranked by what they
 * are likely to add to an item's value: the weight times a typical roll.
 * Stats already on the item worn in the slot go to the front, since those
 * are known to roll there.
 *
 * @param {Record<string, number>} weights canonical key -> weight
 * @param {import('./trade-stats').StatsIndex} index
 * @param {object} [opts]
 * @param {boolean} [opts.local] the item is armour or a weapon
 * @param {number} [opts.limit] most filters to return
 * @param {string} [opts.category] trade category being searched
 * @param {Record<string, number>} [opts.typical] key -> size of a typical roll
 * @param {Iterable<string>} [opts.worn] keys of the stats on the worn item
 * @returns {{filters: Array<{id: string, weight: number, userWeight: number, key: string, pseudo: boolean}>, unresolved: string[], dropped: number}}
 */
function resolveFilters(weights, index, opts = {}) {
  const limit = Number.isFinite(opts.limit) && opts.limit > 0 ? Math.floor(opts.limit) : WEIGHTED_FILTERS;
  const typical = opts.typical || {};
  const worn = new Set(opts.worn || []);
  const importance = (key, w) => Math.abs(w) * (typical[key] || 20) * (worn.has(key) ? 3 : 1);
  const filters = [];
  const unresolved = [];
  const seen = new Set();
  const entries = Object.entries(weights || {})
    .filter(([key, w]) => Number.isFinite(w) && w !== 0 && statFits(key, opts.category))
    .sort((x, y) => importance(y[0], y[1]) - importance(x[0], x[1]));

  for (const [key, weight] of entries) {
    const hit = index.resolve(key, opts);
    if (!hit) {
      // Totals such as Armour or Physical DPS have no stat id to search by;
      // Rook still scores them itself once listings come back.
      if (!key.startsWith('@')) unresolved.push(key);
      continue;
    }
    for (const id of hit.ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      filters.push({ id, weight: hit.inverted ? -weight : weight, userWeight: weight, key, pseudo: hit.pseudo });
    }
  }
  return { filters: filters.slice(0, limit), unresolved, dropped: Math.max(0, filters.length - limit) };
}

/** How many empty Prefix or Suffix Modifiers an item has, when that is known. */
function openAffixes(item, key) {
  const a = item && item.affixes;
  if (!a || !a.known) return 0;
  return key === '@openPrefix' ? a.openPrefixes || 0 : a.openSuffixes || 0;
}

/**
 * What the trade site's weighted sum would be for an item we hold.
 * Pseudo stats count every modifier on the item; explicit ids count only
 * explicit modifiers. Used to set the search's minimum.
 */
function tradeComparableScore(item, filters) {
  if (!item) return 0;
  const weightByKey = new Map();
  for (const f of filters) {
    if (!weightByKey.has(f.key)) weightByKey.set(f.key, { weight: f.userWeight, pseudo: f.pseudo });
  }
  let total = 0;
  for (const s of item.stats || []) {
    const f = weightByKey.get(s.key);
    if (!f) continue;
    if (!f.pseudo && s.kind !== 'explicit') continue;
    total += s.value * f.weight;
  }
  for (const key of ['@openPrefix', '@openSuffix']) {
    const f = weightByKey.get(key);
    if (f) total += openAffixes(item, key) * f.weight;
  }
  return total;
}

function priceFilter(price) {
  if (!price) return null;
  const out = {};
  if (Number.isFinite(price.min) && price.min > 0) out.min = price.min;
  if (Number.isFinite(price.max) && price.max > 0) out.max = price.max;
  if (!('min' in out) && !('max' in out)) return null;
  out.option = price.currency || 'exalted';
  return out;
}

/**
 * @param {object} p
 * @param {string} p.category trade category id, e.g. "armour.helmet"
 * @param {Array<{id: string, weight: number}>} p.filters
 * @param {'weighted'|'plain'} [p.mode]
 * @param {number} [p.minScore] weighted: the sum a listing must reach
 * @param {number} [p.minCount] plain: how many of the stats a listing must have
 * @param {{min?: number, max?: number, currency?: string}|null} [p.price]
 * @param {number|null} [p.maxLevel] highest level requirement allowed
 * @param {{str: number, dex: number, int: number}|null} [p.maxAttributes] most of each attribute an item may ask for
 * @param {string} [p.status] available | securable | online | any
 * @param {'price'|'score'} [p.sort]
 */
/** Not a fault in Rook: the weights leave this kind of item nothing to be searched by. The player is told so. */
function nothingToSearchBy() {
  const err = new Error('None of your weighted stats could be matched to trade stats, so there is nothing to search by.');
  err.userFacing = true;
  return err;
}

function buildSearchBody(p) {
  if (!p || !p.category) throw new Error('An item type is needed to search.');
  if (!Array.isArray(p.filters) || !p.filters.length) throw nothingToSearchBy();
  const mode = p.mode === 'plain' ? 'plain' : 'weighted';

  let group;
  if (mode === 'weighted') {
    group = {
      type: 'weight',
      filters: p.filters.map((f) => ({ id: f.id, value: { weight: f.weight }, disabled: false })),
      disabled: false,
    };
    if (Number.isFinite(p.minScore) && p.minScore > 0) group.value = { min: Math.round(p.minScore) };
  } else {
    const wanted = p.filters.filter((f) => f.weight > 0).slice(0, PLAIN_FILTERS);
    if (!wanted.length) throw nothingToSearchBy();
    const minCount = Math.max(1, Math.min(wanted.length, Number.isFinite(p.minCount) ? Math.floor(p.minCount) : 2));
    group = {
      type: 'count',
      // A floor on a stat (the search for a gap) travels with it, in the same one group.
      filters: wanted.map((f) => (Number.isFinite(f.min) && f.min > 0 ? { id: f.id, value: { min: f.min }, disabled: false } : { id: f.id, disabled: false })),
      disabled: false,
      value: { min: minCount },
    };
  }

  const filters = {
    type_filters: {
      // Uniques are let in when asked for; they are valued by their ordinary stats like anything else.
      filters: { category: { option: p.category }, ...(p.uniques ? {} : { rarity: { option: 'nonunique' } }) },
    },
  };
  const price = priceFilter(p.price);
  if (price) filters.trade_filters = { filters: { price } };
  const req = wearable(p);
  if (req) filters.req_filters = { filters: req };

  return {
    query: {
      status: { option: p.status || 'available' },
      stats: [group],
      filters,
    },
    sort: mode === 'weighted' && p.sort === 'score' ? { 'statgroup.0': 'desc' } : { price: 'asc' },
  };
}

/**
 * Only what the character can wear: a level requirement no higher than their
 * level and, when their attributes are known, no more Strength, Dexterity or
 * Intelligence than they have.
 */
function wearable(p) {
  const req = {};
  if (Number.isFinite(p.maxLevel) && p.maxLevel > 0) req.lvl = { max: p.maxLevel };
  for (const key of ['str', 'dex', 'int']) {
    const n = p.maxAttributes ? Number(p.maxAttributes[key]) : NaN;
    if (Number.isFinite(n) && n > 0) req[key] = { max: Math.floor(n) };
  }
  return Object.keys(req).length ? req : null;
}

/**
 * Uniques of one kind that the character can wear, cheapest first: what there
 * is to buy for a low level, whatever a stat search would make of them.
 */
function buildWearableUniquesBody(p) {
  if (!p || !p.category) throw new Error('An item type is needed to search.');
  const filters = { type_filters: { filters: { category: { option: p.category }, rarity: { option: 'unique' } } } };
  const price = priceFilter(p.price);
  if (price) filters.trade_filters = { filters: { price } };
  const req = wearable(p);
  if (req) filters.req_filters = { filters: req };
  return { query: { status: { option: p.status || 'available' }, stats: [{ type: 'and', filters: [], disabled: false }], filters }, sort: { price: 'asc' } };
}

/**
 * A search for one unique item by name, cheapest first: for a slot where the
 * build runs on that unique and nothing else will do.
 * @param {{name: string, baseType?: string, price?: object|null, status?: string}} p
 */
function buildUniqueBody(p) {
  if (!p || !p.name) throw new Error('A unique needs its name to be searched for.');
  const filters = {};
  const price = priceFilter(p.price);
  if (price) filters.trade_filters = { filters: { price } };
  const query = { status: { option: p.status || 'available' }, name: p.name, stats: [{ type: 'and', filters: [], disabled: false }], filters };
  if (p.baseType) query.type = p.baseType;
  return { query, sort: { price: 'asc' } };
}

/**
 * The searches to run for one slot.
 *
 * Signed in (weighted): the cheapest listings that beat what is worn, then
 * the strongest listings the budget allows. Together they trace the whole
 * curve from "cheap and a bit better" to "the best you can afford".
 *
 * Signed out (plain): three price bands, cheapest first in each, so the
 * listings Rook scores are spread across the budget rather than all bunched
 * at the bottom.
 *
 * @param {object} p
 * @param {'weighted'|'plain'} p.mode
 * @param {number} p.current the worn item's score in trade terms
 * @param {{amount: number, currency: string}|null} p.budget
 * @param {boolean} [p.quick] one search only (used when checking every slot)
 * @returns {Array<{label: string, take: number, minScore?: number, minCount?: number, price?: object, sort?: string}>}
 */
function planPasses(p) {
  const budget = p.budget && Number.isFinite(p.budget.amount) && p.budget.amount > 0 ? p.budget : null;
  const beat = p.current * 1.02 + 1;
  if (p.mode === 'weighted') {
    const passes = [{ label: 'the cheapest upgrades', take: p.quick ? 10 : 20, minScore: beat, sort: 'price' }];
    if (p.quick) return passes;
    if (budget) {
      passes.push({ label: 'the strongest within your budget', take: 20, minScore: beat, sort: 'score', price: { max: budget.amount, currency: budget.currency } });
    } else {
      passes.push({ label: 'much stronger pieces', take: 20, minScore: p.current * 1.3 + 10, sort: 'price' });
    }
    return passes;
  }

  // Signed out, a listing must carry a few of the build's stats to come back at all. For an empty
  // slot one is enough: anything worn there is a gain, and at a low level little is listed.
  if (p.empty) {
    return [{ label: 'the cheapest pieces to fill the slot', take: p.quick ? 10 : 20, minCount: 1, ...(budget ? { price: { max: budget.amount, currency: budget.currency } } : {}) }];
  }
  // Low-level gear carries one or two Modifiers, so asking for three of the build's stats on a
  // listing would turn nearly all of it away. The caller says how many a listing can be asked for.
  const need = (n) => (Number.isFinite(p.maxCount) && p.maxCount > 0 ? Math.min(n, p.maxCount) : n);
  // Needs before wants: one search first for the very thing the character is short of, cheapest first.
  // A listing must carry a real amount of it (a share of a typical roll, never more than is missing).
  // Not when every slot is being checked: that stays one small search for each.
  const gaps = (p.needs || []).filter((n) => n && n.key && n.short > 0);
  const first = [];
  if (gaps.length && !p.quick) {
    const floor = Number.isFinite(p.floor) ? p.floor : 0.4;
    const mins = {};
    for (const n of gaps) mins[n.key] = Math.max(1, Math.round(Math.min(n.short, ((p.typical && p.typical[n.key]) || 20) * floor)));
    first.push({ label: 'pieces with what you are short of', take: 10, minCount: 1, needKeys: gaps.map((n) => n.key), mins, ...(budget ? { price: { max: budget.amount, currency: budget.currency } } : {}) });
  }
  if (!budget) return [...first, { label: 'the cheapest listings with your stats', take: p.quick ? 10 : 20, minCount: need(3) }];
  const cur = budget.currency;
  const top = budget.amount;
  const round = (n) => Math.max(1, Math.round(n));
  if (p.quick || top <= 3) return [...first, { label: 'listings within your budget', take: p.quick ? 10 : 20, minCount: need(2), price: { max: top, currency: cur } }];
  const low = round(top * 0.12);
  const mid = round(top * 0.4);
  return [
    ...first,
    { label: 'the cheap end', take: 10, minCount: need(2), price: { max: low, currency: cur } },
    // Each band starts where the last one ended, so a price between two whole numbers (1.5 Divine Orbs) is in one of them.
    { label: 'the middle of your budget', take: 10, minCount: need(2), price: { min: low, max: Math.max(low + 1, mid), currency: cur } },
    { label: 'the top of your budget', take: 10, minCount: need(3), price: { min: Math.max(low + 1, mid), max: top, currency: cur } },
  ];
}

module.exports = {
  resolveFilters,
  statFits,
  tradeComparableScore,
  buildSearchBody,
  planPasses,
  WEIGHTED_FILTERS,
  MIN_WEIGHTED_FILTERS,
  PLAIN_FILTERS,
  MAX_STAT_FILTERS: WEIGHTED_FILTERS,
  buildUniqueBody,
  buildWearableUniquesBody,
};
