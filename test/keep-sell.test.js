'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { whatToDo } = require('../src/core/keep-sell');
const config = require('../data/keep-sell.json');

const mod = (tier, tiers, stated = true) => ({ text: 'x', type: 'Prefix', tier, tiers, stated });
const base = { item: { rarity: 'Rare', requirements: {}, quality: 0, sockets: 0, flags: {} }, slotLabel: 'Gloves', level: 30, config };

test('keep or sell: an upgrade is worn, or kept for the level it needs', () => {
  let v = whatToDo({ ...base, comparison: { verdict: 'upgrade' } });
  assert.equal(v.kind, 'wear');
  v = whatToDo({ ...base, item: { ...base.item, requirements: { level: 34 } }, comparison: { verdict: 'upgrade' } });
  assert.equal(v.kind, 'later');
  assert.match(v.title, /level 34/);
});

test('keep or sell: not for you, but with top rolls on it, is priced before it is thrown away, and said to be a rule of thumb', () => {
  const v = whatToDo({ ...base, comparison: { verdict: 'downgrade' }, mods: [mod(1, 8), mod(2, 6), mod(5, 8)] });
  assert.equal(v.kind, 'price');
  assert.match(v.why, /2 of its Modifiers are top rolls/);
  assert.match(v.why, /rule of thumb/);
  assert.doesNotMatch(`${v.title} ${v.why} ${v.what}`, /worth \d|Exalted|Divine/, 'never a price');
  // One top roll is not enough; a Modifier that only has one or two tiers is not a "top roll".
  assert.equal(whatToDo({ ...base, comparison: { verdict: 'downgrade' }, mods: [mod(1, 8), mod(4, 8)] }).kind, 'leave');
  assert.equal(whatToDo({ ...base, comparison: { verdict: 'downgrade' }, mods: [mod(1, 1), mod(1, 2), mod(6, 8)] }).kind, 'leave');
  // A Unique is always priced first: its worth is not in what Rook counts.
  assert.equal(whatToDo({ ...base, item: { ...base.item, rarity: 'Unique' }, comparison: { verdict: 'downgrade' }, mods: [] }).kind, 'price');
});

test('keep or sell: nothing of note is given a use that costs nothing, by its rarity, quality and sockets', () => {
  const leave = (item, extra) => whatToDo({ ...base, item: { ...base.item, ...item }, comparison: { verdict: 'sidegrade' }, mods: [mod(5, 8)], ...extra });
  assert.match(leave({ rarity: 'Rare' }).what, /Regal Shards/);
  assert.match(leave({ rarity: 'Magic' }).what, /Transmutation Shards/);
  assert.doesNotMatch(leave({ rarity: 'Normal' }).what, /Shards/);
  assert.match(leave({ rarity: 'Rare', sockets: 1 }).what, /Salvage Bench/);
  assert.match(leave({ rarity: 'Rare', quality: 12 }).what, /Salvage Bench/);
  // With the tiers unread (a plain copy), Rook says he cannot tell, and does not call it worthless.
  const blind = whatToDo({ ...base, comparison: { verdict: 'downgrade' }, mods: null });
  assert.equal(blind.kind, 'leave');
  assert.match(blind.why, /did not get its Modifier tiers/i);
  // A tier Rook worked out himself from a plain copy is not a "top roll": only the game's own word counts.
  const guessed = whatToDo({ ...base, comparison: { verdict: 'downgrade' }, mods: [mod(1, 8, false), mod(1, 8, false)] });
  assert.equal(guessed.kind, 'leave');
  assert.match(guessed.why, /did not get its Modifier tiers/i);
  // Some read, some not: no claim that nothing on it is good.
  const part = whatToDo({ ...base, comparison: { verdict: 'downgrade' }, mods: [mod(6, 8), { text: 'y', type: null, tier: null, tiers: null }] });
  assert.match(part.why, /could not place all its Modifiers/);
  assert.doesNotMatch(part.why, /No top rolls/);
  // No Modifiers at all: nothing is said about rolls.
  assert.doesNotMatch(leave({ rarity: 'Normal' }, { mods: [] }).why, /rolls|tiers/);
});

test('keep or sell: a slot Rook has not seen gets no verdict on wearing, only on selling', () => {
  const v = whatToDo({ ...base, comparison: null, unseen: true, mods: [mod(1, 8), mod(1, 8)] });
  assert.equal(v.kind, 'price');
  const none = whatToDo({ ...base, comparison: null, unseen: true, mods: [mod(6, 8)] });
  assert.equal(none.kind, 'unknown');
  assert.match(none.why, /has not seen your Gloves/);
  assert.equal(whatToDo({ ...base, comparison: null }), null, 'nothing to say without a comparison or a reason there is none');
  assert.equal(whatToDo({ ...base, item: { ...base.item, flags: { unidentified: true } }, comparison: null, unseen: true }), null);
});
