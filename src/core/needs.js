'use strict';

/**
 * Needs before wants.
 *
 * A stat weight says what one point is worth, and says the same at 600 Life as at 3,000. A player
 * shopping well does not think that way: the Resistance that is 34% short comes first, and once it
 * is at its target another point of it is ordinary again. This module names those gaps.
 *
 * Every stat with a target is listed, whether or not it is short today, so that a swap which would
 * open a gap is seen as well as one that closes it. Scoring (src/core/upgrade-score.js) counts each
 * point below the target `extra` on top of its weight.
 *
 * Read from what Rook already has: Path of Building's totals for the player's build (as the game
 * shows them), the checklist's targets for the part of the campaign, and the boots worn. Nothing is
 * guessed: a total the file does not carry makes no need.
 */

const RESISTS = [
  { key: '#% to fire resistance', stat: 'FireResist', label: 'Fire Resistance' },
  { key: '#% to cold resistance', stat: 'ColdResist', label: 'Cold Resistance' },
  { key: '#% to lightning resistance', stat: 'LightningResist', label: 'Lightning Resistance' },
];
const ATTRIBUTES = [
  { key: '# to strength', stat: 'Str', label: 'Strength' },
  { key: '# to dexterity', stat: 'Dex', label: 'Dexterity' },
  { key: '# to intelligence', stat: 'Int', label: 'Intelligence' },
];
const LIFE_KEY = '# to maximum life';
const MOVE_KEY = '#% increased movement speed';
const CHAOS_KEY = '#% to chaos resistance';
const SPIRIT_KEY = '# to spirit';
const DEFAULTS = { factor: 2.5, attributeRate: 3, searchFloor: 0.4 };

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** The settings in data/needs.json, with anything missing or unsound put back to the usual figure. */
function needsConfig(data) {
  const d = data && typeof data === 'object' ? data : {};
  const pick = (name, lo, hi) => (Number.isFinite(d[name]) && d[name] >= lo && d[name] <= hi ? d[name] : DEFAULTS[name]);
  return { factor: pick('factor', 1, 10), attributeRate: pick('attributeRate', 0, 50), searchFloor: pick('searchFloor', 0, 1) };
}

/**
 * @param {object} o
 * @param {object|null} o.stats the build's totals, Resistances as the game shows them
 * @param {{resist?: number, life?: number, moveSpeed?: number, chaos?: number|null}|null} o.targets the checklist's row for where the
 *   character is, with the least Chaos Resistance asked for there (null: none yet)
 * @param {Record<string, number>} o.weights the player's stat weights: a stat weighted at nothing is left alone
 * @param {object} [o.config] contents of data/needs.json
 * @param {number|null} [o.bootsSpeed] movement speed on the boots worn (0 for none on); left out, speed is not judged
 * @returns {Array<{key: string, label: string, unit: string, have: number, total: number, target: number, short: number, extra: number, only?: string}>}
 *   only: the one class of item the need is judged on (movement speed: Boots)
 *   have: as shown; total: with anything past a maximum counted; short: how far under the target; extra: what a
 *   point that closes the gap is worth on top of its weight
 */
function needsFor(o) {
  const stats = (o && o.stats) || {};
  const targets = o && o.targets;
  const weights = (o && o.weights) || {};
  const config = needsConfig(o && o.config);
  const out = [];
  const add = (key, label, unit, have, total, target, floor, only) => {
    const w = Number(weights[key]);
    if (!(w > 0) || have === null || target === null || !(target > 0)) return;
    const extra = Math.max(w * (config.factor - 1), (floor || 0) - w, 0);
    if (!(extra > 0)) return;
    out.push({ key, label, unit, have, total, target, short: Math.max(0, Math.round((target - total) * 10) / 10), extra: Math.round(extra * 100) / 100, ...(only ? { only } : {}) });
  };

  if (targets) {
    const want = num(targets.resist);
    for (const el of RESISTS) {
      const have = num(stats[el.stat]);
      const over = num(stats[`${el.stat}OverCap`]) || 0;
      // The kind of damage the player says keeps killing them is wanted up to its maximum, not just the act's figure.
      // (Not where the act's own figure is unknown: then Rook does not vouch for these totals at all.)
      const wanted = want !== null && o.focus && o.focus.stat === el.stat && Number.isFinite(o.focus.target) ? Math.max(want, o.focus.target) : want;
      add(el.key, el.label, '%', have, have === null ? null : have + over, wanted);
    }
    // Life, for a build that lives on it. One that has more Energy Shield than Life is judged on both
    // together by the checklist, and which of the two it should buy is not Rook's to say.
    const life = num(stats.Life);
    const shield = num(stats.EnergyShield) || 0;
    if (life !== null && shield <= life) add(LIFE_KEY, 'Life', '', life, life, num(targets.life));
    const speed = num(o.bootsSpeed);
    // Judged on the boots alone, as the checklist judges it: speed found on another piece is welcome, and is not this gap.
    if (speed !== null) add(MOVE_KEY, 'Movement Speed', '%', speed, speed, num(targets.moveSpeed), 0, 'Boots');
  }
  // Chaos Resistance, once the part of the campaign asks for it (data/checklist.json `checkup.chaos`).
  if (targets && num(targets.chaos) !== null) {
    const have = num(stats.ChaosResist);
    const over = num(stats.ChaosResistOverCap) || 0;
    // A target of nought is still a target: the gap is measured from wherever the character stands under it.
    const want = num(targets.chaos);
    const w = Number(weights[CHAOS_KEY]);
    if (have !== null && w > 0) out.push({ key: CHAOS_KEY, label: 'Chaos Resistance', unit: '%', have, total: have + over, target: want, short: Math.max(0, Math.round((want - (have + over)) * 10) / 10), extra: Math.round(w * (config.factor - 1) * 100) / 100 });
  }
  // Spirit reserved past what there is: the missing Spirit is a gap like any other.
  {
    const spirit = num(stats.Spirit);
    const free = num(stats.SpiritUnreserved);
    if (spirit !== null && free !== null && free < 0) add(SPIRIT_KEY, 'Spirit', '', spirit, spirit, spirit - free, config.attributeRate);
  }
  // An attribute under what the build's own gear and gems require, as Path of Building counts it.
  for (const a of ATTRIBUTES) {
    const have = num(stats[a.stat]);
    add(a.key, a.label, '', have, have, num(stats[`Req${a.stat}`]), config.attributeRate);
  }
  return out;
}

module.exports = { needsFor, needsConfig, RESIST_NEEDS: RESISTS, ATTRIBUTE_NEEDS: ATTRIBUTES, LIFE_KEY, MOVE_KEY };
