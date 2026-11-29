'use strict';

/**
 * The survival calculator: how much bigger a hit the character takes after a change.
 *
 * Only what is a sum is given a size. A Resistance is: the share of a hit that gets through is
 * (100 - Resistance)%, so going from 41% to 54% means 59% becomes 46% of each hit, and the hit that can be
 * survived grows by 59/46. Everything else that lowers damage multiplies both sides and cancels, so the ratio
 * holds whatever else the character has. Life is hedged ("at least"): what an item adds is multiplied by
 * increases elsewhere that Rook cannot see. Armour, Evasion and Energy Shield are not sized at all: their
 * formulas are known only from Path of Building's code, and a wrong size is worse than none.
 */

const CAP = 75;

/**
 * The change in the size of hit that can be survived when a Resistance goes from `before` to `after`
 * (both as totals, anything past the maximum included): 0.28 is "28% bigger", -0.3 "30% smaller".
 * @returns {number|null} null when either figure is not known
 */
function hitChange(before, after, cap = CAP) {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return null;
  const b = Math.min(before, cap);
  const a = Math.min(after, cap);
  if (a === b) return 0;
  return (100 - b) / (100 - a) - 1;
}

/** What one more point of a Resistance is worth at this figure, as a share of the hit survived: more, the nearer the maximum. */
function pointWorth(resistance, cap = CAP) {
  if (!Number.isFinite(resistance) || resistance >= cap) return 0;
  return 1 / (100 - resistance);
}

const KINDS = [['Fire', 'FireResist'], ['Cold', 'ColdResist'], ['Lightning', 'LightningResist'], ['Chaos', 'ChaosResist']];

/**
 * What a swap does to survival, in sentences that are sums.
 * @param {object} o
 * @param {object} o.stats the character's totals (FireResist, FireResistOverCap, …, Life), Resistances as the game shows them
 * @param {Record<string, number>} o.diffs what the swap changes, by the same names (FireResist: +13, Life: +80)
 * @param {string[]} [o.maxChanged] Resistances whose maximum the swap also changes: Rook does not do that sum
 * @returns {Array<{kind: string, text: string, tone: 'gain'|'loss', change: number}>}
 */
function survivalLines(o) {
  const stats = (o && o.stats) || {};
  const diffs = (o && o.diffs) || {};
  const skip = new Set((o && o.maxChanged) || []);
  const out = [];
  for (const [label, stat] of KINDS) {
    const shown = Number(stats[stat]);
    const diff = Number(diffs[stat]);
    if (!Number.isFinite(shown) || !Number.isFinite(diff) || diff === 0 || skip.has(stat)) continue;
    const before = shown + (Number(stats[`${stat}OverCap`]) || 0);
    const change = hitChange(before, before + diff);
    const pct = Math.round(Math.abs(change) * 100);
    if (!change || pct < 1) continue;
    out.push(change > 0
      ? { kind: label, tone: 'gain', change, text: `You would survive a ${label} hit about ${pct}% bigger.` }
      : { kind: label, tone: 'loss', change, text: `A ${label} hit about ${pct}% smaller would now kill you.` });
  }
  const life = Number(stats.Life);
  const add = Number(diffs.Life);
  if (Number.isFinite(life) && life > 1 && Number.isFinite(add) && add !== 0) {
    const pct = Math.round((Math.abs(add) / life) * 100);
    // (A per cent or two of Life is not worth a line.)
    if (pct >= 3) {
      out.push(add > 0
        ? { kind: 'Life', tone: 'gain', change: add / life, text: `That is at least ${pct}% more Life than you have.` }
        : { kind: 'Life', tone: 'loss', change: add / life, text: `That is at least ${pct}% less Life than you have.` });
    }
  }
  return out;
}

module.exports = { hitChange, pointWorth, survivalLines, CAP };
