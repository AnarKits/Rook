'use strict';

/**
 * Orb prices from the game's own Currency Exchange.
 *
 * Grinding Gear Games publish what was traded on the Currency Exchange as hourly digests (the "Currency
 * Exchange" public API in pathofexile.com/developer/docs/reference; never the hour still running). Rook's
 * page on GitHub reads a few of those hours every so often and publishes one small file of prices
 * (scripts/make-prices.js); a player's copy of Rook reads that file once when he starts. A player's copy
 * never calls the game's feed itself: an hour of it is some 700 KB, and one reader is kinder than thousands.
 *
 * A price here is a sum, not a guess: the Exalted Orbs that changed hands for an orb, divided by how many
 * of that orb changed hands, over the hours read. Too few traded and the orb is left out.
 */

const UNIT = 'Exalted Orb';
const EXALTED = 'Metadata/Items/Currency/CurrencyAddModToRare';
// The game's ids for the orbs Rook prices. Checked against a live hour on 9 Dec 2026 (a Divine Orb came out
// near 900 Exalted Orbs in Standard, an Orb of Transmutation at a small part of one).
const ORBS = {
  'Metadata/Items/Currency/CurrencyModValues': 'Divine Orb',
  'Metadata/Items/Currency/CurrencyRerollRare': 'Chaos Orb',
  'Metadata/Items/Currency/CurrencyUpgradeMagicToRare': 'Regal Orb',
  'Metadata/Items/Currency/CurrencyUpgradeToMagic': 'Orb of Transmutation',
  'Metadata/Items/Currency/CurrencyAddModToMagic': 'Orb of Augmentation',
  'Metadata/Items/Currency/CurrencyUpgradeToRare': 'Orb of Alchemy',
  'Metadata/Items/Currency/CurrencyCorrupt': 'Vaal Orb',
  'Metadata/Items/Currency/CurrencyRemoveMod': 'Orb of Annulment',
};
const NAMES = new Set(Object.values(ORBS));
const MIN_TRADED = 20; // of the orb itself, over the hours read: fewer says too little
const MAX_PRICE = 1000000;
const FORMAT = 1;
const PRICES_URL = 'https://raw.githubusercontent.com/AnarKits/Rook/prices/prices.json';
const MAX_FILE = 200000;

const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
// Three figures are all a price like this can honestly carry.
const round3 = (n) => Number(n.toPrecision(3));
// A private league ("Name (PL12345)") is a few friends' market, not the league's.
const isPrivate = (league) => /\(PL\d+\)\s*$/.test(league);

/**
 * @param {object[]} hours answers of the feed, each `{ markets: [...] }`
 * @returns {Record<string, Record<string, {price: number, traded: number}>>} by league, then by orb name
 */
function digest(hours) {
  const sums = {};
  for (const hour of Array.isArray(hours) ? hours : []) {
    for (const m of hour && Array.isArray(hour.markets) ? hour.markets : []) {
      if (!m || typeof m.league !== 'string' || !m.league || isPrivate(m.league) || !Array.isArray(m.market_pair) || m.market_pair.length !== 2) continue;
      if (!m.market_pair.includes(EXALTED)) continue;
      const other = m.market_pair.find((id) => id !== EXALTED);
      const name = ORBS[other];
      const traded = m.volume_traded && typeof m.volume_traded === 'object' ? m.volume_traded : {};
      if (!name) continue;
      const league = sums[m.league] || (sums[m.league] = {});
      const sum = league[name] || (league[name] = { exalted: 0, orb: 0 });
      sum.exalted += count(traded[EXALTED]);
      sum.orb += count(traded[other]);
    }
  }
  const out = {};
  for (const [league, orbs] of Object.entries(sums)) {
    const prices = {};
    for (const [name, sum] of Object.entries(orbs)) {
      if (sum.orb < MIN_TRADED || sum.exalted <= 0) continue;
      const price = round3(sum.exalted / sum.orb);
      if (price > 0 && price <= MAX_PRICE) prices[name] = { price, traded: sum.orb };
    }
    if (Object.keys(prices).length) out[league] = prices;
  }
  return out;
}

/** The file Rook's page publishes. `madeAt` is the time it was made, in milliseconds. */
function makeFile(hours, madeAt) {
  const leagues = {};
  for (const [league, orbs] of Object.entries(digest(hours))) {
    leagues[league] = { prices: Object.fromEntries(Object.entries(orbs).map(([name, o]) => [name, o.price])), traded: Object.fromEntries(Object.entries(orbs).map(([name, o]) => [name, o.traded])) };
  }
  return {
    format: FORMAT,
    about: 'Orb prices for Rook (github.com/AnarKits/Rook), in Exalted Orbs: what changed hands on Path of Exile 2\'s Currency Exchange over the hours read, from Grinding Gear Games\' public Currency Exchange API. This product isn\'t affiliated with or endorsed by Grinding Gear Games in any way.',
    made: new Date(madeAt).toISOString(),
    hours: Array.isArray(hours) ? hours.length : 0,
    unit: UNIT,
    leagues,
  };
}

/**
 * A published file, read for one league and laid over the prices shipped with the app: the same shape as
 * data/orb-prices.json, so the Crafting coach needs to know nothing new. Only orbs the shipped file already
 * prices are taken (the coach prices nothing else), and anything not sound is left as shipped.
 *
 * @returns {object|null} null when the file is not sound or has nothing for this league
 */
function overlay(published, league, shipped) {
  if (!published || typeof published !== 'object' || published.format !== FORMAT || published.unit !== UNIT) return null;
  const at = Date.parse(published.made);
  if (!Number.isFinite(at)) return null;
  const mine = published.leagues && typeof published.leagues === 'object' && typeof league === 'string' && Object.prototype.hasOwnProperty.call(published.leagues, league) ? published.leagues[league] : null;
  const theirs = mine && mine.prices && typeof mine.prices === 'object' ? mine.prices : null;
  const base = shipped && shipped.prices && typeof shipped.prices === 'object' ? shipped.prices : null;
  if (!theirs || !base) return null;
  const prices = { ...base };
  let taken = 0;
  for (const name of Object.keys(base)) {
    const v = theirs[name];
    if (name === UNIT || !NAMES.has(name) || typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > MAX_PRICE) continue;
    prices[name] = v;
    taken += 1;
  }
  if (!taken) return null;
  return { ...shipped, asOf: new Date(at).toISOString().slice(0, 10), league, unit: UNIT, prices, source: 'exchange', fetched: taken };
}

module.exports = { UNIT, EXALTED, ORBS, MIN_TRADED, FORMAT, PRICES_URL, MAX_FILE, digest, makeFile, overlay };
