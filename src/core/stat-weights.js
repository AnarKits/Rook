'use strict';

/**
 * Suggests starting stat weights for a build.
 *
 * This is deliberately simple and visible: a base set of defensive weights,
 * plus a damage set chosen from the Main Hand weapon, then nudged by what the
 * imported build is short of (Resistances under the maximum, Energy Shield
 * builds).
 * Every number can be changed by the player; nothing here pretends to be a
 * damage simulation.
 */

const { classInfo } = require('./slots');
const { fitToSkill } = require('./main-skill');

const ELEMENTS = [
  { key: '#% to fire resistance', stat: 'FireResist', label: 'Fire' },
  { key: '#% to cold resistance', stat: 'ColdResist', label: 'Cold' },
  { key: '#% to lightning resistance', stat: 'LightningResist', label: 'Lightning' },
];
const RESIST_CAP = 75;
// Every Resistance with a maximum, for scoring that stops counting past it.
const CAPPED = [...ELEMENTS, { key: '#% to chaos resistance', stat: 'ChaosResist', label: 'Chaos' }];

/**
 * Where a build stands on each Resistance, from Path of Building's own totals.
 * @param {object} stats build.stats
 * @returns {Array<{key: string, label: string, value: number, over: number, short: number}>} only the ones the build reports
 */
function resistSummary(stats) {
  const out = [];
  for (const el of CAPPED) {
    const capped = stats ? stats[el.stat] : undefined;
    if (!Number.isFinite(capped)) continue;
    const over = Number.isFinite(stats[`${el.stat}OverCap`]) ? stats[`${el.stat}OverCap`] : 0;
    out.push({ key: el.key, label: `${el.label} Resistance`, value: Math.round(capped), over: Math.round(over), short: Math.max(0, Math.round(RESIST_CAP - capped)) });
  }
  return out;
}

function detectStyle(build) {
  const weapon = build && build.equipped ? build.equipped.weapon1 : null;
  const info = weapon ? classInfo(weapon.itemClass) : null;
  return info && info.style ? info.style : null;
}

/**
 * @param {object} presets contents of data/weight-presets.json
 * @param {object|null} build result of importBuild()
 * @param {{style?: string, capAware?: boolean, short?: string[], others?: boolean}} [opts] capAware: scoring already ignores Resistance
 *   past the maximum, so one far over it is not weighted down as well; short: the Resistances scoring already counts
 *   extra as needs, which are not weighted up as well; others: the totals are another build's (a guide's), so nothing
 *   is read from them about how this player hits
 * @returns {{weights: Record<string, number>, style: string|null, notes: string[]}}
 */
function suggestWeights(presets, build, opts = {}) {
  const notes = [];
  const weights = { ...presets.base };
  const style = opts.style || detectStyle(build);
  if (style && presets.styles[style]) {
    for (const [key, w] of Object.entries(presets.styles[style].weights)) {
      weights[key] = Math.max(weights[key] || 0, w);
    }
    notes.push(`Damage weights set for ${presets.styles[style].label}.`);
  } else {
    notes.push('No Main Hand weapon recognised, so only defences are weighted. Pick Attacks, Spells or Minions to add damage stats.');
  }

  const stats = (build && build.stats) || {};
  const life = stats.Life;
  const es = stats.EnergyShield;
  if (Number.isFinite(life) && Number.isFinite(es) && es > life) {
    weights['# to maximum energy shield'] = 1;
    weights['@energyShield'] = 1;
    weights['# to maximum life'] = life <= 1 ? 0 : 0.5;
    notes.push('Energy Shield is higher than Life, so Energy Shield is weighted above Life.');
  }

  for (const el of ELEMENTS) {
    const capped = stats[el.stat];
    if (!Number.isFinite(capped)) continue;
    const over = Number.isFinite(stats[`${el.stat}OverCap`]) ? stats[`${el.stat}OverCap`] : 0;
    if (capped < RESIST_CAP && Array.isArray(opts.short) && opts.short.includes(el.key)) {
      // Scoring already counts each point towards the target extra (src/core/needs.js): once is enough.
      notes.push(opts.focus === el.stat
        ? `${el.label} Resistance is ${capped}%, and you say ${el.label} damage keeps killing you, so each point up to the maximum counts extra.`
        : `${el.label} Resistance is ${capped}%, under what this part of the campaign asks for, so each point that closes the gap counts extra.`);
    } else if (capped < RESIST_CAP) {
      weights[el.key] = round2(weights[el.key] * 1.75);
      notes.push(`${el.label} Resistance is ${capped}% (maximum ${RESIST_CAP}%), so it is weighted up.`);
    } else if (over >= 25 && !opts.capAware) {
      weights[el.key] = round2(weights[el.key] * 0.4);
      notes.push(`${el.label} Resistance is ${over}% over the maximum, so it is weighted down.`);
    }
  }
  if (Number.isFinite(stats.ChaosResist) && stats.ChaosResist >= RESIST_CAP && !opts.capAware) {
    weights['#% to chaos resistance'] = round2(weights['#% to chaos resistance'] * 0.4);
  }

  if (!opts.others) fromTotals(weights, stats, style, presets.fromBuild, notes);
  // Levels for skills the build does not use, and damage of an element its spell is not, are worth nothing to it.
  // By the build's main skill where Path of Building names one (build.mainSkill, with its tags); else by the weapon.
  if (!opts.others) {
    const weapon = build && build.equipped ? build.equipped.weapon1 : null;
    fitToSkill(weights, (build && build.mainSkill && Array.isArray(build.mainSkill.tags) ? build.mainSkill : null), weapon ? weapon.itemClass : null, notes);
  }

  // List the other stats already on the gear at weight 0 so they are easy to switch on.
  if (build && build.equipped) {
    for (const item of Object.values(build.equipped)) {
      for (const stat of item.stats) {
        if (!(stat.key in weights)) weights[stat.key] = 0;
      }
    }
  }
  return { weights, style: style || null, notes };
}

/**
 * Sharpen the starting weights from what Path of Building says about this build, where its file says
 * it. Each is a plain fact about the character, said in a note: how often it hits, how often it lands
 * a Critical Hit, and which of Armour and Evasion Rating it has. Nothing is changed for a total the
 * file does not carry.
 *
 * @param {object} [rules] data/weight-presets.json `fromBuild`: the thresholds and multipliers
 */
function fromTotals(weights, stats, style, rules, notes) {
  const r = rules || {};
  const scale = (key, by) => {
    if (weights[key] > 0) weights[key] = round2(weights[key] * by);
  };
  const pct = (n) => Math.round(n);

  // Accuracy buys nothing once nearly every attack lands, and a great deal while many miss.
  const hit = stats.HitChance;
  const acc = r.accuracy;
  if (acc && style === 'attack' && Number.isFinite(hit) && hit > 0 && weights['# to accuracy rating'] > 0) {
    if (hit >= acc.sureAt) {
      scale('# to accuracy rating', acc.sure);
      notes.push(`You already hit ${pct(hit)}% of the time, so Accuracy is weighted down.`);
    } else if (hit < acc.wildBelow) {
      scale('# to accuracy rating', acc.wild);
      notes.push(`You miss about ${pct(100 - hit)}% of your attacks, so Accuracy is weighted up.`);
    }
  }

  // What a Critical Hit adds is only worth having as often as one lands.
  const crit = stats.CritChance;
  const cr = r.crit;
  if (cr && Number.isFinite(crit) && crit > 0) {
    const keys = ['#% increased critical damage bonus', '#% increased critical spell damage bonus'].filter((k) => weights[k] > 0);
    if (keys.length && crit < cr.rareBelow) {
      for (const k of keys) scale(k, cr.rare);
      notes.push(`You land a Critical Hit only ${pct(crit)}% of the time, so Critical Damage Bonus is weighted down.`);
    } else if (keys.length && crit >= cr.oftenAt) {
      for (const k of keys) scale(k, cr.often);
      notes.push(`You land a Critical Hit ${pct(crit)}% of the time, so Critical Damage Bonus is weighted up.`);
    }
  }

  // A build standing on one of Armour and Evasion Rating gets little from scraps of the other.
  const d = r.defences;
  const armour = stats.Armour;
  const evasion = stats.Evasion;
  if (d && Number.isFinite(armour) && Number.isFinite(evasion) && Math.max(armour, evasion) >= d.atLeast) {
    if (armour < evasion * d.share) {
      scale('@armour', d.other);
      notes.push('Your build stands on Evasion Rating and almost no Armour, so Armour on gear is weighted down.');
    } else if (evasion < armour * d.share) {
      scale('@evasion', d.other);
      notes.push('Your build stands on Armour and almost no Evasion Rating, so Evasion Rating on gear is weighted down.');
    }
  }
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

module.exports = { suggestWeights, detectStyle, resistSummary, RESIST_CAP, ELEMENTS, CAPPED };
