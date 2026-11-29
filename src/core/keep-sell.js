'use strict';

/**
 * What to do with an item you copied: wear it, keep it for later, price it before you get rid of it, or get
 * rid of it (and how, for nothing). Rook fetches no prices, so "might sell" is a rule of thumb from the item's
 * own Modifiers (how many are top rolls), and is said as one. Thresholds are in data/keep-sell.json.
 *
 * The vendor facts are Path of Exile 2's as they stood in early access (guides read 28 November 2026):
 * disenchanting a Magic item gives Transmutation Shards and a Rare one Regal Shards, ten of which make the
 * orb; the Salvage Bench takes an item's quality and sockets. Recheck at 1.0.
 */

const DEFAULTS = { topTiers: 2, minTiers: 3, sellAt: 2 };

function settings(config) {
  const c = config && typeof config === 'object' ? config : {};
  const pick = (name, lo, hi) => (Number.isInteger(c[name]) && c[name] >= lo && c[name] <= hi ? c[name] : DEFAULTS[name]);
  return { topTiers: pick('topTiers', 1, 5), minTiers: pick('minTiers', 1, 20), sellAt: pick('sellAt', 1, 6) };
}

/**
 * How many of the item's Modifiers are top rolls, and whether Rook could read them all.
 * Only a tier the game itself stated counts (`stated`): one worked out from the numbers on a plain copy can be
 * wrong (two Modifiers summed into one line read as a single high roll), and a wrong "top roll" is a false one.
 * @returns {{tops: number, all: boolean, none: boolean}|null} null when no tiers were read at all
 */
function topRolls(mods, s) {
  if (!Array.isArray(mods)) return null;
  if (!mods.length) return { tops: 0, all: true, none: true };
  const read = mods.filter((m) => m && m.stated && Number.isFinite(m.tier) && Number.isFinite(m.tiers));
  if (!read.length) return null;
  return { tops: read.filter((m) => m.tiers >= s.minTiers && m.tier <= s.topTiers).length, all: read.length === mods.length, none: false };
}

/** The use that costs nothing for an item nobody wants, by what the item is. */
function riddance(item) {
  const worked = (Number(item.quality) || 0) > 0 || (Number(item.sockets) || 0) > 0;
  if (worked) return 'It has quality or a socket: the Salvage Bench turns that into crafting materials. Otherwise sell it to a vendor for gold.';
  if (item.rarity === 'Rare') return 'Disenchant it at a vendor for Regal Shards (ten make a Regal Orb), or sell it for gold.';
  if (item.rarity === 'Magic') return 'Disenchant it at a vendor for Transmutation Shards (ten make an Orb of Transmutation), or sell it for gold.';
  return 'Sell it to a vendor for gold, or leave it on the ground.';
}

/**
 * @param {object} o
 * @param {object} o.item the copied item
 * @param {object|null} o.comparison how it stands against what is worn; null when there is nothing to compare with
 * @param {boolean} [o.unseen] no comparison because Rook has not seen what is worn in that slot (typed numbers)
 * @param {Array<{tier: number|null, tiers: number|null, stated?: boolean}>|null} [o.mods] its Modifiers with their tiers
 *   (stated: the game's own text gave the tier); null when unread
 * @param {string} [o.slotLabel]
 * @param {number|null} [o.level] the character's level
 * @param {object} [o.config] contents of data/keep-sell.json
 * @returns {null|{kind: 'wear'|'later'|'gated'|'price'|'leave'|'unknown', title: string, why: string, what: string}}
 */
function whatToDo(o) {
  const item = o && o.item;
  if (!item || (item.flags && item.flags.unidentified)) return null;
  if (!o.comparison && !o.unseen) return null;
  const s = settings(o.config);
  const slot = o.slotLabel || 'gear';
  const verdict = o.comparison ? o.comparison.verdict : null;
  const needs = Number(item.requirements && item.requirements.level);
  const level = Number(o.level);

  // Better by the numbers, but it would switch something off: said first, with what.
  if (verdict === 'gated') {
    const gate = (o.comparison.gates || [])[0];
    return { kind: 'gated', title: 'Do not wear it yet', why: `It scores higher than your ${slot}, but: ${gate ? gate.text : 'you could not use it as things stand.'}`, what: 'Fix that first (the same thing from another piece), then it is an upgrade. Keep it in your stash until then.' };
  }

  if (verdict === 'upgrade') {
    if (Number.isFinite(needs) && Number.isFinite(level) && needs > level) {
      return { kind: 'later', title: `Keep it for level ${needs}`, why: `It beats your ${slot}, but you are level ${level}.`, what: 'Put it in your stash until then.' };
    }
    return { kind: 'wear', title: 'Wear it', why: `It beats your ${slot} for your build.`, what: 'Put it on, then show Rook: copy it and choose “I’m wearing this”.' };
  }

  const rolls = topRolls(o.mods, s);
  const tops = rolls ? rolls.tops : null;
  const notWorn = o.unseen ? `Rook has not seen your ${slot}, so he cannot say whether this is better.` : verdict === 'sidegrade' ? `About the same as your ${slot}.` : `Not better than your ${slot}.`;
  if (item.rarity === 'Unique') {
    return { kind: 'price', title: 'Price it before you get rid of it', why: `${notWorn} A Unique’s worth is in Modifiers of its own, which Rook does not count.`, what: 'Look it up on the trade site by its name.' };
  }
  if (tops !== null && tops >= s.sellAt) {
    return {
      kind: 'price',
      title: 'Might sell: price it first',
      why: `${notWorn} But ${tops} of its Modifiers are top rolls (Tier ${s.topTiers === 1 ? '1' : `1 to ${s.topTiers}`}), and another build may want it. This is a rule of thumb: Rook does not know prices.`,
      what: 'Look for items like it on the trade site before you sell it to a vendor.',
    };
  }
  if (o.unseen) return { kind: 'unknown', title: 'Show Rook what you wear first', why: notWorn, what: 'If this is what you wear, choose “I’m wearing this”. If not, copy what you wear there.' };
  // "No top rolls" is said only when every Modifier's tier was read; an item with no Modifiers needs no such line.
  const blind = !rolls ? ' Rook did not get its Modifier tiers, so he cannot say whether another build would want it.'
    : rolls.none ? ''
    : rolls.all ? ' No top rolls on it either.'
    : ' Rook could not place all its Modifiers, so he cannot say whether another build would want it.';
  return { kind: 'leave', title: 'Not for you', why: `${notWorn}${blind}`, what: riddance(item) };
}

module.exports = { whatToDo, topRolls };
