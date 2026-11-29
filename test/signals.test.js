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
  const hit = new Set(findSignals([...all, { kind: 'gem', name: 'Archmage' }], rulesFile.rules).map((h) => h.id));
  for (const id of ['mana-damage', 'mana-takes-hits', 'mana-takes-some', 'no-life', 'no-mana', 'attribute-damage', 'shield-becomes-mana']) assert.ok(hit.has(id), `${id} matches something real`);
});

test('signals: a Mana-stacking build has Mana, Intelligence and Energy Shield count, and is told why', () => {
  const sources = [{ kind: 'gem', name: 'Archmage' }, ...node('Eldritch Battery'), ...node('Mind Over Matter'), ...node('Arcane Intensity')];
  const hits = findSignals(sources, rulesFile.rules);
  assert.deepEqual(hits.map((h) => h.id).sort(), ['mana-damage', 'mana-takes-hits', 'shield-becomes-mana']);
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
  let r = applySignals(base, findSignals(node('Chaos Inoculation'), rulesFile.rules), rulesFile.rules);
  assert.equal(r.weights[LIFE], 0);
  assert.equal(r.weights['#% to chaos resistance'], 0);
  assert.ok(r.weights[SHIELD] >= 1);
  // Blood Magic with Archmage: no Mana beats "Mana is damage".
  r = applySignals(base, findSignals([{ kind: 'gem', name: 'Archmage' }, ...node('Blood Magic')], rulesFile.rules), rulesFile.rules);
  assert.equal(r.weights[MANA], 0);
  // An attribute named in the wording is the one raised.
  r = applySignals(base, findSignals(node('Powerful Casting'), rulesFile.rules), rulesFile.rules);
  assert.ok(r.weights['# to strength'] > base['# to strength']);
  assert.match(r.signals[0].say, /^Strength counts as damage for you \(Powerful Casting\)\.$/);
  // Nothing found: nothing changed, nothing said.
  r = applySignals(base, findSignals([{ kind: 'passive', name: 'Plain', text: '10% increased Spell Damage' }], rulesFile.rules), rulesFile.rules);
  assert.deepEqual(r.weights, base);
  assert.deepEqual(r.signals, []);
  // Wording on a worn item counts as a passive's does.
  r = findSignals([{ kind: 'item', name: 'Some Unique', text: 'Gain 5% of Damage as extra Fire damage for each 100 maximum Mana' }], rulesFile.rules);
  assert.equal(r[0].id, 'mana-damage');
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
  // A file with neither says so by having neither.
  const plain = importBuildXml(fx.POB_XML);
  assert.equal(plain.tree, null);
  assert.deepEqual(plain.gems, []);
});
