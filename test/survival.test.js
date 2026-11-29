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
  const stats = { Life: 1000, FireResist: 41, ColdResist: 75, ColdResistOverCap: 10, LightningResist: 58 };
  const lines = survivalLines({ stats, diffs: { FireResist: 13, ColdResist: -5, LightningResist: 0, Life: 80 } });
  assert.deepEqual(lines.map((l) => l.kind), ['Fire', 'Life']);
  assert.match(lines[0].text, /^You would survive a Fire hit about 28% bigger\.$/);
  assert.match(lines[1].text, /at least 8% more Life/);
  // Cold was 10% past its maximum: losing 5% changes nothing, and nothing is said.
  // A loss is said as plainly as a gain.
  const worse = survivalLines({ stats, diffs: { LightningResist: -18 } });
  assert.match(worse[0].text, /^A Lightning hit about 30% smaller would now kill you\.$/);
  assert.equal(worse[0].tone, 'loss');
  // A piece that raises a maximum Resistance: Rook does not do that sum, and says nothing for that element.
  assert.equal(survivalLines({ stats, diffs: { FireResist: 13 }, maxChanged: ['FireResist'] }).length, 0);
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

  // A Resistance taken under what this part of the campaign asks for.
  cmp = compareItems(ring('Hale Loop', ['+265 to maximum Life']), ring('Kiln Loop', ['+20% to Fire Resistance']), weights, ctx(base));
  assert.equal(cmp.verdict, 'gated');
  assert.equal(cmp.gates[0].kind, 'resist');
  // Lowering one that stays at or over the target is a trade, not a gate.
  assert.notEqual(compareItems(ring('Hale Loop', ['+265 to maximum Life']), ring('Kiln Loop', ['+8% to Fire Resistance']), weights, ctx(base)).verdict, 'gated');

  // What the piece itself needs and the character has not got.
  cmp = compareItems(ring('Heavy Loop', ['+165 to maximum Life'], 'Level 20, 70 Str'), ring('Thin Loop', ['+5 to maximum Life']), weights, ctx({ ...base, Str: 40 }));
  assert.equal(cmp.verdict, 'gated');
  assert.equal(cmp.gates[0].kind, 'wear');
  assert.match(cmp.gates[0].text, /needs 70 Strength; you have 40/);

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

  const v = whatToDo({ item: listings[0].item, comparison: { verdict: 'gated', gates: a.gates }, slotLabel: 'Ring', level: 30 });
  assert.equal(v.kind, 'gated');
  assert.match(v.title, /Do not wear it yet/);
  assert.match(v.why, /Strength would drop to 45/);
});
