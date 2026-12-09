'use strict';

/**
 * Resistances as the game shows them.
 *
 * The game takes Fire, Cold and Lightning Resistance away in steps as the
 * campaign goes on: 60% in all by the time maps start. Path of Building
 * subtracts that penalty too, from a setting ("Elemental Resistance
 * penalty") that stands at the endgame figure, -60%, unless the player moves
 * it. So the totals in a build file saved by a character in Act 2 are 50%
 * lower than that character sees in game.
 *
 * This puts the difference back: the penalty the file was worked out with is
 * taken off, and the one the character has really met is put on. Chaos
 * Resistance carries no penalty and is left alone.
 */

const ELEMENTS = ['FireResist', 'ColdResist', 'LightningResist'];
const CAP = 75;

/** The parts of the campaign where the penalty is read from the character's level. */
const byLevelStages = (data) => (data && Array.isArray(data.penaltyByLevel) ? data.penaltyByLevel : []);

/**
 * The penalty a character has met so far.
 * @param {object} data contents of data/checklist.json (`penalty`, `penaltySteps`)
 * @param {string|null} stageId act1 ... act6, endgame
 * @param {number|null} level the character's level, for the parts of the campaign where the steps go by level (`penaltyByLevel`)
 * @returns {number|null} 0, -10 ... -60; null when it cannot be told
 */
function penaltyFor(data, stageId, level) {
  const table = data && data.penalty;
  if (!table || !stageId || !(stageId in table)) return null;
  let penalty = Number(table[stageId]);
  if (!Number.isFinite(penalty)) return null;
  // In the last acts the penalty grows with the level of the areas entered; the character's level stands in for that.
  const steps = Array.isArray(data.penaltySteps) ? data.penaltySteps : [];
  if (byLevelStages(data).includes(stageId) && Number.isFinite(level)) {
    for (const step of steps) if (step && Number.isFinite(step.level) && Number.isFinite(step.penalty) && level >= step.level && step.penalty < penalty) penalty = step.penalty;
  }
  return penalty;
}

/** What the character loses next, and where: null once nothing more is taken. */
function nextStep(data, stageId, level, stages) {
  const now = penaltyFor(data, stageId, level);
  if (now === null) return null;
  const steps = (Array.isArray(data.penaltySteps) ? data.penaltySteps : []).filter((s) => s && Number.isFinite(s.level) && Number.isFinite(s.penalty));
  // Past the acts the steps come with the level of the areas entered. Where they fall is a reading, so it is worded as one.
  const byLevel = () => {
    const step = steps.find((s) => s.penalty < now && (!Number.isFinite(level) || s.level > level));
    return step ? { loss: now - step.penalty, where: `Around level ${step.level}, the campaign`, level: step.level } : null;
  };
  if (byLevelStages(data).includes(stageId) || stageId === 'endgame') return byLevel();
  const order = (stages || []).map((s) => s.id);
  const after = order[order.indexOf(stageId) + 1];
  const then = after ? penaltyFor(data, after, null) : null;
  if (then === null) return null;
  // The last act hands over to the steps that come by level.
  if (then >= now) {
    if (!byLevelStages(data).includes(after)) return null;
    // Already past the level of the first step while still in the act before: it falls on leaving the act.
    const first = steps.find((s) => s.penalty < now);
    const here = (stages || []).find((s) => s.id === stageId);
    if (first && Number.isFinite(level) && level >= first.level) return { loss: now - first.penalty, where: `The end of ${here && here.short ? here.short : stageId.replace(/^act(\d)$/, 'Act $1')}` };
    return byLevel();
  }
  const stage = (stages || []).find((s) => s.id === after);
  return { loss: now - then, where: (stage && stage.short) || after.replace(/^act(\d)$/, 'Act $1') };
}

/**
 * @param {object} stats Path of Building's totals
 * @param {number|null} pobPenalty the penalty those totals were worked out with
 * @param {number|null} gamePenalty the penalty the character has met
 * @returns {object} the same totals, with the three elemental Resistances as the game shows them
 */
function inGameResists(stats, pobPenalty, gamePenalty) {
  if (!stats || !Number.isFinite(pobPenalty) || !Number.isFinite(gamePenalty) || pobPenalty === gamePenalty) return stats;
  const back = gamePenalty - pobPenalty; // what goes back on (or comes off, if the file was set too kindly)
  const out = { ...stats };
  for (const stat of ELEMENTS) {
    if (!Number.isFinite(stats[stat])) continue;
    const over = Number.isFinite(stats[`${stat}OverCap`]) ? stats[`${stat}OverCap`] : 0;
    // A file may carry a maximum above 75 (from the tree or gear). Path of Building never shows a total above
    // the maximum, so a total above 75 is that maximum, whether or not anything is past it.
    const cap = Math.max(CAP, stats[stat], Number.isFinite(stats[`${stat}Max`]) ? stats[`${stat}Max`] : CAP);
    const total = stats[stat] + over + back;
    out[stat] = Math.min(total, cap);
    if (total > cap) out[`${stat}OverCap`] = total - cap;
    else delete out[`${stat}OverCap`];
  }
  return out;
}

module.exports = { inGameResists, penaltyFor, nextStep, ELEMENT_STATS: ELEMENTS };
