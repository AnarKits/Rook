'use strict';

/** Scaling signals (0.32.0): the Mana-stacking build is the acceptance test. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { findSignals, applySignals } = require('../src/core/signals');
const { importBuildXml } = require('../src/core/pob-import');
const rulesFile = require('../data/signals.json');
const book = require('../data/book.json');
const gemsFile = require('../data/gems.json');
const fx = require('./fixtures');

const MANA = '# to maximum mana';
const LIFE = '# to maximum life';
const SHIELD = '# to maximum energy shield';
const base = { [LIFE]: 1, [MANA]: 0.3, [SHIELD]: 0.4, '@energyShield': 0.4, '# to intelligence': 0.3, '# to strength': 0.3, '#% to chaos resistance': 1.5, '#% increased spell damage': 1.5 };
const node = (name) => { const n = Object.values(book.nodes).find((x) => x.name === name); assert.ok(n, `${name} is in the book`); return n.stats.map((text) => ({ kind: 'passive', name, text })); };

test('signals: the data is sound, and names what the game data really has', () => {
  assert.equal(rulesFile.treeVersion, book.treeVersion, 'the rules were checked against the tree the book holds');
  const ids = new Set();
  for (const rule of rulesFile.rules) {
    assert.ok(!ids.has(rule.id)); ids.add(rule.id);
    if (rule.match) assert.doesNotThrow(() => new RegExp(rule.match, 'i'));
    for (const gem of rule.gems || []) assert.ok(gemsFile.gems[gem] || (gemsFile.supports || []).includes(gem), `${gem} is a gem Path of Building knows`);
    assert.doesNotMatch(rule.say, /\d+%/, 'a direction, not a size');
  }
  // Every rule is set off by at least one real passive or gem in today's data (or is for items only).
  const all = Object.values(book.nodes).flatMap((n) => n.stats.map((text) => ({ kind: 'passive', name: n.name, text })));
  // (No Mana at all voids the Mana rules, so it is looked for apart from them.)
  const hit = new Set([
    ...findSignals([...all.filter((sgn) => !/^You have no Mana$/.test(sgn.text)), { kind: 'gem', name: 'Archmage' }], rulesFile.rules, { style: 'spell' }),
    ...findSignals(all.filter((sgn) => /^You have no Mana$/.test(sgn.text)), rulesFile.rules, { style: 'spell' }),
  ].map((h) => h.id));
  for (const id of ['mana-damage', 'mana-takes-hits', 'mana-takes-elemental', 'mana-takes-some', 'no-life', 'no-mana', 'attribute-damage', 'shield-becomes-mana']) assert.ok(hit.has(id), `${id} matches something real`);
});

test('signals: a Mana-stacking build has Mana, Intelligence and Energy Shield count, and is told why', () => {
  const sources = [{ kind: 'gem', name: 'Archmage' }, ...node('Eldritch Battery'), ...node('Mind Over Matter'), ...node('Arcane Intensity')];
  const hits = findSignals(sources, rulesFile.rules, { style: 'spell' });
  assert.deepEqual(hits.map((h) => h.id).sort(), ['mana-damage', 'mana-takes-hits', 'shield-becomes-mana']);
  // The same gem and passives on a build of attacks: Archmage and Spell Damage do nothing for it, and Rook does not say they do.
  assert.deepEqual(findSignals(sources, rulesFile.rules, { style: 'attack' }).map((h) => h.id).sort(), ['mana-takes-hits', 'shield-becomes-mana']);
  assert.deepEqual(findSignals(sources, rulesFile.rules, {}).map((h) => h.id).sort(), ['mana-takes-hits', 'shield-becomes-mana'], 'a style Rook cannot tell: missed, not guessed');
  const mana = hits.find((h) => h.id === 'mana-damage');
  assert.deepEqual(mana.sources.map((s) => s.name), ['Archmage', 'Arcane Intensity'], 'both things that make it so are named');
  const { weights, signals } = applySignals(base, hits, rulesFile.rules);
  assert.ok(weights[MANA] >= weights[LIFE], 'Mana is worth at least what Life is, for this build');
  assert.ok(weights['# to intelligence'] > base['# to intelligence']);
  assert.equal(weights[SHIELD], weights[MANA], 'Energy Shield becomes Mana, so it is worth what Mana is');
  assert.equal(weights['@energyShield'], weights[MANA]);
  assert.equal(weights['#% increased spell damage'], 1.5, 'what was already right is left alone');
  assert.match(signals.find((s) => s.id === 'mana-damage').say, /^Maximum Mana counts as damage for you \(Archmage and Arcane Intensity\)\.$/);
  assert.match(signals.find((s) => s.id === 'mana-takes-hits').say, /Mind Over Matter/);
});

test('signals: stats that do nothing are put to nothing, and that wins over a rule that would raise them', () => {
  let r = applySignals(base, findSignals(node('Chaos Inoculation'), rulesFile.rules, { style: 'spell' }), rulesFile.rules);
  assert.equal(r.weights[LIFE], 0);
  assert.equal(r.weights['#% to chaos resistance'], 0);
  assert.ok(r.weights[SHIELD] >= 1);
  // Blood Magic with Archmage: no Mana beats "Mana is damage".
  r = applySignals(base, findSignals([{ kind: 'gem', name: 'Archmage' }, ...node('Blood Magic')], rulesFile.rules, { style: 'spell' }), rulesFile.rules);
  assert.equal(r.weights[MANA], 0);
  assert.deepEqual(r.signals.map((sgn) => sgn.id), ['no-mana'], 'the Mana rule is void: neither weighed nor said');
  assert.equal(r.weights['# to intelligence'], base['# to intelligence']);
  // An attribute named in the wording is the one raised.
  assert.deepEqual(findSignals(node('Powerful Casting'), rulesFile.rules, { style: 'attack' }), [], 'Spell Damage per Strength is nothing to a build of attacks');
  r = applySignals(base, findSignals(node('Powerful Casting'), rulesFile.rules, { style: 'spell' }), rulesFile.rules);
  assert.ok(r.weights['# to strength'] > base['# to strength']);
  assert.match(r.signals[0].say, /^Strength counts as damage for you \(Powerful Casting\)\.$/);
  // Nothing found: nothing changed, nothing said.
  r = applySignals(base, findSignals([{ kind: 'passive', name: 'Plain', text: '10% increased Spell Damage' }], rulesFile.rules), rulesFile.rules);
  assert.deepEqual(r.weights, base);
  assert.deepEqual(r.signals, []);
  // Wording on a worn item counts as a passive's does.
  r = findSignals([{ kind: 'item', name: 'Some Unique', text: 'Gain 5% of Damage as extra Fire damage for each 100 maximum Mana' }], rulesFile.rules, { style: 'spell' });
  assert.equal(r[0].id, 'mana-damage');
  // Wording that only looks alike is not matched: a minion's damage, a weapon condition, a buff's size.
  for (const text of ['Minions deal 10% increased Damage per 10 Strength', '1% increased Damage per 10 Dexterity while wielding a Bow', '4% increased Magnitude of Unholy Might Buffs you grant per 100 maximum Mana', 'Hit damage is taken from Mana before Life if your current Mana is higher than your current Life']) {
    assert.deepEqual(findSignals([{ kind: 'passive', name: 'X', text }], rulesFile.rules, { style: 'spell' }), [], text);
  }
  // How much comes off Mana first decides what is said and how much it counts.
  const share = (text) => applySignals(base, findSignals([{ kind: 'item', name: 'X', text }], rulesFile.rules, { style: 'attack' }), rulesFile.rules);
  assert.equal(share('100% of Damage is taken from Mana before Life').signals[0].id, 'mana-takes-hits');
  assert.equal(share('100% of Elemental Damage is taken from Mana before Life').signals[0].id, 'mana-takes-elemental');
  assert.equal(share('8% of Damage is taken from Mana before Life').signals[0].id, 'mana-takes-some');
  assert.ok(share('8% of Damage is taken from Mana before Life').weights[MANA] < share('100% of Damage is taken from Mana before Life').weights[MANA]);
  // Energy Shield that becomes Mana is worth exactly what Mana is: less than before, when Mana is worth little.
  const eb = applySignals(base, findSignals(node('Eldritch Battery'), rulesFile.rules, { style: 'attack' }), rulesFile.rules);
  assert.equal(eb.weights[SHIELD], base[MANA]);
});

test('signals: a saved build gives up its passives and its gems', () => {
  const xml = fx.POB_XML.replace('</PathOfBuilding2>', `  <Tree activeSpec="2">
    <Spec title="old" treeVersion="0_4" nodes="1,2,3"/>
    <Spec title="now" treeVersion="0_5" nodes="45918,57513,19044,999999"/>
  </Tree>
  <Skills activeSkillSet="1">
    <SkillSet id="1">
      <Skill enabled="true" mainActiveSkill="1"><Gem nameSpec="Spark" enabled="true" gemId="Metadata/Items/Gems/SkillGemSpark"/><Gem nameSpec="Unleash" enabled="true" gemId="Metadata/Items/Gems/SupportGemUnleash"/></Skill>
      <Skill enabled="true"><Gem nameSpec="Archmage" enabled="true" gemId="Metadata/Items/Gems/SkillGemArchmage"/></Skill>
      <Skill enabled="false"><Gem nameSpec="Blink" enabled="true"/></Skill>
      <Skill enabled="true"><Gem nameSpec="Frost Bomb" enabled="false"/></Skill>
    </SkillSet>
  </Skills>
</PathOfBuilding2>`);
  const build = importBuildXml(xml);
  assert.deepEqual(build.tree, { version: '0_5', nodes: ['45918', '57513', '19044', '999999'] }, 'the tree in use, not the first in the file');
  assert.deepEqual(build.gems, ['Spark', 'Unleash', 'Archmage'], 'every gem that is switched on, in every group that is');
  // Passives given to one weapon set, and a skill group kept for an item no longer worn, are left out.
  const sets = importBuildXml(fx.POB_XML.replace('</PathOfBuilding2>', '<Tree activeSpec="1"><Spec treeVersion="0_5" nodes="45918,57513,19044"><WeaponSet1 nodes="57513"/></Spec></Tree><Skills><SkillSet id="1"><Skill enabled="true" removed="true"><Gem nameSpec="Archmage" enabled="true"/></Skill></SkillSet></Skills></PathOfBuilding2>'));
  assert.deepEqual(sets.tree.nodes, ['45918', '19044']);
  assert.deepEqual(sets.gems, []);
  // A file with neither says so by having neither.
  const plain = importBuildXml(fx.POB_XML);
  assert.equal(plain.tree, null);
  assert.deepEqual(plain.gems, []);
});
