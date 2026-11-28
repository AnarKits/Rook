'use strict';

/**
 * The Crafting coach's plans: for a copied item, the one way to make it better (or to build it
 * from a plain base), step by step, with what each orb costs; and for the gear worn, which piece
 * to craft next and on what base.
 *
 * What can roll comes from data/crafting.json (Path of Building's data: which Modifiers roll on
 * which base, at what Item Level, in which tiers). Path of Exile 2's data does not say how likely
 * each Modifier is, so nothing here gives odds: the plans are rules, and the detail view counts
 * what can roll and what the build wants. A player who wants the odds is pointed to Craft of Exile.
 *
 * Orbs, as the game has them:
 *   Orb of Transmutation  Normal -> Magic, one Modifier
 *   Orb of Augmentation   adds a Modifier to a Magic item with room
 *   Regal Orb             Magic -> Rare, adds a Modifier
 *   Exalted Orb           adds a Modifier to a Rare item with room
 *   Essence               Magic -> Rare, adds the Essence's own Modifier (Lesser, plain, Greater)
 *   Chaos Orb             Rare: removes a random Modifier and adds a new one
 */

const { expandStat } = require('./text');
const { baseOf } = require('./craft-cost');

const RARE = { prefix: 3, suffix: 3 };
const MAGIC = { prefix: 1, suffix: 1 };

const DOES = {
  'Orb of Transmutation': 'Makes it Magic, with one Modifier.',
  'Orb of Augmentation': 'Adds a second Modifier.',
  'Regal Orb': 'Makes it Rare and adds a Modifier.',
  'Exalted Orb': 'Adds one Modifier.',
  'Chaos Orb': 'Swaps one Modifier, at random, for a new random one.',
};

// A Modifier counts as one the build wants when it is worth at least this share of the best that can roll.
const WANTED_SHARE = 0.3;

// ------------------------------------------------------------------ the data

/** Ready-to-use tables from data/crafting.json: base names longest first, Modifiers by group. */
function prepare(data) {
  if (!data || !data.bases || !data.mods) return null;
  if (data._ready) return data._ready;
  const names = Object.keys(data.bases).sort((a, b) => b.length - a.length);
  const mods = Object.entries(data.mods).map(([id, m]) => ({ id, ...m, ranges: m.lines.map((l) => rangesOf(l.text)) }));
  const byGroup = new Map();
  for (const m of mods) {
    const key = `${m.type}|${m.group}|${m.lines.map((l) => l.key).join('&')}`;
    if (!byGroup.has(key)) byGroup.set(key, []);
    byGroup.get(key).push(m);
    m.family = key;
  }
  const byKeys = new Map();
  for (const m of mods) {
    const sig = m.lines.map((l) => l.key).join('&');
    if (!byKeys.has(sig)) byKeys.set(sig, []);
    byKeys.get(sig).push(m);
  }
  const ready = { data, names, mods, byGroup, byKeys };
  Object.defineProperty(data, '_ready', { value: ready, enumerable: false });
  return ready;
}

/** "(5-8)" pairs in a Modifier's text, in order; a plain number stands for itself. */
function rangesOf(text) {
  const out = [];
  const re = /\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)|(-?\d+(?:\.\d+)?)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[3] !== undefined) out.push([Number(m[3]), Number(m[3])]);
    else out.push([Number(m[1]), Number(m[2])]);
  }
  return out;
}

/** The base an item is made on, by name. Magic items carry their Modifiers' names around the base's. */
function findBase(item, ready) {
  if (!item || !ready) return null;
  const tries = [baseOf(item), item.baseType, item.name].filter(Boolean).map(String);
  for (const t of tries) if (ready.data.bases[t]) return { name: t, ...ready.data.bases[t] };
  for (const t of tries) {
    const name = ready.names.find((n) => t.includes(n));
    if (name) return { name, ...ready.data.bases[name] };
  }
  return null;
}

/** How a Modifier rolls on a base: the first tag of its list the base has decides. */
function weightOn(mod, tags) {
  for (const [tag, w] of mod.weights) if (tags.has(tag)) return w;
  return 0;
}

/** Every Modifier that can roll on this base at this Item Level. */
function poolFor(base, itemLevel, ready) {
  const tags = new Set(base.tags);
  const lvl = Number.isFinite(itemLevel) ? itemLevel : 100;
  return ready.mods.filter((m) => m.level <= lvl && weightOn(m, tags) > 0);
}

/** A Modifier's tiers on this base: Tier 1 is the best, the one needing the highest Item Level. */
function tiersOn(mod, base, ready) {
  const tags = new Set(base.tags);
  return ready.byGroup.get(mod.family).filter((m) => weightOn(m, tags) > 0).sort((a, b) => b.level - a.level);
}

// ------------------------------------------------------------------ what a Modifier is worth

/**
 * What one Modifier is worth to the build, in the Gear checker's points: its stats times their
 * weights, with a weapon's or armour's own numbers turned into damage or defence on this base.
 */
function modWorth(mod, weights, base) {
  if (!weights) return 0;
  let v = 0;
  for (const line of mod.lines) {
    const value = line.value;
    if (mod.local && base.weapon) {
      const avg = (base.weapon.min + base.weapon.max) / 2;
      const aps = base.weapon.aps || 1;
      if (/^adds # to # physical damage$/.test(line.key)) { v += value * aps * (weights['@pdps'] || 0); continue; }
      if (/^adds # to # (fire|cold|lightning) damage$/.test(line.key)) { v += value * aps * (weights['@edps'] || 0); continue; }
      if (line.key === '#% increased physical damage') { v += (avg * value) / 100 * aps * (weights['@pdps'] || 0); continue; }
      if (line.key === '#% increased attack speed') { v += (avg * aps * value) / 100 * (weights['@pdps'] || 0); continue; }
    }
    if (mod.local && base.defences) {
      const d = base.defences;
      const pairs = [['armour', '@armour'], ['evasion rating', '@evasion'], ['evasion', '@evasion'], ['energy shield', '@energyShield']];
      let done = false;
      for (const [word, w] of pairs) {
        if (line.key === `# to ${word}` || line.key === `# to maximum ${word}`) { v += value * (weights[w] || 0); done = true; break; }
        if (line.key === `#% increased ${word}`) {
          const baseValue = w === '@armour' ? d.armour : w === '@evasion' ? d.evasion : d.energyShield;
          v += ((baseValue || 0) * value) / 100 * (weights[w] || 0);
          done = true;
          break;
        }
      }
      if (done) continue;
    }
    for (const s of expandStat({ key: line.key, value })) v += (weights[s.key] || 0) * s.value;
  }
  return v;
}

// ------------------------------------------------------------------ reading the item

/**
 * The item's own Modifiers, each matched to the Modifier in the data it came from: Prefix or
 * Suffix, its tier, and what it is worth. A Modifier Rook cannot place is kept with type null.
 */
function readMods(item, base, ready, weights) {
  const tags = new Set(base.tags);
  const out = [];
  for (const g of item.mods || []) {
    if (g.kind !== 'explicit') continue;
    const sig = g.lines.map((l) => l.key).join('&');
    let found = (ready.byKeys.get(sig) || []).filter((m) => weightOn(m, tags) > 0 && (!g.affix || m.type === g.affix));
    // The tier whose ranges hold the rolled numbers; otherwise the nearest one.
    const miss = (m) => {
      let d = 0;
      g.lines.forEach((l, n) => {
        const r = m.ranges[n] || [];
        (l.values || []).forEach((v, k) => {
          if (!r[k]) return;
          const lo = Math.min(...r[k].map(Math.abs));
          const hi = Math.max(...r[k].map(Math.abs));
          const a = Math.abs(v);
          d += a < lo ? lo - a : a > hi ? a - hi : 0;
        });
      });
      return d;
    };
    const mod = found.map((m) => ({ m, d: miss(m) })).sort((a, b) => a.d - b.d || b.m.level - a.m.level).map((x) => x.m)[0] || null;
    const text = g.lines.map((l) => l.text).join(', ');
    if (!mod) {
      out.push({ text, type: g.affix || null, tier: g.tier || null, tiers: null, worth: null, group: null });
      continue;
    }
    const tiers = tiersOn(mod, base, ready);
    out.push({
      text,
      type: mod.type,
      tier: g.tier || tiers.indexOf(mod) + 1 || null,
      tiers: tiers.length,
      worth: modWorth(mod, weights, base),
      group: mod.group,
    });
  }
  return out;
}

// ------------------------------------------------------------------ the plan

const step = (orb, book, extra = {}) => ({
  orb,
  does: extra.does || DOES[orb] || '',
  each: book && Number.isFinite(book.each[orb === 'Essence' || /Essence/.test(orb) ? 'Essence' : orb]) ? book.each[/Essence/.test(orb) ? 'Essence' : orb] : null,
  count: extra.count || 1,
  check: extra.check || null,
});

function total(steps) {
  let sum = 0;
  const unpriced = [];
  for (const s of steps) {
    if (Number.isFinite(s.each)) sum += s.each * s.count;
    else unpriced.push(s.orb);
  }
  return { sum: Math.round(sum * 100) / 100, unpriced: [...new Set(unpriced)] };
}

/** The best Essence for this base: the one whose Modifier the build values most, at or under the level given. */
function bestEssence(base, ready, weights, level, best) {
  if (!weights || !ready.data.essences) return null;
  let pick = null;
  for (const e of ready.data.essences) {
    const modId = e.mods[base.type] || (base.subType && e.mods[base.subType]) || null;
    if (!modId || e.level > (Number.isFinite(level) ? level : 100)) continue;
    const mod = ready.data.mods[modId] ? { id: modId, ...ready.data.mods[modId] } : null;
    // Essence Modifiers are not rolled by orbs, so the data may keep them apart; their text is enough to value them.
    const lines = mod ? mod.lines : null;
    if (!lines) continue;
    const worth = modWorth({ ...mod, ranges: [] }, weights, base);
    if (worth <= 0) continue;
    if (!pick || worth > pick.worth) pick = { name: e.name, worth, text: lines.map((l) => l.text).join(', ') };
    pick.say = `“${pick.text}”`;
  }
  // Only worth the detour when it brings something among the best the item can have.
  return pick && best > 0 && pick.worth >= best * 0.6 ? pick : null;
}

/**
 * The plan for one item.
 *
 * @param {object} item a parsed item
 * @param {{data: object, weights?: object|null, book?: object|null, level?: number|null, copyKeys?: string}} o
 *   data: data/crafting.json; weights: the build's stat weights; book: priceBook(); level: the character's level
 * @returns {object} { kind, headline, why, steps, total, stop, detail }
 *   kind: build (plain base), improve, finished, restart, cannot, unknown
 */
function planFor(item, o) {
  const ready = prepare(o.data);
  const book = o.book || null;
  const weights = o.weights && Object.values(o.weights).some((w) => w > 0) ? o.weights : null;
  const flags = item && item.flags ? item.flags : {};
  const name = item ? item.name || item.baseType : '';
  const cannot = (why) => ({ kind: 'cannot', headline: 'Rook has no plan for this one.', why, steps: [], total: null, stop: null, detail: null });

  if (!item) return null;
  if (!ready) return cannot('Rook’s crafting data is missing.');
  if (flags.unidentified) return cannot('Identify it first, then copy it again.');
  if (flags.corrupted) return cannot('It is Corrupted: orbs cannot change it any more.');
  if (flags.mirrored) return cannot('Mirrored items cannot be changed.');
  if (item.rarity === 'Unique') return cannot('Unique items keep the Modifiers they come with: orbs do not build them.');
  const base = findBase(item, ready);
  if (!base) return { kind: 'unknown', headline: 'Rook does not know this base.', why: 'He plans for weapons, armour, jewellery and quivers. If this is one of those, his data may be older than the game.', steps: [], total: null, stop: null, detail: null };

  // A plain Ctrl+C copy lists lines, not Modifiers: one Modifier can be two lines, and two can share one.
  // The plan rests on how many there are, so it is not made from a count that may be wrong.
  if ((item.rarity === 'Magic' || item.rarity === 'Rare') && !item.advanced) {
    return { ...cannot(`A plain Ctrl+C copy does not show where one Modifier ends and the next begins, so Rook cannot count the empty ones. Hover the item and press ${o.copyKeys || 'Ctrl+Alt+C'} instead.`), headline: 'Rook needs the detailed copy.' };
  }

  const ilvl = Number.isFinite(item.itemLevel) ? item.itemLevel : null;
  const pool = poolFor(base, ilvl, ready);
  const have = readMods(item, base, ready, weights);
  const haveGroups = new Set(have.map((m) => m.group).filter(Boolean));
  const open = pool.filter((m) => !haveGroups.has(m.group));
  const best = Math.max(0, ...pool.map((m) => modWorth(m, weights, base)));
  const wantedBar = best * WANTED_SHARE;
  const isWanted = (worth) => weights && Number.isFinite(worth) && worth > 0 && worth >= wantedBar;
  for (const m of have) m.wanted = isWanted(m.worth);

  const used = { prefix: have.filter((m) => m.type === 'prefix').length, suffix: have.filter((m) => m.type === 'suffix').length };
  const unplaced = have.filter((m) => !m.type).length;
  const wantedHave = have.filter((m) => m.wanted).length;
  const unwantedHave = weights ? have.filter((m) => !m.wanted).length : 0;
  const detail = detailFor({ item, base, ready, pool, open, have, used, weights, ilvl, isWanted });
  const plan = (kind, headline, why, steps, stop) => {
    const t = steps.length ? total(steps) : null;
    return { kind, headline, why, steps, total: t, stop, detail, base: base.name, wanted: wantedHave, mods: have.length };
  };
  const recheck = 'Copy the item again after each orb: Rook follows along and changes the plan if it goes wrong.';

  if (item.rarity === 'Normal') {
    const essence = bestEssence(base, ready, weights, o.level || ilvl, best);
    if (essence) {
      return plan('build', `Build it with ${essence.name}`, `The Essence guarantees ${essence.say}, among the best a ${base.name} can have for you.`, [
        step('Orb of Transmutation', book),
        step('Orb of Augmentation', book),
        step(essence.name, book, { does: `Makes it Rare and adds ${essence.say}.` }),
        step('Exalted Orb', book, { count: 3, does: 'Each adds one Modifier, until all six are filled.' }),
      ], recheck);
    }
    return plan('build', `Build this ${base.name} into a Rare`, 'The plain way: one Modifier at a time, starting again cheaply if the first two are no use.', [
      step('Orb of Transmutation', book),
      step('Orb of Augmentation', book, { check: weights ? 'If neither Modifier helps your build, stop here and start on another base: it costs less than going on.' : null }),
      step('Regal Orb', book),
      step('Exalted Orb', book, { count: 3, does: 'Each adds one Modifier, until all six are filled.' }),
    ], recheck);
  }

  if (item.rarity === 'Magic') {
    if (weights && have.length && wantedHave === 0) {
      return plan('restart', 'Start again on another base', `${have.length === 1 ? 'Its one Modifier does not help' : 'Neither Modifier on it helps'} your build. A fresh ${base.name} and an Orb of Transmutation cost less than building on this.`, [], null);
    }
    const steps = [];
    if (have.length < 2) steps.push(step('Orb of Augmentation', book));
    const essence = bestEssence(base, ready, weights, o.level || ilvl, best);
    if (essence) steps.push(step(essence.name, book, { does: `Makes it Rare and adds ${essence.say}.` }));
    else steps.push(step('Regal Orb', book));
    steps.push(step('Exalted Orb', book, { count: 3, does: 'Each adds one Modifier, until all six are filled.' }));
    return plan('improve', 'Make it Rare and fill it', wantedHave ? `It already has ${wantedHave === 1 ? 'a Modifier' : 'Modifiers'} your build wants: a good start.` : 'A good start for a Rare.', steps, recheck);
  }

  // Rare
  const filled = have.length;
  const room = Math.max(0, RARE.prefix + RARE.suffix - filled);
  if (room > 0) {
    const sides = unplaced ? `${room} more` : [RARE.prefix - used.prefix > 0 ? `${RARE.prefix - used.prefix} Prefix` : null, RARE.suffix - used.suffix > 0 ? `${RARE.suffix - used.suffix} Suffix` : null].filter(Boolean).join(' and ');
    return plan('improve', `Fill the ${room === 1 ? 'last Modifier' : `${room} empty Modifiers`}`, `It has room for ${sides} Modifier${room === 1 ? '' : 's'}${wantedHave ? `, and ${wantedHave} of its ${filled} already ${wantedHave === 1 ? 'suits' : 'suit'} your build` : ''}.`, [
      step('Exalted Orb', book, { count: room, does: room === 1 ? 'Adds the last Modifier.' : 'Each adds one Modifier.' }),
    ], room > 1 ? recheck : null);
  }
  if (weights && unwantedHave >= 2) {
    return plan('finished', 'It is full', `${unwantedHave} of its ${filled} Modifiers do nothing for your build. Past this point crafting is a gamble.`, [
      step('Chaos Orb', book, { check: 'Only if you want to gamble: it removes one Modifier at random, which may be one your build wants, and the new Modifier is random too.' }),
    ], 'Usually better: keep it and look for an upgrade in the Gear checker.');
  }
  return plan('finished', 'Finished', weights ? 'Every Modifier slot is used, and nearly all suit your build. Nothing cheap makes it better.' : 'Every Modifier slot is used.', [], null);
}

/** The detail view: Prefix and Suffix room, each Modifier's tier, and what can still roll. */
function detailFor({ item, base, ready, open, have, used, weights, ilvl, isWanted }) {
  const max = item.rarity === 'Rare' || item.rarity === 'Normal' ? RARE : MAGIC;
  const tags = new Set(base.tags);
  // One line per kind of Modifier that can still roll: its best tier at this Item Level.
  const groups = new Map();
  for (const m of open) {
    const k = m.family;
    const cur = groups.get(k);
    if (!cur || m.level > cur.level) groups.set(k, m);
  }
  const canRoll = [...groups.values()].map((m) => {
    const tiers = ready.byGroup.get(m.family).filter((x) => weightOn(x, tags) > 0).sort((a, b) => b.level - a.level);
    const tier = tiers.indexOf(m) + 1;
    const better = tier > 1 ? tiers[0] : null;
    const worth = modWorth(m, weights, base);
    return {
      text: m.lines.map((l) => l.text).join(', '),
      type: m.type,
      tier,
      tiers: tiers.length,
      topNeeds: better ? better.level : null,
      worth: Math.round(worth * 10) / 10,
      wanted: Boolean(isWanted(worth)),
    };
  }).sort((a, b) => (b.wanted - a.wanted) || (b.worth - a.worth) || a.text.localeCompare(b.text));
  const count = (type) => {
    const list = canRoll.filter((c) => c.type === type);
    return { all: list.length, wanted: list.filter((c) => c.wanted).length };
  };
  return {
    base: base.name,
    itemLevel: ilvl,
    prefixes: { used: used.prefix, max: max.prefix },
    suffixes: { used: used.suffix, max: max.suffix },
    have: have.map((m) => ({ text: m.text, type: m.type, tier: m.tier, tiers: m.tiers, wanted: Boolean(m.wanted) })),
    canRoll,
    counts: { prefix: count('prefix'), suffix: count('suffix') },
    hasWeights: Boolean(weights),
  };
}

// ------------------------------------------------------------------ what to craft next

const SLOT_TYPES = { helmet: 'Helmet', body: 'Body Armour', gloves: 'Gloves', boots: 'Boots', belt: 'Belt', amulet: 'Amulet', ring1: 'Ring', ring2: 'Ring' };
const DEFENCE_TAGS = ['str_armour', 'dex_armour', 'int_armour', 'str_dex_armour', 'str_int_armour', 'dex_int_armour', 'str_dex_int_armour'];

/**
 * The base to build a new piece for a slot on: the same kind as what is worn there (the same
 * defence for armour), the highest the character can wear.
 */
function baseForSlot(slotKey, worn, level, data) {
  const ready = prepare(data);
  if (!ready) return null;
  const wornBase = worn ? findBase(worn, ready) : null;
  const type = wornBase ? wornBase.type : SLOT_TYPES[slotKey];
  if (!type) return null;
  const defence = wornBase ? wornBase.tags.find((t) => DEFENCE_TAGS.includes(t)) : null;
  const lvl = Number.isFinite(level) ? level : 100;
  let pick = null;
  for (const name of Object.keys(ready.data.bases)) {
    const b = ready.data.bases[name];
    if (b.type !== type || b.level > lvl) continue;
    if (defence && !b.tags.includes(defence)) continue;
    if (wornBase && wornBase.subType && b.subType && b.subType !== wornBase.subType) continue;
    if (!pick || b.level > pick.level) pick = { name, ...b };
  }
  return pick;
}

module.exports = { planFor, baseForSlot, prepare, findBase, poolFor, readMods, modWorth, weightOn, rangesOf, DOES, WANTED_SHARE };
