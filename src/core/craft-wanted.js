'use strict';

/**
 * "Choose the Modifiers you want": for the copied item and the Modifiers the player picks, the
 * most reliable way to get each, and how sure it is.
 *
 * How sure is said in two ways only, both of which the player can check:
 *   - "guaranteed", when an Essence adds the very Modifier (data/crafting.json, essences);
 *   - a count, "one of 14 Prefixes that can roll here", for an orb that adds a Modifier at random.
 * Path of Exile 2 does not publish how likely each Modifier is (every weight in Rook's data is
 * 0 or 1: can roll or cannot), so no chance, percentage or number of orbs is ever given.
 *
 * The orbs are the ones the plans in craft-plan.js already use, in the same order:
 *   Orb of Transmutation  Normal -> Magic, one Modifier
 *   Orb of Augmentation   adds a Modifier to a Magic item with room. A Magic item holds one Prefix
 *                         and one Suffix, so on one with a single Modifier it must roll the other side.
 *   Regal Orb             Magic -> Rare, adds a Modifier
 *   Essence               Magic -> Rare, adds the Essence's own Modifier (Lesser, plain, Greater only)
 *   Exalted Orb           adds a Modifier to a Rare item with room
 * Left out on purpose: Omens that hold an Exalted Orb to one side (the 1.0 patch notes of 7 Dec 2026
 * do not name them, so Rook cannot say they are still in the game), Perfect and the one-of-a-kind
 * Essences (they work on Rare items, differently), and Chaos Orbs (a swap at random is not a way to
 * get a chosen Modifier).
 *
 * Two parts: contextFor() reads the item against the crafting data, and routeFor() turns that and
 * the picks into the answer. routeFor() uses nothing outside itself, so the browser preview can
 * run the very same function (scripts/make-demo-fixtures.js writes it out as text).
 */

const { planFor, prepare, findBase, poolFor, readMods, modWorth, weightOn, WANTED_SHARE } = require('./craft-plan');

const RARE = { prefix: 3, suffix: 3 };
const PRICED = ['Orb of Transmutation', 'Orb of Augmentation', 'Regal Orb', 'Exalted Orb', 'Essence'];

/**
 * The Essences that make a Magic item Rare: the kinds that come as Lesser, plain and Greater.
 * The one-of-a-kind ones (Hysteria, Horror, the Abyss…) go on Rare items and are not used here.
 */
function tieredEssences(ready) {
  const all = ready.data.essences || [];
  const lesser = new Set(all.filter((e) => /^Lesser /.test(e.name)).map((e) => e.kind));
  return all.filter((e) => lesser.has(e.kind) && /^(Lesser |Greater )?Essence of /.test(e.name));
}

/**
 * What can be picked on this item, and all routeFor() needs to answer.
 *
 * @param {object} item a parsed item
 * @param {{data: object, weights?: object|null, book?: object|null, level?: number|null, copyKeys?: string}} o as for planFor
 * @returns {object|null} { ok: true, key, base, itemLevel, rarity, open, room, magicSide, options, prices }
 *   or { ok: false, headline, why } when there is no plan for the item
 */
function contextFor(item, o) {
  if (!item) return null;
  const plan = planFor(item, o);
  if (!plan || plan.kind === 'cannot' || plan.kind === 'unknown') {
    return { ok: false, headline: plan ? plan.headline : 'Rook has no plan for this one.', why: plan ? plan.why : '' };
  }
  const ready = prepare(o.data);
  const base = findBase(item, ready);
  const weights = o.weights && Object.values(o.weights).some((w) => w > 0) ? o.weights : null;
  const ilvl = Number.isFinite(item.itemLevel) ? item.itemLevel : null;
  const tags = new Set(base.tags);
  const pool = poolFor(base, ilvl, ready);
  const have = readMods(item, base, ready, weights);
  const haveGroups = new Set(have.map((m) => m.group).filter(Boolean));
  const used = { prefix: have.filter((m) => m.type === 'prefix').length, suffix: have.filter((m) => m.type === 'suffix').length };
  const unplaced = have.filter((m) => !m.type).length;
  // Whatever it is now, the item ends as a Rare: three Prefixes and three Suffixes.
  const room = Math.max(0, RARE.prefix + RARE.suffix - have.length);
  const open = { prefix: Math.min(room, Math.max(0, RARE.prefix - used.prefix)), suffix: Math.min(room, Math.max(0, RARE.suffix - used.suffix)) };
  const best = Math.max(0, ...pool.map((m) => modWorth(m, weights, base)));
  const tiersOf = (m) => ready.byGroup.get(m.family).filter((x) => weightOn(x, tags) > 0).sort((a, b) => b.level - a.level);

  // The Essence for each kind of Modifier, on this kind of item: the strongest the character and the
  // Item Level allow. (Held to the Item Level as an orb's roll is: an Essence missed, never one promised falsely.)
  const cap = Number.isFinite(o.level) && o.level > 0 ? o.level : Number.isFinite(ilvl) ? ilvl : 100;
  const essenceFor = new Map();
  for (const e of tieredEssences(ready)) {
    const id = (e.mods && (e.mods[base.type] || (base.subType && e.mods[base.subType]))) || null;
    const mod = id ? ready.data.mods[id] : null;
    if (!mod || e.level > cap || (ilvl !== null && mod.level > ilvl)) continue;
    const key = `${mod.type}|${mod.group}`;
    const cur = essenceFor.get(key);
    if (cur && cur.level >= mod.level) continue;
    const family = ready.mods.find((m) => m.id === id);
    const tiers = family ? tiersOf(family) : [];
    const tier = family ? tiers.indexOf(family) + 1 : 0;
    essenceFor.set(key, { name: e.name, text: mod.lines.map((l) => l.text).join(', '), level: mod.level, tier: tier || null, tiers: tier ? tiers.length : null });
  }

  // One row per kind of Modifier that can still roll: its best tier at this Item Level.
  const rows = new Map();
  for (const m of pool) {
    if (haveGroups.has(m.group)) continue;
    const cur = rows.get(m.family);
    if (!cur || m.level > cur.level) rows.set(m.family, m);
  }
  const magic = item.rarity === 'Normal' || item.rarity === 'Magic';
  const options = [...rows.values()].map((m) => {
    const tiers = tiersOf(m);
    const worth = modWorth(m, weights, base);
    const e = essenceFor.get(`${m.type}|${m.group}`) || null;
    return {
      id: m.family,
      text: m.lines.map((l) => l.text).join(', '),
      type: m.type,
      group: m.group,
      tier: tiers.indexOf(m) + 1,
      tiers: tiers.length,
      worth: Math.round(worth * 10) / 10,
      wanted: Boolean(weights && worth > 0 && worth >= best * WANTED_SHARE),
      // An Essence goes on a Magic item only: on a Rare it is named as the way missed.
      essence: e && magic ? { name: e.name, text: e.text, tier: e.tier, tiers: e.tiers } : null,
      essenceMissed: e && !magic ? e.name : null,
    };
  }).sort((a, b) => (b.wanted - a.wanted) || (b.worth - a.worth) || a.text.localeCompare(b.text));

  const prices = {};
  for (const orb of PRICED) prices[orb] = o.book && o.book.each && Number.isFinite(o.book.each[orb]) ? o.book.each[orb] : null;
  // A Magic item with one Modifier: an Orb of Augmentation must roll the other side.
  const magicSide = item.rarity === 'Magic' && have.length === 1 && !unplaced ? (used.prefix ? 'suffix' : 'prefix') : null;
  return {
    ok: true,
    key: `${base.name}|${ilvl === null ? '' : ilvl}`,
    base: base.name,
    itemLevel: ilvl,
    rarity: item.rarity,
    mods: have.length,
    open,
    room,
    magicSide,
    options,
    prices,
  };
}

/**
 * The way to the picked Modifiers. Uses nothing outside itself (see the note at the top).
 *
 * @param {object} ctx what contextFor() returned
 * @param {string[]} picks ids of the options wanted, in the order picked
 * @returns {object} { picks, refused, full, lines, steps, total, random, hedge, explain, after }
 *   lines: one per pick, { id, text, how: 'guaranteed' | 'count', say }
 *   steps: as a plan's, each with `chance`: what is sure or counted about it
 */
function routeFor(ctx, picks) {
  const explain = 'Rook counts the kinds of Modifier that can still roll on this base at its Item Level, leaving out the kinds already on it. A random orb gives one of them, and may give a lower tier than the best shown. Path of Exile 2 does not publish how likely each kind is, so Rook gives the count and never a chance. An Essence is different: it adds the Modifier it names every time, and it only goes on a Magic item. The count is of the item as it stands: copy it again after each orb and Rook counts afresh.';
  const empty = { picks: [], refused: [], full: { prefix: false, suffix: false }, lines: [], steps: [], total: null, random: false, hedge: null, explain, after: null };
  if (!ctx || !ctx.ok) return empty;
  const names = { prefix: ['Prefix', 'Prefixes'], suffix: ['Suffix', 'Suffixes'] };
  const say = (n, type) => `${n} ${names[type][n === 1 ? 0 : 1]}`;
  const quote = (text) => `“${text}”`;
  const rows = { prefix: ctx.options.filter((x) => x.type === 'prefix').length, suffix: ctx.options.filter((x) => x.type === 'suffix').length };

  // The picks that fit: each a kind that can roll, no two of one group, no more than the open slots.
  const chosen = [];
  const refused = [];
  const taken = { prefix: 0, suffix: 0 };
  for (const id of Array.isArray(picks) ? picks : []) {
    const opt = ctx.options.find((x) => x.id === id);
    if (!opt || chosen.includes(opt)) continue;
    const clash = chosen.find((c) => c.group === opt.group);
    if (clash) {
      refused.push({ id, text: opt.text, why: `${quote(opt.text)} and ${quote(clash.text)} are of one kind: an item holds only one of them.` });
      continue;
    }
    if (taken[opt.type] >= ctx.open[opt.type] || chosen.length >= ctx.room) {
      const left = Math.min(ctx.open[opt.type], ctx.room);
      refused.push({ id, text: opt.text, why: left ? `No room for ${quote(opt.text)}: this item has ${say(left, opt.type)} open, and you have chosen that many.` : `No room for ${quote(opt.text)}: this item has no open ${names[opt.type][0]}.` });
      continue;
    }
    taken[opt.type] += 1;
    chosen.push(opt);
  }
  const full = {
    prefix: taken.prefix >= ctx.open.prefix || chosen.length >= ctx.room,
    suffix: taken.suffix >= ctx.open.suffix || chosen.length >= ctx.room,
  };
  if (!chosen.length) return { ...empty, refused, full };

  const price = (orb) => (Number.isFinite(ctx.prices[/Essence/.test(orb) ? 'Essence' : orb]) ? ctx.prices[/Essence/.test(orb) ? 'Essence' : orb] : null);
  const steps = [];
  const step = (orb, does, extra) => steps.push({ orb, does, each: price(orb), count: 1, check: (extra && extra.check) || null, chance: (extra && extra.chance) || null });
  const rare = ctx.rarity === 'Rare';

  // One Essence at most: it is what makes the item Rare. It goes to the pick that is hardest to
  // meet at random (the side with more kinds to roll), the first picked when they are level.
  let viaEssence = null;
  if (!rare) {
    for (const c of chosen) {
      if (c.essence && (!viaEssence || rows[c.type] > rows[viaEssence.type])) viaEssence = c;
    }
  }
  const random = chosen.filter((c) => c !== viaEssence);

  // "one of 14 Prefixes" or, with both sides open, "one of 34 Modifiers (14 Prefixes and 20 Suffixes)".
  const pool = (sides, less) => {
    const n = { prefix: sides.includes('prefix') ? rows.prefix - (less === 'prefix' ? 1 : 0) : 0, suffix: sides.includes('suffix') ? rows.suffix - (less === 'suffix' ? 1 : 0) : 0 };
    if (sides.length === 1) return { n: n[sides[0]], of: (k) => `${k} ${n[sides[0]]} ${names[sides[0]][1]} that can roll here` };
    return { n: n.prefix + n.suffix, of: (k) => `${k} ${n.prefix + n.suffix} Modifiers that can roll here (${say(n.prefix, 'prefix')} and ${say(n.suffix, 'suffix')})` };
  };
  const counted = (list, p) => (list.length === 1 ? `${quote(list[0].text)} is ${p.of('one of')}.` : `${list.length} ${p.of('of the')} are ones you chose.`);

  const lines = new Map();
  if (ctx.rarity === 'Normal') step('Orb of Transmutation', 'Makes it Magic, with one Modifier.', viaEssence ? { check: 'An Essence only goes on a Magic item.' } : null);
  if (ctx.rarity === 'Normal') {
    step('Orb of Augmentation', 'Adds a second Modifier.');
  } else if (ctx.rarity === 'Magic' && ctx.mods < 2) {
    const side = ctx.magicSide;
    const mine = side ? random.filter((c) => c.type === side) : [];
    if (mine.length) {
      const p = pool([side]);
      step('Orb of Augmentation', 'Adds a second Modifier.', { chance: `A Magic item holds one Prefix and one Suffix, so this must roll a ${names[side][0]}. ${counted(mine, p)}` });
      for (const c of mine) lines.set(c.id, { how: 'count', say: `${quote(c.text)}: ${p.of('one of')}, with an Orb of Augmentation.` });
    } else {
      step('Orb of Augmentation', 'Adds a second Modifier.');
    }
  }
  if (viaEssence) {
    const e = viaEssence.essence;
    const tier = e.tier && e.tiers ? ` (Tier ${e.tier} of ${e.tiers})` : '';
    step(e.name, `Makes it Rare and adds ${quote(e.text)}.`, { chance: 'Guaranteed: an Essence always adds the Modifier it names.' });
    lines.set(viaEssence.id, { how: 'guaranteed', say: `${quote(e.text)}${tier}: guaranteed, with ${e.name}.` });
  } else if (!rare) {
    step('Regal Orb', 'Makes it Rare and adds a Modifier.');
  }
  if (random.length) {
    // On a Rare the sides with room are known; before that, a Rare made of it has room on both.
    const sides = rare ? ['prefix', 'suffix'].filter((t) => ctx.open[t] > 0) : ['prefix', 'suffix'];
    const p = pool(sides, viaEssence ? viaEssence.type : null);
    const tries = rare ? ctx.room : 3;
    step('Exalted Orb', 'Adds one Modifier, at random.', {
      chance: counted(random, p),
      check: `Each try costs 1 Exalted Orb, and how many it takes cannot be known. The item has room for ${tries} more Modifier${tries === 1 ? '' : 's'}, so ${tries === 1 ? 'one try' : `${tries} tries`} at most.`,
    });
    for (const c of random) {
      if (lines.has(c.id)) continue;
      const missed = c.essenceMissed
        ? ` ${c.essenceMissed} would guarantee one, but it only goes on a Magic item.`
        : c.essence ? ` ${c.essence.name} would guarantee one, but only one Essence goes on an item, and it is used above.` : '';
      lines.set(c.id, { how: 'count', say: `${quote(c.text)}: ${p.of('one of')}, with an Exalted Orb.${missed}` });
    }
  }

  let sum = 0;
  const unpriced = [];
  for (const s of steps) {
    if (Number.isFinite(s.each)) sum += s.each * s.count;
    else if (!unpriced.includes(s.orb)) unpriced.push(s.orb);
  }
  const anyRandom = random.length > 0;
  return {
    picks: chosen.map((c) => c.id),
    refused,
    full,
    lines: chosen.map((c) => ({ id: c.id, text: c.text, ...lines.get(c.id) })),
    steps,
    total: { sum: Math.round(sum * 100) / 100, unpriced },
    random: anyRandom,
    hedge: anyRandom ? 'The game does not publish how likely each Modifier is, so that is a count, not a chance.' : null,
    explain,
    after: steps.length > 1 || anyRandom ? 'Copy the item again after each orb: Rook counts afresh.' : null,
  };
}

/** The whole answer for one item and the picks made on it: what can be picked, and the way to the picks. */
function wantedFor(item, o, picks) {
  const ctx = contextFor(item, o);
  if (!ctx) return null;
  return { ...ctx, ...routeFor(ctx, picks) };
}

module.exports = { wantedFor, contextFor, routeFor };
