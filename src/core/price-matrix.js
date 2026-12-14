'use strict';

/**
 * Turns trade listings into something to choose from: every listing gets a
 * value (its score with the player's stat weights) and a cost, the ones where
 * nothing cheaper is better are marked, and the price matrix summarises the
 * best buy for each gear slot at each budget.
 *
 * Prices arrive in whatever currency the seller chose. They are converted to
 * one base currency (Exalted Orbs) using rates the player sets, because
 * exchange rates move daily and this app does not guess them. (It can offer a
 * dated snapshot to start from; the player decides whether to take it.) A
 * listing in a currency with no rate is kept and shown, but cannot be placed
 * on the graph.
 */

const { round } = require('./text');
const { compareItems } = require('./upgrade-score');
const { fitReasons } = require('./fit');

const BASE_CURRENCY = 'exalted';

// Trade-site currency ids -> the item's name in game: [one, many].
const CURRENCY_NAMES = {
  exalted: ['Exalted Orb', 'Exalted Orbs'],
  divine: ['Divine Orb', 'Divine Orbs'],
  chaos: ['Chaos Orb', 'Chaos Orbs'],
  regal: ['Regal Orb', 'Regal Orbs'],
  vaal: ['Vaal Orb', 'Vaal Orbs'],
  alch: ['Orb of Alchemy', 'Orbs of Alchemy'],
  annul: ['Orb of Annulment', 'Orbs of Annulment'],
  aug: ['Orb of Augmentation', 'Orbs of Augmentation'],
  transmute: ['Orb of Transmutation', 'Orbs of Transmutation'],
  chance: ['Orb of Chance', 'Orbs of Chance'],
  mirror: ['Mirror of Kalandra', 'Mirrors of Kalandra'],
  gcp: ["Gemcutter's Prism", "Gemcutter's Prisms"],
  'greater-exalted-orb': ['Greater Exalted Orb', 'Greater Exalted Orbs'],
  'perfect-exalted-orb': ['Perfect Exalted Orb', 'Perfect Exalted Orbs'],
  'greater-chaos-orb': ['Greater Chaos Orb', 'Greater Chaos Orbs'],
  'perfect-chaos-orb': ['Perfect Chaos Orb', 'Perfect Chaos Orbs'],
  'greater-regal-orb': ['Greater Regal Orb', 'Greater Regal Orbs'],
  'perfect-regal-orb': ['Perfect Regal Orb', 'Perfect Regal Orbs'],
};

/** "Exalted Orbs" for an amount of a trade-site currency id. */
function currencyName(currency, amount = 2) {
  const names = CURRENCY_NAMES[currency];
  if (names) return amount === 1 ? names[0] : names[1];
  // Unknown id: show it readably rather than hide the listing.
  return String(currency || 'unknown currency')
    .split(/[-_ ]+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** Price in the base currency, or null when the rate is not known. */
function priceInBase(price, rates) {
  if (!price || !Number.isFinite(price.amount)) return null;
  if (price.currency === BASE_CURRENCY) return price.amount;
  const rate = rates ? Number(rates[price.currency]) : NaN;
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return price.amount * rate;
}

function formatAmount(amount, currency) {
  const n = round(amount, 2);
  return `${n} ${currencyName(currency, n)}`;
}

function formatPrice(price) {
  if (!price) return 'No price';
  return formatAmount(price.amount, price.currency);
}

// How players shorten currency names when they price things by hand.
const CURRENCY_ALIASES = { ex: 'exalted', exa: 'exalted', exalt: 'exalted', exalts: 'exalted', div: 'divine', divines: 'divine', c: 'chaos', chaos: 'chaos' };

/**
 * The price in an item's note, as the game writes it when an item is priced
 * in a Merchant's Tab or a stash: "~b/o 12 exalted", "~price 1.5 divine".
 * @param {string|null} note
 * @returns {{amount: number, currency: string}|null}
 */
function parsePriceNote(note) {
  const m = /^~(?:b\/o|price)\s+(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?\s+([A-Za-z][A-Za-z'-]*)/.exec(String(note || '').trim());
  if (!m) return null;
  const amount = m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const word = m[3].toLowerCase();
  return { amount: round(amount, 2), currency: CURRENCY_ALIASES[word] || word };
}

/**
 * Score every listing against the worn item. Nothing is thrown away: listings
 * that are not upgrades stay in, so the graph can show them below the line.
 * With `build.fit` each deal is told what it brings beyond its score, and with
 * `build.uniquesAfterFit` no unique is ranked above an upgrade that brings something.
 * @returns {Array<object>} upgrades first (best value for money leading), then the rest by score
 */
function rankListings(listings, equipped, weights, rates, build) {
  const deals = [];
  const fit = build && build.fit ? build.fit : null;
  for (const listing of listings) {
    const cmp = compareItems(listing.item, equipped, weights, build);
    const cost = priceInBase(listing.price, rates);
    // A listing that would switch something off (an attribute, Spirit, a Resistance under what is wanted) is
    // not an upgrade, whatever its score: it is kept in the list, marked, after the ones that can be worn.
    // (Only a listing that scores higher is "gated": one that is plainly worse is just worse.)
    const gates = cmp.delta > 0 ? cmp.gates || [] : [];
    const upgrade = cmp.delta > 0 && !gates.length;
    deals.push({
      id: listing.id,
      listing,
      score: cmp.candidate.total,
      gain: cmp.delta,
      gainPct: cmp.deltaPct,
      cost: cost === null ? null : round(cost, 2),
      // gain per Exalted Orb; anything under one orb counts as one so that
      // near-free listings do not swamp the ranking
      value: cost === null || !upgrade ? null : round(cmp.delta / Math.max(cost, 1), 2),
      priceText: formatPrice(listing.price),
      warnings: cmp.warnings,
      gates,
      notes: cmp.notes,
      headline: cmp.headline,
      upgrade,
      frontier: false,
      unique: listing.item.rarity === 'Unique',
      // What it brings beyond its score: utility, tech, synergy (src/core/fit.js).
      fits: fit ? fitReasons(listing.item, equipped, { ...fit, gaps: gapsOf(cmp), quiver: build.quiver || null, bowBoost: build.bowBoost || 0 }) : [],
      after: false,
    });
  }
  deals.sort((a, b) => {
    if (a.upgrade !== b.upgrade) return a.upgrade ? -1 : 1;
    if (!a.upgrade) return b.score - a.score;
    if (a.value === null && b.value === null) return b.gain - a.gain;
    if (a.value === null) return 1;
    if (b.value === null) return -1;
    return b.value - a.value || b.gain - a.gain;
  });
  // A unique is scored on its ordinary stats alone, so its place by score says little. Where an upgrade on the
  // list brings utility, tech or synergy, every unique upgrade is put after the last such upgrade: checked and
  // shown, never ahead of a piece Rook can say fits the build. (The order among the rest is untouched.)
  if (build && build.uniquesAfterFit) {
    let last = -1;
    deals.forEach((d, i) => { if (d.upgrade && !d.unique && d.fits.length) last = i; });
    if (last >= 0) {
      const ahead = deals.slice(0, last + 1);
      const moved = ahead.filter((d) => d.unique && d.upgrade);
      if (moved.length) {
        for (const d of moved) {
          d.after = true;
          d.notes = [...(d.notes || []), 'A unique: listed after the upgrades Rook can give a reason for, because he counts only its ordinary stats and cannot weigh what makes it a unique.'];
        }
        deals.splice(0, last + 1, ...ahead.filter((d) => !moved.includes(d)), ...moved);
      }
    }
  }
  markFrontier(deals);
  return deals;
}

/** The gaps a comparison found the candidate closing, by the stat and its name. */
function gapsOf(cmp) {
  const needs = (cmp.mode && cmp.mode.needs) || {};
  return cmp.candidate.parts
    .filter((p) => String(p.key).startsWith('@need:') && p.points > 0 && needs[p.key.slice(6)] && needs[p.key.slice(6)].have < needs[p.key.slice(6)].target)
    .map((p) => ({ key: p.key.slice(6), label: needs[p.key.slice(6)].label, closes: p.value, short: needs[p.key.slice(6)].short }));
}

/** Upgrades only, best value first. */
function rankDeals(listings, equipped, weights, rates, build) {
  return rankListings(listings, equipped, weights, rates, build).filter((d) => d.upgrade);
}

/**
 * Mark the upgrades where nothing cheaper is stronger. Walking those from
 * cheap to dear is the whole decision: each step costs more and gives more.
 */
function markFrontier(deals) {
  // A unique listed after the upgrades that fit the build is not the line the others are measured against.
  const priced = deals.filter((d) => d.upgrade && d.cost !== null && !d.after).sort((a, b) => a.cost - b.cost || b.score - a.score);
  let best = -Infinity;
  for (const d of deals) d.frontier = false;
  for (const d of priced) {
    if (d.score > best) {
      d.frontier = true;
      best = d.score;
    }
  }
  return deals;
}

/** Tag the standout deals so the UI can label them. */
function highlightDeals(deals) {
  // A unique put after the upgrades that fit the build takes none of the labels.
  const priced = deals.filter((d) => d.upgrade && d.cost !== null && !d.after);
  const tags = {};
  if (priced.length) {
    const bestValue = priced.reduce((x, y) => (y.value > x.value ? y : x));
    tags[bestValue.id] = 'Best value';
    const biggest = priced.reduce((x, y) => (y.gain > x.gain ? y : x));
    if (!tags[biggest.id]) tags[biggest.id] = 'Biggest upgrade';
    const cheapest = priced.reduce((x, y) => (y.cost < x.cost ? y : x));
    if (!tags[cheapest.id]) tags[cheapest.id] = 'Cheapest upgrade';
  }
  return tags;
}

/**
 * Default budget columns, in the base currency.
 * @param {Record<string, number>} rates
 */
function defaultTiers(rates) {
  const tier = (id, amount, currency, max) => ({ id, amount, currency, label: formatAmount(amount, currency), max });
  const div = rates ? Number(rates.divine) : NaN;
  const known = Number.isFinite(div) && div > 0;
  // Steps a player thinks in: a few Exalted Orbs, tens, hundreds, then
  // Divine Orbs. A Divine Orb has been worth anything from 65 to over 700
  // Exalted Orbs within one league, so the Exalted steps stop short of
  // whatever a Divine Orb is worth today.
  const steps = [5, 50, 250].filter((amount) => !known || amount < div * 0.8);
  if (!steps.length) steps.push(1);
  const tiers = steps.map((amount, i) => tier(`e${i + 1}`, amount, 'exalted', amount));
  if (known) {
    tiers.push(tier('d1', 1, 'divine', div));
    tiers.push(tier('d5', 5, 'divine', div * 5));
  }
  return tiers.sort((a, b) => a.max - b.max);
}

/**
 * The price matrix: one row per gear slot, one column per budget.
 * Each cell holds the biggest upgrade that fits the budget.
 * @param {Record<string, object[]>} dealsBySlot slot key -> ranked deals
 * @param {Array<{id: string, label: string, max: number}>} tiers
 */
function buildMatrix(dealsBySlot, tiers) {
  const rows = [];
  for (const [slot, all] of Object.entries(dealsBySlot)) {
    // (nor is such a unique the best buy of a budget)
    const deals = all.filter((d) => d.upgrade !== false && !d.after);
    const cells = tiers.map((tier) => {
      let best = null;
      for (const d of deals) {
        if (d.cost === null || d.cost > tier.max) continue;
        if (!best || d.gain > best.gain) best = d;
      }
      if (!best) return { tier: tier.id, dealId: null };
      const price = (best.listing && best.listing.price) || null;
      return {
        tier: tier.id,
        dealId: best.id,
        gain: best.gain,
        gainPct: best.gainPct,
        cost: best.cost,
        priceText: best.priceText,
        amount: price ? price.amount : null,
        currency: price ? price.currency : null,
      };
    });
    rows.push({ slot, cells, unpriced: deals.filter((d) => d.cost === null).length });
  }

  // The single best purchase per budget across every slot.
  const bestPerTier = tiers.map((tier, i) => {
    let best = null;
    for (const row of rows) {
      const cell = row.cells[i];
      if (cell.dealId && (!best || cell.gain > best.gain)) best = { slot: row.slot, ...cell };
    }
    return best;
  });
  return { tiers, rows, bestPerTier };
}

/**
 * The best set of purchases for one budget: at most one listing for each
 * slot, the biggest total gain in value that the budget covers. (Buying the
 * best single upgrade is not always the answer: three cheap ones can beat it.)
 *
 * @param {Record<string, object[]>} dealsBySlot slot key -> ranked deals
 * @param {number} budget in the base currency
 * @returns {{budget: number, spent: number, gain: number, picks: Array<{slot: string, deal: object}>}|null}
 */
function planPurchases(dealsBySlot, budget) {
  const limit = Number(budget);
  if (!Number.isFinite(limit) || limit <= 0) return null;
  // Sets of purchases are kept one per small step of money spent, the best
  // for that money. A thousand steps is finer than prices on the trade site are.
  const step = limit / 1000;
  let states = [{ cost: 0, gain: 0, picks: [] }];
  for (const [slot, all] of Object.entries(dealsBySlot || {})) {
    const options = (all || []).filter((d) => d.upgrade !== false && d.cost !== null && d.cost <= limit && d.gain > 0);
    if (!options.length) continue;
    const next = new Map();
    // Whether a set costing this much and gaining this much beats the one held for its step of money.
    const better = (cost, gain) => {
      const held = next.get(Math.round(cost / step));
      return !held || gain > held.gain || (gain === held.gain && cost < held.cost);
    };
    for (const s of states) {
      if (better(s.cost, s.gain)) next.set(Math.round(s.cost / step), s);
      for (const d of options) {
        const cost = s.cost + d.cost;
        const gain = s.gain + d.gain;
        if (cost > limit + 1e-9 || !better(cost, gain)) continue;
        // One listing cannot fill two slots (the two Ring slots search the same market).
        if (s.picks.some((p) => p.deal.id === d.id)) continue;
        next.set(Math.round(cost / step), { cost, gain, picks: [...s.picks, { slot, deal: d }] });
      }
    }
    // Drop every set that costs more than another and gains no more.
    let best = -1;
    states = [...next.values()].sort((a, b) => a.cost - b.cost || b.gain - a.gain).filter((s) => {
      if (s.gain <= best) return false;
      best = s.gain;
      return true;
    });
  }
  const top = states[states.length - 1];
  // (No helpers from outside: the preview page runs this same function on its sample data.)
  const tidy = (n, places) => Math.round(n * 10 ** places) / 10 ** places;
  return {
    budget: tidy(limit, 2),
    spent: tidy(top.cost, 2),
    gain: tidy(top.gain, 1),
    picks: top.picks.slice().sort((a, b) => b.deal.gain - a.deal.gain),
  };
}

/**
 * What a shared total is worth: its weight for every point up to the maximum, and the extra for
 * every point up to the target the character is short of.
 */
function poolWorth(pool, total) {
  const cap = Number.isFinite(pool.cap) ? pool.cap : Infinity;
  const target = Number.isFinite(pool.target) ? pool.target : null;
  return (pool.weight || 0) * Math.min(total, cap) + (target === null ? 0 : (pool.extra || 0) * Math.min(total, target));
}

/**
 * The best set of purchases for one budget, the pieces counted together.
 *
 * planPurchases adds up gains that were each worked out alone. That is right for most of what an
 * item gives and wrong for anything measured against a shared total: two pieces that each bring 36%
 * Fire Resistance to a character 34% short close the gap once, not twice. Here every set is valued
 * as a whole: what adds up piece by piece, plus what the totals are worth once all of it is worn.
 *
 * It starts from planPurchases' answer and from nothing, and from each keeps making the one change
 * (add a piece, swap one, drop one) that helps most, until none does. Not every set is tried, so it
 * is the best found rather than the best there is; it is never worse than the piece-by-piece answer
 * counted the same way.
 *
 * @param {Record<string, object[]>} dealsBySlot slot key -> ranked deals
 * @param {number} budget in the base currency
 * @param {object} o
 * @param {Record<string, {label: string, unit: string, total: number, cap?: number, target?: number|null, weight: number, extra?: number}>} o.pools
 *   the stats counted against a shared total: where the total stands, its maximum, its target
 * @param {(slot: string, deal: object) => {flat: number, deltas: Record<string, number>}} o.split see splitGain()
 * @returns {null|{budget: number, spent: number, gain: number, picks: Array<{slot: string, deal: object}>, totals: Array<object>}}
 */
function planJoint(dealsBySlot, budget, o) {
  const limit = Number(budget);
  if (!Number.isFinite(limit) || limit <= 0) return null;
  const pools = (o && o.pools) || {};
  const keys = Object.keys(pools);
  const options = {};
  for (const [slot, all] of Object.entries(dealsBySlot || {})) {
    const list = (all || []).filter((d) => d.upgrade !== false && d.cost !== null && d.cost <= limit && d.gain > 0).map((deal) => ({ slot, deal, ...o.split(slot, deal) }));
    if (list.length) options[slot] = list;
  }
  const slots = Object.keys(options);
  const valueOf = (set) => {
    let value = 0;
    const moved = {};
    for (const pick of set.values()) {
      value += pick.flat;
      for (const [key, d] of Object.entries(pick.deltas)) moved[key] = (moved[key] || 0) + d;
    }
    for (const key of keys) if (moved[key]) value += poolWorth(pools[key], pools[key].total + moved[key]) - poolWorth(pools[key], pools[key].total);
    return value;
  };
  const costOf = (set) => { let c = 0; for (const pick of set.values()) c += pick.deal.cost; return c; };
  // One listing cannot fill two slots (the two Ring slots search the same market).
  const taken = (set, slot, id) => [...set.entries()].some(([s, pick]) => s !== slot && pick.deal.id === id);

  // More worth; or the same worth for less money.
  const beats = (v, c, thanV, thanC) => v > thanV + 1e-9 || (Math.abs(v - thanV) <= 1e-9 && c < thanC - 1e-9);

  const climb = (start) => {
    let set = new Map(start);
    let value = valueOf(set);
    let cost = costOf(set);
    for (let round = 0; round < 200; round++) {
      let best = null;
      const consider = (next) => {
        const c = costOf(next);
        if (c > limit + 1e-9) return;
        const v = valueOf(next);
        if (beats(v, c, value, cost) && (!best || beats(v, c, best.value, best.cost))) best = { set: next, value: v, cost: c };
      };
      for (const slot of slots) {
        if (set.has(slot)) {
          const without = new Map(set);
          without.delete(slot);
          consider(without);
        }
        for (const option of options[slot]) {
          const held = set.get(slot);
          if ((held && held.deal.id === option.deal.id) || taken(set, slot, option.deal.id)) continue;
          const next = new Map(set);
          next.set(slot, option);
          consider(next);
        }
      }
      if (!best) break;
      ({ set, value, cost } = best);
    }
    return { set, value, cost };
  };

  const seed = new Map();
  const alone = planPurchases(dealsBySlot, limit);
  for (const { slot, deal } of (alone && alone.picks) || []) {
    const option = (options[slot] || []).find((x) => x.deal.id === deal.id);
    if (option) seed.set(slot, option);
  }
  const tries = [climb(seed), climb(new Map())];
  const top = tries.reduce((x, y) => (beats(y.value, y.cost, x.value, x.cost) ? y : x));

  const tidy = (n, places) => Math.round(n * 10 ** places) / 10 ** places;
  const picks = [...top.set.values()].map(({ slot, deal }) => ({ slot, deal })).sort((a, b) => b.deal.gain - a.deal.gain);
  // Where each shared total stands before and after, as the game would show it (never past a maximum).
  const totals = [];
  for (const key of keys) {
    let moved = 0;
    for (const pick of top.set.values()) moved += pick.deltas[key] || 0;
    if (!moved) continue;
    const pool = pools[key];
    const shown = (n) => tidy(Number.isFinite(pool.cap) ? Math.min(n, pool.cap) : n, 1);
    totals.push({ key, label: pool.label, unit: pool.unit || '', from: shown(pool.total), to: shown(pool.total + moved), over: Number.isFinite(pool.cap) ? tidy(Math.max(0, pool.total + moved - pool.cap), 1) : 0, target: Number.isFinite(pool.target) ? pool.target : null });
  }
  return { budget: tidy(limit, 2), spent: tidy(top.cost, 2), gain: tidy(top.value, 1), picks, totals };
}

module.exports = {
  planJoint,
  poolWorth,
  priceInBase,
  formatPrice,
  formatAmount,
  currencyName,
  CURRENCY_NAMES,
  rankListings,
  rankDeals,
  markFrontier,
  highlightDeals,
  defaultTiers,
  buildMatrix,
  planPurchases,
  parsePriceNote,
  BASE_CURRENCY,
  CURRENCY_NAMES,
};
