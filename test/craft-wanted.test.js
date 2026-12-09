'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseItemText } = require('../src/core/item-parser');
const { wantedFor, contextFor, routeFor } = require('../src/core/craft-wanted');
const { priceBook } = require('../src/core/craft-cost');
const craftingData = require('../data/crafting.json');
const orbPrices = require('../data/orb-prices.json');

const book = priceBook(orbPrices, {}, Date.parse('2026-11-22'));
const o = { data: craftingData, book, level: 40 };
const wanted = (text, picks = [], extra = {}) => wantedFor(parseItemText(text), { ...o, ...extra }, picks);

const NORMAL = 'Item Class: Gloves\nRarity: Normal\nRope Cuffs\n--------\nItem Level: 45';
const MAGIC = 'Item Class: Gloves\nRarity: Magic\nSuede Bracers of Light\n--------\nItem Level: 21\n--------\n{ Suffix Modifier "of Light" (Tier: 3) }\n10% increased Light Radius';
const RARE = 'Item Class: Gloves\nRarity: Rare\nGrim Grasp\nRope Cuffs\n--------\nItem Level: 45\n--------\n{ Prefix Modifier "Hale" (Tier: 6) }\n+25(20-29) to maximum Life\n{ Suffix Modifier "of the Pupil" (Tier: 4) }\n+12(11-14) to Intelligence';
const FULL_PREFIX = 'Item Class: Gloves\nRarity: Rare\nGrim Grasp\nRope Cuffs\n--------\nItem Level: 45\n--------\n{ Prefix Modifier "Hale" (Tier: 6) }\n+25(20-29) to maximum Life\n{ Prefix Modifier "Cobalt" (Tier: 6) }\n+30(25-34) to maximum Mana\n{ Prefix Modifier "Precise" (Tier: 8) }\n+40(33-60) to Accuracy Rating\n{ Suffix Modifier "of the Pupil" (Tier: 4) }\n+12(11-14) to Intelligence';

const id = (w, re) => {
  const opt = w.options.find((x) => re.test(x.text));
  assert.ok(opt, `an option like ${re}`);
  return opt.id;
};
const LIFE = /^\+\(\d+-\d+\) to maximum Life$/;
const MANA = /^\+\(\d+-\d+\) to maximum Mana$/;
const FIRE = /to Fire Resistance$/;
const SPEED = /increased Attack Speed$/;
const ACCURACY = /to Accuracy Rating$/;
/** Everything Rook says, without the Modifiers' own words (which hold "%" of their own). */
const said = (w) => JSON.stringify([w.lines.map((l) => l.say), w.steps.map((s) => [s.does, s.check, s.chance]), w.hedge, w.explain, w.after, w.refused.map((r) => r.why)]).replace(/“[^”]*”/g, '');

test('wanted Modifiers: what can be picked is one row for each kind that can still roll, with its best tier here', () => {
  const w = wanted(RARE);
  assert.equal(w.ok, true);
  assert.ok(w.options.length > 10);
  assert.equal(new Set(w.options.map((x) => x.id)).size, w.options.length, 'no kind twice');
  assert.ok(w.options.every((x) => (x.type === 'prefix' || x.type === 'suffix') && x.tier >= 1 && x.tier <= x.tiers));
  assert.deepEqual(w.open, { prefix: 2, suffix: 2 });
  assert.deepEqual([w.picks, w.steps, w.lines], [[], [], []], 'nothing picked, nothing advised');
});

test('wanted Modifiers: a kind already on the item is not offered', () => {
  const w = wanted(RARE);
  assert.ok(!w.options.some((x) => LIFE.test(x.text)), 'plain Life is on it');
  assert.ok(!w.options.some((x) => /^\+\(\d+-\d+\) to Intelligence$/.test(x.text)), 'Intelligence is on it');
  assert.ok(wanted(NORMAL).options.some((x) => LIFE.test(x.text)), 'on a plain base it is offered');
});

test('wanted Modifiers: an Essence is the way when one exists for the Modifier on this kind of item', () => {
  const w0 = wanted(MAGIC);
  const w = wanted(MAGIC, [id(w0, LIFE)]);
  assert.deepEqual(w.steps.map((s) => s.orb), ['Orb of Augmentation', 'Lesser Essence of the Body']);
  assert.equal(w.lines[0].how, 'guaranteed');
  assert.equal(w.lines[0].say, '“+(30-39) to maximum Life” (Tier 7 of 9): guaranteed, with Lesser Essence of the Body.');
  assert.equal(w.steps[1].does, 'Makes it Rare and adds “+(30-39) to maximum Life”.');
  assert.match(w.steps[1].chance, /^Guaranteed/);
  assert.equal(w.random, false);
  assert.equal(w.hedge, null, 'nothing to hedge when nothing is random');
  assert.equal(w.total.sum, 0.05 + orbPrices.prices.Essence);
  // From a plain base the item is made Magic first, as the coach's own plan does.
  const n = wanted(NORMAL, [id(wanted(NORMAL), LIFE)]);
  assert.deepEqual(n.steps.map((s) => s.orb), ['Orb of Transmutation', 'Orb of Augmentation', 'Essence of the Body']);
  // An Essence the character cannot have yet is not promised: the one below it is.
  const low = wanted(NORMAL, [id(wanted(NORMAL), LIFE)], { level: 14 });
  assert.equal(low.steps.find((s) => /Essence/.test(s.orb)).orb, 'Lesser Essence of the Body');
});

test('wanted Modifiers: only one Essence goes on an item; the other pick is tried at random and told so', () => {
  const w0 = wanted(NORMAL);
  const w = wanted(NORMAL, [id(w0, LIFE), id(w0, FIRE)]);
  assert.equal(w.steps.filter((s) => /Essence/.test(s.orb)).length, 1);
  assert.equal(w.steps.at(-1).orb, 'Exalted Orb');
  assert.deepEqual(w.lines.map((l) => l.how).sort(), ['count', 'guaranteed']);
  assert.match(w.lines.find((l) => l.how === 'count').say, /only one Essence goes on an item/);
});

test('wanted Modifiers: a random orb is given as a count of what can roll, never as a chance', () => {
  const w0 = wanted(RARE);
  const w = wanted(RARE, [id(w0, SPEED)]);
  const prefixes = w0.options.filter((x) => x.type === 'prefix').length;
  const suffixes = w0.options.filter((x) => x.type === 'suffix').length;
  assert.deepEqual(w.steps.map((s) => s.orb), ['Exalted Orb']);
  assert.equal(w.lines[0].how, 'count');
  assert.equal(w.lines[0].say, `“(11-13)% increased Attack Speed”: one of ${prefixes + suffixes} Modifiers that can roll here (${prefixes} Prefixes and ${suffixes} Suffixes), with an Exalted Orb.`);
  assert.equal(w.steps[0].chance, `“(11-13)% increased Attack Speed” is one of ${prefixes + suffixes} Modifiers that can roll here (${prefixes} Prefixes and ${suffixes} Suffixes).`);
  assert.match(w.steps[0].check, /Each try costs 1 Exalted Orb, and how many it takes cannot be known\. The item has room for 4 more Modifiers, so 4 tries at most\./);
  assert.equal(w.hedge, 'The game does not publish how likely each Modifier is, so that is a count, not a chance.');
  assert.equal(w.random, true);
  // With the Prefixes full, an Exalted Orb can only roll a Suffix: the count is of Suffixes alone.
  const f0 = wanted(FULL_PREFIX);
  const f = wanted(FULL_PREFIX, [id(f0, SPEED)]);
  const left = f0.options.filter((x) => x.type === 'suffix').length;
  assert.match(f.lines[0].say, new RegExp(`: one of ${left} Suffixes that can roll here, with an Exalted Orb\\.$`));
  // On a Rare an Essence is named as the way missed, not offered.
  const r = wanted(RARE, [id(w0, FIRE)]);
  assert.equal(r.lines[0].how, 'count');
  assert.match(r.lines[0].say, /Essence of Insulation would guarantee one, but it only goes on a Magic item\./);
  assert.ok(!r.steps.some((s) => /Essence/.test(s.orb)));
});

test('wanted Modifiers: on a Magic item with one Modifier, an Orb of Augmentation can only roll the other side', () => {
  const w0 = wanted(MAGIC);
  assert.equal(w0.magicSide, 'prefix');
  const prefixes = w0.options.filter((x) => x.type === 'prefix').length;
  const w = wanted(MAGIC, [id(w0, ACCURACY)]);
  assert.deepEqual(w.steps.map((s) => s.orb), ['Orb of Augmentation', 'Regal Orb', 'Exalted Orb']);
  assert.match(w.steps[0].chance, new RegExp(`this must roll a Prefix\\. “[^”]+” is one of ${prefixes} Prefixes that can roll here\\.`));
  assert.match(w.lines[0].say, new RegExp(`one of ${prefixes} Prefixes that can roll here, with an Orb of Augmentation\\.$`));
  // A Suffix cannot come from it: the item's one Suffix is taken while it is Magic.
  const s = wanted(MAGIC, [id(w0, SPEED)]);
  assert.equal(s.steps[0].chance, null);
  assert.match(s.lines[0].say, /with an Exalted Orb\.$/);
});

test('wanted Modifiers: no percentage, odds or number of orbs is ever given', () => {
  for (const text of [NORMAL, MAGIC, RARE, FULL_PREFIX]) {
    const w0 = wanted(text);
    const some = [w0.options.find((x) => x.type === 'prefix'), ...w0.options.filter((x) => x.type === 'suffix').slice(0, 3)].filter(Boolean).map((x) => x.id);
    for (const picks of [some.slice(0, 1), some.slice(1, 2), some]) {
      const w = wanted(text, picks);
      const all = said(w);
      assert.doesNotMatch(all, /%/, 'no percentage');
      assert.doesNotMatch(all, /\bodds\b|\d in \d|chance of|likely to|on average|about \d+ (tries|orbs)/i);
      assert.ok(w.steps.filter((s) => s.orb === 'Exalted Orb').every((s) => s.count === 1), 'a try is one orb: how many is not guessed');
    }
  }
});

test('wanted Modifiers: picks beyond the open Prefixes or Suffixes are refused, and Rook says why', () => {
  const f0 = wanted(FULL_PREFIX);
  assert.deepEqual(f0.open, { prefix: 0, suffix: 2 });
  const prefix = f0.options.find((x) => x.type === 'prefix');
  const f = wanted(FULL_PREFIX, [prefix.id]);
  assert.deepEqual(f.picks, []);
  assert.equal(f.steps.length, 0);
  assert.match(f.refused[0].why, /this item has no open Prefix\.$/);
  assert.equal(f.full.prefix, true);
  // Two Suffixes fit, the third does not.
  const three = f0.options.filter((x) => x.type === 'suffix').slice(0, 3).map((x) => x.id);
  const g = wanted(FULL_PREFIX, three);
  assert.deepEqual(g.picks, three.slice(0, 2));
  assert.equal(g.refused.length, 1);
  assert.match(g.refused[0].why, /this item has 2 Suffixes open, and you have chosen that many\.$/);
  assert.equal(g.full.suffix, true);
  // Something that is not on the list, or picked twice, is simply dropped.
  const one = wanted(FULL_PREFIX, ['no such thing', three[0], three[0]]);
  assert.deepEqual([one.picks, one.refused], [[three[0]], []]);
});

test('wanted Modifiers: what the coach has no plan for gets none here either', () => {
  assert.equal(wanted(`${RARE}\n--------\nCorrupted`).ok, false);
  assert.equal(wanted(RARE.replace('Rarity: Rare', 'Rarity: Unique')).ok, false);
  const plain = wanted('Item Class: Gloves\nRarity: Rare\nGrim Grasp\nRope Cuffs\n--------\nItem Level: 45\n--------\n+25 to maximum Life');
  assert.equal(plain.ok, false);
  assert.match(plain.why, /Ctrl\+Alt\+C/);
  assert.deepEqual(plain.steps, []);
  assert.equal(wantedFor(null, o, []), null);
});

test('wanted Modifiers: the way is worked out by a function that stands alone, so the preview can run the same one', () => {
  const ctx = contextFor(parseItemText(MAGIC), o);
  const picks = [ctx.options.find((x) => LIFE.test(x.text)).id, ctx.options.find((x) => MANA.test(x.text)).id];
  const alone = new Function(`return (${routeFor.toString()});`)();
  assert.deepEqual(alone(JSON.parse(JSON.stringify(ctx)), picks), routeFor(ctx, picks));
});
