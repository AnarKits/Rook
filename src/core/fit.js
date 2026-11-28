'use strict';

/**
 * What an upgrade brings beyond its score.
 *
 * A score adds up weight times value, which says how much better a piece is and nothing about
 * why. Three reasons matter to a player past the number, and each is named here from what the piece
 * adds over the one it would replace:
 *
 *   utility   it makes the character easier to play whatever the build (movement speed, Spirit...)
 *   tech      it changes what a skill does, not how hard it hits (skill levels, another projectile...)
 *   synergy   it works with this character in particular: it closes a gap the character has, it
 *             carries two or more of the build's own damage stats together, or it pairs with the
 *             bow or quiver worn beside it
 *
 * Which stats count as utility and tech is a list in data/fit.json. Nothing here knows what a
 * unique's own Modifiers do: that is why a unique is shown, and scored on its ordinary stats, but
 * not ranked above an upgrade that has one of these reasons (see rankListings in price-matrix.js).
 */

const { shortLabelForKey } = require('./text');

const QUIVER_BOOST_KEY = '#% increased bonuses gained from equipped quiver';
// The share of a gap a piece must bring for that to be a reason of its own.
const GAP_SHARE = 0.5;
// A weapon's own damage lines (the same list the score leaves out when it counts Damage per Second).
const LOCAL_WEAPON_KEYS = new Set(['adds # to # physical damage', '#% increased physical damage', 'adds # to # fire damage', 'adds # to # cold damage', 'adds # to # lightning damage', 'adds # to # chaos damage', '#% increased attack speed']);

function sum(item, key) {
  let total = 0;
  for (const s of (item && item.stats) || []) if (s.key === key) total += s.value;
  return total;
}

/** The lists in data/fit.json, ready to match with; an entry that cannot be read is left out. */
function prepare(data) {
  if (!data || typeof data !== 'object') return { utility: [], tech: [], combo: 2 };
  if (data._ready) return data._ready;
  const list = (rows) => (Array.isArray(rows) ? rows : []).map((row) => {
    try {
      return row && typeof row.match === 'string' && typeof row.label === 'string' ? { re: new RegExp(row.match), label: row.label } : null;
    } catch (_) {
      return null;
    }
  }).filter(Boolean);
  const ready = { utility: list(data.utility), tech: list(data.tech), combo: Number.isInteger(data.combo) && data.combo >= 2 ? data.combo : 2 };
  Object.defineProperty(data, '_ready', { value: ready, enumerable: false });
  return ready;
}

const listOf = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');

/**
 * @param {object} candidate the piece on offer
 * @param {object|null} equipped the piece it would replace
 * @param {object} o
 * @param {object} o.data contents of data/fit.json
 * @param {string[]} [o.signature] the build's own damage stats (the keys its style weights)
 * @param {Record<string, number>} [o.weights] the player's stat weights: utility and tech are named only for a stat with weight
 * @param {Array<{key: string, label: string, closes: number, short: number}>} [o.gaps] what the character is short of, how much of
 *   it this piece brings and how much is missing as the slot sees it
 * @param {object|null} [o.quiver] the quiver worn; o.bowBoost: how much the worn bow strengthens a quiver
 * @returns {Array<{kind: 'utility'|'tech'|'synergy', text: string}>}
 */
function fitReasons(candidate, equipped, o = {}) {
  if (!candidate) return [];
  const lists = prepare(o.data);
  const more = new Map(); // the stats the candidate has more of than the worn piece
  for (const s of candidate.stats || []) {
    if (more.has(s.key)) continue;
    const d = sum(candidate, s.key) - sum(equipped, s.key);
    if (d > 0) more.set(s.key, d);
  }
  const out = [];
  // Only a stat the build gives weight to: skill levels for skills it does not use change nothing it does.
  const weights = o.weights || {};
  const named = (rows) => {
    const labels = [];
    for (const key of more.keys()) {
      if (!(weights[key] > 0)) continue;
      const hit = rows.find((row) => row.re.test(key));
      if (hit && !labels.includes(hit.label)) labels.push(hit.label);
    }
    return labels;
  };

  // A gap counts as closed when the piece brings a good part of what is missing, not a sliver of it.
  const closing = (o.gaps || []).filter((g) => more.has(g.key) && Number.isFinite(g.closes) && Number.isFinite(g.short) && g.short > 0 && g.closes >= g.short * GAP_SHARE);
  for (const g of closing) more.delete(g.key); // named once, as the gap it closes

  const utility = named(lists.utility);
  if (utility.length) out.push({ kind: 'utility', text: `Utility: more ${listOf(utility)}.` });
  const tech = named(lists.tech);
  if (tech.length) out.push({ kind: 'tech', text: `Tech: ${listOf(tech)}, which changes what your skills do, not only how hard they hit.` });

  const synergy = [];
  if (closing.length) synergy.push(`it adds the ${listOf(closing.map((g) => g.label))} you are short of`);
  // A combination is two or more of the build's damage stats that the worn piece has none of: the same stats
  // rolled higher are a better roll, which the score already says. A weapon's own damage lines are its Damage
  // per Second, counted there. An empty slot has nothing to compare with. A stat named as tech is not counted twice.
  const weapon = candidate.local === 'weapon';
  const own = equipped ? (o.signature || []).filter((key) => more.has(key) && sum(equipped, key) === 0 && !(weapon && LOCAL_WEAPON_KEYS.has(key)) && !lists.tech.some((row) => row.re.test(key))) : [];
  const ownLabels = [...new Set(own.map((k) => shortLabelForKey(k)))];
  if (own.length >= lists.combo) synergy.push(`${own.length} of your build’s damage stats that your worn piece lacks sit on it together (${listOf(ownLabels.slice(0, 3))}${ownLabels.length > 3 ? ' and more' : ''})`);
  if (candidate.itemClass === 'Quivers' && o.bowBoost > 0) synergy.push(`your bow makes everything on a quiver ${Math.round(o.bowBoost)}% stronger`);
  if (sum(candidate, QUIVER_BOOST_KEY) > sum(equipped, QUIVER_BOOST_KEY) && o.quiver) synergy.push('it makes the quiver you wear stronger');
  if (synergy.length) out.push({ kind: 'synergy', text: `Synergy: ${listOf(synergy)}.` });
  return out;
}

module.exports = { fitReasons, FIT_KINDS: ['utility', 'tech', 'synergy'] };
