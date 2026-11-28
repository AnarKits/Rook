'use strict';

/**
 * Needs before wants (0.21.0): what the character is short of counts extra until the gap is closed,
 * weights sharpened from the build's own totals, purchases planned across slots together, and a
 * search for the gap itself.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseItemText } = require('../src/core/item-parser');
const { needsFor } = require('../src/core/needs');
const { compareItems, scoreItem, needRoom, splitGain } = require('../src/core/upgrade-score');
const { planJoint, planPurchases, rankListings } = require('../src/core/price-matrix');
const { suggestWeights } = require('../src/core/stat-weights');
const { planPasses, buildSearchBody } = require('../src/core/trade-query');
const presets = require('../data/weight-presets.json');
const needsData = require('../data/needs.json');

const ring = (name, lines) => parseItemText(`Item Class: Rings\nRarity: Rare\n${name}\nIron Ring\n--------\nItem Level: 40\n--------\n${lines.join('\n')}`);
const FIRE = '#% to fire resistance';
const COLD = '#% to cold resistance';
const LIFE = '# to maximum life';
const weights = { [LIFE]: 1, [FIRE]: 2, [COLD]: 2, '#% to lightning resistance': 2, '# to strength': 0.3, '# to dexterity': 0.3, '#% increased movement speed': 8 };
// Act 3 of the sample character: Fire 41% of the 75% wanted, Cold at the maximum, Life 1120 of 1200.
const stats = { FireResist: 41, ColdResist: 75, ColdResistOverCap: 6, LightningResist: 75, Life: 1120, EnergyShield: 0 };
const targets = { resist: 75, life: 1200, moveSpeed: 20 };
const needs = () => needsFor({ stats, targets, weights, config: needsData });
// What is short today: every stat with a target is followed, so that a swap which would open a gap is seen too.
const open = (list) => list.filter((n) => n.short > 0);

test('needs: what the character is short of, read from the build totals and the targets for where it is', () => {
  const list = open(needs());
  assert.deepEqual(list.map((n) => n.key).sort(), [FIRE, LIFE].sort(), 'Cold and Lightning are at the target: no need');
  const fire = list.find((n) => n.key === FIRE);
  assert.deepEqual([fire.have, fire.target, fire.unit, fire.short], [41, 75, '%', 34]);
  assert.equal(fire.extra, weights[FIRE] * (needsData.factor - 1), 'each point towards the gap counts the factor times over');
  const life = list.find((n) => n.key === LIFE);
  assert.deepEqual([life.have, life.target], [1120, 1200]);
  // A stat the player gave no weight is theirs to leave alone.
  assert.equal(open(needsFor({ stats, targets, weights: { ...weights, [FIRE]: 0 }, config: needsData })).some((n) => n.key === FIRE), false);
  // No totals, no needs: nothing is made up.
  assert.deepEqual(needsFor({ stats: {}, targets, weights, config: needsData }), []);
  assert.deepEqual(needsFor({ stats, targets: null, weights, config: needsData }), []);
  // A build with more Energy Shield than Life is not told it lacks Life.
  assert.equal(open(needsFor({ stats: { ...stats, Life: 400, EnergyShield: 2000 }, targets, weights, config: needsData })).some((n) => n.key === LIFE), false);
});

test('needs: an attribute below what gear and gems require is a need, and boots below the speed wanted', () => {
  const list = open(needsFor({ stats: { ...stats, Str: 40, ReqStr: 52, Dex: 90, ReqDex: 80 }, targets, weights, config: needsData, bootsSpeed: 10 }));
  const str = list.find((n) => n.key === '# to strength');
  assert.deepEqual([str.have, str.target], [40, 52]);
  assert.ok(str.extra + weights['# to strength'] >= needsData.attributeRate, 'a requirement not met is worth more than the small weight an attribute usually has');
  assert.equal(list.some((n) => n.key === '# to dexterity'), false);
  const speed = list.find((n) => n.key === '#% increased movement speed');
  assert.deepEqual([speed.have, speed.target], [10, 20]);
  assert.equal(needsFor({ stats, targets, weights, config: needsData }).some((n) => n.key === '#% increased movement speed'), false, 'not judged without knowing the boots');
});

test('scoring: points towards a gap count extra, on the worn piece and the new one alike, and stop at the target', () => {
  const worn = ring('Old Loop', ['+20 to maximum Life']);
  const fireRing = ring('Ember Loop', ['+30% to Fire Resistance']);
  const lifeRing = ring('Hale Loop', ['+65 to maximum Life']);
  // Life is enough here, Fire is 34% short.
  const hale = { ...stats, Life: 1300 };
  const build = { stats: hale, capResists: true, needs: needsFor({ stats: hale, targets, weights, config: needsData }) };
  const plain = { stats: hale, capResists: true };

  // Without needs, 30% Fire (60 points) loses to 65 Life. Short of Fire by 34%, it wins clearly.
  assert.ok(compareItems(fireRing, worn, weights, plain).delta < compareItems(lifeRing, worn, weights, plain).delta);
  const fire = compareItems(fireRing, worn, weights, build);
  const life = compareItems(lifeRing, worn, weights, build);
  assert.ok(fire.delta > life.delta, 'the ring that closes the gap comes first');
  assert.equal(fire.candidate.total, 30 * 2 + 30 * needsData.factor * 2 - 30 * 2, '30 points, each worth the factor times its weight');
  assert.match(fire.notes.join(' '), /short of Fire Resistance \(41% of 75%\)/);

  // Life: 80 short with the ring on; the worn ring's own 20 Life already count towards it, on both sides.
  const room = needRoom(needs(), worn);
  assert.equal(room[LIFE].short, 100, 'with the slot empty the character is 100 short');
  const wornScore = scoreItem(worn, weights, { needs: room }).total;
  assert.equal(wornScore, 20 * needsData.factor);
  // 65 Life is under the 100 still wanted: all of it counts extra.
  assert.equal(scoreItem(lifeRing, weights, { needs: room }).total, 65 * needsData.factor);
  // 150 Life: the first 100 count extra, the rest as usual.
  assert.equal(scoreItem(ring('Vast Loop', ['+150 to maximum Life']), weights, { needs: room }).total, 100 * needsData.factor + 50);

  // Past the target nothing counts extra: with Fire already at 75% the same ring is worth nothing more.
  const capped = { stats: { ...stats, FireResist: 75 }, capResists: true, needs: needsFor({ stats: { ...stats, FireResist: 75 }, targets, weights, config: needsData }) };
  assert.equal(compareItems(fireRing, null, weights, capped).candidate.total, 0);
  // A piece that would open a gap that is closed today loses for it: taking off 40% Fire at exactly 75%.
  const holding = ring('Kiln Loop', ['+40% to Fire Resistance']);
  const at75 = { ...stats, FireResist: 75 };
  const closed = { stats: at75, capResists: true, needs: needsFor({ stats: at75, targets, weights, config: needsData }) };
  assert.equal(open(closed.needs).some((n) => n.key === FIRE), false, 'nothing is short today');
  assert.ok(compareItems(lifeRing, holding, weights, closed).delta < compareItems(lifeRing, holding, weights, { stats: at75, capResists: true }).delta);
});

test('scoring: a swap that would drop an attribute under what gear and gems require is warned about', () => {
  const worn = ring('Brawn Loop', ['+15 to Strength']);
  const next = ring('Hale Loop', ['+65 to maximum Life']);
  const cmp = compareItems(next, worn, weights, { stats: { ...stats, Str: 60, ReqStr: 52 }, capResists: true });
  assert.match(cmp.warnings.join(' '), /Strength would drop to 45, and your gear and gems need 52/);
  assert.equal(compareItems(next, worn, weights, { stats: { ...stats, Str: 80, ReqStr: 52 }, capResists: true }).warnings.length, 0);
  assert.equal(compareItems(next, worn, weights, { stats: { ...stats, Str: 60 }, capResists: true }).warnings.length, 0, 'no requirement in the file, no warning');
});

test('weights: sharpened from the build’s own totals where the file carries them', () => {
  const build = (extra) => ({ equipped: { weapon1: parseItemText('Item Class: Bows\nRarity: Normal\nRecurve Bow\n--------\nItem Level: 45') }, stats: { ...stats, ...extra } });
  const base = suggestWeights(presets, build({}));
  // Nothing in the file about hitting, Critical Hits or defences: the weights are the usual ones, and no note is made up.
  assert.equal(base.notes.some((n) => /Accuracy|Critical|Armour|Evasion/.test(n)), false);

  const sure = suggestWeights(presets, build({ HitChance: 99 }));
  assert.ok(sure.weights['# to accuracy rating'] < base.weights['# to accuracy rating']);
  assert.match(sure.notes.join(' '), /already hit 99% of the time/);
  const wild = suggestWeights(presets, build({ HitChance: 78 }));
  assert.ok(wild.weights['# to accuracy rating'] > base.weights['# to accuracy rating']);
  assert.match(wild.notes.join(' '), /miss about 22% of your attacks/);

  const rare = suggestWeights(presets, build({ CritChance: 6 }));
  assert.ok(rare.weights['#% increased critical damage bonus'] < base.weights['#% increased critical damage bonus']);
  assert.match(rare.notes.join(' '), /Critical Hit only 6% of the time/);
  const often = suggestWeights(presets, build({ CritChance: 48 }));
  assert.ok(often.weights['#% increased critical damage bonus'] > base.weights['#% increased critical damage bonus']);

  const dodger = suggestWeights(presets, build({ Evasion: 1240, Armour: 30 }));
  assert.ok(dodger.weights['@armour'] < base.weights['@armour']);
  assert.equal(dodger.weights['@evasion'], base.weights['@evasion']);
  assert.match(dodger.notes.join(' '), /Evasion Rating and almost no Armour/);
  const both = suggestWeights(presets, build({ Evasion: 900, Armour: 700 }));
  assert.equal(both.weights['@armour'], base.weights['@armour'], 'a build using both keeps both');
});

test('plan: purchases are chosen together, so two pieces are not both paid for to close one gap', () => {
  const worn = { ring1: ring('Old One', ['+10 to maximum Life']), ring2: ring('Old Two', ['+10 to maximum Life']) };
  const listing = (id, name, lines, amount) => ({ id, price: { amount, currency: 'exalted' }, item: ring(name, lines) });
  const market = {
    // Either Fire ring alone closes the 34% gap; the Life ring is the better second purchase.
    ring1: [listing('a', 'Ember A', ['+36% to Fire Resistance'], 10), listing('l', 'Hale', ['+50 to maximum Life'], 10)],
    ring2: [listing('b', 'Ember B', ['+36% to Fire Resistance'], 10), listing('m', 'Hale Two', ['+15 to maximum Life'], 10)],
  };
  const build = { stats, capResists: true, needs: needs() };
  const dealsBySlot = {};
  for (const slot of Object.keys(market)) dealsBySlot[slot] = rankListings(market[slot], worn[slot], weights, {}, build);

  // Scored one slot at a time, a Fire ring looks best in both slots.
  const alone = planPurchases(dealsBySlot, 20);
  assert.deepEqual(alone.picks.map((p) => p.deal.id).sort(), ['a', 'b']);

  const pools = { [FIRE]: { label: 'Fire Resistance', unit: '%', total: 41, cap: 75, target: 75, weight: 2, extra: 2 * (needsData.factor - 1) }, [LIFE]: { label: 'Life', unit: '', total: 1120, cap: Infinity, target: 1200, weight: 1, extra: needsData.factor - 1 } };
  const split = (slot, deal) => splitGain(deal.listing.item, worn[slot], weights, build, Object.keys(pools));
  const plan = planJoint(dealsBySlot, 20, { pools, split });
  assert.deepEqual(plan.picks.map((p) => p.deal.id).sort(), ['b', 'l'], 'one Fire ring and the Life ring: the second Fire ring would buy nothing');
  assert.equal(plan.spent, 20);
  const fire = plan.totals.find((t) => t.key === FIRE);
  assert.deepEqual([fire.from, fire.to, fire.target], [41, 75, 75], 'shown as the game would: never past the maximum');
  const life = plan.totals.find((t) => t.key === LIFE);
  assert.deepEqual([life.from, life.to], [1120, 1150], 'the two old rings and their 10 Life each come off');
  // The gain is what the set is worth together, never more than the pieces counted one by one.
  assert.ok(plan.gain <= plan.picks.reduce((n, p) => n + p.deal.gain, 0) + 1e-9);
  // Money decides as before: with 10 to spend, one ring, and it is a Fire ring.
  const small = planJoint(dealsBySlot, 10, { pools, split });
  assert.equal(small.picks.length, 1);
  assert.match(small.picks[0].deal.id, /^[ab]$/);
  assert.equal(planJoint(dealsBySlot, 0, { pools, split }), null);
  assert.deepEqual(planJoint({}, 50, { pools, split }).picks, []);
});

test('search: signed out, the first pass looks for the gap itself, with a floor so scraps are not returned', () => {
  const need = [{ key: FIRE, short: 34 }];
  const passes = planPasses({ mode: 'plain', current: 40, budget: { amount: 50, currency: 'exalted' }, needs: need, typical: presets.typical });
  assert.equal(passes[0].needKeys[0], FIRE);
  assert.equal(passes[0].minCount, 1);
  assert.ok(passes[0].mins[FIRE] >= 8 && passes[0].mins[FIRE] <= 34, 'asks for a real amount, not more than is missing');
  assert.deepEqual(passes[0].price, { max: 50, currency: 'exalted' });
  assert.equal(passes.length, 4, 'then the three bands as before');
  // Checking every slot stays one small search each; signed in, the weights carry the need instead.
  assert.equal(planPasses({ mode: 'plain', current: 40, budget: null, needs: need, quick: true }).length, 1);
  assert.equal(planPasses({ mode: 'weighted', current: 40, budget: null, needs: need }).some((p) => p.needKeys), false);
  assert.equal(planPasses({ mode: 'plain', current: 40, budget: null, needs: [] }).some((p) => p.needKeys), false);

  // The floor travels in the one stat group the search has always had.
  const body = buildSearchBody({ category: 'accessory.ring', mode: 'plain', minCount: 1, filters: [{ id: 'explicit.stat_fire', weight: 2, key: FIRE, min: 12 }] });
  assert.equal(body.query.stats.length, 1);
  assert.deepEqual(body.query.stats[0].filters[0], { id: 'explicit.stat_fire', value: { min: 12 }, disabled: false });
});

// ------------------------------------------------------------ found by the independent review (0.21.0)

test('review: slow boots are a need for boots, not for whatever else carries movement speed', () => {
  const list = needsFor({ stats, targets, weights, config: needsData, bootsSpeed: 0 });
  const MOVE = '#% increased movement speed';
  assert.ok(needRoom(list, null, 'Boots')[MOVE], 'boots are judged on it');
  assert.equal(needRoom(list, null, 'Body Armours')[MOVE], undefined);
  assert.equal(needRoom(list, null)[MOVE], undefined, 'and nothing is, when the kind of item is not known');
  const vest = parseItemText('Item Class: Body Armours\nRarity: Normal\nSwift Vest\n--------\nItem Level: 40\n--------\n5% increased Movement Speed');
  const cmp = compareItems(vest, null, weights, { stats, capResists: true, needs: list });
  assert.equal(cmp.candidate.total, 5 * weights[MOVE], 'its speed counts as speed always has, and no more');
  assert.doesNotMatch(cmp.notes.join(' '), /short of Movement Speed/);
});

test('review: the weights say a Resistance counts extra only where it does', () => {
  const build = { equipped: {}, stats: { FireResist: 60, ColdResist: 41, LightningResist: 75 } };
  // Cold is under the target for this part of the campaign and is counted as a need; Fire is over the target
  // (but under the maximum) and is not.
  const out = suggestWeights(presets, build, { short: ['#% to cold resistance'] });
  assert.equal(out.weights['#% to cold resistance'], presets.base['#% to cold resistance'], 'not weighted up as well: once is enough');
  assert.match(out.notes.join(' '), /Cold Resistance is 41%.*counts extra/);
  assert.ok(out.weights['#% to fire resistance'] > presets.base['#% to fire resistance'], 'short of the maximum and no need claimed: weighted up as before');
  assert.doesNotMatch(out.notes.filter((n) => /Fire/.test(n)).join(' '), /counts extra/);
  // A guide's totals are the guide's: nothing is said to the player about how often "you" hit.
  const guide = suggestWeights(presets, { equipped: { weapon1: parseItemText('Item Class: Bows\nRarity: Normal\nRecurve Bow\n--------\nItem Level: 45') }, stats: { HitChance: 99, CritChance: 4 } }, { others: true });
  assert.equal(guide.notes.some((n) => /^You /.test(n)), false);
  // No Critical Hit chance worth the name in the file (no skill chosen in Path of Building) is not a reading.
  const none = suggestWeights(presets, { equipped: { weapon1: parseItemText('Item Class: Bows\nRarity: Normal\nRecurve Bow\n--------\nItem Level: 45') }, stats: { CritChance: 0 } });
  assert.equal(none.notes.some((n) => /Critical/.test(n)), false);
});

test('review: the search for a gap asks for less at a low level, where little can roll', () => {
  const need = [{ key: FIRE, short: 30 }, { key: LIFE, short: 220 }];
  const low = planPasses({ mode: 'plain', current: 0, budget: null, needs: need, typical: presets.typical, floor: 0.06 })[0].mins;
  assert.ok(low[FIRE] <= 3 && low[LIFE] <= 6, JSON.stringify(low));
});
