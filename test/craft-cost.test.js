'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseItemText } = require('../src/core/item-parser');
const { priceBook, route, toFinish, stepsBetween, costOf, sayAmount, validateOrbPrices, sameThing, sameCopy, stateOf } = require('../src/core/craft-cost');
const orbPrices = require('../data/orb-prices.json');

// One pair of gloves at each stage of being crafted, as the game writes an item copied with Ctrl+Alt+C.
const MODS = {
  hale: '{ Prefix Modifier "Hale" (Tier: 8) — Life }\n+18(15-24) to maximum Life',
  fire: '{ Suffix Modifier "of the Drake" (Tier: 6) — Elemental, Fire, Resistance }\n+21(16-25)% to Fire Resistance',
  cold: '{ Suffix Modifier "of the Seal" (Tier: 6) — Elemental, Cold, Resistance }\n+19(16-25)% to Cold Resistance',
  shield: '{ Prefix Modifier "Shining" (Tier: 7) — Defences }\n+12(9-14) to maximum Energy Shield',
  speed: '{ Suffix Modifier "of Skill" (Tier: 5) — Attack, Speed }\n5(5-7)% increased Attack Speed',
  mana: '{ Prefix Modifier "Cobalt" (Tier: 8) — Mana }\n+22(20-29) to maximum Mana',
  light: '{ Suffix Modifier "of Shining" (Tier: 2) — Attribute }\n+9(8-12) to Intelligence',
};
function gloves(rarity, mods, o = {}) {
  // A Magic item is written on one line with its affix names around the base, as the game does.
  const magic = `${mods.includes('hale') ? 'Hale ' : ''}${o.base || 'Linen Wraps'}${mods.includes('fire') ? ' of the Drake' : ''}`;
  const name = rarity === 'Rare' ? `${o.name || 'Storm Grasp'}\n${o.base || 'Linen Wraps'}` : rarity === 'Magic' ? magic : o.base || 'Linen Wraps';
  const parts = [`Item Class: Gloves\nRarity: ${rarity}\n${name}`, 'Energy Shield: 14', `Item Level: ${o.itemLevel || 20}`];
  if (mods.length) parts.push(mods.map((m) => MODS[m]).join('\n'));
  return parseItemText(parts.join('\n--------\n'));
}
const book = () => priceBook(orbPrices, {}, Date.parse('2026-11-22T12:00:00Z'));
const names = (orbs) => orbs.map((o) => `${o.count} ${o.name}`).join(', ');

test('orb prices: the shipped file is dated, in Exalted Orbs, and prices every orb a recipe asks for', () => {
  assert.deepEqual(validateOrbPrices(orbPrices), []);
  assert.match(orbPrices.asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(orbPrices.prices['Exalted Orb'], 1);
  const recipes = require('../data/recipes.json').recipes;
  for (const recipe of recipes) {
    for (const rule of recipe.rules) {
      if (rule.use) assert.ok(orbPrices.prices[rule.use] > 0, `${rule.use} has a price`);
    }
  }
  assert.ok(validateOrbPrices({ asOf: 'soon', prices: { 'Regal Orb': -2 } }).length >= 2);
  assert.ok(validateOrbPrices(null).length >= 1);
});

test('orb prices: the player’s own figure wins, then their exchange rate, then the shipped one', () => {
  const b = priceBook(orbPrices, { orbPrices: { 'Regal Orb': 2.5, 'Orb of Augmentation': 0, junk: 'x' }, rates: { chaos: 61, divine: null } }, Date.parse('2026-11-22T12:00:00Z'));
  assert.equal(b.each['Regal Orb'], 2.5);
  assert.equal(b.each['Chaos Orb'], 61, 'the Chaos rate the player set for the trade site is the price of a Chaos Orb');
  assert.equal(b.each['Orb of Augmentation'], orbPrices.prices['Orb of Augmentation'], 'a zero is not a price');
  assert.equal(b.each['Exalted Orb'], 1);
  assert.deepEqual(b.yours.sort(), ['Chaos Orb', 'Regal Orb']);
  assert.equal(b.asOf, orbPrices.asOf);
  // An Exalted Orb is the unit: it cannot be repriced.
  assert.equal(priceBook(orbPrices, { orbPrices: { 'Exalted Orb': 9 } }, 0).each['Exalted Orb'], 1);
});

test('orb prices: old prices and prices from another league say so', () => {
  const day = 86400000;
  const at = Date.parse(`${orbPrices.asOf}T00:00:00Z`);
  assert.equal(priceBook(orbPrices, {}, at + 3 * day).old, false);
  assert.equal(priceBook(orbPrices, {}, at + 30 * day).old, true);
  assert.equal(priceBook(orbPrices, { league: 'Some New League' }, at).otherLeague, true);
  assert.equal(priceBook(orbPrices, { league: orbPrices.league }, at).otherLeague, false);
  // Once every price in use is the player's own, the file's age no longer matters.
  const own = Object.fromEntries(Object.keys(orbPrices.prices).map((k) => [k, 2]));
  assert.equal(priceBook(orbPrices, { orbPrices: own, league: 'Some New League' }, at + 300 * day).stale, true, 'the Chaos Orb is still Rook’s figure');
  assert.equal(priceBook(orbPrices, { orbPrices: own, rates: { chaos: 61 }, league: 'Some New League' }, at + 300 * day).stale, false);
  assert.equal(priceBook(orbPrices, { league: 'Some New League' }, at).stale, true);
});

test('route: the orbs that take an item from one state to another', () => {
  assert.equal(names(route({ rarity: 'Normal', mods: 0 }, { rarity: 'Magic', mods: 1 })), '1 Orb of Transmutation');
  assert.equal(names(route({ rarity: 'Normal', mods: 0 }, { rarity: 'Magic', mods: 2 })), '1 Orb of Transmutation, 1 Orb of Augmentation');
  assert.equal(names(route({ rarity: 'Magic', mods: 1 }, { rarity: 'Magic', mods: 2 })), '1 Orb of Augmentation');
  assert.equal(names(route({ rarity: 'Magic', mods: 2 }, { rarity: 'Rare', mods: 3 })), '1 Regal Orb');
  assert.equal(names(route({ rarity: 'Magic', mods: 1 }, { rarity: 'Rare', mods: 2 })), '1 Regal Orb');
  assert.equal(names(route({ rarity: 'Magic', mods: 1 }, { rarity: 'Rare', mods: 3 })), '1 Orb of Augmentation, 1 Regal Orb');
  assert.equal(names(route({ rarity: 'Rare', mods: 3 }, { rarity: 'Rare', mods: 6 })), '3 Exalted Orb');
  assert.equal(names(route({ rarity: 'Normal', mods: 0 }, { rarity: 'Rare', mods: 6 })), '1 Orb of Transmutation, 1 Orb of Augmentation, 1 Regal Orb, 3 Exalted Orb');
  assert.equal(names(route({ rarity: 'Magic', mods: 1 }, { rarity: 'Rare', mods: 2 }, { essence: true })), '1 Essence');
  assert.equal(names(route({ rarity: 'Magic', mods: 1 }, { rarity: 'Rare', mods: 6 }, { essence: true })), '1 Essence, 4 Exalted Orb', 'an Essence goes straight onto the Magic item');
  assert.deepEqual(route({ rarity: 'Rare', mods: 4 }, { rarity: 'Rare', mods: 4 }), []);
  // Not something orbs do: fewer Modifiers, a lower rarity, more than a Magic item holds.
  assert.equal(route({ rarity: 'Rare', mods: 4 }, { rarity: 'Rare', mods: 3 }), null);
  assert.equal(route({ rarity: 'Rare', mods: 2 }, { rarity: 'Magic', mods: 2 }), null);
  assert.equal(route({ rarity: 'Magic', mods: 1 }, { rarity: 'Magic', mods: 3 }), null);
  assert.equal(route({ rarity: 'Unique', mods: 3 }, { rarity: 'Unique', mods: 4 }), null);
});

test('toFinish: one orb for each empty Modifier, counted from what the item is now', () => {
  assert.equal(names(toFinish(gloves('Normal', []))), '1 Orb of Transmutation, 1 Orb of Augmentation, 1 Regal Orb, 3 Exalted Orb');
  assert.equal(names(toFinish(gloves('Magic', ['hale']))), '1 Orb of Augmentation, 1 Regal Orb, 3 Exalted Orb');
  assert.equal(names(toFinish(gloves('Rare', ['hale', 'fire', 'cold']))), '3 Exalted Orb');
  assert.deepEqual(toFinish(gloves('Rare', ['hale', 'shield', 'mana', 'fire', 'cold', 'speed'])), []);
  // A plain Ctrl+C copy does not say how many Modifiers a line belongs to.
  const plain = parseItemText('Item Class: Gloves\nRarity: Rare\nStorm Grasp\nLinen Wraps\n--------\nItem Level: 20\n--------\n+18 to maximum Life\n+21% to Fire Resistance');
  assert.equal(toFinish(plain), null);
  assert.equal(toFinish(null), null);
});

test('stepsBetween: what was used between two copies of the same item', () => {
  const normal = gloves('Normal', []);
  const magic1 = gloves('Magic', ['hale']);
  const magic2 = gloves('Magic', ['hale', 'fire']);
  const rare3 = gloves('Rare', ['hale', 'fire', 'cold']);
  const rare5 = gloves('Rare', ['hale', 'fire', 'cold', 'shield', 'speed']);
  assert.equal(names(stepsBetween(normal, magic1, { fromNormal: true }).orbs), '1 Orb of Transmutation');
  assert.equal(stepsBetween(normal, magic1), null, 'not counted from a white item unless the player is crafting on it');
  assert.equal(names(stepsBetween(magic1, magic2).orbs), '1 Orb of Augmentation');
  assert.equal(names(stepsBetween(magic2, rare3).orbs), '1 Regal Orb');
  assert.equal(names(stepsBetween(magic2, rare3, { essence: true }).orbs), '1 Essence');
  assert.equal(names(stepsBetween(rare3, rare5).orbs), '2 Exalted Orb', 'two orbs used before copying again');
  assert.deepEqual(stepsBetween(rare3, gloves('Rare', ['hale', 'fire', 'cold'], { name: 'Storm Grasp' })).orbs, [], 'copied again unchanged');

  // A Chaos Orb takes one Modifier away and puts another in its place. Rook sees one swap, not how many tries.
  const swapped = stepsBetween(rare3, gloves('Rare', ['hale', 'fire', 'speed']));
  assert.equal(names(swapped.orbs), '1 Chaos Orb');
  assert.equal(swapped.atLeast, true);

  // Not the same item: another base, another Item Level, Modifiers that were never on it.
  assert.equal(stepsBetween(rare3, gloves('Rare', ['hale', 'fire', 'cold', 'shield'], { base: 'Furtive Wraps' })), null);
  assert.equal(stepsBetween(rare3, gloves('Rare', ['hale', 'fire', 'cold', 'shield'], { itemLevel: 33 })), null);
  assert.equal(stepsBetween(rare3, gloves('Rare', ['mana', 'light', 'speed', 'shield'])), null);
  assert.equal(stepsBetween(rare5, rare3), null, 'fewer Modifiers than before');
  // Two drops of the same base can share a Modifier by name; the number it rolled tells them apart.
  const twin = parseItemText(['Item Class: Gloves\nRarity: Rare\nDoom Grip\nLinen Wraps', 'Energy Shield: 14', 'Item Level: 20', [MODS.hale.replace('+18(', '+23('), MODS.fire, MODS.cold, MODS.speed].join('\n')].join('\n--------\n'));
  assert.equal(stepsBetween(rare3, twin), null, 'the same Modifiers by name, with another roll: another item');
  assert.equal(stepsBetween(null, rare3), null);

  // A plain copy of a Magic item keeps its affix names in its name; it is still the same pair of gloves.
  const plainMagic = parseItemText('Item Class: Gloves\nRarity: Magic\nHale Linen Wraps of the Drake\n--------\nEnergy Shield: 14\n--------\nItem Level: 20\n--------\n+18 to maximum Life\n+21% to Fire Resistance');
  assert.equal(sameThing(plainMagic, rare3), true);
  assert.equal(sameThing(plainMagic, normal), true);
  assert.equal(sameThing(plainMagic, gloves('Rare', ['hale'], { base: 'Furtive Wraps' })), false);
  assert.equal(sameThing(rare3, gloves('Rare', ['hale'], { base: 'Linen' })), false, 'two Rare items with different bases are different items');
});

test('costOf: totals in Exalted Orbs, and says what it could not price', () => {
  const b = book();
  const c = costOf([{ name: 'Regal Orb', count: 1 }, { name: 'Exalted Orb', count: 3 }], b);
  assert.equal(c.total, b.each['Regal Orb'] + 3);
  assert.deepEqual(c.unpriced, []);
  assert.deepEqual(c.orbs.map((o) => o.each), [b.each['Regal Orb'], 1]);
  const odd = costOf([{ name: 'Orb of Mystery', count: 2 }, { name: 'Exalted Orb', count: 1 }], b);
  assert.equal(odd.total, 1);
  assert.deepEqual(odd.unpriced, ['Orb of Mystery']);
  assert.equal(costOf([], b).total, 0);
});

test('sayAmount: round figures, because the prices are rough', () => {
  assert.equal(sayAmount(0), 'nothing');
  assert.equal(sayAmount(0.4), 'less than 1 Exalted Orb');
  assert.equal(sayAmount(1), 'about 1 Exalted Orb');
  assert.equal(sayAmount(2.5), 'about 2.5 Exalted Orbs');
  assert.equal(sayAmount(7.26), 'about 7.5 Exalted Orbs');
  assert.equal(sayAmount(12.4), 'about 12 Exalted Orbs');
  assert.equal(sayAmount(153), 'about 150 Exalted Orbs');
});

// ---------------------------------------------------------------- from the independent review (0.15.1)

const IMPLICIT = (n) => `{ Implicit Modifier — Elemental, Fire, Resistance }\n+${n}(20-30)% to Fire Resistance (implicit)`;
function ring(rarity, mods, o = {}) {
  const name = rarity === 'Rare' ? `${o.name || 'Grim Turn'}\nRuby Ring` : rarity === 'Magic' ? `${mods.includes('hale') ? 'Hale ' : ''}Ruby Ring` : 'Ruby Ring';
  const parts = [`Item Class: Rings\nRarity: ${rarity}\n${name}`, 'Item Level: 40', IMPLICIT(o.implicit || 25)];
  if (mods.length) parts.push(mods.map((m) => MODS[m]).join('\n'));
  return parseItemText(parts.join('\n--------\n'));
}

test('review: identifying an item is not orbs spent', () => {
  const unidentified = parseItemText('Item Class: Gloves\nRarity: Rare\nLinen Wraps\n--------\nEnergy Shield: 14\n--------\nItem Level: 20\n--------\nUnidentified');
  assert.equal(unidentified.flags.unidentified, true);
  assert.equal(stateOf(unidentified), null);
  assert.equal(stepsBetween(unidentified, gloves('Rare', ['hale', 'fire', 'cold', 'speed'])), null);
  assert.equal(toFinish(unidentified), null);
});

test('review: a Normal base is only taken for the same item across a single orb', () => {
  const white = gloves('Normal', []);
  // One Orb of Transmutation: the one thing that can have happened.
  assert.equal(names(stepsBetween(white, gloves('Magic', ['hale']), { fromNormal: true }).orbs), '1 Orb of Transmutation');
  // Anything further from a white item cannot be told from another drop of that base (or from an Orb of Alchemy).
  assert.equal(stepsBetween(white, gloves('Magic', ['hale', 'fire']), { fromNormal: true }), null);
  assert.equal(stepsBetween(white, gloves('Rare', ['hale', 'fire', 'cold', 'speed'])), null);
  assert.equal(stepsBetween(white, gloves('Rare', ['hale', 'fire', 'cold', 'shield', 'speed'])), null);
  // What orbs do not change tells two drops apart: an implicit Modifier with another roll is another ring.
  assert.equal(names(stepsBetween(ring('Normal', []), ring('Magic', ['hale']), { fromNormal: true }).orbs), '1 Orb of Transmutation');
  assert.equal(stepsBetween(ring('Normal', []), ring('Magic', ['hale'], { implicit: 28 }), { fromNormal: true }), null);
  assert.equal(sameThing(ring('Rare', ['hale']), ring('Rare', ['hale'], { implicit: 28 })), false);
});

test('review: several orbs between two copies are counted, and hedged', () => {
  // The item had a Modifier to be known by, so it is the same item; what was used on it is the likely route, no more.
  const step = stepsBetween(gloves('Magic', ['hale']), gloves('Rare', ['hale', 'fire', 'cold']));
  assert.equal(names(step.orbs), '1 Orb of Augmentation, 1 Regal Orb');
  assert.equal(step.atLeast, true);
  assert.equal(stepsBetween(gloves('Magic', ['hale']), gloves('Magic', ['hale', 'fire'])).atLeast, false);
  // More Exalted Orbs on a Rare is the one count of several that is plain.
  assert.equal(stepsBetween(gloves('Rare', ['hale', 'fire', 'cold']), gloves('Rare', ['hale', 'fire', 'cold', 'shield', 'speed'])).atLeast, false);
});

test('review: a Rare keeps its name, and a number that changed is not a Chaos Orb', () => {
  const rare3 = gloves('Rare', ['hale', 'fire', 'cold']);
  assert.equal(stepsBetween(rare3, gloves('Rare', ['hale', 'fire', 'cold', 'speed'], { name: 'Doom Clutch' })), null, 'another Rare of the same base');
  // A Divine Orb: the same Modifiers, one of them with another roll.
  const divined = parseItemText(['Item Class: Gloves\nRarity: Rare\nStorm Grasp\nLinen Wraps', 'Energy Shield: 14', 'Item Level: 20', [MODS.hale.replace('+18(', '+23('), MODS.fire, MODS.cold].join('\n')].join('\n--------\n'));
  assert.equal(stepsBetween(rare3, divined), null, 'not counted as anything; the count starts again');
  // A real swap still counts.
  assert.equal(names(stepsBetween(rare3, gloves('Rare', ['hale', 'fire', 'speed'])).orbs), '1 Chaos Orb');
});

test('review: a plain copy is the same item only if it shows the same lines under the same name', () => {
  const rare3 = gloves('Rare', ['hale', 'fire', 'cold']);
  const plain = (name, lines) => parseItemText(`Item Class: Gloves\nRarity: Rare\n${name}\nLinen Wraps\n--------\nEnergy Shield: 14\n--------\nItem Level: 20\n--------\n${lines.join('\n')}`);
  assert.equal(sameCopy(rare3, plain('Storm Grasp', ['+18 to maximum Life', '+21% to Fire Resistance', '+19% to Cold Resistance'])), true);
  assert.equal(sameCopy(rare3, plain('Doom Clutch', ['+18 to maximum Life', '+21% to Fire Resistance', '+19% to Cold Resistance'])), false, 'another name');
  assert.equal(sameCopy(rare3, plain('Storm Grasp', ['+30 to maximum Life', '+21% to Fire Resistance', '+19% to Cold Resistance'])), false, 'another roll');
  const unique = parseItemText('Item Class: Gloves\nRarity: Unique\nThreadbare Promise\nLinen Wraps\n--------\nEnergy Shield: 14\n--------\nItem Level: 20\n--------\n+18 to maximum Life');
  assert.equal(sameCopy(rare3, unique), false);
  assert.equal(sameCopy(null, rare3), false);
});

test('review: a Jewel fills to four Modifiers, not six', () => {
  const jewel = parseItemText('Item Class: Jewels\nRarity: Rare\nGale Shard\nRuby\n--------\nItem Level: 40\n--------\n' + [MODS.hale, MODS.fire].join('\n'));
  assert.equal(jewel.affixes.open, 2);
  assert.equal(names(toFinish(jewel)), '2 Exalted Orb');
  const magicJewel = parseItemText('Item Class: Jewels\nRarity: Magic\nHale Ruby\n--------\nItem Level: 40\n--------\n' + MODS.hale);
  assert.equal(names(toFinish(magicJewel)), '1 Orb of Augmentation, 1 Regal Orb, 1 Exalted Orb');
  const tooFull = gloves('Rare', ['hale', 'shield', 'mana', 'fire', 'cold', 'speed', 'light']);
  assert.deepEqual(toFinish(tooFull), [], 'nothing left to fill on an item that is over full');
});

test('review: prices that are not sound are left out, never crash, and never read as nothing', () => {
  for (const bad of ['cheap', 7, [], null]) {
    assert.ok(validateOrbPrices({ asOf: '2026-11-21', prices: bad }).length >= 1);
    const b = priceBook({ asOf: '2026-11-21', prices: bad }, { orbPrices: { 'Regal Orb': 2 } }, 0);
    assert.deepEqual(Object.keys(b.each), ['Exalted Orb']);
  }
  assert.ok(validateOrbPrices({ asOf: '2026-11-21', prices: { 'Regal Orb': 1e21 } }).length >= 1, 'a price too large to be one');
  assert.equal(priceBook({ asOf: '2026-11-21', prices: { 'Regal Orb': 1e21 } }, {}, 0).each['Regal Orb'], undefined);
  // A very small price is still a price.
  const tiny = priceBook({ asOf: '2026-11-21', prices: { 'Orb of Transmutation': 0.004 } }, {}, 0);
  const cost = costOf([{ name: 'Orb of Transmutation', count: 1 }], tiny);
  assert.ok(cost.total > 0);
  assert.equal(sayAmount(cost.total), 'less than 1 Exalted Orb');
  assert.equal(sayAmount(1500000), 'about 1500000 Exalted Orbs');
});

test('review: "yours" counts only the prices shown', () => {
  const b = priceBook(orbPrices, { rates: { chaos: 61, divine: 500 }, orbPrices: { 'Regal Orb': 2 } }, Date.parse('2026-11-22T12:00:00Z'));
  assert.deepEqual(b.yours.sort(), ['Chaos Orb', 'Regal Orb'], 'a Divine Orb is not one of the crafting prices');
  assert.equal(b.each['Divine Orb'], undefined);
});
