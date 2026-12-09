'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const feed = require('../src/core/price-feed');
const { priceBook } = require('../src/core/craft-cost');

const EX = feed.EXALTED;
const CHAOS = 'Metadata/Items/Currency/CurrencyRerollRare';
const REGAL = 'Metadata/Items/Currency/CurrencyUpgradeMagicToRare';
const market = (league, other, orbs, exalted) => ({ league, market_id: `${other}|${EX}`, market_pair: [other, EX], volume_traded: { [other]: orbs, [EX]: exalted } });
const shipped = { asOf: '2026-11-22', league: 'Forbidden Rites', unit: 'Exalted Orb', prices: { 'Orb of Transmutation': 0.05, 'Regal Orb': 1, 'Exalted Orb': 1, 'Chaos Orb': 50, Essence: 1 } };

test('prices: an orb costs what changed hands for it, summed over the hours read', () => {
  const hours = [
    { markets: [market('Standard', CHAOS, 100, 9000), market('Standard', REGAL, 30, 6)] },
    { markets: [market('Standard', CHAOS, 100, 11000), market('Standard', REGAL, 30, 6)] },
  ];
  const got = feed.digest(hours);
  assert.equal(got.Standard['Chaos Orb'].price, 100); // 20000 Exalted Orbs for 200 Chaos Orbs
  assert.equal(got.Standard['Regal Orb'].price, 0.2);
  assert.equal(got.Standard['Chaos Orb'].traded, 200);
});

test('prices: too few traded, a private league, an unknown item and a pair without Exalted Orbs are all left out', () => {
  const hours = [{ markets: [
    market('Standard', CHAOS, feed.MIN_TRADED - 1, 500),
    market('Friends (PL12345)', CHAOS, 500, 50000),
    market('Standard', 'Metadata/Items/Currency/SomethingNew', 500, 500),
    { league: 'Standard', market_pair: [CHAOS, REGAL], volume_traded: { [CHAOS]: 100, [REGAL]: 900 } },
    null, { league: 'Standard' },
  ] }];
  assert.deepEqual(feed.digest(hours), {});
  assert.deepEqual(feed.digest(null), {});
});

test('prices: the published file lies over the shipped one for the player\'s league only, and only for orbs the coach prices', () => {
  const file = feed.makeFile([{ markets: [market('Standard', CHAOS, 100, 10600), market('Standard', 'Metadata/Items/Currency/CurrencyModValues', 100, 90000)] }], Date.parse('2026-12-09T12:00:00Z'));
  assert.equal(file.leagues.Standard.prices['Divine Orb'], 900);
  const laid = feed.overlay(file, 'Standard', shipped);
  assert.equal(laid.prices['Chaos Orb'], 106);
  assert.equal(laid.prices['Regal Orb'], 1, 'not in the file: as shipped');
  assert.equal(laid.prices.Essence, 1);
  assert.equal('Divine Orb' in laid.prices, false, 'the coach does not price it, so it is not added');
  assert.deepEqual([laid.asOf, laid.league, laid.source], ['2026-12-09', 'Standard', 'exchange']);
  assert.equal(feed.overlay(file, 'A New League', shipped), null, 'nothing for that league: the shipped prices stay');
  const book = priceBook(laid, { league: 'Standard', rates: { chaos: 80 } }, Date.parse('2026-12-10'));
  assert.equal(book.each['Chaos Orb'], 80, 'the player\'s own figure still wins');
  assert.deepEqual([book.source, book.stale], ['exchange', false]);
});

test('prices: a file that is not sound changes nothing', () => {
  const good = feed.makeFile([{ markets: [market('Standard', CHAOS, 100, 10600)] }], Date.now());
  for (const bad of [null, 'text', {}, { ...good, format: 2 }, { ...good, made: 'yesterday' }, { ...good, unit: 'Chaos Orb' }, { ...good, leagues: { Standard: { prices: { 'Chaos Orb': -4 } } } }, { ...good, leagues: { Standard: { prices: { 'Chaos Orb': '106' } } } }, { ...good, leagues: { __proto__: null } }]) {
    assert.equal(feed.overlay(bad, 'Standard', shipped), null);
  }
  assert.equal(feed.overlay(good, 'constructor', shipped), null);
});
