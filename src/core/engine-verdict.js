'use strict';

/**
 * One sentence from Path of Building's own numbers (EXPERIMENT, 0.35.0-pob.1).
 *
 * Rook's own verdict on a copied item is a judgement from stat weights. When the build came from Path of
 * Building, its calculator can say what the item does to the whole character, passives and skills included.
 * This turns that answer into one sentence, and into nothing at all whenever a number in it is not sound:
 * Rook does not put a figure on a guess.
 *
 * Which of Path of Building's figures:
 *   - damage: "FullDPS" when the build has one (the player ticked, in Path of Building, which skills count:
 *     that is then the figure its own side panel leads with), otherwise "CombinedDPS" (the selected main
 *     skill's hits and damage over time together: what the side panel shows as the skill's total).
 *   - survival: "TotalEHP" (Path of Building's "effective hit pool": how much damage, of the mix of kinds it
 *     is set up for, the character takes before dying, with Life, Energy Shield, Resistances, Armour and
 *     Evasion all counted). Said as "survival"; the letters EHP are never shown.
 */

const ATTRIBUTION = '(Path of Building’s numbers)';
// A change smaller than this many percent is not worth a number.
const REAL_CHANGE = 1;

function sound(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

/** Percent change from before to after, or null where either is not a figure to trust. */
function change(before, after) {
  if (!sound(before) || !sound(after) || before <= 0 || after < 0) return null;
  return ((after - before) / before) * 100;
}

function phrase(pct, what) {
  if (Math.abs(pct) < REAL_CHANGE) return null;
  return `${Math.round(Math.abs(pct))}% ${pct > 0 ? 'more' : 'less'} ${what}`;
}

/**
 * @param {object|null} result what the engine answered: { usable, before, after }
 * @param {{inPlaceOf?: string}} [opts] inPlaceOf: the slot tried, named when it is not the one Rook's verdict is about
 * @returns {{text: string, tone: 'gain'|'loss'|'mixed'|'same', damagePct: number, survivalPct: number, damageFrom: string}|null}
 */
function engineSentence(result, opts = {}) {
  if (!result || result.usable !== true || !result.before || !result.after) return null;
  const { before, after } = result;
  const damageFrom = sound(before.FullDPS) && before.FullDPS > 0 && sound(after.FullDPS) ? 'FullDPS' : 'CombinedDPS';
  const damage = change(before[damageFrom], after[damageFrom]);
  const survival = change(before.TotalEHP, after.TotalEHP);
  // Both or nothing: half an answer reads as if the other half were fine.
  if (damage === null || survival === null) return null;

  const d = phrase(damage, 'damage');
  const s = phrase(survival, 'survival');
  let said;
  if (d && s) said = `${d}, ${s}`;
  else if (d) said = `${d}, no real change in survival`;
  else if (s) said = `no real change in damage, ${s}`;
  else said = 'no real change in damage or survival';

  const up = (d && damage > 0) || (s && survival > 0);
  const down = (d && damage < 0) || (s && survival < 0);
  const tone = up && down ? 'mixed' : up ? 'gain' : down ? 'loss' : 'same';
  return {
    text: `For your build${opts.inPlaceOf ? `, in place of your ${opts.inPlaceOf}` : ''}: ${said} ${ATTRIBUTION}.`,
    tone,
    damagePct: Math.round(damage * 10) / 10,
    survivalPct: Math.round(survival * 10) / 10,
    damageFrom,
  };
}

module.exports = { engineSentence, ATTRIBUTION };
