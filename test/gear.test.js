'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseItemText } = require('../src/core/item-parser');
const { importBuild, encodePobCode } = require('../src/core/pob-import');
const { suggestWeights, resistSummary } = require('../src/core/stat-weights');
const { scoreItem, compareItems, pickComparison, resistRoom } = require('../src/core/upgrade-score');
const { lookupUrl, lookupsFor } = require('../src/core/lookup');
const { StatsIndex } = require('../src/core/trade-stats');
const { resolveFilters, tradeComparableScore, buildSearchBody, planPasses, statFits } = require('../src/core/trade-query');
const { RateLimiter, parseRuleList } = require('../src/core/rate-limiter');
const zlib = require('zlib');
const { itemTextForPob } = require('../src/core/item-text');
const { TradeClient, TradeError, tradeItemToItem, normaliseListing, packQuery, unpackQuery, exactQuery } = require('../src/core/trade-client');
const { priceInBase, rankDeals, rankListings, highlightDeals, defaultTiers, buildMatrix, planPurchases, parsePriceNote, formatPrice, currencyName } = require('../src/core/price-matrix');
const presets = require('../data/weight-presets.json');
const seed = require('../data/trade-stats-seed.json');
const fx = require('./fixtures');

const build = () => importBuild(encodePobCode(fx.POB_XML));

// ------------------------------------------------------------------ weights

test('weights follow the build', () => {
  const b = build();
  const { weights, style, notes } = suggestWeights(presets, b);
  assert.equal(style, 'attack', 'a bow means attacks');
  assert.equal(weights['@pdps'], 3);
  assert.equal(weights['#% to cold resistance'], 3.5, 'cold is uncapped (52%), so it is weighted up');
  assert.equal(weights['#% to lightning resistance'], 0.8, 'lightning is 31% over cap, so it is weighted down');
  assert.equal(weights['#% to fire resistance'], 2, 'fire is capped but not far over');
  assert.equal(weights['# to maximum life'], 1);
  assert.ok(notes.some((n) => /Cold Resistance is 52% \(maximum 75%\)/.test(n)));
  assert.ok(notes.some((n) => /Damage weights set for Attacks \(Bows, Crossbows, Quarterstaves, Spears, Maces\)/.test(n)), 'the game\'s own names for the weapon classes');
  assert.equal(weights['@openPrefix'], 0, 'room to craft counts for nothing until the player says what it is worth');
  assert.equal(weights['#% increased attack speed'], 8);
});

test('energy shield builds and unknown weapons', () => {
  const es = suggestWeights(presets, { equipped: {}, stats: { Life: 900, EnergyShield: 2400 } });
  assert.equal(es.weights['# to maximum energy shield'], 1);
  assert.equal(es.weights['# to maximum life'], 0.5);
  assert.equal(es.style, null);
  assert.ok(es.notes.some((n) => /No Main Hand weapon/.test(n)));
  assert.ok(es.notes.some((n) => /Energy Shield is higher than Life/.test(n)));
  const forced = suggestWeights(presets, null, { style: 'spell' });
  assert.equal(forced.weights['#% increased spell damage'], 1.5);
});

// ------------------------------------------------------------------ scoring

test('an item is scored from its modifier lines', () => {
  const item = parseItemText(fx.GLOVES_UPGRADE_PLAIN);
  const weights = { '# to maximum life': 1, '#% to fire resistance': 2, '#% to cold resistance': 3.5 };
  const score = scoreItem(item, weights);
  assert.equal(score.total, 88 + 62 + 94.5);
  assert.equal(score.parts[0].key, '#% to cold resistance', 'biggest contribution first');
});

test('comparing copied gloves with the gloves in the build', () => {
  const b = build();
  const { weights } = suggestWeights(presets, b);
  const candidate = parseItemText(fx.GLOVES_UPGRADE_PLAIN);
  const cmp = compareItems(candidate, b.equipped.gloves, weights, { stats: b.stats, level: 62 });
  assert.equal(cmp.mode.useDefences, true, 'both show evasion, so defence totals are used');
  assert.equal(cmp.verdict, 'upgrade');
  assert.ok(cmp.delta > 0);
  const life = cmp.headline.find((h) => h.label === 'maximum Life');
  assert.deepEqual({ from: life.from, to: life.to, diff: life.diff }, { from: 45, to: 88, diff: 43 });
  const evasion = cmp.headline.find((h) => h.label === 'Evasion Rating');
  assert.equal(evasion.diff, 24);
  assert.equal(cmp.warnings.length, 0, 'lightning drops 15 but the build is 31 over the cap');
});

test('a swap that would uncap a resistance is called out', () => {
  const b = build();
  const { weights } = suggestWeights(presets, b);
  // Fire is 75 with 4 spare; the candidate has no fire resistance at all.
  const noFire = parseItemText(fx.GLOVES_UPGRADE_PLAIN.replace('+31% to Fire Resistance\n', ''));
  const cmp = compareItems(noFire, b.equipped.gloves, weights, { stats: b.stats, level: 62 });
  assert.ok(cmp.warnings.some((w) => /Fire Resistance would drop to about 49% \(maximum 75%\)/.test(w)), cmp.warnings.join(' | '));
});

test('level requirement and weapon caveats', () => {
  const b = build();
  const { weights } = suggestWeights(presets, b);
  const bow = parseItemText(fx.BOW_ADVANCED);
  const cmp = compareItems(bow, b.equipped.weapon1, weights, { stats: b.stats, level: 40 });
  assert.equal(cmp.mode.useDps, false, 'the build export has no damage numbers for the equipped bow');
  assert.ok(cmp.warnings.some((w) => /Requires Level 51/.test(w)));
  assert.ok(cmp.warnings.some((w) => /Copy your equipped weapon/.test(w)));
  const self = compareItems(bow, bow, weights, {});
  assert.equal(self.mode.useDps, true);
  assert.equal(self.delta, 0);
  assert.equal(self.verdict, 'sidegrade');
});

test('rings are compared with the weaker ring', () => {
  const b = build();
  const { weights } = suggestWeights(presets, b);
  const candidate = parseItemText(fx.RING_ADVANCED);
  const pickA = pickComparison(candidate, b.equipped, ['ring1', 'ring2'], weights);
  const s1 = scoreItem(b.equipped.ring1, weights).total;
  const s2 = scoreItem(b.equipped.ring2, weights).total;
  assert.equal(pickA.slot, s1 <= s2 ? 'ring1' : 'ring2');
  const empty = pickComparison(candidate, { ring1: b.equipped.ring1 }, ['ring1', 'ring2'], weights);
  assert.equal(empty.slot, 'ring2', 'an empty slot always wins');
  assert.equal(empty.equipped, null);
});

// ------------------------------------------------------------- trade stats

test('trade stat list becomes a lookup', () => {
  const index = StatsIndex.fromApi(fx.TRADE_STATS);
  assert.deepEqual(index.resolve('# to maximum life'), { ids: ['pseudo.pseudo_total_life'], inverted: false, pseudo: true });
  assert.deepEqual(index.resolve('#% to lightning resistance').ids, ['explicit.stat_1671376347'], 'no pseudo listed, so the explicit id');
  assert.deepEqual(index.resolve('#% increased armour', { local: true }).ids, ['explicit.stat_1062208444']);
  assert.deepEqual(index.resolve('#% increased armour', { local: false }).ids, ['explicit.stat_2866361420']);
  assert.deepEqual(index.resolve('# to spirit').ids, ['explicit.stat_3981240776', 'explicit.stat_2704225257']);
  assert.equal(index.resolve('#% increased attribute requirements').inverted, true);
  assert.equal(index.resolve('no such stat'), null);
  assert.equal(index.resolve('line one # line two'), null, 'multi-line stats are skipped');

  const copy = StatsIndex.fromSeed(index.toSeed());
  assert.deepEqual(copy.resolve('#% increased armour', { local: true }), index.resolve('#% increased armour', { local: true }));
});

test('the built-in stat list covers every preset weight', () => {
  const index = StatsIndex.fromSeed(seed);
  const keys = new Set(Object.keys(presets.base));
  for (const style of Object.values(presets.styles)) for (const key of Object.keys(style.weights)) keys.add(key);
  const missing = [...keys].filter((k) => !k.startsWith('@') && !index.resolve(k, { local: true }));
  assert.deepEqual(missing, []);
  assert.equal(index.resolve('# to maximum life').pseudo, true);
});

test('weights become trade filters, biggest first', () => {
  const index = StatsIndex.fromApi(fx.TRADE_STATS);
  const { filters, unresolved } = resolveFilters(
    { '# to maximum life': 1, '#% to fire resistance': 2, '# to spirit': 1.5, '#% increased attribute requirements': -0.5, '@armour': 5, 'made up': 3, 'zero': 0 },
    index,
    {},
  );
  assert.deepEqual(unresolved, ['made up']);
  assert.deepEqual(
    filters.map((f) => [f.id, f.weight]),
    [
      ['pseudo.pseudo_total_fire_resistance', 2],
      ['explicit.stat_3981240776', 1.5],
      ['explicit.stat_2704225257', 1.5],
      ['pseudo.pseudo_total_life', 1],
      ['explicit.stat_9999', 0.5],
    ],
    'the "reduced" stat has its weight flipped for the trade site',
  );
});

test('the search minimum mirrors how the trade site adds things up', () => {
  const index = StatsIndex.fromApi(fx.TRADE_STATS);
  const { filters } = resolveFilters({ '# to maximum life': 1, '#% to fire resistance': 2, '#% to lightning resistance': 2 }, index, {});
  const b = build();
  // ring1: +25% fire implicit and +30 life. Fire is a pseudo total (implicit counts).
  assert.equal(tradeComparableScore(b.equipped.ring1, filters), 30 + 50);
  // gloves: 45 life, 30 fire, 15 lightning (explicit id, explicit modifier)
  assert.equal(tradeComparableScore(b.equipped.gloves, filters), 45 + 60 + 30);
  assert.equal(tradeComparableScore(null, filters), 0);
});

test('search request body', () => {
  const body = buildSearchBody({
    category: 'armour.gloves',
    filters: [{ id: 'pseudo.pseudo_total_life', weight: 1 }, { id: 'explicit.stat_1671376347', weight: 2 }],
    minScore: 135.4,
    maxLevel: 62,
    price: { max: 5, currency: 'divine' },
  });
  assert.deepEqual(body, {
    query: {
      status: { option: 'available' },
      stats: [
        {
          type: 'weight',
          filters: [
            { id: 'pseudo.pseudo_total_life', value: { weight: 1 }, disabled: false },
            { id: 'explicit.stat_1671376347', value: { weight: 2 }, disabled: false },
          ],
          disabled: false,
          value: { min: 135 },
        },
      ],
      filters: {
        type_filters: { filters: { category: { option: 'armour.gloves' }, rarity: { option: 'nonunique' } } },
        trade_filters: { filters: { price: { max: 5, option: 'divine' } } },
        req_filters: { filters: { lvl: { max: 62 } } },
      },
    },
    sort: { price: 'asc' },
  });
  assert.deepEqual(buildSearchBody({ category: 'jewel', filters: [{ id: 'x', weight: 1 }], sort: 'score' }).sort, { 'statgroup.0': 'desc' });
  assert.throws(() => buildSearchBody({ category: 'jewel', filters: [] }), /nothing to search by/);
  assert.throws(() => buildSearchBody({ filters: [{ id: 'x', weight: 1 }] }), /item type/);
});

test('the signed-out search is one "count" group, which the trade site accepts from anyone', () => {
  const filters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id, i) => ({ id, weight: i === 2 ? -1 : 1 }));
  const body = buildSearchBody({ category: 'armour.boots', filters, mode: 'plain', minCount: 2, price: { min: 3, max: 8, currency: 'exalted' }, status: 'securable', sort: 'score' });
  assert.equal(body.query.stats.length, 1);
  const group = body.query.stats[0];
  assert.equal(group.type, 'count');
  assert.deepEqual(group.value, { min: 2 });
  assert.deepEqual(group.filters.map((f) => f.id), ['a', 'b', 'd', 'e', 'f', 'g'], 'six stats at most, and never one the build wants less of');
  assert.ok(group.filters.every((f) => !('value' in f)), 'no weights: the stat only has to be there');
  assert.deepEqual(body.query.filters.trade_filters.filters.price, { min: 3, max: 8, option: 'exalted' });
  assert.equal(body.query.status.option, 'securable');
  assert.deepEqual(body.sort, { price: 'asc' }, 'there is no weighted sum to sort by');
  assert.equal(buildSearchBody({ category: 'jewel', filters: [{ id: 'x', weight: 1 }], mode: 'plain', minCount: 3 }).query.stats[0].value.min, 1, 'cannot ask for more stats than were given');
  assert.throws(() => buildSearchBody({ category: 'jewel', filters: [{ id: 'x', weight: -1 }], mode: 'plain' }), /nothing to search by/);
});

test('which searches are run for a slot', () => {
  const budget = { amount: 20, currency: 'exalted' };
  const weighted = planPasses({ mode: 'weighted', current: 100, budget });
  assert.deepEqual(weighted.map((p) => [p.sort, p.minScore, p.price || null]), [
    ['price', 103, null],
    ['score', 103, { max: 20, currency: 'exalted' }],
  ]);
  const noLimit = planPasses({ mode: 'weighted', current: 100, budget: null });
  assert.deepEqual(noLimit.map((p) => [p.sort, p.minScore]), [['price', 103], ['price', 140]]);
  assert.equal(planPasses({ mode: 'weighted', current: 100, budget, quick: true }).length, 1);

  const plain = planPasses({ mode: 'plain', current: 100, budget });
  assert.deepEqual(plain.map((p) => p.price), [
    { max: 2, currency: 'exalted' },
    { min: 2, max: 8, currency: 'exalted' },
    { min: 8, max: 20, currency: 'exalted' },
  ]);
  assert.ok(plain.every((p) => p.minScore === undefined));
  assert.equal(planPasses({ mode: 'plain', current: 0, budget: { amount: 2, currency: 'divine' } }).length, 1, 'a tiny budget is one band');
  assert.equal(planPasses({ mode: 'plain', current: 0, budget: null })[0].price, undefined);
  assert.equal(planPasses({ mode: 'plain', current: 0, budget, quick: true }).length, 1);
  // Bands leave no gap, not even for a price between two whole numbers: each starts where the last ended.
  // A listing priced exactly on an edge is read by both and kept once (listings are held by their id).
  for (const amount of [4, 5, 7, 12, 50, 300, 1000]) {
    const bands = planPasses({ mode: 'plain', current: 0, budget: { amount, currency: 'exalted' } }).map((p) => p.price);
    assert.equal(bands.at(-1).max, amount);
    for (let i = 1; i < bands.length; i++) assert.equal(bands[i].min, bands[i - 1].max, `budget ${amount}`);
  }
});

test('search stats are ranked by what they are likely to add, and kept to the item type', () => {
  const index = StatsIndex.fromSeed(seed);
  const weights = { ...presets.base, ...presets.styles.attack.weights };
  const opts = { local: true, typical: presets.typical, limit: 6 };
  const keysFor = (category, worn = []) => resolveFilters(weights, index, { ...opts, category, worn }).filters.map((f) => f.key);

  const gloves = keysFor('armour.gloves');
  assert.ok(gloves.includes('# to maximum life'), gloves.join(' | '));
  assert.ok(gloves.includes('#% to fire resistance'));
  assert.ok(!gloves.includes('#% increased movement speed'), 'Movement Speed only rolls on Boots');
  assert.ok(!gloves.includes('adds # to # physical damage'), 'weapon-only damage is not asked for on Gloves');
  assert.ok(keysFor('armour.boots').includes('#% increased movement speed'));
  assert.ok(keysFor('weapon.bow').includes('adds # to # physical damage'));
  assert.equal(statFits('#% to critical hit chance', 'accessory.ring'), false);
  assert.equal(statFits('#% to critical hit chance', 'weapon.warstaff'), true);
  assert.equal(statFits('# to maximum life', 'accessory.ring'), true);

  // Stats on the item worn in the slot go first: they are known to roll there.
  const worn = '#% to lightning resistance';
  assert.ok(!gloves.includes(worn), gloves.join(' | '));
  assert.equal(keysFor('armour.gloves', [worn])[0], worn);

  // How many were left out is reported, so the window can say so.
  const all = resolveFilters(weights, index, { ...opts, category: 'armour.gloves', limit: 100 });
  const few = resolveFilters(weights, index, { ...opts, category: 'armour.gloves', limit: 4 });
  assert.equal(few.filters.length, 4);
  assert.equal(few.dropped, all.filters.length - 4);
  assert.deepEqual(few.unresolved, all.unresolved);
  assert.ok(!all.unresolved.some((k) => k.startsWith('@')), 'item totals are scored by Rook, not reported as unsearchable');
});

test('room to craft is worth something, in scoring and in the search', () => {
  const ring = parseItemText(fx.RING_ADVANCED); // 2 empty Prefix Modifiers, 1 empty Suffix Modifier
  assert.deepEqual([ring.affixes.openPrefixes, ring.affixes.openSuffixes], [2, 1]);
  const none = scoreItem(ring, { '@openPrefix': 0, '@openSuffix': 0 }).total;
  const some = scoreItem(ring, { '@openPrefix': 20, '@openSuffix': 10 });
  assert.equal(some.total - none, 50);
  assert.ok(some.parts.some((p) => p.label === 'Empty Prefix Modifier' && p.points === 40));
  // A plain Ctrl+C copy does not say which Modifiers are Prefixes, so nothing is claimed for it.
  const plain = parseItemText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(scoreItem(plain, { '@openPrefix': 20 }).total, scoreItem(plain, {}).total);

  const index = StatsIndex.fromSeed(seed);
  const { filters } = resolveFilters({ '@openPrefix': 20, '@openSuffix': 10, '@armour': 1 }, index, {});
  assert.deepEqual(filters.map((f) => f.id), ['pseudo.pseudo_number_of_empty_prefix_mods', 'pseudo.pseudo_number_of_empty_suffix_mods']);
  assert.equal(tradeComparableScore(ring, filters), 50);
});

test('stats are worded as the game words them', () => {
  const { labelForKey, shortLabelForKey, registerLabels } = require('../src/core/text');
  // Before any list is loaded, the words the game capitalises are capitalised.
  assert.equal(labelForKey('#% increased quantity of gold dropped by slain enemies'), '#% increased Quantity of Gold Dropped by slain enemies');
  registerLabels(seed.labels);
  assert.equal(labelForKey('# to maximum life'), '+# to maximum Life');
  assert.equal(labelForKey('#% to chaos resistance'), '+#% to Chaos Resistance');
  assert.equal(labelForKey('#% increased evasion rating'), '#% increased Evasion Rating');
  assert.equal(labelForKey('adds # to # physical damage to attacks'), 'Adds # to # Physical Damage to Attacks');
  assert.equal(labelForKey('# to level of all projectile skills'), '+# to Level of all Projectile Skills');
  assert.equal(labelForKey('@energyShield'), 'Energy Shield');
  assert.equal(labelForKey('@pdps'), 'Physical DPS');
  assert.equal(shortLabelForKey('# to maximum energy shield'), 'maximum Energy Shield');
  assert.equal(shortLabelForKey('#% increased movement speed'), 'Movement Speed');
  assert.equal(labelForKey(''), '');
  // The live list's own wording is picked up, without its trade-site markup or its "(Local)" tag.
  const live = StatsIndex.fromApi({ result: [{ id: 'explicit', entries: [{ id: 'explicit.stat_x', text: '#% increased [StunThreshold|Stun Threshold] (Local)' }, { id: 'explicit.stat_y', text: '#% reduced Slowing Potency of Debuffs on You' }] }] });
  assert.equal(live.labels.get('#% increased stun threshold'), '#% increased Stun Threshold');
  assert.equal(live.labels.has('#% increased slowing potency of debuffs on you'), false, 'a "reduced" wording is not used to name the "increased" stat');
  assert.deepEqual(StatsIndex.fromSeed(live.toSeed()).labels, live.labels, 'labels survive being saved and reloaded');
  // Every stat in the built-in list and the presets has a proper name.
  const everyKey = new Set([...Object.keys(presets.base), ...Object.values(presets.styles).flatMap((s) => Object.keys(s.weights))]);
  for (const key of everyKey) assert.ok(/[A-Z]/.test(labelForKey(key)), `${key} -> ${labelForKey(key)}`);
  for (const group of presets.links) for (const key of group.keys) assert.ok(key in seed.labels, `${group.id}: ${key}`);
});

test('a search the site calls too complex is recognisable as such', async () => {
  const clock = fakeClock(); // time passes while the limiter waits, as it would for real
  const limiter = new RateLimiter({ now: clock.now, sleep: clock.sleep });
  const respond = (status, payload) => async () => ({ status, headers: { get: () => null }, json: async () => payload });
  const complex = new TradeClient({ fetch: respond(400, { error: { code: 2, message: 'Query is too complex. Please reduce the amount of filters used. Logging in will increase this limit.' } }), limiter });
  await assert.rejects(complex.search('Standard', {}), (err) => err instanceof TradeError && err.code === 'complex' && err.status === 400 && /too complex/.test(err.message));
  const other = new TradeClient({ fetch: respond(400, { error: { code: 1, message: 'Invalid query' } }), limiter });
  await assert.rejects(other.search('Standard', {}), (err) => err instanceof TradeError && err.code === null);
  const client = new TradeClient({ fetch: respond(200, {}), limiter });

  // Links to the trade site carry the search itself, packed the way the site packs it:
  // JSON, gzipped, in base64 with - and _ (the same form Path of Building reads and writes).
  const query = { status: { option: 'any' }, stats: [{ type: 'and', filters: [] }], filters: { type_filters: { filters: { category: { option: 'armour.gloves' } } } } };
  const url = client.queryUrl('Runes of Aldur', { query, sort: { price: 'asc' } });
  const [, packed] = url.match(/^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Runes%20of%20Aldur\/([A-Za-z0-9_-]+=*)$/);
  assert.deepEqual(JSON.parse(zlib.gunzipSync(Buffer.from(packed.replace(/-/g, '+').replace(/_/g, '/'), 'base64')).toString('utf8')), query, 'a real gzip stream holding the query part only');
  assert.deepEqual(unpackQuery(packQuery(query)), query);
  assert.equal(client.queryUrl('Standard', query), client.queryUrl('Standard', { query }), 'the bare query works too');
  assert.equal(unpackQuery('not a packed search'), null);
  // An id the site hands back after a search is already in that form and must reach the link untouched.
  assert.equal(client.browserUrl('Standard', 'H4sIAAAA_b-c=='), 'https://www.pathofexile.com/trade2/search/poe2/Standard/H4sIAAAA_b-c==');
  assert.equal(client.browserUrl('Standard', 'a b/c'), 'https://www.pathofexile.com/trade2/search/poe2/Standard/a%20b%2Fc', 'anything else is still made safe');

  // A search that finds one listing again.
  const listing = normaliseListing(fx.tradeListing('x1', { life: 80, fire: 20, price: 3 }), 'armour.gloves');
  assert.equal(listing.whisper, null);
  assert.equal(listing.instantBuyout, true);
  const exact = exactQuery(listing, 'armour.gloves', [{ id: 'pseudo.pseudo_total_life', min: 80 }, { id: 'a', min: 1 }, { id: 'b', min: 1 }, { id: 'c', min: 1 }, { id: 'd', min: 1 }]);
  assert.deepEqual(exact.filters.trade_filters.filters, { account: { input: 'sellerx1#1234' }, price: { min: 3, max: 3, option: 'exalted' } });
  assert.equal(exact.stats[0].filters.length, 4, 'a few stats are plenty beside the seller and the price');
  assert.deepEqual(exact.stats[0].filters[0], { id: 'pseudo.pseudo_total_life', value: { min: 80 }, disabled: false });
  assert.equal(exactQuery({ ...listing, seller: null }, 'armour.gloves'), null, 'no seller, no way to pin it down');
  // Quality and sockets come across too, so the item behaves the same once pasted into Path of Building.
  const fancy = fx.tradeListing('x3', { life: 80, fire: 20, price: 3 });
  fancy.item.properties.push({ name: '[Quality]', values: [['+20%', 1]], displayMode: 0, type: 6 });
  fancy.item.sockets = [{ group: 0, type: 'rune', item: 'rune' }, { group: 1, type: 'rune', item: 'rune' }];
  const read = normaliseListing(fancy, 'armour.gloves').item;
  assert.equal(read.quality, 20);
  assert.equal(read.sockets, 2);
  const pasted = itemTextForPob(read).split('\n');
  assert.ok(pasted.includes('Quality: 20') && pasted.includes('Sockets: S S'), pasted.join(' / '));
  const inPerson = normaliseListing(fx.tradeListing('x2', { life: 80, fire: 20, price: 3, inPerson: true }), 'armour.gloves');
  assert.equal(inPerson.instantBuyout, false);
  assert.match(inPerson.whisper, /^@sellerx2 Hi/);

  // Listings can be handed over as they arrive, and the fetching stopped part-way.
  const ids = Array.from({ length: 25 }, (_, i) => `id${i}`);
  const pages = [];
  const paging = new TradeClient({
    limiter,
    fetch: async (u) => {
      const asked = decodeURIComponent(u.split('/fetch/')[1].split('?')[0]).split(',');
      return { status: 200, headers: { get: () => null }, json: async () => ({ result: asked.map((id) => fx.tradeListing(id, { life: 50, fire: 10, price: 1 })) }) };
    },
  });
  const got = await paging.fetchListings(ids, 'Q', 'armour.gloves', (batch) => { pages.push(batch.length); return pages.length < 2; });
  assert.deepEqual(pages, [10, 10], 'ten at a time, stopped after the second lot');
  assert.equal(got.length, 20);
});

// ------------------------------------------------------------ rate limiter

function fakeClock() {
  const clock = { t: 1_000_000, slept: [] };
  clock.now = () => clock.t;
  clock.sleep = async (ms) => {
    clock.slept.push(ms);
    clock.t += ms;
  };
  return clock;
}

function headers(map) {
  const lower = Object.fromEntries(Object.entries(map).map(([k, v]) => [k.toLowerCase(), v]));
  return { get: (name) => (name.toLowerCase() in lower ? lower[name.toLowerCase()] : null) };
}

test('rule strings', () => {
  assert.deepEqual(parseRuleList('5:10:60,15:60:300'), [{ a: 5, window: 10, c: 60 }, { a: 15, window: 60, c: 300 }]);
  assert.deepEqual(parseRuleList(''), []);
  assert.deepEqual(parseRuleList('junk'), []);
});

test('before any response: one request every five seconds', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter(clock);
  await limiter.acquire('search');
  assert.deepEqual(clock.slept, []);
  await limiter.acquire('search');
  assert.deepEqual(clock.slept, [5000]);
  await limiter.acquire('fetch');
  assert.deepEqual(clock.slept, [5000], 'policies are separate');
});

test('server limits are adopted, minus a safety margin', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter(clock);
  await limiter.acquire('search');
  limiter.update('search', headers({
    'X-Rate-Limit-Rules': 'Ip',
    'X-Rate-Limit-Ip': '5:10:60,15:60:300',
    'X-Rate-Limit-Ip-State': '1:10:0,1:60:0',
  }).get);
  // 5 per 10s with a margin of one: four requests, then wait for the first to age out.
  await limiter.acquire('search');
  await limiter.acquire('search');
  await limiter.acquire('search');
  assert.deepEqual(clock.slept, []);
  await limiter.acquire('search');
  assert.deepEqual(clock.slept, [10000]);
});

test('requests the server saw but we did not make are counted', () => {
  const clock = fakeClock();
  const limiter = new RateLimiter(clock);
  limiter.update('search', headers({
    'x-rate-limit-rules': 'Ip,Account',
    'x-rate-limit-ip': '8:10:60',
    'x-rate-limit-ip-state': '2:10:0',
    'x-rate-limit-account': '5:10:60',
    'x-rate-limit-account-state': '4:10:0',
  }).get);
  // account rule: 5 per 10s, margin one -> four allowed, and the server already counts four.
  assert.equal(limiter.waitTime('search'), 10000);
});

test('penalties and 429 back-off', () => {
  const clock = fakeClock();
  const limiter = new RateLimiter(clock);
  limiter.update('fetch', headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '12:4:10', 'x-rate-limit-ip-state': '13:4:10' }).get);
  assert.equal(limiter.waitTime('fetch'), 10000);
  limiter.penalize('search', 120);
  assert.equal(limiter.waitTime('search'), 120000);
  clock.t += 120000;
  assert.equal(limiter.waitTime('search'), 0);
});

// ------------------------------------------------------------ trade client

function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    for (const [pattern, reply] of routes) {
      if (pattern.test(url)) {
        const r = typeof reply === 'function' ? reply(url, init) : reply;
        return {
          status: r.status || 200,
          headers: headers(r.headers || { 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '100:1:1', 'x-rate-limit-ip-state': '1:1:0' }),
          json: async () => {
            if (r.body === undefined) throw new Error('no json');
            return r.body;
          },
        };
      }
    }
    throw new Error(`unexpected url ${url}`);
  };
  fn.calls = calls;
  return fn;
}

test('listing items are converted, markup and all', () => {
  const item = tradeItemToItem(fx.tradeListing('a', { life: 80, fire: 28, price: 3 }).item, 'armour.gloves');
  assert.equal(item.itemClass, 'Gloves');
  assert.equal(item.local, 'armour');
  assert.equal(item.defences.evasion, 100);
  assert.equal(item.requirements.level, 40);
  assert.deepEqual(item.stats.map((s) => [s.key, s.value]), [['# to maximum life', 80], ['#% to fire resistance', 28]]);
  assert.deepEqual(item.mods.map((g) => [g.affix, g.tier, g.name]), [['prefix', 5, 'Robust'], ['suffix', 4, 'of the Volcano']]);
  const listing = normaliseListing(fx.tradeListing('a', { life: 80, fire: 28, price: 3, currency: 'divine', online: false }), 'armour.gloves');
  assert.deepEqual(listing.price, { amount: 3, currency: 'divine' });
  assert.equal(listing.online, false);
  assert.equal(listing.instantBuyout, true);
  assert.equal(normaliseListing(null), null);
});

test('search then fetch in chunks of ten', async () => {
  const clock = fakeClock();
  const ids = Array.from({ length: 13 }, (_, i) => `id${i}`);
  const fetch = fakeFetch([
    [/\/api\/trade2\/search\/poe2\/Rise%20of%20the%20Test$/, { body: { id: 'Q1', total: 99, result: ids } }],
    [/\/api\/trade2\/fetch\//, (url) => {
      const wanted = decodeURIComponent(url.split('/fetch/')[1].split('?')[0]).split(',');
      return { body: { result: wanted.map((id) => fx.tradeListing(id, { life: 50, fire: 20, price: 1 })).concat([null]) } };
    }],
  ]);
  const client = new TradeClient({ fetch, limiter: new RateLimiter(clock) });
  const out = await client.scout({ league: 'Rise of the Test', body: { query: {} }, category: 'armour.gloves', take: 13 });
  assert.equal(out.queryId, 'Q1');
  assert.equal(out.total, 99);
  assert.equal(out.listings.length, 13, 'null entries are dropped');
  assert.equal(out.url, 'https://www.pathofexile.com/trade2/search/poe2/Rise%20of%20the%20Test/Q1');
  assert.deepEqual(fetch.calls.map((c) => c.method), ['POST', 'GET', 'GET']);
  assert.match(fetch.calls[1].url, /\/fetch\/id0,id1,id2,id3,id4,id5,id6,id7,id8,id9\?query=Q1$/);
  assert.match(fetch.calls[2].url, /\/fetch\/id10,id11,id12\?query=Q1$/);
});

test('trade errors are explained and rate limits respected', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter(clock);
  const fetch = fakeFetch([
    [/search/, { status: 429, headers: { 'retry-after': '90' }, body: { error: { code: 3, message: 'Rate limit exceeded' } } }],
    [/leagues/, { status: 400, body: { error: { code: 2, message: 'Invalid query' } } }],
    [/stats/, { status: 503 }],
  ]);
  const client = new TradeClient({ fetch, limiter });
  await assert.rejects(client.search('Standard', {}), (err) => err instanceof TradeError && err.status === 429 && err.retryAfter === 90 && /90 seconds/.test(err.message));
  assert.equal(limiter.waitTime('search'), 90000);
  await assert.rejects(client.leagues(), /Invalid query/);
  await assert.rejects(client.stats(), /HTTP 503/);
  const offline = new TradeClient({ fetch: async () => { throw new Error('ENOTFOUND'); }, limiter: new RateLimiter(clock) });
  await assert.rejects(offline.leagues(), /Could not reach the trade site/);
});

test('leagues are filtered to PoE 2', async () => {
  const fetch = fakeFetch([[/leagues/, { body: { result: [{ id: 'Standard', realm: 'poe2', text: 'Standard' }, { id: 'Old', realm: 'pc', text: 'Old' }] } }]]);
  const client = new TradeClient({ fetch, limiter: new RateLimiter(fakeClock()) });
  assert.deepEqual(await client.leagues(), [{ id: 'Standard', text: 'Standard' }]);
});

// ------------------------------------------------------------ price matrix

test('prices convert only when a rate is known', () => {
  assert.equal(priceInBase({ amount: 3, currency: 'exalted' }, {}), 3);
  assert.equal(priceInBase({ amount: 2, currency: 'divine' }, { divine: 150 }), 300);
  assert.equal(priceInBase({ amount: 2, currency: 'divine' }, { divine: null }), null);
  assert.equal(priceInBase({ amount: 2, currency: 'chaos' }, {}), null);
  assert.equal(priceInBase(null, {}), null);
  // Currency is named as the game names it, singular and plural.
  assert.equal(formatPrice({ amount: 1.5, currency: 'divine' }), '1.5 Divine Orbs');
  assert.equal(formatPrice({ amount: 1, currency: 'divine' }), '1 Divine Orb');
  assert.equal(formatPrice({ amount: 12, currency: 'exalted' }), '12 Exalted Orbs');
  assert.equal(formatPrice({ amount: 3, currency: 'alch' }), '3 Orbs of Alchemy');
  assert.equal(formatPrice({ amount: 1, currency: 'greater-exalted-orb' }), '1 Greater Exalted Orb');
  assert.equal(currencyName('some-new-orb'), 'Some New Orb', 'an unknown currency is still shown readably');
  assert.equal(formatPrice(null), 'No price');
});

test('deals are ranked by value and bucketed by budget', () => {
  const b = build();
  const weights = { '# to maximum life': 1, '#% to fire resistance': 2, '@evasion': 0.04 };
  const equipped = b.equipped.gloves; // 45 life, 30 fire, 96 evasion
  const listings = [
    fx.tradeListing('cheap', { life: 60, fire: 30, price: 1 }),
    fx.tradeListing('mid', { life: 90, fire: 35, price: 4 }),
    fx.tradeListing('big', { life: 140, fire: 40, price: 1, currency: 'divine' }),
    fx.tradeListing('worse', { life: 10, fire: 5, price: 1 }),
    fx.tradeListing('odd', { life: 100, fire: 30, price: 7, currency: 'chaos' }),
  ].map((l) => normaliseListing(l, 'armour.gloves'));

  const deals = rankDeals(listings, equipped, weights, { divine: 100 }, { stats: {} });
  assert.deepEqual(deals.map((d) => d.id), ['cheap', 'mid', 'big', 'odd'], 'downgrades are dropped, unpriced listings go last');
  assert.equal(deals[0].gain, 15.2);
  assert.equal(deals[0].value, 15.2);
  assert.equal(deals[2].cost, 100);
  assert.equal(deals[3].cost, null);

  const tags = highlightDeals(deals);
  assert.deepEqual(tags, { cheap: 'Best value', big: 'Biggest upgrade' });

  // Budget steps stop short of what a Divine Orb is worth, whatever that is this week.
  const tiers = defaultTiers({ divine: 100 });
  assert.deepEqual(tiers.map((t) => t.label), ['5 Exalted Orbs', '50 Exalted Orbs', '1 Divine Orb', '5 Divine Orbs']);
  assert.deepEqual(defaultTiers({}).map((t) => t.label), ['5 Exalted Orbs', '50 Exalted Orbs', '250 Exalted Orbs']);
  assert.deepEqual(defaultTiers({ divine: 669 }).map((t) => t.label), ['5 Exalted Orbs', '50 Exalted Orbs', '250 Exalted Orbs', '1 Divine Orb', '5 Divine Orbs'], 'late in a league');
  assert.deepEqual(defaultTiers({ divine: 3 }).map((t) => t.label), ['1 Exalted Orb', '1 Divine Orb', '5 Divine Orbs'], 'on the first day of one');
  assert.deepEqual(tiers.map((t) => t.currency), ['exalted', 'exalted', 'divine', 'divine']);
  assert.deepEqual(tiers.map((t) => t.max), [5, 50, 100, 500]);

  const matrix = buildMatrix({ gloves: deals }, tiers);
  const row = matrix.rows[0];
  assert.deepEqual(row.cells.map((c) => c.dealId), ['mid', 'mid', 'big', 'big']);
  assert.equal(row.unpriced, 1);
  assert.equal(matrix.bestPerTier[0].slot, 'gloves');
  assert.deepEqual([row.cells[2].amount, row.cells[2].currency], [1, 'divine'], 'cells carry the listed price, for the window to word');
  assert.equal(buildMatrix({ gloves: [] }, tiers).bestPerTier[0], null);

  // The graph gets every listing, upgrade or not, with the best-for-the-price ones marked.
  const all = rankListings(listings, equipped, weights, { divine: 100 }, { stats: {} });
  assert.deepEqual(all.map((d) => d.id), ['cheap', 'mid', 'big', 'odd', 'worse']);
  assert.deepEqual(all.map((d) => d.upgrade), [true, true, true, true, false]);
  assert.deepEqual(all.filter((d) => d.frontier).map((d) => d.id), ['cheap', 'mid', 'big'], 'each costs more than the last and is worth more');
  assert.equal(all.find((d) => d.id === 'odd').frontier, false, 'no price to place it by');
  assert.equal(all.find((d) => d.id === 'worse').value, null);
  // A dearer listing that is no better than a cheaper one is not on the line.
  const dearer = [...listings, normaliseListing(fx.tradeListing('pricey', { life: 70, fire: 30, price: 9 }), 'armour.gloves')];
  const ranked = rankListings(dearer, equipped, weights, { divine: 100 }, { stats: {} });
  assert.equal(ranked.find((d) => d.id === 'pricey').frontier, false);
  assert.equal(ranked.find((d) => d.id === 'pricey').upgrade, true);
  assert.deepEqual(buildMatrix({ gloves: ranked }, tiers).rows[0].cells.map((c) => c.dealId), ['mid', 'mid', 'big', 'big'], 'listings that are not upgrades never fill a cell');
});

// ---------------------------------------- lessons from the project research

test('Resistance only counts up to the maximum when the build says where it stands', () => {
  const b = build(); // Fire 75 (+4 over), Cold 52, Lightning 75 (+31 over), Chaos 11
  assert.deepEqual(resistRoom(b.stats, b.equipped.gloves), {
    '#% to fire resistance': 26, // 79 in all, 49 without the gloves' 30
    '#% to cold resistance': 23,
    '#% to lightning resistance': 0, // 106 in all, 91 without the gloves' 15
    '#% to chaos resistance': 64,
  });
  assert.equal(resistRoom({}, b.equipped.gloves), null, 'no totals, no cap to apply');
  assert.equal(resistRoom(null, null), null);
  assert.deepEqual(resistRoom({ FireResist: 20 }, null), { '#% to fire resistance': 55 });

  const weights = { '# to maximum life': 1, '#% to fire resistance': 2, '#% to cold resistance': 2, '#% to lightning resistance': 2 };
  const candidate = parseItemText(fx.GLOVES_UPGRADE_PLAIN); // 88 Life, 31 Fire, 27 Cold
  const plain = compareItems(candidate, b.equipped.gloves, weights, { stats: b.stats });
  assert.deepEqual([plain.candidate.total, plain.equipped.total], [88 + 62 + 54, 45 + 60 + 30]);
  assert.deepEqual(plain.notes, []);
  const capped = compareItems(candidate, b.equipped.gloves, weights, { stats: b.stats, capResists: true });
  assert.deepEqual([capped.candidate.total, capped.equipped.total], [88 + 52 + 46, 45 + 52 + 0]);
  assert.equal(capped.notes.length, 2);
  assert.match(capped.notes[0], /Only 26% of its 31% Fire Resistance counts/);
  // A stat past its room keeps what the item really has, for the breakdown.
  const fire = capped.candidate.parts.find((p) => p.key === '#% to fire resistance');
  assert.deepEqual([fire.value, fire.of, fire.points], [26, 31, 52]);
  assert.equal(capped.equipped.parts.find((p) => p.key === '#% to lightning resistance').points, 0);
  // With no room at all, the note says it plainly.
  const none = compareItems(candidate, b.equipped.gloves, weights, { stats: { FireResist: 75, FireResistOverCap: 40 }, capResists: true });
  assert.ok(none.notes.some((n) => /Its 31% Fire Resistance counts for nothing/.test(n)));

  // And the starting weights do not punish an overcapped Resistance twice.
  assert.equal(suggestWeights(presets, b, { capAware: true }).weights['#% to lightning resistance'], 2);
  assert.equal(suggestWeights(presets, b).weights['#% to lightning resistance'], 0.8);
  assert.deepEqual(resistSummary(b.stats).map((r) => r.short), [0, 23, 0, 64]);
  assert.deepEqual(resistSummary({}), []);
});

test('best buys for a budget: one listing for each slot, the most gain the money covers', () => {
  const d = (id, gain, cost, extra = {}) => ({ id, gain, cost, upgrade: true, ...extra });
  const market = {
    helmet: [d('h-cheap', 50, 10), d('h-dear', 90, 40)],
    gloves: [d('g-cheap', 30, 5), d('g-dear', 100, 45)],
    ring1: [d('ring', 40, 20)],
    ring2: [d('ring', 40, 20), d('ring-b', 25, 12)],
    belt: [d('no-price', 500, null), d('worse', -5, 1), d('not-an-upgrade', 60, 1, { upgrade: false })],
  };
  const pick = (budget) => { const p = planPurchases(market, budget); return [p.picks.map((x) => `${x.slot}:${x.deal.id}`), p.spent, p.gain]; };
  assert.deepEqual(pick(4), [[], 0, 0], 'too little for anything');
  assert.deepEqual(pick(10), [['helmet:h-cheap'], 10, 50]);
  assert.deepEqual(pick(15), [['helmet:h-cheap', 'gloves:g-cheap'], 15, 80]);
  // Two cheap pieces and both rings beat the dearest single piece.
  assert.deepEqual(pick(47), [['helmet:h-cheap', 'ring1:ring', 'gloves:g-cheap', 'ring2:ring-b'], 47, 145]);
  assert.deepEqual(pick(60), [['gloves:g-dear', 'helmet:h-cheap'], 55, 150]);
  // The same listing is never bought for both Ring slots.
  const all = planPurchases(market, 1000);
  assert.deepEqual(all.picks.map((x) => x.deal.id).sort(), ['g-dear', 'h-dear', 'ring', 'ring-b']);
  assert.equal(all.spent, 40 + 45 + 20 + 12);
  assert.equal(all.gain, 90 + 100 + 40 + 25);
  assert.equal(planPurchases(market, 0), null);
  assert.equal(planPurchases(market, NaN), null);
  assert.deepEqual(planPurchases({}, 50).picks, []);

  // Against trying every combination, on made-up markets: never over budget, never worse.
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let run = 0; run < 120; run++) {
    const random = {};
    for (let s = 0; s < 5; s++) random[`s${s}`] = Array.from({ length: 5 }, (_, i) => d(`${s}-${i}`, Math.round(5 + rnd() * 200), Math.round((1 + rnd() * 120) * 10) / 10));
    const budget = 40 + Math.round(rnd() * 260);
    let best = 0;
    const keys = Object.keys(random);
    const walk = (i, cost, gain) => {
      if (cost > budget + 1e-9) return;
      if (i === keys.length) { best = Math.max(best, gain); return; }
      walk(i + 1, cost, gain);
      for (const deal of random[keys[i]]) walk(i + 1, cost + deal.cost, gain + deal.gain);
    };
    walk(0, 0, 0);
    const plan = planPurchases(random, budget);
    assert.ok(plan.spent <= budget + 1e-6, `run ${run}: spent ${plan.spent} of ${budget}`);
    assert.equal(plan.gain, best, `run ${run}`);
  }
});

test('prices in item notes, and links to the database', () => {
  assert.deepEqual(parsePriceNote('~b/o 12 exalted'), { amount: 12, currency: 'exalted' });
  assert.deepEqual(parsePriceNote('~price 1.5 divine'), { amount: 1.5, currency: 'divine' });
  assert.deepEqual(parsePriceNote(' ~price 1/2 div '), { amount: 0.5, currency: 'divine' });
  assert.deepEqual(parsePriceNote('~b/o 3 ex'), { amount: 3, currency: 'exalted' });
  assert.deepEqual(parsePriceNote('~price 40 greater-chaos-orb'), { amount: 40, currency: 'greater-chaos-orb' });
  for (const junk of ['', null, 'for my alt', '~price', '~b/o 0 exalted', '~price lots chaos']) assert.equal(parsePriceNote(junk), null, String(junk));

  assert.equal(lookupUrl('base', 'Furtive Wraps'), 'https://poe2db.tw/us/Furtive_Wraps');
  assert.equal(lookupUrl('class', 'Body Armours'), 'https://poe2db.tw/us/Body_Armours#Modifiers');
  assert.equal(lookupUrl('base', "Kaom's Heart"), "https://poe2db.tw/us/Kaom's_Heart");
  assert.equal(lookupUrl('base', '../../evil?x=1#y'), 'https://poe2db.tw/us/evilx1y', 'nothing but the name of a page gets through');
  assert.equal(lookupUrl('base', ''), null);
  assert.equal(lookupUrl('base', 'x'.repeat(200)), null);
  const rare = parseItemText(fx.GLOVES_UPGRADE_PLAIN);
  assert.deepEqual(lookupsFor(rare).map((l) => [l.kind, l.name]), [['base', 'Furtive Wraps'], ['class', 'Gloves']]);
  // A Magic item copied in game has its base inside its name, so only its item class is offered.
  assert.deepEqual(lookupsFor(parseItemText(fx.MAGIC_ONE_MOD)).map((l) => l.kind), ['class']);
  assert.deepEqual(lookupsFor(parseItemText(fx.UNIQUE_BELT)).map((l) => l.kind), ['base', 'class']);
  assert.deepEqual(lookupsFor(null), []);
});
