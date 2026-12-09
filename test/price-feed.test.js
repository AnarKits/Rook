'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const feed = require('../src/core/price-feed');
const { priceBook } = require('../src/core/craft-cost');

// The shape poe.ninja's exchange overview answered with on 9 Dec 2026 (read from GitHub by a test job).
const overview = (lines, extra = {}) => ({
  core: { items: [{ id: 'divine', name: 'Divine Orb' }, { id: 'exalted', name: 'Exalted Orb' }], rates: { exalted: 951.4, chaos: 5.96 }, primary: 'divine', secondary: 'chaos', ...extra },
  lines: lines.map(([id, primaryValue, volumePrimaryValue]) => ({ id, primaryValue, volumePrimaryValue })),
  items: lines.map(([id, , , name]) => ({ id, name, category: 'Currency' })),
});
const currency = overview([
  ['chaos', 0.1677, 6982, 'Chaos Orb'],
  ['exalted', 0.001051, 98.17, 'Exalted Orb'],
  ['regal', 0.003038, 3.83, 'Regal Orb'],
  ['divine', 1, 6982, 'Divine Orb'],
]);
const essences = overview([
  ['essence-of-delirium', 6.29, 181.5, 'Essence of Delirium'],
  ['essence-of-electricity', 0.01051, 0.005255, 'Essence of Electricity'],
]);
const gems = overview([['uncut-skill-gem-12', 0.03226, 0.5, 'Uncut Skill Gem (Level 12)']]);
const shipped = { asOf: '2026-11-22', league: 'Forbidden Rites', unit: 'Exalted Orb', prices: { 'Orb of Transmutation': 0.05, 'Regal Orb': 1, 'Exalted Orb': 1, 'Chaos Orb': 50, Essence: 1 } };
const at = Date.parse('2026-12-09T12:00:00Z');
const file = () => feed.makeFile([
  { id: 'Standard', name: 'Standard', overviews: [currency, essences, gems] },
  { id: 'Hardcore', name: 'Hardcore', overviews: [overview([['chaos', 0.5, 900, 'Chaos Orb']], { rates: { exalted: 400 } })] },
], at);

test('prices: poe.ninja\'s figures become Exalted Orbs through its own rate', () => {
  const read = feed.readOverview(currency);
  assert.equal(read.prices['Chaos Orb'], 160); // 0.1677 of a Divine Orb at 951.4 Exalted Orbs to one
  assert.equal(read.prices['Regal Orb'], 2.89);
  assert.equal(read.prices['Divine Orb'], 951);
  assert.equal(read.prices['Exalted Orb'], 1);
  assert.deepEqual(read.thin, []);
  assert.deepEqual(feed.readOverview(essences).thin, ['Essence of Electricity'], 'next to nothing traded: marked as rough');
});

test('prices: an answer that is not understood gives nothing rather than a guess', () => {
  for (const bad of [null, 'text', {}, { core: {}, lines: [], items: [] }, overview([['chaos', 0.1, 9, 'Chaos Orb']], { rates: {} }), overview([['chaos', 0.1, 9, 'Chaos Orb']], { rates: { exalted: 'many' } }), overview([['chaos', -1, 9, 'Chaos Orb'], ['x', 'NaN', 1, 'X'], ['nameless', 1, 1, '']])]) {
    assert.deepEqual(feed.readOverview(bad).prices, {});
  }
  // Priced in Exalted Orbs already: no rate is needed.
  assert.equal(feed.readOverview(overview([['chaos', 160, 9000, 'Chaos Orb']], { primary: 'exalted', rates: {} })).prices['Chaos Orb'], 160);
});

test('prices: each league keeps its own list, and one league\'s price is never used for another', () => {
  const f = file();
  assert.deepEqual(Object.keys(f.leagues), ['Standard', 'Hardcore']);
  assert.equal(f.leagues.Standard.prices['Chaos Orb'], 160);
  assert.equal(f.leagues.Hardcore.prices['Chaos Orb'], 200);
  assert.equal(feed.worthOf(f, 'Hardcore', 'Chaos Orb').each, 200);
  assert.equal(feed.worthOf(f, 'Hardcore', 'Essence of Delirium'), null, 'Hardcore has no such price: nothing is borrowed from Standard');
  assert.equal(feed.worthOf(f, 'A New League', 'Chaos Orb'), null);
  assert.equal(feed.overlay(f, 'A New League', shipped), null, 'nothing for that league: the shipped prices stay');
});

test('prices: the published file lies over the shipped one only for orbs the coach prices', () => {
  const laid = feed.overlay(file(), 'Standard', shipped);
  assert.equal(laid.prices['Chaos Orb'], 160);
  assert.equal(laid.prices['Regal Orb'], 2.89);
  assert.equal(laid.prices['Orb of Transmutation'], 0.05, 'not in the file: as shipped');
  assert.equal(laid.prices.Essence, 1);
  assert.equal('Divine Orb' in laid.prices, false, 'the coach does not price it, so it is not added');
  assert.deepEqual([laid.asOf, laid.league, laid.source], ['2026-12-09', 'Standard', 'published']);
  const book = priceBook(laid, { league: 'Standard', rates: { chaos: 80 } }, Date.parse('2026-12-10'));
  assert.equal(book.each['Chaos Orb'], 80, 'the player\'s own figure still wins');
  assert.deepEqual([book.source, book.stale], ['published', false]);
});

test('prices: what a stackable is worth, with an uncut gem found by its level, and thin trade said', () => {
  const f = file();
  assert.deepEqual(feed.worthOf(f, 'Standard', 'Essence of Delirium'), { name: 'Essence of Delirium', each: 5980, thin: false, made: '2026-12-09' });
  assert.equal(feed.worthOf(f, 'Standard', 'Essence of Electricity').thin, true);
  assert.equal(feed.worthOf(f, 'Standard', 'Uncut Skill Gem', 12).name, 'Uncut Skill Gem (Level 12)');
  assert.equal(feed.worthOf(f, 'Standard', 'Uncut Skill Gem', 13), null);
  assert.equal(feed.worthOf(f, 'Standard', 'Mirror of Kalandra'), null);
});

test('prices: a file that is not sound changes nothing', () => {
  const good = file();
  for (const bad of [null, 'text', {}, { ...good, format: 1 }, { ...good, made: 'yesterday' }, { ...good, unit: 'Chaos Orb' }, { ...good, leagues: { Standard: { prices: { 'Chaos Orb': -4 } } } }, { ...good, leagues: { Standard: { prices: { 'Chaos Orb': '160' } } } }, { ...good, leagues: { Standard: { prices: ['Chaos Orb'] } } }]) {
    assert.equal(feed.overlay(bad, 'Standard', shipped), null);
    assert.equal(feed.worthOf(bad, 'Standard', 'Chaos Orb'), null);
  }
  assert.equal(feed.overlay(good, 'constructor', shipped), null);
  assert.equal(feed.worthOf(good, 'Standard', 'constructor'), null);
});
