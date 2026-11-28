'use strict';

/**
 * The floor checklist: four things every character needs at each part of the
 * campaign, whatever the build. Each is pass or fail against a target from
 * data/checklist.json, and the first that fails is the one next step.
 *
 * It reads what Rook already has: Path of Building's totals for the player's
 * own build (Resistances, Life), the weapon and boots they wear, and their
 * level. It cannot see skill gems or the passive tree.
 *
 * Plain logic, nothing read or fetched in here.
 */

const MOVE_KEY = '#% increased movement speed';
const ELEMENTS = [
  { stat: 'FireResist', label: 'Fire' },
  { stat: 'ColdResist', label: 'Cold' },
  { stat: 'LightningResist', label: 'Lightning' },
];

/** Which row of targets a part of the campaign uses. */
function stageFor(act, level, targets, stages) {
  const has = (id) => Boolean(targets && targets[id]);
  if (act && has(act)) return act;
  if (act && /^interlude/.test(act) && has('interludes')) return 'interludes';
  if (act === 'maps' && has('endgame')) return 'endgame';
  // Not known from the game's log (or an act with no row yet): go by level.
  if (Number.isFinite(level)) {
    const ordered = (stages || []).slice().sort((a, b) => a.level - b.level);
    const stage = ordered.find((s) => level <= s.level && has(s.id)) || ordered.filter((s) => has(s.id)).pop();
    if (stage) return stage.id;
  }
  return null;
}

// The Modifiers that add damage for each way of dealing it, by the stat's wording without its numbers.
// Counted, not weighed: the line asks whether the weapon is doing its job at all.
const DAMAGE_KEYS = {
  attack: [/^adds # to # \w+ damage$/, /^adds # to # \w+ damage to attacks$/, /additional arrow/, /increased physical damage$/, /increased elemental damage with attacks/, /increased attack speed$/, /to level of all (melee|projectile|attack) skills/, /to critical hit chance$/],
  spell: [/increased spell damage/, /increased (fire|cold|lightning|chaos|elemental|physical) damage$/, /to level of all [\w ]*spell skills/, /gain #% of damage as extra/, /increased cast speed/, /critical hit chance for spells/],
  minion: [/to level of all minion skills/, /minions deal #% increased damage/, /minions have #% increased/, /^#? ?to spirit$/, /increased spirit/],
};
const DAMAGE_WORD = { attack: 'damage', spell: 'spell damage', minion: 'minion damage' };

// A bow like Widowhail: its worth is the quiver it makes stronger.
const boostOf = (item) => ((item && item.stats) || []).filter((s) => s.key === '#% increased bonuses gained from equipped quiver').reduce((n, s) => n + s.value, 0);
const isQuiver = (item) => Boolean(item && item.itemClass === 'Quivers');

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * @param {object} o
 * @param {object|null} o.stats Path of Building's totals for the player's build
 * @param {(slot: string) => object|null} o.worn the item worn in a slot
 * @param {number|null} o.level the character's level
 * @param {string|null} o.act where the character is, from the game's log (act1 ... interlude2, maps)
 * @param {object} o.data contents of data/checklist.json
 * @param {Array<{id: string, name: string, level: number}>} o.stages from data/leveling.json
 * @param {string[]} [o.kept] slots whose item is kept (a key piece of the guide is never called outdated)
 * @param {string|null} [o.startSlot] the slot to look in first for Life or Resistances
 * @param {'attack'|'spell'|'minion'|null} [o.style] how the build deals its damage
 * @param {{pob: number, game: number, next: {loss: number, where: string}|null}|null} [o.penalty] the Resistance penalty the
 *   totals were worked out with, the one the character has met, and the next step
 * @param {Array<{key: string, label: string}>} [o.empty] slots with nothing in them that the character could fill
 * @param {number|null} [o.buildLevel] the level Path of Building's file was saved at
 * @returns {null|{stage: {id: string, name: string}, lines: Array<object>, next: object|null, passed: number, known: number, stale: object|null}}
 */
/**
 * Path of Building works its Resistance totals out with a penalty of its own choosing; when that is
 * not the one the character has met, Rook has corrected the totals, and says so in one sentence.
 */
function penaltyNote(penalty) {
  if (!penalty) return null;
  // A build saved by a version of Rook that did not keep the setting: nothing is corrected on a guess.
  if (penalty.typed) {
    if (!Number.isFinite(penalty.pob) || !Number.isFinite(penalty.game) || penalty.pob === penalty.game) return null;
    const more = Math.abs(penalty.game - penalty.pob);
    return penalty.game < penalty.pob
      ? `The campaign has taken another ${more}% from each Resistance since you typed your numbers, so Rook has taken it off too. Type them again when your gear changes.`
      : `Rook has put ${more}% back on each Resistance, for where you are in the campaign now. Type your numbers again to be sure.`;
  }
  if (penalty.unknown) return 'This build was imported by an older Rook, so he cannot tell which Resistance penalty its totals were worked out with. Import it again and he will show them as the game does.';
  if (!Number.isFinite(penalty.pob) || !Number.isFinite(penalty.game) || penalty.pob === penalty.game) return null;
  const pob = Math.abs(penalty.pob);
  const game = Math.abs(penalty.game);
  const diff = Math.abs(penalty.game - penalty.pob);
  // Without the game's log saying where the character is, the loss so far is read off its level.
  const lost = game === 0 ? 'you have lost none of it' : penalty.guessed ? `going by your level you have lost about ${game}%` : `you have lost ${game}%`;
  return penalty.game > penalty.pob
    ? `Path of Building took ${pob}% off your Resistances for the campaign’s penalty; ${lost} so far, so Rook has put ${diff}% back.`
    : `Path of Building took only ${pob}% off your Resistances for the campaign’s penalty; ${lost} by now, so Rook has taken ${diff}% more off.`;
}

/** The campaign takes Resistance away in steps. Said ahead of the next one, for the elements it would put under the target. */
function lossAhead(penalty, have, stats, target) {
  const next = penalty && penalty.next;
  if (!next || penalty.unknown || !Number.isFinite(next.loss) || next.loss <= 0) return null;
  const hit = have.filter((r) => {
    if (r.value === null || r.value < target) return false; // already short: the line says so
    const over = Number(stats[`${r.stat}OverCap`]) || 0;
    return r.value + over - next.loss < target;
  });
  if (!hit.length) return null;
  // "Another" only once something has been taken.
  const another = Number.isFinite(penalty.game) && penalty.game < 0 ? 'another ' : '';
  return `${next.where} takes ${another}${next.loss}% from each: ${listOf(hit.map((r) => r.label))} would then be under ${target}%.`;
}

/** "Fire", "Fire and Cold", "Fire, Cold and Lightning". */
function listOf(names) {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';
}

function checklist(o) {
  const data = o.data || {};
  const stageId = stageFor(o.act, o.level, data.targets, o.stages);
  if (!stageId) return null;
  const want = data.targets[stageId];
  const stage = (o.stages || []).find((s) => s.id === stageId);
  const stats = o.stats || {};
  const level = num(o.level);
  const kept = new Set(o.kept || []);
  const made = {};

  // Empty slots the character could fill: the cheapest gain there is.
  if (Array.isArray(o.empty)) {
    const names = o.empty.map((e) => e.label);
    made.slots = {
      id: 'slots',
      label: 'Every slot filled',
      problem: names.length ? `${names.length === 1 ? 'An empty slot' : 'Empty slots'}` : null,
      pass: names.length === 0,
      want: 'nothing empty',
      text: names.length ? `Empty: ${names.join(', ')}.` : 'Nothing is empty.',
      why: 'Anything you can wear in an empty slot is a gain, and at a low level it costs next to nothing.',
      fix: 'Look for something to put there.',
      // what to do, as the next step reads it
      action: names.length ? `fill your empty ${names[0]}${names.length > 1 ? ` (and ${names.length - 1} more)` : ''}` : null,
      slot: names.length ? (o.empty.find((e) => e.searchable !== false) || o.empty[0]).key : null,
    };
  }

  // Resistances: each of the three against the target.
  {
    const have = ELEMENTS.map((el) => ({ label: el.label, stat: el.stat, value: num(stats[el.stat]) }));
    const known = have.every((r) => r.value !== null);
    const short = have.filter((r) => r.value !== null && r.value < want.resist);
    made.resists = {
      id: 'resists',
      label: 'Resistances',
      problem: 'Resistances too low',
      pass: known ? short.length === 0 : null,
      want: `${want.resist}% Fire, Cold and Lightning`,
      text: !known
        ? 'Not known yet. Rook reads them from your Path of Building build.'
        : short.length
          ? `${short.map((r) => `${r.label} ${Math.round(r.value)}%`).join(', ')}. You want at least ${want.resist}% of each.`
          : `Fire, Cold and Lightning are all at ${want.resist}% or more.`,
      why: 'A low Resistance means that kind of damage hits you far harder than it should.',
      fix: 'Look for gear with the Resistance you are short of.',
      action: known && short.length ? `raise your ${listOf(short.map((r) => r.label))} Resistance` : null,
      // Why these figures differ from the build file's, when they do.
      note: known ? penaltyNote(o.penalty) : null,
      // The next loss, when it would put a Resistance that passes today under the target.
      ahead: known ? lossAhead(o.penalty, have, stats, want.resist) : null,
      // which of them are short, for anything that wants to search for exactly those
      short: known ? short.map((r) => r.label.toLowerCase()) : [],
      slot: o.startSlot || null,
    };
  }

  // Life (with Energy Shield, for a build that has more of it than Life).
  {
    const life = num(stats.Life);
    const shield = num(stats.EnergyShield) || 0;
    const usesShield = life !== null && shield > life;
    const pool = life === null ? null : usesShield ? life + shield : life;
    const name = usesShield ? 'Life and Energy Shield' : 'Life';
    made.life = {
      id: 'life',
      label: name,
      problem: `Too little ${name}`,
      pass: pool === null ? null : pool >= want.life,
      want: String(want.life),
      text: pool === null
        ? 'Not known yet. Rook reads it from your Path of Building build.'
        : pool >= want.life ? `${Math.round(pool)}, which is enough here (${want.life}).` : `${Math.round(pool)}. You want at least ${want.life} here.`,
      why: 'Too little and one heavy hit kills you before you can react.',
      fix: `Look for gear with more maximum ${usesShield ? 'Energy Shield or Life' : 'Life'}.`,
      shield: usesShield,
      action: pool !== null && pool < want.life ? `get more ${name}` : null,
      slot: o.startSlot || null,
    };
  }

  // The weapon: its level requirement against the character's level.
  {
    const weapon = o.worn('weapon1');
    const req = weapon && weapon.requirements ? num(weapon.requirements.level) : null;
    let pass = null;
    let text = 'Not known yet. Rook needs your level and your weapon.';
    let slot = 'weapon1';
    let fix = 'Look for a weapon made for your level.';
    let action = 'replace your weapon';
    const boost = boostOf(weapon);
    if (!weapon && o.unseen) {
      // Typed numbers: he has only seen what was copied to him.
      pass = null;
      text = 'Rook has not seen your weapon. Show it to him: hover it in game and copy it, then say you are wearing it.';
    } else if (!weapon) {
      pass = level === null ? null : false;
      text = 'No weapon in your Main Hand.';
    } else if (boost > 0) {
      // Its own damage is small at any level: the quiver is what grows with the character.
      const quiver = o.worn('weapon2');
      pass = isQuiver(quiver);
      text = pass
        ? `${weapon.name || weapon.baseType} makes your quiver ${Math.round(boost)}% stronger, so its level does not matter: keep your quiver up to date instead.`
        : `${weapon.name || weapon.baseType} gets its damage from a quiver, and you wear no quiver.`;
      if (!pass) {
        slot = 'weapon2';
        fix = 'Put on a quiver: this bow makes everything on it stronger.';
        action = 'put on a quiver';
      }
    } else if (kept.has('weapon1')) {
      pass = true;
      text = `${weapon.name || weapon.baseType} is a key piece of your build, so it stays.`;
    } else if (o.style === 'spell' || o.style === 'minion') {
      // A wand, staff or sceptre gives no damage by its level: what counts is on the Damage line.
      pass = true;
      text = `${weapon.name || weapon.baseType} is judged by its Modifiers, not its level: see Damage.`;
    } else if (req !== null && level !== null) {
      const lag = level - req;
      pass = lag <= want.weaponLag;
      text = pass
        ? `Made for level ${req}; you are level ${level}. Still fine.`
        : `Made for level ${req}, and you are level ${level}. It has fallen behind.`;
    }
    made.weapon = {
      id: 'weapon',
      label: 'Weapon',
      problem: !weapon ? 'No weapon' : slot === 'weapon2' ? 'No quiver' : 'Weapon fallen behind',
      pass,
      want: `within ${want.weaponLag} levels of yours`,
      text,
      why: 'Most of your damage comes from your weapon, so an old one makes every fight longer.',
      fix,
      action,
      slot,
    };
  }

  // Damage: what the weapon adds, by how the build deals it. Resistances and Life keep a character alive;
  // this is the line that says whether fights will end.
  {
    const table = data.damage && o.style ? data.damage[o.style] : null;
    const wantCount = table ? num(table[stageId]) : null;
    const weapon = o.worn('weapon1');
    const quiverBow = boostOf(weapon) > 0 && isQuiver(o.worn('weapon2'));
    const held = o.style === 'attack' && !quiverBow ? [weapon] : [weapon, o.worn('weapon2')];
    // Counted by Modifier: two that say the same thing are two, and one with two lines is one.
    const found = [];
    held.forEach((item, hand) => {
      ((item && item.stats) || []).forEach((stat, index) => {
        if (!DAMAGE_KEYS[o.style] || !DAMAGE_KEYS[o.style].some((re) => re.test(stat.key))) return;
        const modifier = `${hand}:${Number.isInteger(stat.group) ? stat.group : `line${index}`}`;
        if (!found.includes(modifier)) found.push(modifier);
      });
    });
    const name = weapon ? weapon.name || weapon.baseType || 'weapon' : null;
    const where = quiverBow ? `${name} and quiver` : o.style === 'attack' ? name : `${name}${o.worn('weapon2') ? ' and Off Hand' : ''}`;
    const plural = quiverBow || (o.style !== 'attack' && o.worn('weapon2'));
    const counted = `${found.length} Modifier${found.length === 1 ? '' : 's'} that add${found.length === 1 ? 's' : ''} ${DAMAGE_WORD[o.style] || 'damage'}`;
    let pass = null;
    let text = o.style ? 'Rook has no damage target for this part of the campaign, so he does not judge it.' : 'Rook cannot tell how this build deals its damage, so he does not judge it.';
    if (o.style && wantCount !== null) {
      if (!weapon && o.unseen) {
        pass = null;
        text = 'Judged from your weapon, once Rook has seen it.';
      } else if (!weapon) {
        pass = level === null ? null : false;
        text = 'No weapon in your Main Hand.';
      } else if (kept.has('weapon1')) {
        pass = true;
        text = `${name} is a key piece of your build, so it stays.`;
      } else if (weapon.rarity === 'Unique' && found.length < wantCount && !quiverBow) {
        // What a Unique is worth is in lines of its own; whether it has fallen behind is the Weapon line's business.
        pass = true;
        text = `${name} is a Unique, so it is not judged by a count of Modifiers.`;
      } else {
        pass = found.length >= wantCount;
        text = pass
          ? `Your ${where} ${plural ? 'have' : 'has'} ${counted}, which is enough here.`
          : `Your ${where} ${plural ? 'have' : 'has'} ${counted}. Aim for ${wantCount} here.`;
      }
    }
    made.damage = {
      id: 'damage',
      label: 'Damage',
      problem: 'Too little damage on your weapon',
      pass,
      want: wantCount === null ? 'not judged' : `${wantCount} damage Modifier${wantCount === 1 ? '' : 's'}`,
      text,
      why: 'Resistances and Life keep you alive; damage is what ends the fight, and most of it comes from what you hold.',
      fix: o.style === 'attack' ? 'Look for a weapon with more damage on it.' : o.style === 'minion' ? 'Look for a weapon with minion or Spirit Modifiers.' : 'Look for a weapon with spell or skill-level Modifiers.',
      action: o.style === 'attack' ? 'get a weapon with more damage on it' : o.style === 'minion' ? 'get a weapon that adds to your minions' : 'get a weapon that adds to your skills',
      slot: 'weapon1',
    };
  }

  // Boots: movement speed.
  {
    const boots = o.worn('boots');
    const speed = boots ? (boots.stats || []).filter((s) => s.key === MOVE_KEY).reduce((sum, s) => sum + (Number(s.value) || 0), 0) : 0;
    // Boots kept as a key piece of the build are not called slow: they stay whatever they have.
    const keptBoots = Boolean(boots) && kept.has('boots');
    const pass = want.moveSpeed <= 0 || keptBoots ? true : boots ? speed >= want.moveSpeed : o.unseen ? null : false;
    made.boots = {
      id: 'boots',
      label: 'Movement speed',
      problem: boots ? 'Slow boots' : 'No boots',
      pass,
      want: want.moveSpeed > 0 ? `${want.moveSpeed}% on boots` : 'nothing asked yet',
      text: want.moveSpeed <= 0
        ? 'Not needed yet.'
        : !boots ? (o.unseen ? 'Rook has not seen your boots. Hover them in game and copy them, then say you are wearing them.' : 'No boots on.') : pass ? `${Math.round(speed)}% on your boots, which is enough here (${want.moveSpeed}%).` : `${Math.round(speed)}% on your boots. Aim for ${want.moveSpeed}%.`,
      why: 'Faster feet get you out of what is about to hit you, and through the campaign sooner.',
      fix: 'Look for boots with increased Movement Speed.',
      action: 'get faster boots',
      slot: 'boots',
    };
  }

  const order = (Array.isArray(data.order) ? data.order : Object.keys(made)).filter((id) => made[id]);
  const lines = order.map((id) => made[id]);
  const buildLevel = num(o.buildLevel);
  return {
    stage: { id: stageId, name: stage ? stage.name : stageId },
    lines,
    next: lines.find((l) => l.pass === false) || null,
    passed: lines.filter((l) => l.pass === true).length,
    known: lines.filter((l) => l.pass !== null).length,
    // The build file is older than the character: its totals may be behind.
    stale: buildLevel !== null && level !== null && level > buildLevel ? { buildLevel, level } : null,
  };
}

module.exports = { checklist, stageFor };
