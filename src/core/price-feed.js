'use strict';

/**
 * Rook's price file: what orbs and everything else that stacks (essences, runes, omens, uncut gems…) cost,
 * in Exalted Orbs, league by league.
 *
 * The figures are poe.ninja's (its documented economy endpoints, which it makes from the game's Currency
 * Exchange). poe.ninja asks that a desktop app does not call from players' PCs but goes through its own
 * middleman that caches, names itself and keeps the volume down. Rook's middleman is a job on his GitHub page
 * (scripts/make-prices.js, hourly): it publishes one file, and a player's copy reads that file once when he
 * starts. Prices are never mixed between leagues: a league gets its own list, and Rook uses only the list of
 * the league the player has chosen.
 *
 * (0.42.0 made this file from Grinding Gear Games' raw Currency Exchange feed by dividing what was traded
 * against Exalted Orbs. A test on 9 Dec 2026 showed that goes badly wrong where few trade a pair directly:
 * a Regal Orb came out 17 times too cheap. poe.ninja's figures use the busiest pair for each item.)
 */

const UNIT = 'Exalted Orb';
const FORMAT = 2;
const MAX_PRICE = 100000000;
const PRICES_URL = 'https://raw.githubusercontent.com/AnarKits/Rook/prices/prices.json';
const MAX_FILE = 1500000;
// The categories of poe.ninja's exchange overview for Path of Exile 2, as its API page lists them.
const TYPES = ['Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores', 'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium'];
// Less than this many of the item's own worth traded: the price is one or two sales, and is marked as rough.
const THIN_UNDER = 5;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
// Three figures are all a price like this can honestly carry.
const round3 = (n) => Number(n.toPrecision(3));
const own = (o, k) => (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

/**
 * One answer of poe.ninja's exchange overview, as prices in Exalted Orbs by item name.
 * `lines[].primaryValue` is in the reference currency `core.primary` (a Divine Orb in practice);
 * `core.rates.exalted` is how many Exalted Orbs one of that is.
 *
 * @returns {{prices: Record<string, number>, thin: string[]}} empty when the answer is not understood
 */
function readOverview(overview) {
  const out = { prices: {}, thin: [] };
  const core = overview && typeof overview === 'object' ? overview.core : null;
  const lines = overview && Array.isArray(overview.lines) ? overview.lines : null;
  const items = overview && Array.isArray(overview.items) ? overview.items : null;
  if (!core || typeof core !== 'object' || !lines || !items || typeof core.primary !== 'string') return out;
  const perPrimary = core.primary === 'exalted' ? 1 : num(own(core.rates, 'exalted'));
  if (!perPrimary) return out;
  const names = new Map();
  for (const item of items) if (item && typeof item.id === 'string' && typeof item.name === 'string' && item.name.length > 0 && item.name.length <= 80) names.set(item.id, item.name);
  for (const line of lines) {
    const name = line && typeof line.id === 'string' ? names.get(line.id) : null;
    const value = line ? num(line.primaryValue) : null;
    if (!name || !value) continue;
    const price = name === UNIT ? 1 : round3(value * perPrimary);
    if (!(price > 0) || price > MAX_PRICE) continue;
    out.prices[name] = price;
    const volume = num(line.volumePrimaryValue);
    if (name !== UNIT && (!volume || volume * perPrimary < THIN_UNDER * price)) out.thin.push(name);
  }
  return out;
}

/**
 * The file Rook's page publishes.
 * @param {{id: string, name: string, overviews: object[]}[]} leagues each league with the answers read for it
 * @param {number} madeAt milliseconds
 */
function makeFile(leagues, madeAt) {
  const out = {};
  for (const league of Array.isArray(leagues) ? leagues : []) {
    if (!league || typeof league.id !== 'string' || !league.id) continue;
    const prices = {};
    const thin = new Set();
    for (const overview of Array.isArray(league.overviews) ? league.overviews : []) {
      const read = readOverview(overview);
      // An item listed in two categories keeps the first reading.
      for (const [name, price] of Object.entries(read.prices)) if (!(name in prices)) { prices[name] = price; if (read.thin.includes(name)) thin.add(name); }
    }
    if (Object.keys(prices).length) out[league.id] = { name: typeof league.name === 'string' ? league.name : league.id, prices, thin: [...thin].sort() };
  }
  return {
    format: FORMAT,
    about: 'Prices for Rook (github.com/AnarKits/Rook), in Exalted Orbs, league by league. The figures are poe.ninja\'s (poe.ninja/poe2/economy), read through its documented economy API by one job on Rook\'s page and republished here so that players\' copies of Rook never call poe.ninja themselves. "thin" lists items so little traded that the price is rough. This product isn\'t affiliated with or endorsed by Grinding Gear Games in any way.',
    source: 'poe.ninja',
    made: new Date(madeAt).toISOString(),
    unit: UNIT,
    leagues: out,
  };
}

/** A published file's list for one league, or null: `{made, at, prices, thin:Set}`. Nothing of another league is ever used. */
function leagueOf(published, league) {
  if (!published || typeof published !== 'object' || published.format !== FORMAT || published.unit !== UNIT) return null;
  const at = Date.parse(published.made);
  if (!Number.isFinite(at) || typeof league !== 'string' || !league) return null;
  const mine = own(published.leagues, league);
  const prices = mine && mine.prices && typeof mine.prices === 'object' && !Array.isArray(mine.prices) ? mine.prices : null;
  if (!prices) return null;
  return { at, made: new Date(at).toISOString().slice(0, 10), prices, thin: new Set(Array.isArray(mine.thin) ? mine.thin.filter((n) => typeof n === 'string') : []) };
}

/**
 * A published file, read for one league and laid over the prices shipped with the app: the same shape as
 * data/orb-prices.json, so the Crafting coach needs to know nothing new. Only orbs the shipped file already
 * prices are taken, and anything not sound is left as shipped.
 * @returns {object|null} null when the file is not sound or has nothing for this league
 */
function overlay(published, league, shipped) {
  const mine = leagueOf(published, league);
  const base = shipped && shipped.prices && typeof shipped.prices === 'object' ? shipped.prices : null;
  if (!mine || !base) return null;
  const prices = { ...base };
  let taken = 0;
  for (const name of Object.keys(base)) {
    const v = num(own(mine.prices, name));
    if (name === UNIT || !v || v > MAX_PRICE) continue;
    prices[name] = v;
    taken += 1;
  }
  if (!taken) return null;
  return { ...shipped, asOf: mine.made, league, unit: UNIT, prices, source: 'published', fetched: taken };
}

/**
 * What one of a named stackable item is worth in the player's league.
 * An uncut gem is listed with its level ("Uncut Skill Gem (Level 12)"), so a level may be given.
 * @returns {{name: string, each: number, thin: boolean, made: string}|null}
 */
function worthOf(published, league, name, level) {
  const mine = leagueOf(published, league);
  if (!mine || typeof name !== 'string' || !name) return null;
  const tries = [name];
  if (Number.isFinite(level)) tries.unshift(`${name} (Level ${level})`);
  for (const n of tries) {
    const each = num(own(mine.prices, n));
    if (each && each <= MAX_PRICE) return { name: n, each, thin: mine.thin.has(n), made: mine.made };
  }
  return null;
}

module.exports = { UNIT, FORMAT, PRICES_URL, MAX_FILE, TYPES, THIN_UNDER, readOverview, makeFile, leagueOf, overlay, worthOf };
