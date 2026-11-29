'use strict';

/**
 * The survival calculator and the gates (0.31.0): a size only where it is a sum, and nothing called an
 * upgrade that would switch something off.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { hitChange, pointWorth, survivalLines } = require('../src/core/survival');
const { parseItemText } = require('../src/core/item-parser');
const { compareItems } = require('../src/core/upgrade-score');
const { needsFor } = require('../src/core/needs');
const { rankListings } = require('../src/core/price-matrix');
const { whatToDo } = require('../src/core/keep-sell');
const needsData = require('../data/needs.json');

const ring = (name, lines, req) => parseItemText(`Item Class: Rings\nRarity: Rare\n${name}\nIron Ring\n--------\n${req ? `Requires: ${req}\n--------\n` : ''}Item Level: 40\n--------\n${lines.join('\n')}`);
const weights = { '# to maximum life': 1, '#% to fire resistance': 2, '#% to cold resistance': 2, '#% to lightning resistance': 2, '# to strength': 0.3, '# to spirit': 1 };

test('survival: how much bigger a hit gets through after a Resistance changes is a sum', () => {
  // At 41% you take 59% of a hit; at 54%, 46%. The hit you can take grows by 59/46 - 1 = 28%.
  assert.equal(Math.round(hitChange(41, 54) * 100), 28);
  assert.equal(Math.round(hitChange(54, 41) * 100), -22);
  assert.equal(hitChange(41, 41), 0);
  // The maximum holds: from 70% plus 20% you are at 75%, not 90%.
  assert.equal(Math.round(hitChange(70, 90) * 100), Math.round((30 / 25 - 1) * 100));
  assert.equal(hitChange(75, 95), 0, 'past the maximum nothing changes');
  // Below zero you take more than the whole hit, and the same sum holds.
  assert.equal(Math.round(hitChange(-20, 0) * 100), 20);
  assert.equal(hitChange(NaN, 10), null);
  // Each point is worth more the nearer the maximum: 1 in 59 at 41%, 1 in 26 at 74%.
  assert.equal(Math.round(pointWorth(41) * 1000) / 10, 1.7);
  assert.equal(Math.round(pointWorth(74) * 1000) / 10, 3.8);
  assert.equal(pointWorth(75), 0);
});

test('survival: the lines for a swap say only what is a sum, and hedge Life', () => {
  const stats = { Life: 1000, EnergyShield: 0, FireResist: 41, ColdResist: 75, ColdResistOverCap: 10, LightningResist: 58 };
  // A Resistance alone: "about".
  let lines = survivalLines({ stats, diffs: { FireResist: 13, ColdResist: -5 } });
  assert.deepEqual(lines.map((l) => l.text), ['You would survive a Fire hit about 28% bigger.'], 'Cold was 10% past its maximum: losing 5% changes nothing, and nothing is said');
  // With more Life in the same swap, the Resistance sum is a floor: "at least".
  lines = survivalLines({ stats, diffs: { FireResist: 13, Life: 80 } });
  assert.deepEqual(lines.map((l) => l.kind), ['Fire', 'Life']);
  assert.equal(lines[0].text, 'You would survive a Fire hit at least 28% bigger.');
  assert.match(lines[1].text, /at least 8% more Life/);
  // With less Life (or Energy Shield, or Strength) in the same swap, the net is not a sum Rook can do: nothing for Fire.
  assert.deepEqual(survivalLines({ stats, diffs: { FireResist: 45, Life: -41 } }).map((l) => l.kind), ['Life']);
  assert.deepEqual(survivalLines({ stats, diffs: { FireResist: 45, EnergyShield: -60 } }), []);
  assert.deepEqual(survivalLines({ stats, diffs: { FireResist: 45, Strength: -20 } }), []);
  // A loss is said as plainly as a gain; with a smaller pool as well it is "at least".
  let worse = survivalLines({ stats, diffs: { LightningResist: -18 } });
  assert.equal(worse[0].text, 'You would survive only a Lightning hit about 30% smaller.');
  assert.equal(worse[0].tone, 'loss');
  worse = survivalLines({ stats, diffs: { LightningResist: -18, Life: -100 } });
  assert.equal(worse[0].text, 'You would survive only a Lightning hit at least 30% smaller.');
  assert.deepEqual(survivalLines({ stats, diffs: { LightningResist: -18, Life: 100 } }).map((l) => l.kind), ['Life'], 'less Resistance but more Life: the net is not known');
  // Life is not sized when Strength (which gives Life) goes the other way, nor for a character living on Energy Shield.
  assert.deepEqual(survivalLines({ stats, diffs: { Life: 39, Strength: -60 } }), []);
  assert.deepEqual(survivalLines({ stats: { ...stats, Life: 300, EnergyShield: 4000 }, diffs: { Life: 100 } }), []);
  // Chaos Inoculation (Life 1): Chaos does nothing to that character, so nothing is said of it.
  assert.deepEqual(survivalLines({ stats: { Life: 1, EnergyShield: 3000, ChaosResist: 0 }, diffs: { ChaosResist: 30 } }), []);
  // A figure above 75% means a higher maximum of the character's own: a loss from it is sized from it.
  const high = survivalLines({ stats: { Life: 1000, FireResist: 78 }, diffs: { FireResist: -10 } });
  assert.equal(high[0].text, `You would survive only a Fire hit about ${Math.round((1 - 22 / 32) * 100)}% smaller.`);
  assert.deepEqual(survivalLines({ stats: { Life: 1000, FireResist: 78 }, diffs: { FireResist: 5 } }), [], 'towards a maximum Rook does not know: not sized');
  // A piece that raises a maximum Resistance, or a line Rook does not break down: nothing is sized.
  assert.equal(survivalLines({ stats, diffs: { FireResist: 13 }, maxChanged: ['FireResist'] }).length, 0);
  assert.equal(survivalLines({ stats, diffs: { FireResist: 13 }, unsure: true }).length, 0);
  assert.deepEqual(survivalLines({ stats: {}, diffs: { FireResist: 13 } }), [], 'no figure to start from, nothing said');
});

test('gates: a better score does not make an upgrade of a piece that switches something off', () => {
  const base = { Life: 1000, FireResist: 60, ColdResist: 60, LightningResist: 60 };
  const targets = { resist: 50, life: 800 };
  const ctx = (stats) => ({ stats, capResists: true, level: 30, needs: needsFor({ stats, targets, weights, config: needsData }) });

  // An attribute its gear and gems need.
  let cmp = compareItems(ring('Hale Loop', ['+165 to maximum Life']), ring('Brawn Loop', ['+15 to Strength']), weights, ctx({ ...base, Str: 60, ReqStr: 52 }));
  assert.equal(cmp.verdict, 'gated');
  assert.equal(cmp.gates[0].kind, 'attribute');
  assert.match(cmp.gates[0].text, /Strength would drop to 45/);

  // Spirit that is reserved.
  cmp = compareItems(ring('Hale Loop', ['+165 to maximum Life']), ring('Soul Loop', ['+30 to Spirit']), weights, ctx({ ...base, Spirit: 130, SpiritUnreserved: 10 }));
  assert.equal(cmp.verdict, 'gated');
  assert.equal(cmp.gates[0].kind, 'spirit');
  assert.match(cmp.gates[0].text, /20 short/);
  // With Spirit to spare it is an upgrade like any other.
  assert.equal(compareItems(ring('Hale Loop', ['+165 to maximum Life']), ring('Soul Loop', ['+30 to Spirit']), weights, ctx({ ...base, Spirit: 130, SpiritUnreserved: 60 })).verdict, 'upgrade');

  // A Resistance lost is a trade, weighed by the needs and warned of: never a gate.
  cmp = compareItems(ring('Hale Loop', ['+265 to maximum Life']), ring('Kiln Loop', ['+20% to Fire Resistance']), weights, ctx(base));
  assert.notEqual(cmp.verdict, 'gated');
  assert.ok(cmp.gates.every((g) => g.kind !== 'resist'));
  assert.match(cmp.warnings.join(' '), /Fire Resistance would drop to about 40%/);

  // A sceptre's own Spirit counts as Spirit taken away.
  const sceptre = parseItemText('Item Class: Sceptres\nRarity: Rare\nSoul Rod\nRattling Sceptre\n--------\nSpirit: 100\n--------\nItem Level: 40\n--------\n+10 to maximum Life');
  const plain = parseItemText('Item Class: Sceptres\nRarity: Rare\nHale Rod\nRattling Sceptre\n--------\nItem Level: 40\n--------\n+200 to maximum Life');
  if (sceptre.defences && sceptre.defences.spirit === 100) {
    cmp = compareItems(plain, sceptre, weights, ctx({ ...base, Spirit: 200, SpiritUnreserved: 0 }));
    assert.ok(cmp.gates.some((g) => g.kind === 'spirit'), 'the Spirit the weapon gives goes with it');
  }

  // An attribute requirement that may come from the very piece being replaced is not a gate.
  cmp = compareItems(ring('Hale Loop', ['+165 to maximum Life']), ring('Brawn Loop', ['+15 to Strength'], 'Level 20, 52 Str'), weights, ctx({ ...base, Str: 60, ReqStr: 52 }));
  assert.ok(cmp.gates.every((g) => g.kind !== 'attribute'));

  // What the piece itself needs and the character has not got.
  cmp = compareItems(ring('Heavy Loop', ['+165 to maximum Life'], 'Level 20, 70 Str'), ring('Thin Loop', ['+5 to maximum Life']), weights, ctx({ ...base, Str: 40 }));
  assert.equal(cmp.verdict, 'gated');
  assert.equal(cmp.gates[0].kind, 'wear');
  assert.match(cmp.gates[0].text, /needs 70 Strength; with it on you would have 40/);

  // A piece that is worse anyway is just worse: gates are about false upgrades.
  assert.equal(compareItems(ring('Thin Loop', ['+5 to maximum Life']), ring('Brawn Loop', ['+15 to Strength', '+90 to maximum Life']), weights, ctx({ ...base, Str: 60, ReqStr: 52 })).verdict, 'downgrade');
});

test('gates: a gated listing is not offered as an upgrade, and a gated copy is not told to be worn', () => {
  const stats = { Life: 1000, FireResist: 60, ColdResist: 60, LightningResist: 60, Str: 60, ReqStr: 52 };
  const build = { stats, capResists: true, level: 30 };
  const worn = ring('Brawn Loop', ['+15 to Strength']);
  const listings = [
    { id: 'a', item: ring('Hale Loop', ['+165 to maximum Life']), price: { amount: 1, currency: 'exalted' } },
    { id: 'b', item: ring('Fair Loop', ['+60 to maximum Life', '+15 to Strength']), price: { amount: 2, currency: 'exalted' } },
  ];
  const deals = rankListings(listings, worn, weights, {}, build);
  const a = deals.find((d) => d.id === 'a');
  assert.equal(a.upgrade, false, 'the bigger number would switch something off');
  assert.equal(a.gates[0].kind, 'attribute');
  assert.equal(deals.find((d) => d.id === 'b').upgrade, true);
  assert.equal(deals[0].id, 'b', 'the one that can be worn comes first');
  // A listing that is plainly worse is just worse: "not yet" is only for one that scores higher.
  const worse = rankListings([{ id: 'c', item: ring('Thin Loop', ['+1 to maximum Life']), price: { amount: 1, currency: 'exalted' } }], ring('Brawn Loop', ['+15 to Strength', '+90 to maximum Life']), weights, {}, build);
  assert.deepEqual(worse[0].gates, []);

  const v = whatToDo({ item: listings[0].item, comparison: { verdict: 'gated', gates: a.gates }, slotLabel: 'Ring', level: 30 });
  assert.equal(v.kind, 'gated');
  assert.match(v.title, /Do not wear it yet/);
  assert.match(v.why, /Strength would drop to 45/);
});
