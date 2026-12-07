'use strict';

/**
 * The skill a build deals its damage with, and what fits it.
 *
 * Rook chooses damage weights by the kind of weapon held, which says "attacks" or "spells" and
 * nothing finer. So a bow build was told that levels for Melee skills are worth as much as levels
 * for Projectile skills, and a Cold caster that Fire spell levels are. Path of Building's file names
 * the build's main skill; data/gems.json (Path of Building's own gem list) says what kind of skill
 * that is. With the two, a Modifier that raises skills the build does not use is weighted at nothing,
 * and the player is told which skill decided it.
 *
 * Only what the file says is used. Without a main skill Rook falls back on the one thing a weapon
 * does settle (a bow fires projectiles, a mace does not), and otherwise leaves the weights alone.
 */

const LEVELS = /^# to level of all (.+?) skills?(?: gems)?$/;
const ELEMENT_DAMAGE = /^#% increased (fire|cold|lightning|chaos) damage$/;
const ELEMENTS = ['fire', 'cold', 'lightning', 'chaos'];

// What a weapon alone settles about the skills used with it, when the build names no main skill.
const BY_WEAPON = {
  Bows: { has: ['projectile', 'attack'], lacks: ['melee'] },
  Crossbows: { has: ['projectile', 'attack'], lacks: ['melee'] },
  'One Hand Maces': { has: ['melee', 'attack'], lacks: ['projectile'] },
  'Two Hand Maces': { has: ['melee', 'attack'], lacks: ['projectile'] },
  Quarterstaves: { has: ['melee', 'attack'], lacks: ['projectile'] },
};

/**
 * The main skill named in a build, with its tags from the gem list.
 * @param {{name?: string}|null} main from importBuildXml (the gem Path of Building works its damage out for)
 * @param {object|null} gems contents of data/gems.json
 * @returns {{name: string, type: string, tags: string[]}|null} null when it is not named or not a skill Rook knows
 */
function mainSkillOf(main, gems) {
  const name = main && typeof main.name === 'string' ? main.name.trim() : '';
  const list = gems && gems.gems && typeof gems.gems === 'object' ? gems.gems : null;
  if (!name || !list) return null;
  const hit = list[name] || list[Object.keys(list).find((k) => k.toLowerCase() === name.toLowerCase())];
  return hit && Array.isArray(hit.tags) ? { name, type: hit.type || '', tags: hit.tags.slice() } : null;
}

/** The kinds of skill a "+ to Level of all ... Skills" stat raises: "fire spell" -> fire and spell. */
function levelTags(key) {
  const m = LEVELS.exec(key);
  return m ? m[1].split(/\s+/).filter(Boolean) : null;
}

/**
 * Put to nothing the weights of Modifiers that raise skills the build does not use.
 *
 * @param {Record<string, number>} weights changed in place
 * @param {{name: string, type: string, tags: string[]}|null} skill from mainSkillOf()
 * @param {string|null} weaponClass the Main Hand weapon's item class, for when there is no main skill
 * @param {string[]} notes sentences for the player, added to
 * @returns {string[]} the stat keys put to nothing
 */
function fitToSkill(weights, skill, weaponClass, notes) {
  const dropped = [];
  const known = skill ? { has: skill.tags, lacks: null } : BY_WEAPON[weaponClass] || null;
  if (!known) return dropped;
  // With a main skill, a kind it does not have is a kind it lacks. With only a weapon, just what the weapon rules out.
  const lacksTag = (tag) => (known.lacks ? known.lacks.includes(tag) : !known.has.includes(tag));
  for (const key of Object.keys(weights)) {
    if (!(weights[key] > 0)) continue;
    const need = levelTags(key);
    if (need && need.some(lacksTag)) {
      weights[key] = 0;
      dropped.push(key);
      continue;
    }
    // A spell of one element gets nothing from damage of another. (Attacks are left alone: their added damage
    // of any element counts whatever the skill.)
    const el = skill && skill.type === 'Spell' ? ELEMENT_DAMAGE.exec(key) : null;
    if (el && ELEMENTS.some((e) => skill.tags.includes(e)) && !skill.tags.includes(el[1])) {
      weights[key] = 0;
      dropped.push(key);
    }
  }
  if (dropped.length && Array.isArray(notes)) {
    const kinds = [...new Set(dropped.map((key) => { const t = levelTags(key); return t ? `levels for ${t.join(' ')} skills` : `${ELEMENT_DAMAGE.exec(key)[1]} damage`; }))];
    const list = kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} and ${kinds[kinds.length - 1]}` : kinds[0];
    notes.push(skill && skill.from === 'plan'
      ? `The build you follow in game looks to deal its damage with ${skill.name}, which gets nothing from ${list}: those are weighted at nothing.`
      : skill
      ? `Your main skill in Path of Building is ${skill.name}, which gets nothing from ${list}: those are weighted at nothing. If that is not your main skill, set it in Path of Building (the Main Skill box) and save.`
      : `With a ${String(weaponClass).replace(/s$/, '').toLowerCase()} in hand, ${list} are weighted at nothing.`);
  }
  return dropped;
}

module.exports = { mainSkillOf, fitToSkill, levelTags };
