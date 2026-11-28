'use strict';

/**
 * The crafting coach.
 *
 * A recipe is an ordered list of rules. Each time the player copies the item
 * (Ctrl+Alt+C), the coach works out the facts about it and gives the advice
 * of the first rule whose conditions all hold. Because advice is decided from
 * the item's actual state, it stays right even if a step is skipped, repeated
 * or done out of order.
 *
 * The coach only ever tells the player what to do. It never clicks anything.
 */

const { expandStat } = require('./text');

function itemFacts(item, weights) {
  const w = weights || {};
  const hasWeights = Object.values(w).some((v) => v > 0);
  const explicit = item.mods.filter((g) => g.kind === 'explicit');
  let wanted = 0;
  for (const group of explicit) {
    if (group.lines.some((line) => lineIsWanted(line, w))) wanted += 1;
  }
  const mods = explicit.length;
  const a = item.affixes || {};
  return {
    rarity: item.rarity,
    isEquipment: Boolean(item.family) && item.family !== 'flask' && item.family !== 'charm',
    corrupted: Boolean(item.flags.corrupted),
    mirrored: Boolean(item.flags.mirrored),
    unidentified: Boolean(item.flags.unidentified),
    advanced: Boolean(a.known),
    mods,
    prefixes: a.prefixes,
    suffixes: a.suffixes,
    openPrefixes: a.openPrefixes,
    openSuffixes: a.openSuffixes,
    open: a.open === null || a.open === undefined ? 0 : a.open,
    hasWeights,
    wanted,
    unwanted: mods - wanted,
    badOdds: mods > 0 ? Math.round(((mods - wanted) / mods) * 100) : 0,
    itemLevel: item.itemLevel,
    quality: item.quality || 0,
    fractured: explicit.filter((g) => g.fractured).length,
    desecrated: explicit.filter((g) => g.desecrated).length,
  };
}

/** A modifier line counts as wanted when it, or a stat it splits into, has a positive weight. */
function lineIsWanted(line, weights) {
  if (weights[line.key] > 0) return true;
  return expandStat(line).some((s) => weights[s.key] > 0);
}

function testCondition(expected, actual) {
  if (expected === null || typeof expected !== 'object') return actual === expected;
  if (Array.isArray(expected)) return expected.includes(actual);
  for (const [op, value] of Object.entries(expected)) {
    if (actual === null || actual === undefined) return false;
    if (op === 'lt' && !(actual < value)) return false;
    if (op === 'lte' && !(actual <= value)) return false;
    if (op === 'gt' && !(actual > value)) return false;
    if (op === 'gte' && !(actual >= value)) return false;
    if (op === 'eq' && actual !== value) return false;
    if (op === 'ne' && actual === value) return false;
    if (op === 'in' && !(Array.isArray(value) && value.includes(actual))) return false;
  }
  return true;
}

function matches(when, facts) {
  for (const [name, expected] of Object.entries(when || {})) {
    if (!testCondition(expected, facts[name])) return false;
  }
  return true;
}

function fill(template, facts) {
  if (!template) return '';
  return String(template).replace(/\{(\w+)\}/g, (whole, name) => {
    const v = facts[name];
    return v === null || v === undefined ? '?' : String(v);
  });
}

/**
 * @param {object} recipe one entry of data/recipes.json
 * @param {object} item parsed item
 * @param {Record<string, number>} [weights] the build's stat weights
 * @returns {{status: string, step: number|null, use: string|null, say: string, detail: string, facts: object, ruleIndex: number}}
 */
function advise(recipe, item, weights) {
  const facts = itemFacts(item, weights);
  const rules = recipe.rules || [];
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    if (!matches(rule.when, facts)) continue;
    return {
      status: rule.status || 'act',
      step: Number.isInteger(rule.step) ? rule.step : null,
      use: rule.use || null,
      say: fill(rule.say, facts),
      detail: fill(rule.detail, facts),
      facts,
      ruleIndex: i,
    };
  }
  return {
    status: 'stop',
    step: null,
    use: null,
    say: 'This recipe has nothing to say about that item.',
    detail: '',
    facts,
    ruleIndex: -1,
  };
}

/** Basic sanity check so a hand-edited recipes file fails loudly, not strangely. */
function validateRecipes(recipes) {
  const problems = [];
  if (!Array.isArray(recipes)) return ['The recipes file must contain a list.'];
  const ids = new Set();
  recipes.forEach((r, index) => {
    const where = r && r.id ? `Recipe "${r.id}"` : `Recipe #${index + 1}`;
    if (!r || typeof r !== 'object') return problems.push(`${where} is not an object.`);
    if (!r.id || !r.name) problems.push(`${where} needs an id and a name.`);
    if (ids.has(r.id)) problems.push(`${where} uses an id that is already taken.`);
    ids.add(r.id);
    if (!Array.isArray(r.steps) || !r.steps.length) problems.push(`${where} needs a list of steps.`);
    if (!Array.isArray(r.rules) || !r.rules.length) problems.push(`${where} needs a list of rules.`);
    (r.rules || []).forEach((rule, i) => {
      if (!rule.say) problems.push(`${where}, rule ${i + 1} has nothing to say.`);
      if (Number.isInteger(rule.step) && (rule.step < 0 || rule.step >= (r.steps || []).length)) {
        problems.push(`${where}, rule ${i + 1} points at a step that does not exist.`);
      }
    });
    return undefined;
  });
  return problems;
}

/**
 * Which recipe fits an item the player has just copied, before they have
 * picked one. Null when the coach has nothing to offer for it.
 * @param {Array<{id: string}>} recipes
 * @param {object} item parsed item
 * @returns {{id: string, why: string}|null}
 */
function suggestRecipe(recipes, item) {
  if (!item) return null;
  const facts = itemFacts(item, {});
  if (!facts.isEquipment || facts.unidentified || facts.corrupted || facts.mirrored || facts.rarity === 'Unique') return null;
  const has = (id) => (recipes || []).some((r) => r.id === id);
  if ((facts.rarity === 'Normal' || facts.rarity === 'Magic') && has('ladder')) {
    return { id: 'ladder', why: `It is a ${facts.rarity} item, so it can be built up one Modifier at a time.` };
  }
  if (facts.rarity === 'Rare') {
    if ((!facts.advanced || facts.open > 0) && has('fill')) {
      return { id: 'fill', why: facts.advanced ? 'It is Rare and still has room for more Modifiers.' : 'It is Rare. Rook can check whether it has room for more Modifiers.' };
    }
    if (has('swap')) return { id: 'swap', why: 'It is Rare and every Modifier slot is used.' };
  }
  return null;
}

/** "Room for 2 more: 1 Prefix, 1 Suffix." Null when the item's empty Modifiers are not known. */
function roomLine(facts) {
  if (facts.rarity === 'Normal') return 'No Modifiers yet. As a Rare item it can hold up to 3 Prefixes and 3 Suffixes.';
  if (!facts.advanced) return null;
  if (facts.rarity === 'Magic' && !facts.open) return 'Full as a Magic item. Made Rare, it has room for more.';
  const p = facts.openPrefixes || 0;
  const x = facts.openSuffixes || 0;
  if (p + x === 0) return 'No room left: every Prefix and Suffix is used.';
  const parts = [];
  if (p) parts.push(`${p} ${p === 1 ? 'Prefix' : 'Prefixes'}`);
  if (x) parts.push(`${x} ${x === 1 ? 'Suffix' : 'Suffixes'}`);
  return `Room for ${p + x} more: ${parts.join(', ')}.`;
}

// What each kind of Modifier tends to give, in a line. True of most equipment; weapons and jewellery vary.
const AFFIX_HINT = 'Prefixes are mostly Life, defences and damage. Suffixes are mostly Resistances, attributes and speed.';

/**
 * The coach's reading of an item before any recipe is picked: is it worth
 * crafting on, and if so, what is the one next thing to do.
 *
 * @param {object|null} item parsed item, as last copied
 * @param {object} o
 * @param {Array<object>} o.recipes
 * @param {object} o.weights
 * @param {object|null} o.comparison how it compares with what is worn, if it was compared
 * @param {string|null} o.slotLabel
 * @param {number|null} o.level the character's level
 * @returns {null|{verdict: 'craft'|'skip'|'done', headline: string, why: string, next: string|null, use: string|null, detail: string|null, room: string|null, hint: string|null, stop: string|null, recipeId: string|null}}
 */
function coachVerdict(item, o) {
  if (!item) return null;
  const opts = o || {};
  const facts = itemFacts(item, opts.weights || {});
  const slot = opts.slotLabel ? opts.slotLabel.toLowerCase() : 'gear';
  const base = { next: null, use: null, detail: null, room: null, hint: null, stop: null, recipeId: null };
  const skip = (why) => ({ ...base, verdict: 'skip', headline: 'Not worth it', why });

  if (!facts.isEquipment) return { ...base, verdict: 'skip', headline: 'Not something to craft on', why: 'The coach works on equipment: Weapons, Armour and Jewellery.' };
  if (facts.unidentified) return { ...base, verdict: 'skip', headline: 'Identify it first', why: 'Identify the item, then copy it again.' };
  if (facts.corrupted) return skip('It is Corrupted, and Corrupted items cannot be changed again.');
  if (facts.mirrored) return skip('It is Mirrored, and Mirrored items cannot be changed.');

  const cmp = opts.comparison;
  const better = Boolean(cmp && cmp.verdict === 'upgrade' && !cmp.kept);
  const room = roomLine(facts);
  if (facts.rarity === 'Unique') {
    return better
      ? { ...base, verdict: 'done', headline: 'Finished: wear it', why: `It beats your ${slot} as it is. A Unique takes no more Modifiers.` }
      : { ...base, verdict: 'skip', headline: 'Nothing to craft', why: 'A Unique item takes no more Modifiers. What it has is what it is.' };
  }

  const suggestion = suggestRecipe(opts.recipes, item);
  const recipe = suggestion ? (opts.recipes || []).find((r) => r.id === suggestion.id) : null;
  const advice = recipe ? advise(recipe, item, opts.weights || {}) : null;
  const hasRoom = !facts.advanced || facts.open > 0 || facts.rarity !== 'Rare';

  if (better) {
    return {
      ...base,
      verdict: 'done',
      headline: 'Finished: wear it',
      why: `It already beats your ${slot}.`,
      room,
      stop: hasRoom && facts.advanced ? 'Stop here, or add to it knowing each orb is a gamble on what it rolls.' : 'Stop: there is nothing more to add.',
    };
  }
  if (!hasRoom) return { ...skip(`Every Modifier slot is used and it does not beat your ${slot}.`), room };

  const low = Number.isFinite(facts.itemLevel) && Number.isFinite(opts.level) && facts.itemLevel < opts.level - 10;
  if (low) return { ...skip(`Its Item Level is ${facts.itemLevel} and you are level ${opts.level}. Modifiers it can roll are too weak for you now.`), room };
  if (facts.hasWeights && facts.mods >= 3 && facts.wanted === 0) return { ...skip('None of its Modifiers help your build, and there are too many to replace cheaply.'), room };
  if (!advice || advice.status === 'stop' || advice.status === 'restart') {
    return { ...skip(advice ? advice.say : 'The coach has no route for this item.'), room };
  }
  if (advice.status === 'done') {
    return { ...base, verdict: 'done', headline: 'Finished', why: advice.say, room, stop: `It does not beat your ${slot}, so keep what you wear.` };
  }
  return {
    ...base,
    verdict: 'craft',
    headline: 'Worth crafting',
    why: facts.wanted > 0 ? `${facts.wanted} of its ${facts.mods} Modifiers ${facts.wanted === 1 ? 'helps' : 'help'} your build, and it has room for more.` : 'It has room for Modifiers and a base worth trying.',
    next: advice.say,
    use: advice.use,
    detail: advice.detail || null,
    room,
    hint: room && facts.open > 0 ? AFFIX_HINT : null,
    stop: `Stop as soon as it beats your ${slot}. Copy it again after each orb and Rook says when.`,
    recipeId: recipe.id,
  };
}

module.exports = { itemFacts, advise, matches, validateRecipes, suggestRecipe, coachVerdict };
