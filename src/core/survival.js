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
 *
 * A hit is survived by a pool (Life, Energy Shield) behind a Resistance. The Resistance part is a sum; the
 * pool part is not (Rook cannot see what multiplies it). So a Resistance sentence is given only when the same
 * swap does not move the pool the other way: with the pool untouched it is "about"; with the pool moving the
 * same way it is "at least"; with the pool moving against it, or in a way Rook cannot tell, nothing is said.
 *
 * @param {object} o
 * @param {object} o.stats the character's totals (FireResist, FireResistOverCap, …, Life, EnergyShield), Resistances as the game shows them
 * @param {Record<string, number>} o.diffs what the swap changes, by the same names (FireResist: +13, Life: +80,
 *   EnergyShield: -40, Strength: -10). Energy Shield and Strength are read only for their direction.
 * @param {string[]} [o.maxChanged] Resistances whose maximum the swap also changes: Rook does not do that sum
 * @param {boolean} [o.unsure] the swap changes Resistances in a way the figures here do not hold (a line Rook does not break down)
 * @returns {Array<{kind: string, text: string, tone: 'gain'|'loss', change: number}>}
 */
function survivalLines(o) {
  const stats = (o && o.stats) || {};
  const diffs = (o && o.diffs) || {};
  if (o && o.unsure) return [];
  const skip = new Set((o && o.maxChanged) || []);
  const sign = (v) => (Number.isFinite(Number(v)) ? Math.sign(Number(v)) : 0);
  // Which way the pool moves: Life, Energy Shield, and Strength (which gives Life). Any two against each other: not known.
  const moves = [sign(diffs.Life), sign(diffs.EnergyShield), sign(diffs.Strength)].filter(Boolean);
  const pool = !moves.length ? 0 : moves.every((m) => m > 0) ? 1 : moves.every((m) => m < 0) ? -1 : null;
  const life = Number(stats.Life);
  const shield = Number(stats.EnergyShield) || 0;
  const out = [];
  for (const [label, stat] of KINDS) {
    const shown = Number(stats[stat]);
    const diff = Number(diffs[stat]);
    if (!Number.isFinite(shown) || !Number.isFinite(diff) || diff === 0 || skip.has(stat)) continue;
    // Life of 1 is Chaos Inoculation: Chaos damage does nothing to that character.
    if (stat === 'ChaosResist' && Number.isFinite(life) && life <= 1) continue;
    const over = Number(stats[`${stat}OverCap`]) || 0;
    // A figure shown above 75% means the character's own maximum is higher. Past it is known only when
    // something is already past it; a gain towards an unknown maximum is not sized.
    const cap = Math.max(CAP, shown);
    if (diff > 0 && shown > CAP && over === 0) continue;
    const before = shown + over;
    const change = hitChange(before, before + diff, cap);
    const pct = Math.round(Math.abs(change) * 100);
    if (!change || pct < 1) continue;
    const gain = change > 0;
    if (pool === null || (gain && pool < 0) || (!gain && pool > 0)) continue; // the pool moves against it, or Rook cannot tell
    const how = pool === 0 ? 'about' : 'at least';
    out.push(gain
      ? { kind: label, tone: 'gain', change, text: `You would survive a ${label} hit ${how} ${pct}% bigger.` }
      : { kind: label, tone: 'loss', change, text: `You would survive only a ${label} hit ${how} ${pct}% smaller.` });
  }
  // Life, hedged, and only where Life is the pool: not for a character living on Energy Shield, nor when
  // Strength moves the other way (it gives Life too).
  const add = Number(diffs.Life);
  const strength = sign(diffs.Strength);
  if (Number.isFinite(life) && life > 1 && shield <= life && Number.isFinite(add) && add !== 0 && strength !== -Math.sign(add)) {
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
