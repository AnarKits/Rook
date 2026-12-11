'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { orbHelp } = require('../src/core/orb-help');
const shipped = require('../data/orbs.json');

const sample = {
  orbs: [
    { name: 'Regal Orb', does: 'Turns a Magic item into a Rare one.', advice: 'Use it.', better: 'The higher kinds add a stronger Modifier.' },
    { name: 'Artificer’s Orb', also: ['Artificers Orb'], does: 'Adds a socket.', advice: 'Use it.' },
    { has: 'Essence of', does: 'An Essence.', advice: 'Keep it.' },
    { name: 'Greater Essence of Haste', does: 'A named one.', advice: '' },
    { name: 'Broken' },
  ],
};

test('orb help: an orb is found by its name, however it is written', () => {
  assert.equal(orbHelp(sample, 'Regal Orb').say, 'Turns a Magic item into a Rare one. Use it.');
  assert.equal(orbHelp(sample, '  regal  orb ').name, 'Regal Orb');
  assert.equal(orbHelp(sample, "Artificer's Orb").does, 'Adds a socket.');
  assert.equal(orbHelp(sample, 'Artificers Orb').does, 'Adds a socket.');
});

test('orb help: a Greater or Perfect orb uses the plain orb’s entry, with what is different', () => {
  assert.equal(orbHelp(sample, 'Greater Regal Orb').say, 'Turns a Magic item into a Rare one. The higher kinds add a stronger Modifier. Use it.');
  assert.equal(orbHelp(sample, 'Perfect Regal Orb').name, 'Regal Orb');
});

test('orb help: a family shares one answer, and an entry of its own wins', () => {
  assert.equal(orbHelp(sample, 'Lesser Essence of Flames').say, 'An Essence. Keep it.');
  assert.equal(orbHelp(sample, 'Greater Essence of Haste').say, 'A named one.');
});

test('orb help: nothing is said of what he has no entry for', () => {
  assert.equal(orbHelp(sample, 'Mystery Shard'), null);
  assert.equal(orbHelp(sample, 'Broken'), null);
  assert.equal(orbHelp(sample, ''), null);
  assert.equal(orbHelp(null, 'Regal Orb'), null);
  assert.equal(orbHelp({ orbs: 'no' }, 'Regal Orb'), null);
});

test('orb help: the shipped list is sound and short enough to read at a glance', () => {
  assert.ok(shipped.asOf && shipped.about && shipped.checked, 'it says when and against what it was checked');
  assert.ok(shipped.orbs.length >= 12);
  const seen = new Set();
  for (const o of shipped.orbs) {
    const label = o.name || o.has;
    assert.ok(label, 'each entry has a name or a family');
    assert.ok(!seen.has(label), `${label} is listed once`);
    seen.add(label);
    for (const key of ['does', 'advice']) {
      assert.equal(typeof o[key], 'string', `${label}: ${key}`);
      assert.ok(o[key].length >= 15 && o[key].length <= 130, `${label}: ${key} is one short sentence (${o[key].length})`);
      assert.match(o[key], /\.$/, `${label}: ${key} ends as a sentence`);
      assert.doesNotMatch(o[key], /%|\bchance of\b|\bodds\b/i, `${label}: no odds`);
    }
    if (o.better) assert.ok(o.better.length <= 110 && /\.$/.test(o.better), `${label}: better`);
  }
  for (const name of ['Orb of Transmutation', 'Orb of Augmentation', 'Regal Orb', 'Exalted Orb', 'Chaos Orb', 'Orb of Alchemy', 'Divine Orb', 'Vaal Orb', 'Scroll of Wisdom', 'Lesser Essence of Flames', 'Uncut Skill Gem']) {
    assert.ok(orbHelp(shipped, name), `${name} is answered`);
  }
  assert.equal(orbHelp(shipped, 'Orb of Scouring'), null, 'an orb of the first game only has no entry');
});
