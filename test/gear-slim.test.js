'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const slim = require('../src/renderer/js/gear-slim.js');

const SLOTS = [{ key: 'weapon', item: null }, { key: 'helmet', item: { name: 'Cap' } }, { key: 'offhand', item: null }];

test('slim Gear checker: in Simple no slot is open until the player opens one; otherwise the first worn piece is', () => {
  assert.equal(slim.openSlot({}, SLOTS, true), null, 'Simple, nothing chosen yet');
  assert.equal(slim.openSlot({ slot: 'offhand' }, SLOTS, true), 'offhand', 'Simple, a slot the player (or Next, or another window) opened');
  assert.equal(slim.openSlot({ slot: 'gone' }, SLOTS, true), null, 'a slot that no longer exists is no slot');
  assert.equal(slim.openSlot({}, SLOTS, false), 'helmet', 'Standard and Full: the first slot with something worn, as before');
  assert.equal(slim.openSlot({ slot: 'gone' }, SLOTS, false), 'helmet');
  assert.equal(slim.openSlot({}, [{ key: 'weapon', item: null }], false), 'weapon', 'nothing worn: the first slot');
  assert.equal(slim.openSlot({ slot: 'offhand' }, SLOTS, false), 'offhand');
  const l = {};
  slim.openSlot(l, SLOTS, false);
  assert.equal(l.slot, undefined, 'looking does not choose: going to Simple afterwards still starts with no slot open');
});

test('slim Gear checker: the More link counts what is really there and leaves out what is not', () => {
  assert.equal(slim.moreLabel({ goals: 4, checkup: true, vendor: true, killer: true }), 'More: 4 other goals, the full check-up, vendor search');
  assert.equal(slim.moreLabel({ goals: 1, checkup: true, vendor: false }), 'More: 1 other goal, the full check-up');
  assert.equal(slim.moreLabel({ goals: 0, checkup: false, vendor: true }), 'More: vendor search');
  assert.equal(slim.moreLabel({ goals: 0, checkup: false, vendor: false, killer: true }), 'More: what kills you', 'only the question: it is named, so the link is never empty');
  assert.equal(slim.moreLabel({ goals: 0, checkup: false, vendor: false, killer: false }), null, 'nothing behind it: no link');
});

test('slim Gear checker: one main button at a time in Simple', () => {
  assert.equal(slim.nextIsMain({ simple: true, open: null }), true, 'no slot open: the Next box has the gold button');
  assert.equal(slim.nextIsMain({ simple: true, open: 'offhand' }), false, 'a slot open: its own button is the gold one');
  assert.equal(slim.nextIsMain({ simple: true, open: null, pending: true }), false, 'a build waiting to be imported has the gold button');
  assert.equal(slim.nextIsMain({ simple: false, open: 'offhand' }), true, 'Standard and Full are as they were');
});

test('slim Gear checker: the page and the preview both load its script, before the Gear checker', () => {
  const fs = require('fs');
  const path = require('path');
  const page = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'overlay.html'), 'utf8');
  const preview = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'build-preview.js'), 'utf8');
  for (const text of [page, preview]) {
    const at = text.indexOf('gear-slim.js');
    assert.ok(at > 0 && at < text.indexOf('panel-gear.js'));
  }
});
