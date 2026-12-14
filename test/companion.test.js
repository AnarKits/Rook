'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseItemText } = require('../src/core/item-parser');
const { encodePobCode } = require('../src/core/pob-import');
const { advise, validateRecipes, itemFacts } = require('../src/core/crafting-engine');
const { LevelingGuide } = require('../src/core/leveling');
const { CrowBrain } = require('../src/core/crow-brain');
const { Session } = require('../src/core/session');
const { unpackQuery } = require('../src/core/trade-client');
const recipesFile = require('../data/recipes.json');
const leveling = require('../data/leveling.json');
const lines = require('../data/crow-lines.json');
const looks = require('../data/looks.json');
const overlayPresets = require('../data/overlay-presets.json');
const checklistData = require('../data/checklist.json');
const vendorData = require('../data/vendor-search.json');
const shippedOrbPrices = require('../data/orb-prices.json');
const craftingData = require('../data/crafting.json');
// The counting tests use fixed, round prices so their sums stay easy to follow whatever the shipped file says.
const orbPricesFile = { ...shippedOrbPrices, prices: { 'Orb of Transmutation': 1, 'Orb of Augmentation': 1, 'Regal Orb': 4, 'Exalted Orb': 1, 'Chaos Orb': 50, Essence: 1 } };
const { sayAmount, validateOrbPrices } = require('../src/core/craft-cost');
const P = (name) => orbPricesFile.prices[name];
const presets = require('../data/weight-presets.json');
const seed = require('../data/trade-stats-seed.json');
const fx = require('./fixtures');
const ratesSnapshot = require('../data/rates-snapshot.json');
const sampleBuild = require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'sample-build.xml'), 'utf8');

const recipe = (id) => recipesFile.recipes.find((r) => r.id === id);
const WEIGHTS = { '# to maximum life': 1, '#% to fire resistance': 2, '#% to cold resistance': 2, '#% to lightning resistance': 2 };

// ------------------------------------------------------------ crafting coach

test('the shipped recipes are well formed', () => {
  assert.deepEqual(validateRecipes(recipesFile.recipes), []);
  assert.deepEqual(recipesFile.recipes.map((r) => r.id), ['ladder', 'essence', 'fill', 'swap']);
  assert.ok(validateRecipes([{ id: 'x', name: 'X', steps: ['a'], rules: [{ step: 4, say: 'hi' }] }])[0].includes('step that does not exist'));
  assert.ok(validateRecipes('nope')[0].includes('must contain a list'));
});

test('ladder: each state of the item gets the right next step', () => {
  const ladder = recipe('ladder');

  const white = advise(ladder, parseItemText(fx.BODY_NORMAL), WEIGHTS);
  assert.deepEqual([white.step, white.use, white.status], [0, 'Orb of Transmutation', 'act']);
  assert.match(white.detail, /Item Level 33/);

  const oneMod = advise(ladder, parseItemText(fx.MAGIC_ONE_MOD), WEIGHTS);
  assert.deepEqual([oneMod.step, oneMod.use, oneMod.status], [1, 'Orb of Augmentation', 'act']);

  const oneBadMod = advise(ladder, parseItemText(fx.MAGIC_ONE_MOD), { '# to spirit': 1 });
  assert.equal(oneBadMod.status, 'decide', 'a first modifier the build does not want is flagged');

  // Two modifiers; strength and lightning damage are not in the weights.
  const twoBad = advise(ladder, parseItemText(fx.MACE_MAGIC_ADVANCED), WEIGHTS);
  assert.deepEqual([twoBad.step, twoBad.status, twoBad.use], [2, 'restart', null]);

  const twoGood = advise(ladder, parseItemText(fx.MACE_MAGIC_ADVANCED), { '# to strength': 1 });
  assert.deepEqual([twoGood.step, twoGood.use], [3, 'Regal Orb']);
  assert.match(twoGood.detail, /1 of its 2 Modifiers/);

  const noBuild = advise(ladder, parseItemText(fx.MACE_MAGIC_ADVANCED), {});
  assert.deepEqual([noBuild.step, noBuild.use], [3, 'Regal Orb']);
  assert.match(noBuild.detail, /Import your build/);

  const rare = advise(ladder, parseItemText(fx.RING_ADVANCED), WEIGHTS);
  assert.deepEqual([rare.step, rare.use], [4, 'Exalted Orb']);
  assert.equal(rare.say, 'Use an Exalted Orb. Empty Modifiers: 2 Prefix, 1 Suffix.');

  const junkRare = advise(ladder, parseItemText(fx.BOW_ADVANCED), WEIGHTS);
  assert.equal(junkRare.status, 'decide');
  assert.match(junkRare.say, /4 of 4 Modifiers do nothing/);

  const plain = advise(ladder, parseItemText(fx.GLOVES_UPGRADE_PLAIN), WEIGHTS);
  assert.match(plain.say, /About 3 more Modifiers/);
  assert.match(plain.detail, /Ctrl\+Alt\+C/);
});

test('ladder: items it must refuse', () => {
  const ladder = recipe('ladder');
  assert.equal(advise(ladder, parseItemText(fx.HELMET_PLAIN), WEIGHTS).say, "It's Corrupted. Corrupted items cannot be modified again.");
  assert.equal(advise(ladder, parseItemText(fx.UNIQUE_BELT), WEIGHTS).status, 'stop');
  const waystone = parseItemText('Item Class: Waystones\nRarity: Normal\nWaystone (Tier 1)\n--------\nItem Level: 65\n');
  assert.match(advise(ladder, waystone, WEIGHTS).say, /equipment only/);
  const unidentified = parseItemText('Item Class: Rings\nRarity: Rare\nRuby Ring\n--------\nItem Level: 30\n--------\nUnidentified\n');
  assert.match(advise(ladder, unidentified, WEIGHTS).say, /Identify it first/);
});

test('a full rare is finished', () => {
  const full = fx.RING_ADVANCED.replace(
    '{ Suffix Modifier "of the Penguin"',
    '{ Prefix Modifier "A" (Tier: 1) }\n+10 to maximum Mana\n{ Prefix Modifier "B" (Tier: 1) }\n+10 to Spirit\n{ Suffix Modifier "C" (Tier: 1) }\n+10 to Dexterity\n{ Suffix Modifier "of the Penguin"',
  );
  const item = parseItemText(full);
  assert.equal(item.affixes.open, 0);
  assert.deepEqual([advise(recipe('ladder'), item, WEIGHTS).status, advise(recipe('fill'), item, WEIGHTS).status], ['done', 'done']);
});

test('essence, fill and swap recipes', () => {
  assert.equal(advise(recipe('essence'), parseItemText(fx.BODY_NORMAL), {}).use, 'Orb of Transmutation');
  assert.equal(advise(recipe('essence'), parseItemText(fx.MAGIC_ONE_MOD), {}).use, 'Essence');
  assert.equal(advise(recipe('essence'), parseItemText(fx.RING_ADVANCED), {}).use, 'Exalted Orb');

  assert.match(advise(recipe('fill'), parseItemText(fx.MAGIC_ONE_MOD), {}).say, /starts from a Rare item/);
  assert.equal(advise(recipe('fill'), parseItemText(fx.GLOVES_UPGRADE_PLAIN), {}).status, 'info');
  assert.equal(advise(recipe('fill'), parseItemText(fx.BOW_ADVANCED), {}).say, 'Only Suffix Modifiers are empty (2). An Exalted Orb can only add a Suffix Modifier now.');
  assert.match(advise(recipe('fill'), parseItemText(fx.RING_ADVANCED), {}).say, /Both sides have room: 2 Prefix, 1 Suffix/);

  const swap = advise(recipe('swap'), parseItemText(fx.RING_ADVANCED), WEIGHTS);
  // life and cold resistance are wanted, strength is not: 1 of 3 is bad
  assert.match(swap.say, /1 of 3 Modifiers here are no use to you, so there is a 33% chance/);
  assert.equal(advise(recipe('swap'), parseItemText(fx.RING_ADVANCED), { ...WEIGHTS, '# to strength': 1 }).status, 'done');
  assert.match(advise(recipe('swap'), parseItemText(fx.RING_ADVANCED), {}).detail, /Import your build/);
});

test('facts the rules can test', () => {
  const facts = itemFacts(parseItemText(fx.RING_ADVANCED), WEIGHTS);
  assert.deepEqual(
    { mods: facts.mods, wanted: facts.wanted, unwanted: facts.unwanted, open: facts.open, advanced: facts.advanced, isEquipment: facts.isEquipment },
    { mods: 3, wanted: 2, unwanted: 1, open: 3, advanced: true, isEquipment: true },
  );
  // A flask is not something the coach works on.
  const flask = parseItemText('Item Class: Life Flasks\nRarity: Magic\nBubbling Life Flask\n--------\nItem Level: 10\n--------\n20% increased Life Recovery rate\n');
  assert.equal(itemFacts(flask, {}).isEquipment, false);
});

// ----------------------------------------------------------- leveling buddy

test('leveling data is consistent', () => {
  const guide = new LevelingGuide(leveling);
  const rewards = guide.allRewards();
  assert.equal(rewards.length, 20, 'Ngakanu appears under two area ids but is one reward (1.0: the Interludes and their rewards are gone)');
  assert.equal(new Set(rewards.map((r) => r.id)).size, rewards.length);
  for (const [code, zone] of Object.entries(leveling.zones)) {
    assert.ok(zone.name, `${code} has a name`);
    for (const r of zone.rewards) assert.ok(r.id && r.what && r.reward && Array.isArray(r.match), `${code} reward is complete`);
  }
  assert.deepEqual(leveling.flasks.map((f) => f.level), [1, 4, 10, 16, 23, 30, 40, 50, 60]);
});

test('zones, flasks and level gaps', () => {
  const guide = new LevelingGuide(leveling);
  assert.equal(guide.zone('G1_2', null).name, 'Clearfell');
  assert.equal(guide.zone(null, 'Spires of Deshar').code, 'G2_9_2', 'falls back to the name, with or without "The"');
  assert.equal(guide.zone('nope', 'Nowhere'), null);
  assert.deepEqual(guide.pendingRewards('G1_2', null, []).map((r) => r.id), ['a1-beira']);
  assert.deepEqual(guide.pendingRewards('G1_2', null, ['a1-beira']), []);

  assert.deepEqual(guide.flaskAdvice(17), { current: { level: 16, name: 'Grand' }, next: { level: 23, name: 'Giant' } });
  assert.equal(guide.flaskAdvice(75).next, null);
  assert.deepEqual(guide.flaskUnlocks(9, 10).map((t) => t.name), ['Greater']);
  assert.deepEqual(guide.flaskUnlocks(10, 11), []);
  assert.deepEqual(guide.flaskUnlocks(3, 10).map((t) => t.name), ['Medium', 'Greater']);

  assert.deepEqual(LevelingGuide.levelGap(20, 28), { state: 'under', diff: -8 });
  assert.deepEqual(LevelingGuide.levelGap(23, 28), { state: 'ok', diff: -5 }, 'a few levels under is the normal pace');
  assert.deepEqual(LevelingGuide.levelGap(20, 13), { state: 'over', diff: 7 });
  assert.equal(LevelingGuide.levelGap(null, 13).state, 'unknown');
});

test('reward lines find the right reward', () => {
  const guide = new LevelingGuide(leveling);
  assert.equal(guide.matchReward('+10% to Cold Resistance', 'G1_2', []).id, 'a1-beira');
  // Two rewards give Spirit; the one in the zone you are standing in wins.
  assert.equal(guide.matchReward('+30 to Spirit', 'G3_7', []).id, 'a3-ignagduk');
  assert.equal(guide.matchReward('+30 to Spirit', 'G1_12', []).id, 'a1-king-mists');
  // Handed in at town.
  assert.equal(guide.matchReward('2 Weapon Set Passive Skill Points', 'G1_town', ['a1-crowbell']).id, 'a1-lute');
  // Nothing here: the earliest unclaimed one.
  assert.equal(guide.matchReward('2 Weapon Set Passive Skill Points', 'G9_9', ['a1-crowbell']).id, 'a1-lute');
  assert.equal(guide.matchReward('+5 to Strength', 'G4_4_2', []).id, 'a4-tattoo');
  assert.equal(guide.matchReward('something unrelated', 'G1_2', []), null);
  assert.equal(guide.matchReward('+10% to Cold Resistance', 'G1_2', ['a1-beira']), null);
});

// ---------------------------------------------------------------- the crow

function brain(settings, clock = { t: 0 }) {
  return new CrowBrain({ lines, settings, now: () => clock.t, random: () => 0 });
}

test('an upgrade is said from his perch; he flies over only when asked to', () => {
  const b = brain({ chattiness: 'normal', tone: 'grim' });
  const [action] = b.handle({ type: 'item', verdict: 'upgrade', gainText: '18%', slotLabel: 'Gloves', warning: 'Requires Level 40.' });
  assert.equal(action.type, 'say');
  assert.equal(action.fly, false);
  assert.equal(action.where, 'perch');
  assert.ok(action.ttl >= 3200 && action.ttl <= 7500, 'a line stays long enough to read and no longer');
  const flier = brain({ pointAt: 'fly' }).handle({ type: 'item', verdict: 'upgrade', gainText: '18%', slotLabel: 'Gloves' })[0];
  assert.equal(flier.fly, true);
  assert.equal(flier.where, 'cursor');
  assert.equal(action.text, "I'd steal that one: 18% better than your Gloves.");
  assert.equal(action.note, 'Requires Level 40.');
  assert.equal(action.buttons[0].action, 'open-compare');
  assert.equal(brain({ tone: 'gentle' }).handle({ type: 'item', verdict: 'upgrade', gainText: '18%', slotLabel: 'Gloves' })[0].text, 'This is an upgrade for your Gloves: 18% better.');
});

test('loudness settings', () => {
  const upgrade = { type: 'item', verdict: 'upgrade', gainText: '5%', slotLabel: 'belt' };
  const downgrade = { type: 'item', verdict: 'downgrade', gainText: '5%', slotLabel: 'belt' };
  assert.equal(brain({ chattiness: 'silent' }).handle(upgrade).length, 0);
  assert.equal(brain({ chattiness: 'quiet' }).handle(upgrade).length, 1);
  assert.equal(brain({ chattiness: 'normal' }).handle(downgrade).length, 0, 'he keeps quiet about junk unless chatty');
  assert.equal(brain({ chattiness: 'chatty' }).handle(downgrade).length, 1);
  const sidegrade = { type: 'item', verdict: 'sidegrade', gainText: '1%', slotLabel: 'Belt' };
  assert.equal(brain({ chattiness: 'normal' }).handle(sidegrade).length, 0, 'a sidegrade gets the quiet note, not a speech');
  assert.equal(brain({ chattiness: 'chatty' }).handle(sidegrade).length, 1);
  assert.equal(brain({ chattiness: 'quiet' }).handle({ type: 'death', deaths: 1 }).length, 0);
  assert.equal(brain({ chattiness: 'silent' }).handle({ type: 'startup', greeted: false }).length, 0);
  assert.equal(brain({ chattiness: 'normal' }).handle({ type: 'startup', greeted: false }).length, 1);
  assert.equal(brain({ chattiness: 'normal' }).handle({ type: 'startup', greeted: true }).length, 0);
});

test('cooldowns and one-time remarks', () => {
  const clock = { t: 0 };
  const b = brain({ chattiness: 'normal' }, clock);
  assert.equal(b.handle({ type: 'death', deaths: 1 }).length, 1);
  clock.t += 60 * 1000;
  assert.equal(b.handle({ type: 'death', deaths: 2 }).length, 0, 'not again within ten minutes');
  clock.t += 10 * 60 * 1000;
  assert.equal(b.handle({ type: 'death', deaths: 3 })[0].text.length > 0, true);
  assert.equal(b.handle({ type: 'item', verdict: 'nobuild' }).length, 1);
  assert.equal(b.handle({ type: 'item', verdict: 'nobuild' }).length, 0, 'the "import your build" nudge is said once');
});

test('zone remarks, and holding things until town', () => {
  const b = brain({ chattiness: 'normal', levelingNotices: true });
  const field = { code: 'G1_2', name: 'Clearfell', town: false };
  const pending = [{ id: 'a1-beira', what: 'Defeat Beira of the Rotten Pack', reward: '+10% to Cold Resistance' }];
  const first = b.handle({ type: 'zone', area: field, firstVisit: true, pending, gap: { state: 'under', diff: -4 } });
  assert.deepEqual(first.map((a) => a.category), ['underLevel', 'zoneReward']);
  assert.equal(first[1].text, "Here: defeat Beira of the Rotten Pack, worth +10% to Cold Resistance.");
  assert.deepEqual(first.map((a) => a.kind), ['aside', 'area'], 'the warning is a passing remark, the reward is the line about the area');
  assert.equal(b.handle({ type: 'zone', area: field, firstVisit: false, pending, gap: { state: 'under', diff: -4 } }).length, 0, 'said once per zone');

  // Out in the field a flask nudge waits...
  assert.equal(b.handle({ type: 'levelup', level: 10, unlocks: [{ level: 10, name: 'Greater' }] }).length, 0);
  // ...and is delivered on reaching town.
  const inTown = b.handle({ type: 'zone', area: { code: 'G1_town', name: 'Clearfell Encampment', town: true } });
  assert.deepEqual(inTown.map((a) => a.category), ['flask']);
  assert.equal(inTown[0].kind, 'act');
  assert.match(inTown[0].text, /Greater Life and Mana Flasks/);
  // One new notice a visit: the next waits for the next time in town.
  assert.equal(b.handle({ type: 'levelup', level: 16, unlocks: [{ level: 16, name: 'Grand' }] }).length, 0);
  b.handle({ type: 'zone', area: field, previous: { town: true }, pending: [], gap: { state: 'ok', diff: 0 } });
  const again = b.handle({ type: 'zone', area: { code: 'G1_town', name: 'Clearfell Encampment', town: true }, previous: { town: false } });
  assert.deepEqual(again.map((a) => a.subject), ['flask:16']);
});

test('notices: the weightiest goes first, each subject once, and a question waved away stays away', () => {
  let t = 1000;
  const b = new CrowBrain({ lines, settings: { chattiness: 'normal', tone: 'gentle', levelingNotices: true }, now: () => t, random: () => 0 });
  const town = { code: 'G1_town', name: 'Clearfell Encampment', town: true };
  const field = { code: 'G1_2', name: 'Clearfell', town: false };
  b.handle({ type: 'zone', area: field, previous: { town: true }, pending: [], gap: { state: 'ok', diff: 0 } });
  // Three things noticed in the field: none is shown there.
  assert.equal(b.handle({ type: 'levelup', level: 10, unlocks: [{ level: 10, name: 'Greater' }] }).length, 0);
  assert.equal(b.handle({ type: 'guide', level: 10, pieces: [{ slot: 'belt', label: 'Belt', name: 'The Long Patience', key: true }] }).length, 0);
  assert.equal(b.handle({ type: 'passed', count: 2, act: 'Act 1', names: ['Clearfell: +10% to Cold Resistance'] }).length, 0);
  // Back in town: one, and it is the key piece of the guide.
  let out = b.handle({ type: 'zone', area: town, previous: field });
  assert.deepEqual(out.map((a) => a.category), ['guideKey']);
  // Staying in town, the next comes after a quiet while, not at once.
  assert.equal(b.handle({ type: 'zone', area: town, previous: town }).length, 0);
  t += 11 * 60 * 1000;
  out = b.handle({ type: 'zone', area: town, previous: town });
  assert.deepEqual(out.map((a) => a.category), ['passedRewards']);
  assert.match(out[0].text, /2 rewards in Act 1/);
  // The same subject is not raised twice.
  assert.equal(b.handle({ type: 'guide', level: 11, pieces: [{ slot: 'belt', label: 'Belt', name: 'The Long Patience', key: true }] }).length, 0);
  assert.equal(b.queue.filter((a) => a.category === 'guideKey').length, 0);

  // A question that answers the player's own copy is put at once, even with the visit's notice spent.
  const ask = b.handle({ type: 'build', who: 'Deadeye, level 90', key: 'k1', have: true });
  assert.equal(ask.length, 1);
  assert.equal(ask[0].kind, 'ask');
  assert.deepEqual(ask[0].buttons.map((x) => x.action), ['guide-pending', 'import-build']);
  assert.equal(b.handle({ type: 'build', who: 'Deadeye, level 90', key: 'k1', have: true }).length, 0, 'asked once');
  assert.equal(b.handle({ type: 'build', who: 'Deadeye, level 90', key: 'k1', have: true, again: true }).length, 1, 'unless the player asks to be asked');
  b.dismiss('link:https://pobb.in/abc');
  assert.equal(b.handle({ type: 'guideLink', link: 'https://pobb.in/abc' }).length, 0, 'waved away: not asked again');
  assert.equal(b.handle({ type: 'guideLink', link: 'https://pobb.in/other' }).length, 1);
});

test('coach: the item comes first, with a verdict, one next thing to do and when to stop', () => {
  const { coachVerdict } = require('../src/core/crafting-engine');
  const recipes = recipesFile.recipes;
  const weights = { '# to maximum life': 1 };
  const read = (text, extra) => coachVerdict(parseItemText(text), { recipes, weights, comparison: null, slotLabel: 'Ring 1', level: 40, ...(extra || {}) });
  assert.equal(coachVerdict(null, { recipes, weights }), null);

  const ring = read(fx.RING_ADVANCED);
  assert.equal(ring.verdict, 'craft');
  assert.equal(ring.headline, 'Worth crafting');
  assert.ok(ring.next, 'there is one next thing to do');
  assert.match(ring.room, /^Room for 3 more: 2 Prefixes, 1 Suffix\.$/);
  assert.match(ring.stop, /beats your ring 1/);

  const normal = read(fx.BODY_NORMAL);
  assert.equal(normal.verdict, 'craft');
  assert.match(normal.next, /Orb of Transmutation/);
  assert.match(normal.room, /No Modifiers yet/);

  assert.equal(read(fx.HELMET_PLAIN).verdict, 'skip');
  assert.match(read(fx.HELMET_PLAIN).why, /Corrupted/);
  assert.equal(read(fx.UNIQUE_BELT).verdict, 'skip');
  assert.match(read(fx.MAGIC_ONE_MOD).why, /Item Level is 20 and you are level 40/);

  // Once it beats what is worn, the coach says stop.
  const done = read(fx.RING_ADVANCED, { comparison: { verdict: 'upgrade' } });
  assert.equal(done.verdict, 'done');
  assert.equal(done.headline, 'Finished: wear it');
  assert.equal(done.next, null);
  // A slot kept for a unique is not finished by higher numbers.
  assert.notEqual(read(fx.RING_ADVANCED, { comparison: { verdict: 'upgrade', kept: { name: 'X' } } }).verdict, 'done');
});

test('session: presets set what is shown, a change by hand makes it Custom, and looks come from the data file', () => {
  const { session, saved } = makeSession();
  session.start();
  let state = session.getState();
  assert.equal(state.settings.preset, 'simple');
  assert.equal(state.settings.alerts, 'answers');
  assert.equal(state.settings.show.scores, false);
  assert.equal(state.settings.show.guide, true);
  assert.deepEqual(state.presets.map((x) => x.id), ['simple', 'standard', 'full']);
  assert.equal(state.bond, undefined, 'the nest is gone');

  session.applyPreset('full');
  state = session.getState();
  assert.equal(state.settings.preset, 'full');
  assert.equal(state.settings.alerts, 'line');
  assert.deepEqual([state.settings.show.scores, state.settings.show.graph, state.settings.show.weights], [true, true, true]);
  assert.throws(() => session.applyPreset('nope'), /does not exist/);

  // One switch changed by hand: no preset fits any more.
  session.setSettings({ show: { graph: false } });
  assert.equal(session.getState().settings.preset, 'custom');
  // Set back, the preset is recognised again.
  session.setSettings({ show: { graph: true } });
  assert.equal(session.getState().settings.preset, 'full');
  // A setting no preset governs leaves the preset alone.
  session.setSettings({ crowSize: 'large', look: 'ember' });
  assert.equal(session.getState().settings.preset, 'full');
  assert.equal(saved().settings.preset, 'full');

  // Looks: all six from the start, and an unknown one is refused quietly.
  assert.deepEqual(session.getState().looks.map((l) => l.id), ['raven', 'storm', 'ember', 'jackdaw', 'dusk', 'bone']);
  assert.equal(session.getState().settings.look, 'ember');
  session.setSettings({ look: 'peacock' });
  assert.equal(session.getState().settings.look, 'ember');

  // Settings saved before presets existed start on Simple, whatever they said about alerts.
  const old = new Session({ data: { recipes: recipesFile, leveling, lines, presets, seed, rates: ratesSnapshot, sampleBuild, looks, overlayPresets, checklist: checklistData, vendorSearch: vendorData, orbPrices: orbPricesFile }, store: { load: () => ({ settings: { alerts: 'line', game: true, crowSize: 'small' } }), save: () => {} }, emit: () => {} });
  assert.equal(old.settings.preset, 'simple');
  assert.equal(old.settings.alerts, 'answers');
  assert.equal(old.settings.crowSize, 'small');
  assert.equal('game' in old.settings, false);
});

test('session: leaving town puts the window away, and rewards walked past are told once, in town', () => {
  const { session, events } = makeSession({ saved: { settings: { levelingNotices: true } } });
  session.start();
  session.setLogStatus({ found: true, path: 'Client.txt' });
  const area = (code, name, level) => [`2026/11/12 13:10:00 1 2caa22da [DEBUG Client 1] Generating level ${level} area "${code}" with seed 1`, `2026/11/12 13:10:01 1 7fbd122f [INFO Client 1] [SCENE] Set Source [${name}]`];
  const tidied = () => events.filter((e) => e.type === 'tidy').length;
  const notes = () => events.filter((e) => e.type === 'crow').flatMap((e) => e.actions);

  session.onLogLines(area('G1_town', 'Clearfell Encampment', 1));
  assert.equal(tidied(), 0);
  session.onLogLines(area('G1_2', 'Clearfell', 2));
  assert.equal(tidied(), 1, 'put away on the way out of town');
  let said = notes();
  assert.equal(said.at(-1).kind, 'area');
  assert.match(said.at(-1).text, /Beira/);
  assert.equal(session.getState().leveling.passed.length, 0, 'still in Act 1: nothing is passed yet');

  // On to Act 2 without the reward: back in town it is one notice, and it is on the Leveling buddy's page.
  events.length = 0;
  session.onLogLines(area('G2_town', 'The Ardura Caravan', 16));
  said = notes();
  assert.deepEqual(said.map((a) => a.category), ['passedRewards']);
  assert.equal(said[0].kind, 'act');
  assert.match(said[0].text, /1 reward in Act 1/);
  const passed = session.getState().leveling.passed;
  assert.deepEqual(passed.map((r) => r.id), ['a1-beira']);
  assert.equal(passed[0].act, 'Act 1');

  // Told once; ticking it off clears it; an area Rook never saw entered is never called passed.
  events.length = 0;
  session.onLogLines(area('G2_town', 'The Ardura Caravan', 16));
  assert.equal(notes().length, 0);
  session.toggleReward('a1-beira');
  assert.equal(session.getState().leveling.passed.length, 0);
  session.setSettings({ tidy: false });
  session.onLogLines(area('G2_2', 'Vastiri Outskirts', 17));
  assert.equal(tidied(), 0, 'switched off: the window stays');
});

test('session: searches leave out what the character cannot wear, and give the limit up if the site refuses it', async () => {
  const { buildSearchBody } = require('../src/core/trade-query');
  const filters = [{ id: 'explicit.stat_1', weight: 1, key: 'x' }, { id: 'explicit.stat_2', weight: 1, key: 'y' }];
  const body = buildSearchBody({ category: 'armour.gloves', filters, mode: 'plain', minCount: 1, maxLevel: 39, maxAttributes: { str: 20.9, dex: 88, int: 31 } });
  assert.deepEqual(body.query.filters.req_filters.filters, { lvl: { max: 39 }, str: { max: 20 }, dex: { max: 88 }, int: { max: 31 } });
  assert.deepEqual(buildSearchBody({ category: 'armour.gloves', filters, mode: 'plain', minCount: 1, maxLevel: 39 }).query.filters.req_filters.filters, { lvl: { max: 39 } });

  const { session } = makeSession();
  session.start();
  session.importBuild(sampleBuild);
  assert.equal(session._wearable(), null, 'attributes not known: level only');
  session.build.stats = { ...session.build.stats, Str: 20, Dex: 88, Int: 31 };
  assert.deepEqual(session._wearable(), { str: 20, dex: 88, int: 31 });
  session.setSettings({ wearableOnly: false });
  assert.equal(session._wearable(), null);
  session.setSettings({ wearableOnly: true });
  session.attributeFilter = 'refused';
  assert.equal(session._wearable(), null);
});

test('coach advice is passed on as written, and hush works', () => {
  const b = brain({ chattiness: 'normal' });
  const actions = b.handle({ type: 'craft', advice: { status: 'done', say: 'Every Modifier slot is used. This one is finished.' } });
  assert.deepEqual(actions.map((a) => a.category), ['craft', 'craftDone']);
  assert.equal(actions[0].text, 'Every Modifier slot is used. This one is finished.');
  assert.equal(b.handle({ type: 'hush' })[0].text, 'Fine, beak shut.');
  assert.equal(b.settings.chattiness, 'quiet');
  assert.equal(b.handle({ type: 'deal', deal: null, slotLabel: 'Helmet' })[0].category, 'noDeals');
});

// -------------------------------------------------------------- the session

/**
 * For tests about something else: treat the build file's Resistances as what the game shows, as if
 * Path of Building's penalty setting matched where the character is.
 */
function shownAsSaved(session) {
  const penalty = session._penalty();
  if (penalty) session.build.config.resistancePenalty = penalty.game;
}

function makeSession(extra = {}) {
  const events = [];
  let saved = extra.saved || {};
  const clock = { t: 1_700_000_000_000 };
  const session = new Session({
    data: { orbs: extra.orbs, recipes: extra.recipes || recipesFile, leveling, lines, presets, seed, rates: ratesSnapshot, sampleBuild, support: extra.support, looks, overlayPresets, checklist: checklistData, vendorSearch: vendorData, orbPrices: 'orbPrices' in extra ? extra.orbPrices : orbPricesFile, orbPricesError: extra.orbPricesError, gameVersion: extra.gameVersion || null, fit: require('../data/fit.json'), needs: require('../data/needs.json'), gems: require('../data/gems.json'), killers: require('../data/killers.json'), keepSell: require('../data/keep-sell.json'), book: require('../data/book.json'), signals: require('../data/signals.json'), crafting: 'crafting' in extra ? extra.crafting : craftingData },
    store: { load: () => saved, save: (s) => { saved = JSON.parse(JSON.stringify(s)); } },
    emit: (e) => events.push(e),
    now: () => clock.t,
    random: () => 0,
    fetch: extra.fetch,
    limiterOptions: { sleep: async (ms) => { clock.t += ms; } },
    version: 'test',
  });
  return { session, events, clock, saved: () => saved };
}

const crowSays = (events) => events.filter((e) => e.type === 'crow').flatMap((e) => e.actions).map((a) => a.category);

test('session: copy an item before and after importing a build', () => {
  const { session, events, saved } = makeSession();
  session.start();
  assert.deepEqual(crowSays(events), ['greeting']);
  assert.equal(saved().settings.greeted, true);

  assert.equal(session.onClipboardText('just some text'), false);
  assert.equal(session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN, { x: 400, y: 300 }), true);
  assert.equal(crowSays(events).at(-1), 'nobuild');

  const result = session.importBuild(encodePobCode(fx.POB_XML));
  assert.deepEqual(result, { slots: 5, warnings: [], update: false, gearChanged: true });
  events.length = 0;

  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN, { x: 400, y: 300 });
  const crow = events.find((e) => e.type === 'crow');
  assert.deepEqual(crow.cursor, { x: 400, y: 300 });
  assert.equal(crow.actions[0].category, 'upgrade');
  assert.match(crow.actions[0].text, /better than your Gloves/);
  // Every copy also gets an acknowledgement the page can show, spoken or not.
  const ack = events.find((e) => e.type === 'item');
  assert.equal(ack.spoken, true);
  assert.deepEqual(ack.cursor, { x: 400, y: 300 });
  assert.deepEqual({ title: ack.ack.title, sub: ack.ack.sub, tone: ack.ack.tone }, { title: 'Storm Grasp', sub: 'Rare Gloves', tone: 'up' });
  assert.match(ack.ack.text, /better than your Gloves/);

  const state = session.getState();
  assert.equal(state.lastSlot, 'gloves');
  assert.equal(state.lastComparison.verdict, 'upgrade');
  assert.equal(state.lastItem.name, 'Storm Grasp');
  assert.equal(state.build.character.className, 'Ranger');
  assert.equal(state.style, 'attack');
  assert.equal(state.slots.find((s) => s.key === 'gloves').source, 'Path of Building');
  assert.equal(state.slots.find((s) => s.key === 'weapon1').category, 'weapon.bow');
  assert.equal(state.slots.find((s) => s.key === 'helmet').item, null);
  assert.doesNotThrow(() => JSON.stringify(state), 'state must survive being sent between processes');
});

test('session: teach it the equipped weapon from a copy', () => {
  const { session } = makeSession();
  session.importBuild(encodePobCode(fx.POB_XML));
  assert.throws(() => session.setEquippedFromLastItem('weapon1'), /Copy an item in game first/);
  session.onClipboardText(fx.BOW_ADVANCED);
  assert.throws(() => session.setEquippedFromLastItem('helmet'), /does not go in the Helmet slot/);
  session.setEquippedFromLastItem('weapon1');
  const slot = session.getState().slots.find((s) => s.key === 'weapon1');
  assert.equal(slot.source, 'copied in game');
  assert.equal(slot.item.dps, 161);
  session.clearEquipped('weapon1');
  assert.equal(session.getState().slots.find((s) => s.key === 'weapon1').source, 'Path of Building');
});

test('session: crafting coach follows the item', () => {
  const { session, events } = makeSession();
  assert.throws(() => session.coachStart('nope'), /does not exist/);
  session.coachStart('ladder');
  session.onClipboardText(fx.BODY_NORMAL, { x: 1, y: 2 });
  let state = session.getState();
  assert.equal(state.coach.advice.use, 'Orb of Transmutation');
  assert.equal(state.coach.item.rarity, 'Normal');
  assert.equal(crowSays(events).at(-1), 'craft');
  session.onClipboardText(fx.MAGIC_ONE_MOD);
  assert.equal(session.getState().coach.advice.use, 'Orb of Augmentation');
  session.coachStop();
  state = session.getState();
  assert.equal(state.coach.active, false);
  // Starting a recipe with an item already copied advises straight away.
  session.coachStart('fill');
  assert.match(session.getState().coach.advice.say, /starts from a Rare item/);
  assert.equal(crowSays(events).at(-1), 'craft', 'and he says it, so starting a recipe never looks like nothing happened');
});

test('session: the log drives the leveling buddy', () => {
  const { session, events, saved } = makeSession({ saved: { settings: { levelingNotices: true } } });
  session.onLogLines(fx.LOG_LINES.slice(0, 4), { silent: true });
  assert.equal(crowSays(events).length, 0, 'catching up on old lines is silent');
  assert.equal(session.getState().log.area.name, 'The Riverbank');

  session.onLogLines(fx.LOG_LINES.slice(4));
  const said = crowSays(events);
  assert.ok(said.includes('zoneReward'), said.join(','));
  assert.ok(said.includes('death'));
  const state = session.getState();
  assert.equal(state.log.area.code, 'G1_2');
  assert.equal(state.log.character.name, 'Tester');
  assert.equal(state.log.deaths, 1);
  assert.equal(state.leveling.zone.name, 'Clearfell');
  assert.equal(state.leveling.zone.rewards[0].done, true, 'the cold resistance line ticked Beira off');
  assert.deepEqual(saved().rewardsDone.Tester.sort(), ['a1-beira', 'a1-crowbell']);
  assert.equal(state.leveling.flask.current.name, 'Lesser');
  assert.equal(state.leveling.gap.state, 'ok');

  session.toggleReward('a1-beira');
  assert.equal(session.getState().leveling.rewards.find((r) => r.id === 'a1-beira').done, false);
});

// A stand-in trade site. Signed out, it refuses weighted searches the way the
// real one does; `complexAbove` makes it refuse big weighted groups even
// when signed in.
function fakeTradeSite({ signedIn = () => true, complexAbove = Infinity, listings } = {}) {
  const calls = [];
  const items = listings || [
    fx.tradeListing('g1', { life: 95, fire: 35, price: 2 }),
    fx.tradeListing('g2', { life: 120, fire: 38, price: 1, currency: 'divine' }),
    fx.tradeListing('g3', { life: 12, fire: 5, price: 1 }),
  ];
  const fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, body });
    const answer = (status, payload) => ({ status, headers: { get: () => null }, json: async () => payload });
    if (/data\/stats/.test(url)) return answer(200, fx.TRADE_STATS);
    if (/data\/leagues/.test(url)) return answer(200, { result: [{ id: 'Standard', realm: 'poe2', text: 'Standard' }] });
    if (/\/search\//.test(url)) {
      const group = body.query.stats[0];
      if (group.type === 'weight' && (!signedIn() || group.filters.length > complexAbove)) {
        return answer(400, { error: { code: 2, message: 'Query is too complex. Please reduce the amount of filters used. Logging in will increase this limit.' } });
      }
      return answer(200, { id: 'QQ', total: items.length, result: items.map((l) => l.id) });
    }
    if (/\/fetch\//.test(url)) {
      const ids = decodeURIComponent(url.split('/fetch/')[1].split('?')[0]).split(',');
      return answer(200, { result: ids.map((id) => items.find((l) => l.id === id)) });
    }
    throw new Error(`unexpected ${url}`);
  };
  const searches = () => calls.filter((c) => /\/search\//.test(c.url)).map((c) => c.body);
  return { fetch, calls, searches };
}

test('session: what the character is short of counts first, in the scores, the search and the plan', async () => {
  // The fixture build, level 62: Cold Resistance 52% of the 75% wanted, Life 1840 of 2000, and boots with no speed on them.
  const site = fakeTradeSite({ signedIn: () => false });
  const { session } = makeSession({ fetch: site.fetch });
  session.importBuild(encodePobCode(fx.POB_XML));
  shownAsSaved(session);
  session.setAuth({ signedIn: false });
  session.setSettings({ includeUniques: false });
  let state = session.getState();
  assert.equal(state.settings.needsFirst, true, 'on unless switched off');
  assert.deepEqual(state.needs.map((n) => [n.label, n.have, n.target, n.unit]), [['Cold Resistance', 52, 75, '%'], ['Life', 1840, 2000, ''], ['Movement Speed', 0, 25, '%']]);

  // The worn gloves' Life counts towards the gap, so their score is higher than with the switch off; listings likewise.
  const before = state.slots.find((e) => e.key === 'gloves').score;
  session.setSettings({ needsFirst: false });
  assert.deepEqual(session.getState().needs, []);
  const plainScore = session.getState().slots.find((e) => e.key === 'gloves').score;
  assert.ok(before > plainScore);
  session.setSettings({ needsFirst: true });

  // Signed out: one search first for the gap itself, then the three bands. Still one stat group each.
  await session.scout('gloves');
  const searches = site.searches();
  assert.equal(searches.length, 4);
  const gap = searches[0].query.stats;
  assert.equal(gap.length, 1);
  assert.equal(gap[0].type, 'count');
  assert.equal(gap[0].value.min, 1);
  assert.ok(gap[0].filters.length >= 1 && gap[0].filters.every((f) => f.value && f.value.min >= 1), 'each stat asked for carries a floor');
  assert.ok(gap[0].filters.some((f) => f.id === 'pseudo.pseudo_total_life'));
  assert.deepEqual(searches[0].query.filters.trade_filters.filters.price, { max: 50, option: 'exalted' });
  assert.ok(searches.slice(1).every((b) => b.query.stats[0].filters.every((f) => !f.value)), 'the bands are as they were');

  // A listing that helps close a gap says so, and the plan says where the set leaves the character.
  state = session.getState();
  const points = state.trade.results.gloves.points;
  assert.ok(points.some((p) => (p.notes || []).some((n) => /You are short of Life \(1840 of 2000\)/.test(n))));
  // 0.26.0: only a listing that brings more Life than the piece worn is told so; one with less is not.
  for (const p of points) {
    const life = (p.headline || []).find((h) => h.label === 'maximum Life');
    if ((p.notes || []).some((n) => /You are short of Life/.test(n))) assert.ok(life && life.diff > 0, 'the note is only on a listing that adds Life');
  }
  // 0.26.0: a checklist line that fails names its problem in two or three words, for the short list.
  for (const line of state.checklist.lines || []) if (line.pass === false) assert.ok(typeof line.problem === 'string' && line.problem.length > 3 && line.problem.length < 40, `${line.id} names its problem`);
  assert.ok(Array.isArray(state.trade.plan.totals));
  assert.ok(state.trade.plan.picks.length >= 1);
  assert.ok(state.trade.plan.notes.every((n) => !/overstated/.test(n)), 'the pieces are counted together now: nothing is overstated');

  // Each listing is told what it brings beyond its score, and the checklist carries the full check-up.
  assert.ok(points.every((p) => Array.isArray(p.fits) && typeof p.after === 'boolean'));
  assert.ok(points.some((p) => p.fits.some((f) => f.kind === 'synergy' && /Life you are short of/.test(f.text))));
  const cu = state.checklist.checkup;
  assert.deepEqual(cu.lines.map((line) => line.id), ['attributes', 'spirit', 'mana', 'accuracy', 'chaos', 'wearable', 'maxhit']);
  assert.equal(cu.lines.find((line) => line.id === 'chaos').pass, true, 'Chaos Resistance 11% of the 0% asked for after the acts');
  // Uniques are always listed after upgrades that fit the build: it is no longer a switch.
  assert.equal('uniquesAfterFit' in state.settings, false);
  session.setSettings({ uniquesAfterFit: false });
  assert.equal('uniquesAfterFit' in session.getState().settings, false);
  assert.equal(session._buildContext().uniquesAfterFit, true);

  // A piece that is not worn (a guide's, say) is scored as the slot sees it, like any listing.
  const { compareItems } = require('../src/core/upgrade-score');
  const theirs = parseItemText('Item Class: Rings\nRarity: Rare\nGuide Loop\nIron Ring\n--------\nItem Level: 60\n--------\n+40% to Cold Resistance\n+150 to maximum Life');
  assert.equal(session._wornScore(theirs, 'ring1'), compareItems(theirs, session._equipped('ring1'), session.weights, session._buildContext()).candidate.total);

  // The windows' dress and background are no longer settings: the colour wheel and the transparency slider replaced them.
  session.setSettings({ skin: 'feather', surface: 'glass' });
  assert.equal('skin' in session.getState().settings, false);
  assert.equal('surface' in session.getState().settings, false);

  // The build's main skill decides which skill levels are worth anything, and the page is told which skill that is.
  {
    const withSkills = fx.POB_XML.replace('<Build ', '<Build mainSocketGroup="1" ').replace('</PathOfBuilding2>', '<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1"><Gem nameSpec="Lightning Arrow" gemId="Metadata/Items/Gems/SkillGemLightningArrow" enabled="true"/></Skill></SkillSet></Skills></PathOfBuilding2>');
    assert.notEqual(withSkills, fx.POB_XML);
    const three = makeSession().session;
    three.importBuild(encodePobCode(withSkills));
    const st = three.getState();
    assert.deepEqual(st.build.mainSkill, { name: 'Lightning Arrow', known: true, type: 'Attack' });
    assert.equal(st.weights['# to level of all melee skills'], 0);
    assert.ok(st.weights['# to level of all projectile skills'] > 0);
    assert.ok(st.weightNotes.some((n) => /main skill in Path of Building is Lightning Arrow/.test(n)));
    // A weight the player set by hand is theirs; one still at Rook's first figure follows the skill when the build is read again.
    const four = makeSession().session;
    four.importBuild(encodePobCode(fx.POB_XML));
    four.weights['# to level of all melee skills'] = 60; // as an older Rook suggested it
    four.setWeight('# to maximum life', 2); // the player has tuned something else
    four.importBuild(encodePobCode(withSkills));
    assert.equal(four.getState().weights['# to level of all melee skills'], 0);
    assert.equal(four.getState().weights['# to maximum life'], 2);
  }

  // Only a true or false moves the switch.
  session.setSettings({ needsFirst: 'no' });
  assert.equal(session.getState().settings.needsFirst, true);

  // A build whose Resistance penalty Rook cannot tell (imported by an older Rook): no Resistance gap is claimed.
  delete session.build.config.resistancePenalty;
  assert.equal(session.getState().needs.some((n) => /Resistance/.test(n.label)), false);
  assert.ok(session.getState().needs.some((n) => n.label === 'Life'), 'what is known still counts');

  // Signed in, the site is asked with the stat weighted as it is worth while the gap is open.
  const site2 = fakeTradeSite();
  const two = makeSession({ fetch: site2.fetch }).session;
  two.importBuild(encodePobCode(fx.POB_XML));
  shownAsSaved(two);
  two.setAuth({ signedIn: true });
  two.setSettings({ includeUniques: false });
  await two.scout('gloves');
  assert.equal(site2.searches().length, 2, 'no extra search signed in');
  const life = site2.searches()[0].query.stats[0].filters.find((f) => f.id === 'pseudo.pseudo_total_life');
  assert.equal(life.value.weight, 2.5);
});

test('session: the window opens beside the Inventory and Rook sits lower left, and an install that chose its own places keeps them', () => {
  // A new install.
  const fresh = makeSession().session.getState().settings;
  assert.equal(fresh.dock, 'inventory');
  assert.deepEqual(fresh.perch, { x: 0.045, y: 0.745 });
  // An install from before, never moved from the old places: moved once.
  const old = makeSession({ saved: { settings: { chattiness: 'normal', dock: 'auto', perch: { x: 0.9, y: 0.78 } } } });
  assert.equal(old.session.getState().settings.dock, 'inventory');
  assert.deepEqual(old.session.getState().settings.perch, { x: 0.045, y: 0.745 });
  // The player then puts the window back on the left: it stays there on the next start.
  old.session.setSettings({ dock: 'left' });
  const again = makeSession({ saved: old.saved() });
  assert.equal(again.session.getState().settings.dock, 'left');
  // An install whose owner had dragged Rook somewhere, or chosen an edge: left alone.
  const moved = makeSession({ saved: { settings: { chattiness: 'normal', dock: 'auto', perch: { x: 0.2, y: 0.5 } } } }).session.getState().settings;
  assert.equal(moved.dock, 'auto');
  assert.deepEqual(moved.perch, { x: 0.2, y: 0.5 });
  assert.equal(makeSession({ saved: { settings: { chattiness: 'normal', dock: 'right', perch: { x: 0.9, y: 0.78 } } } }).session.getState().settings.dock, 'right');
});

test('session: signed in, the trade site ranks by weight', async () => {
  const site = fakeTradeSite();
  const { session, events } = makeSession({ fetch: site.fetch });
  session.importBuild(encodePobCode(fx.POB_XML));
  session.setSettings({ rates: { divine: 120 } });
  session.setAuth({ signedIn: true });
  assert.equal(session._categoryFor('weapon2'), 'armour.quiver', 'an empty off hand beside a bow takes a quiver');
  session.setSlotUse('weapon2', false);
  await assert.rejects(session.scout('weapon2'), /Off Hand slot is not in use/);
  session.setSlotUse('weapon2', null);
  session.setSettings({ includeUniques: false }); // the extra search for wearable uniques has a test of its own
  await assert.rejects(session.scout('nonsense'), /Unknown slot/);

  assert.deepEqual(await session.loadLeagues(), [{ id: 'Standard', text: 'Standard' }]);
  const result = await session.scout('gloves');
  assert.equal(result.error, null);
  assert.equal(result.mode, 'weighted');
  assert.equal(result.url, 'https://www.pathofexile.com/trade2/search/poe2/Standard/QQ');

  // Two searches: the cheapest upgrades, then the strongest the budget allows.
  const [cheap, strong] = site.searches();
  assert.equal(site.searches().length, 2);
  assert.equal(cheap.query.stats.length, 1, 'never more than one stat group');
  assert.equal(cheap.query.stats[0].type, 'weight');
  assert.ok(cheap.query.stats[0].value.min > 0);
  assert.ok(cheap.query.stats[0].filters.length <= 12);
  assert.ok(cheap.query.stats[0].filters.some((f) => f.id === 'pseudo.pseudo_total_life'));
  assert.equal(cheap.query.filters.type_filters.filters.category.option, 'armour.gloves');
  assert.equal(cheap.query.filters.req_filters.filters.lvl.max, 62);
  assert.equal(cheap.query.filters.trade_filters, undefined);
  assert.deepEqual(cheap.sort, { price: 'asc' });
  assert.deepEqual(strong.query.filters.trade_filters.filters.price, { max: 50, option: 'exalted' });
  assert.deepEqual(strong.sort, { 'statgroup.0': 'desc' });

  const state = session.getState();
  const gloves = state.trade.results.gloves;
  assert.equal(state.trade.busy, false);
  assert.equal(state.trade.statsSource, 'trade site');
  assert.deepEqual(state.trade.auth, { signedIn: true, mode: 'weighted' });
  assert.equal(gloves.points.length, 3, 'every listing is kept, upgrade or not');
  assert.equal(gloves.upgrades, 2);
  assert.deepEqual(gloves.points.map((p) => [p.id, p.upgrade, p.frontier]), [['g1', true, true], ['g2', true, true], ['g3', false, false]]);
  assert.equal(gloves.points[0].item.name, 'Test Grasp');
  assert.equal(gloves.points[0].priceText, '2 Exalted Orbs');
  assert.equal(gloves.points[1].priceText, '1 Divine Orb');
  assert.equal(gloves.points[1].cost, 120);
  assert.ok(gloves.current > 0 && gloves.points[0].score > gloves.current, 'points are on the same scale as the worn item');
  assert.equal(gloves.tags.g1, 'Best value');
  assert.equal(gloves.tags.g2, 'Biggest upgrade');
  const slot = state.slots.find((s) => s.key === 'gloves');
  assert.equal(slot.searched, true);
  assert.equal(slot.best.priceText, '2 Exalted Orbs');
  assert.equal(state.trade.matrix.rows[0].slot, 'gloves');
  assert.deepEqual(state.trade.matrix.tiers.map((t) => t.label), ['5 Exalted Orbs', '50 Exalted Orbs', '1 Divine Orb', '5 Divine Orbs']);
  assert.deepEqual(state.trade.matrix.rows[0].cells.map((c) => c.dealId), ['g1', 'g1', 'g2', 'g2']);
  const saidOfDeal = events.filter((e) => e.type === 'crow').flatMap((e) => e.actions).find((a) => a.category === 'deal');
  assert.match(saidOfDeal.text, /your Gloves/);
  assert.equal(saidOfDeal.fly, false);
  assert.doesNotThrow(() => JSON.stringify(state));

  // The windows saw the listings arrive in stages, not all at the end.
  const partial = events.filter((e) => e.type === 'state' && e.state.trade.results.gloves && e.state.trade.results.gloves.partial);
  assert.ok(partial.length >= 1);
  assert.ok(partial[0].state.trade.busy);

  // Changing a rate re-ranks without searching again.
  const before = site.calls.length;
  session.setSettings({ rates: { divine: 1 } });
  assert.equal(site.calls.length, before);
  assert.equal(session.getState().trade.results.gloves.tags.g2, 'Best value');

  // No limit: the second search goes after much stronger pieces instead.
  session.setSettings({ budget: { amount: null } });
  await session.scout('gloves');
  const again = site.searches().slice(2);
  assert.equal(again.length, 2);
  assert.ok(again.every((b) => b.query.filters.trade_filters === undefined));
  assert.ok(again[1].query.stats[0].value.min > again[0].query.stats[0].value.min);
});

test('session: signed out, a plain search is sent and scored here', async () => {
  const site = fakeTradeSite({ signedIn: () => false });
  const { session } = makeSession({ fetch: site.fetch });
  session.importBuild(encodePobCode(fx.POB_XML));
  assert.equal(session.getState().trade.auth.mode, 'plain', 'nobody has checked yet: do not risk a refused search');
  session.setAuth({ signedIn: false });
  session.setSettings({ includeUniques: false }); // the extra search for wearable uniques has a test of its own
  session.setSettings({ needsFirst: false }); // and so has the search for what the character is short of (needs.test.js)

  const result = await session.scout('gloves');
  assert.equal(result.error, null);
  assert.equal(result.mode, 'plain');
  const searches = site.searches();
  assert.equal(searches.length, 3, 'three price bands');
  for (const body of searches) {
    assert.equal(body.query.stats.length, 1);
    assert.equal(body.query.stats[0].type, 'count', 'never a weighted group while signed out');
    assert.ok(body.query.stats[0].filters.length <= 6);
    assert.ok(body.query.stats[0].filters.every((f) => f.value === undefined));
    assert.deepEqual(body.sort, { price: 'asc' });
  }
  assert.deepEqual(searches.map((b) => b.query.filters.trade_filters.filters.price), [
    { max: 6, option: 'exalted' },
    // each band starts where the last ended: a price between two whole numbers is not skipped
    { min: 6, max: 20, option: 'exalted' },
    { min: 20, max: 50, option: 'exalted' },
  ]);
  const gloves = session.getState().trade.results.gloves;
  assert.equal(gloves.mode, 'plain');
  assert.equal(gloves.upgrades, 2, 'Rook does the scoring itself');
  assert.equal(gloves.points.find((p) => p.id === 'g2').cost, null, 'no rate set for Divine Orbs: listed, but not placed on the graph');
  assert.equal(gloves.unpriced, 1);
});

test('session: a weighted search the site calls too complex is shrunk once, then given up on', async () => {
  // The site accepts weighted groups of up to six stats.
  const site = fakeTradeSite({ complexAbove: 6 });
  const { session } = makeSession({ fetch: site.fetch });
  session.importBuild(encodePobCode(fx.POB_XML));
  session.setAuth({ signedIn: true });
  let result = await session.scout('gloves');
  assert.equal(result.error, null);
  assert.equal(result.mode, 'weighted');
  assert.match(result.note, /too complex, so Rook asked again with your \d+ heaviest stats/);
  const sizes = site.searches().map((b) => b.query.stats[0].filters.length);
  assert.ok(sizes[0] > 6 && sizes[1] <= 6, `first ${sizes[0]}, then ${sizes[1]}`);
  // The smaller size is remembered: the next search is not refused at all.
  const refusedBefore = site.searches().filter((b) => b.query.stats[0].filters.length > 6).length;
  await session.scout('gloves');
  assert.equal(site.searches().filter((b) => b.query.stats[0].filters.length > 6).length, refusedBefore);

  // A site that refuses every weighted search: two refusals at most, then plain searches from then on.
  const strict = fakeTradeSite({ complexAbove: 0 });
  const second = makeSession({ fetch: strict.fetch });
  second.session.importBuild(encodePobCode(fx.POB_XML));
  second.session.setAuth({ signedIn: true });
  result = await second.session.scout('gloves');
  assert.equal(result.error, null);
  assert.equal(result.mode, 'plain');
  assert.match(result.note, /would not run a weighted search/);
  assert.equal(strict.searches().filter((b) => b.query.stats[0].type === 'weight').length, 2);
  assert.equal(second.session.getState().trade.auth.mode, 'plain');
  await second.session.scout('gloves');
  assert.equal(strict.searches().filter((b) => b.query.stats[0].type === 'weight').length, 2, 'it does not keep asking for what was refused');
  // Signing in again is a fresh start.
  second.session.setAuth({ signedIn: false });
  second.session.setAuth({ signedIn: true });
  assert.equal(second.session.getState().trade.auth.mode, 'weighted');
});

test('session: checking every slot, stopping, and the browser link', async () => {
  const site = fakeTradeSite();
  const { session, events } = makeSession({ fetch: site.fetch });
  session.importBuild(encodePobCode(fx.POB_XML));
  session.setAuth({ signedIn: true });
  await session.scoutAll();
  const state = session.getState();
  const searched = state.slots.filter((s) => s.searched).map((s) => s.key);
  assert.ok(searched.includes('gloves') && searched.length >= 3, searched.join(','));
  assert.equal(site.searches().length, searched.length, 'one small search per slot');
  assert.equal(state.trade.busy, false);
  assert.equal(crowSays(events).includes('deal'), false, 'he does not speak once per slot');

  // Stop: the search under way keeps what it has and no more requests go out.
  const slow = fakeTradeSite();
  const b = makeSession({ fetch: async (url, init) => { if (/\/fetch\//.test(url)) b.session.stopScout(); return slow.fetch(url, init); } });
  b.session.importBuild(encodePobCode(fx.POB_XML));
  b.session.setAuth({ signedIn: true });
  await b.session.scout('gloves');
  assert.equal(slow.searches().length, 1, 'the second search never started');
  assert.equal(b.session.getState().trade.results.gloves.points.length, 3);

  // A link the trade site runs itself: the search is packed into the link.
  const url = await session.browseUrl('gloves');
  assert.match(url, /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Standard\/[A-Za-z0-9_-]+=*$/);
  const query = unpackQuery(url.split('/').pop());
  assert.equal(query.stats[0].type, 'weight', 'signed in: the weighted search');
  assert.deepEqual(query.filters.trade_filters.filters.price, { max: 50, option: 'exalted' });
  assert.equal(query.sort, undefined, 'the link carries the query itself, not the request around it');
  // Signed out, the same button gives the search the site runs for anyone.
  session.setAuth({ signedIn: false });
  assert.equal(unpackQuery((await session.browseUrl('gloves')).split('/').pop()).stats[0].type, 'count');
});

test('session: every copy is answered, and counted', () => {
  const { session, events } = makeSession();
  const acks = () => events.filter((e) => e.type === 'item');
  session.importBuild(encodePobCode(fx.POB_XML));

  // Something worse than what is worn: no speech at normal loudness, but a note.
  session.onClipboardText(fx.MAGIC_ONE_MOD);
  let last = acks().at(-1);
  assert.equal(last.spoken, false);
  assert.match(last.ack.text, /worse than your|About the same as your|Rook only judges/);
  assert.equal(session.getState().clip.count, 1);
  assert.ok(session.getState().clip.name.length > 0);

  // Not equipment at all.
  session.onClipboardText(fx.CURRENCY || 'Item Class: Stackable Currency\nRarity: Currency\nExalted Orb\n--------\nStack Size: 3/20\n');
  last = acks().at(-1);
  assert.equal(last.spoken, false);
  assert.equal(last.ack.text, 'Rook only judges equipment.');
  assert.equal(session.getState().clip.count, 2);

  // The manual check is remembered for the troubleshooting panel.
  assert.equal(session.noteClipboardCheck('empty').kind, 'empty');
  assert.equal(session.getState().clip.check.kind, 'empty');

  // With a recipe running, the note carries the coach's advice.
  session.coachStart('ladder');
  session.onClipboardText(fx.BODY_NORMAL);
  assert.match(acks().at(-1).ack.text, /Orb of Transmutation/);

  // And the coach offers a recipe for whatever was copied last.
  session.coachStop();
  assert.equal(session.getState().coach.suggested.id, 'ladder');
  session.onClipboardText(fx.RING_ADVANCED);
  assert.equal(session.getState().coach.suggested.id, 'fill');
  session.onClipboardText(fx.HELMET_PLAIN);
  assert.equal(session.getState().coach.suggested, null, 'nothing to suggest for a Corrupted item');
});

test('session: linked weights move together, and stats are named as the game names them', () => {
  const { session, saved } = makeSession();
  let state = session.getState();
  const row = (key) => session.getState().weightRows.find((r) => r.key === key);
  assert.equal(row('# to maximum life').label, '+# to maximum Life');
  assert.equal(row('#% to fire resistance').label, '+#% to Fire Resistance');
  assert.equal(row('@evasion').label, 'Evasion Rating');
  assert.equal(row('@openPrefix').label, 'Empty Prefix Modifier');
  assert.equal(row('@openPrefix').total, true);
  assert.deepEqual(state.styles.map((x) => x.label), ['Attacks (Bows, Crossbows, Quarterstaves, Spears, Maces)', 'Spells (Wands, Staves, Foci)', 'Minions (Sceptres)']);
  assert.deepEqual(state.slots.map((x) => x.label), ['Main Hand', 'Off Hand', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt']);
  assert.deepEqual(state.trade.statusOptions.map((x) => x.label), ['Instant Buyout and In Person', 'Instant Buyout', 'In Person (Online)', 'Any']);
  assert.deepEqual(state.trade.currencies.map((x) => x.many), ['Exalted Orbs', 'Divine Orbs', 'Chaos Orbs']);

  const elemental = () => session.getState().links.find((g) => g.id === 'elemental');
  assert.equal(elemental().linked, true);
  session.setWeight('#% to cold resistance', 3);
  assert.deepEqual(['fire', 'cold', 'lightning'].map((e) => session.getState().weights[`#% to ${e} resistance`]), [3, 3, 3]);
  session.setLink('elemental', false);
  session.setWeight('#% to cold resistance', 1);
  assert.deepEqual(['fire', 'cold', 'lightning'].map((e) => session.getState().weights[`#% to ${e} resistance`]), [3, 1, 3]);
  assert.equal(saved().unlinked.elemental, true);
  session.setLink('elemental', true);
  assert.deepEqual(['fire', 'cold', 'lightning'].map((e) => session.getState().weights[`#% to ${e} resistance`]), [3, 3, 3], 'linking takes the heaviest');
  assert.throws(() => session.setLink('nope', true), /Unknown group/);

  // A build short of one Resistance gets it weighted up on its own, so that group starts unlinked.
  session.importBuild(encodePobCode(fx.POB_XML));
  state = session.getState();
  const w = state.weights;
  if (w['#% to fire resistance'] !== w['#% to cold resistance'] || w['#% to cold resistance'] !== w['#% to lightning resistance']) {
    assert.equal(elemental().linked, false);
  } else {
    assert.equal(elemental().linked, true);
  }
});

test('session: a trade failure is reported, not thrown', async () => {
  const fetch = async (url) => {
    if (/data\/stats/.test(url)) throw new Error('offline');
    return { status: 500, headers: { get: () => null }, json: async () => ({}) };
  };
  const { session } = makeSession({ fetch });
  session.importBuild(encodePobCode(fx.POB_XML));
  const result = await session.scout('gloves');
  assert.match(result.error, /HTTP 500/);
  const state = session.getState();
  assert.equal(state.trade.statsSource, 'built-in list', 'falls back to the built-in stat list');
  assert.equal(state.trade.busy, false);
  assert.match(state.trade.error, /HTTP 500/);
});

test('session: settings and build survive a restart', () => {
  const first = makeSession();
  first.session.importBuild(encodePobCode(fx.POB_XML));
  first.session.setSettings({ chattiness: 'chatty', league: 'Test League', rates: { divine: '150', chaos: 'abc' } });
  first.session.setWeight('# to spirit', 4);
  assert.throws(() => first.session.setWeight('# to spirit', 'lots'), /must be numbers/);

  const second = makeSession({ saved: first.saved() });
  const state = second.session.getState();
  assert.equal(state.settings.chattiness, 'chatty');
  assert.equal(state.settings.league, 'Test League');
  assert.deepEqual(state.settings.rates, { divine: 150, chaos: null });
  assert.equal(state.weights['# to spirit'], 4);
  assert.equal(state.build.character.level, 62);
  assert.equal(state.slots.find((s) => s.key === 'gloves').item.name, 'Dread Grip');
  assert.equal(state.settings.hotkeys.summon, 'Shift+Tab', 'defaults fill in anything missing');
});

test('session: hush drops to quiet and says so', () => {
  const { session, events } = makeSession();
  session.hush();
  assert.equal(session.getState().settings.chattiness, 'quiet');
  assert.equal(crowSays(events).at(-1), 'hush');
});

// ------------------------------------------------- Path of Building link-up

test('session: a build code on the clipboard is offered, never imported unasked', () => {
  const { session, events } = makeSession();
  const code = encodePobCode(fx.POB_XML);
  assert.equal(session.offerBuild('eJnot-really-a-build-code-at-all'), false, 'looks like a code, is not one: nothing offered');
  assert.equal(session.offerBuild(code), true);
  assert.equal(session.build, null, 'nothing is imported until the player says yes');
  const state = session.getState();
  assert.deepEqual(state.pendingBuild, { at: state.pendingBuild.at, who: 'Deadeye, level 62' });
  assert.equal(JSON.stringify(state).includes(code), false, 'the code itself is not sent to the page');
  const crow = events.filter((e) => e.type === 'crow').at(-1).actions[0];
  assert.equal(crow.category, 'buildOffer');
  assert.match(crow.text, /Deadeye, level 62/);
  assert.deepEqual(crow.buttons, [{ label: 'Import it', action: 'import-build' }]);

  assert.equal(session.offerBuild(code), false, 'the same copy is not offered twice');
  session.dismissPendingBuild();
  assert.throws(() => session.importPendingBuild(), /no build waiting/);
  assert.equal(session.offerBuild(code, { again: true }), true, 'asking Rook to look again offers it again');
  assert.deepEqual(session.importPendingBuild(), { slots: 5, warnings: [], update: false, gearChanged: true });
  assert.equal(session.getState().pendingBuild, null);
  assert.equal(session.getState().build.source.kind, 'code');
  assert.equal(session.offerBuild(code), false, 'a build that is already loaded is not offered again');

  // Silent: no speech, but the offer still shows in the Gear checker.
  const quiet = makeSession({ saved: { settings: { chattiness: 'silent' } } });
  assert.equal(quiet.session.offerBuild(code), true);
  assert.equal(crowSays(quiet.events).length, 0);
  assert.ok(quiet.session.getState().pendingBuild);
});

test('session: following a saved build keeps what the player set', async () => {
  const site = fakeTradeSite();
  const { session, events, saved } = makeSession({ fetch: site.fetch });
  const file = { path: 'C:\\Users\\me\\Documents\\Path of Building (PoE2)\\Builds\\Deadeye.xml', name: 'Deadeye' };
  const first = session.importBuildFile(fx.POB_XML, file);
  assert.deepEqual(first, { slots: 5, warnings: [], update: false, gearChanged: true });
  assert.deepEqual(session.getState().build.source, { kind: 'file', path: file.path, name: 'Deadeye', at: session.getState().build.source.at });
  assert.equal(saved().buildSource.path, file.path, 'which file is followed survives a restart');

  // The player tunes a weight, tells Rook about a helmet, and searches.
  session.setWeight('# to maximum life', 3);
  session.onClipboardText(fx.HELMET_PLAIN);
  session.setEquippedFromLastItem('helmet');
  session.setAuth({ signedIn: true });
  await session.scout('gloves');
  assert.ok(session.getState().trade.results.gloves);
  events.length = 0;

  // Path of Building saves the same build again: nothing the player did is lost.
  const again = session.importBuildFile(fx.POB_XML, file, { announce: true });
  assert.equal(again.update, true);
  assert.equal(again.gearChanged, false);
  assert.equal(session.weights['# to maximum life'], 3, 'a weight set by hand is kept');
  assert.equal(session.getState().slots.find((s) => s.key === 'helmet').source, 'copied in game', 'an item the player said they wear is kept');
  assert.ok(session.getState().trade.results.gloves, 'same gear: the search results stay');
  const note = events.find((e) => e.type === 'item');
  assert.equal(note.ack.title, 'Build updated');
  assert.match(note.ack.text, /gear is the same/);

  // A save with different gloves: the weight is still kept, stale results go.
  const changed = fx.POB_XML.replace('+45 to maximum Life', '+90 to maximum Life');
  const third = session.importBuildFile(changed, file, { announce: true });
  assert.equal(third.gearChanged, true);
  assert.equal(session.weights['# to maximum life'], 3);
  assert.equal(session.getState().trade.results.gloves, undefined);

  // A file that is not a build is refused in words, and the old build stays.
  assert.throws(() => session.importBuildFile('<Settings/>', file), /not a Path of Building build/);
  assert.throws(() => session.importBuildFile('  ', file), /empty/);
  assert.equal(session.getState().build.character.ascendancy, 'Deadeye');

  session.setBuildProblem('The build file is not there any more.');
  assert.equal(session.getState().build.source.problem, 'The build file is not there any more.');
  session.unfollowBuild();
  assert.equal(session.getState().build.source.kind, 'code');

  // A different build altogether starts from scratch.
  const other = fx.POB_XML.replace('className="Ranger" ascendClassName="Deadeye"', 'className="Monk" ascendClassName="Invoker"');
  const fresh = session.importBuildFile(other, { path: 'D:\\Builds\\Monk.xml', name: 'Monk' });
  assert.equal(fresh.update, false);
  assert.notEqual(session.weights['# to maximum life'], 3, 'a new build gets fresh suggestions');
  assert.equal(session.getState().slots.find((s) => s.key === 'helmet').item, null, 'and starts with its own gear only');
});

test('session: one listing as a link, a whisper and item text', async () => {
  const listings = [
    fx.tradeListing('g1', { life: 95, fire: 35, price: 2 }),
    fx.tradeListing('g2', { life: 120, fire: 38, price: 1.5, currency: 'divine', inPerson: true }),
  ];
  const site = fakeTradeSite({ listings });
  const { session } = makeSession({ fetch: site.fetch });
  session.importBuild(encodePobCode(fx.POB_XML));
  session.setSettings({ rates: { divine: 120 } });
  session.setAuth({ signedIn: true });
  await session.scout('gloves');
  const points = session.getState().trade.results.gloves.points;
  assert.deepEqual(points.map((p) => [p.id, p.instantBuyout, p.whisper]).sort(), [['g1', true, false], ['g2', false, true]]);

  // The link is a search of its own that pins the listing down: seller, type, price, a few of its stats.
  const requests = site.calls.length;
  const url = await session.listingUrl('gloves', 'g1');
  assert.equal(site.calls.length, requests, 'making the link asks the trade site for nothing');
  assert.match(url, /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Standard\/[A-Za-z0-9_-]+=*$/);
  const query = unpackQuery(url.split('/').pop());
  assert.deepEqual(query.filters.trade_filters.filters.account, { input: 'sellerg1#1234' });
  assert.deepEqual(query.filters.trade_filters.filters.price, { min: 2, max: 2, option: 'exalted' });
  assert.equal(query.filters.type_filters.filters.category.option, 'armour.gloves');
  assert.deepEqual(query.status, { option: 'any' }, 'still found if the seller has gone offline');
  assert.equal(query.stats.length, 1);
  assert.equal(query.stats[0].type, 'and', 'no weighted group: the site shows it to anyone');
  const pins = Object.fromEntries(query.stats[0].filters.map((f) => [f.id, f.value.min]));
  assert.equal(pins['pseudo.pseudo_total_life'], 95);
  assert.equal(pins['pseudo.pseudo_total_fire_resistance'], 35);
  assert.ok(query.stats[0].filters.length <= 4);
  assert.deepEqual(unpackQuery((await session.listingUrl('gloves', 'g2')).split('/').pop()).filters.trade_filters.filters.price, { min: 1.5, max: 1.5, option: 'divine' });

  // In Person listings carry the site's own whisper; Instant Buyout ones have none.
  assert.match(session.listingWhisper('gloves', 'g2'), /^@sellerg2 Hi, I would like to buy your/);
  assert.throws(() => session.listingWhisper('gloves', 'g1'), /Instant Buyout/);
  assert.throws(() => session.listingWhisper('gloves', 'nope'), /no longer in the results/);
  await assert.rejects(session.listingUrl('gloves', 'nope'), /no longer in the results/);

  // The same listing as text Path of Building reads with Ctrl+V.
  assert.equal(session.listingItemText('gloves', 'g1'), [
    'Rarity: RARE',
    'Test Grasp',
    'Furtive Wraps',
    'Evasion: 100',
    'Item Level: 60',
    'LevelReq: 40',
    'Implicits: 0',
    '+95 to maximum Life',
    '+35% to Fire Resistance',
  ].join('\n'));
});

// ---------------------------------------- lessons from the project research

test('session: Resistance past the maximum counts for nothing, on worn gear and on listings', async () => {
  // The fixture build: Fire 75% (+4 over), Cold 52%, Lightning 75% (+31 over), Chaos 11%.
  const site = fakeTradeSite();
  const { session } = makeSession({ fetch: site.fetch });
  session.importBuild(encodePobCode(fx.POB_XML));
  shownAsSaved(session);
  session.setSettings({ needsFirst: false }); // the maximum on its own: what is short counting extra is tested apart
  let state = session.getState();
  assert.equal(state.settings.capResists, true, 'on unless switched off');
  assert.deepEqual(state.build.health.resists.map((r) => [r.label, r.value, r.over, r.short]), [
    ['Fire Resistance', 75, 4, 0],
    ['Cold Resistance', 52, 0, 23],
    ['Lightning Resistance', 75, 31, 0],
    ['Chaos Resistance', 11, 0, 64],
  ]);
  assert.equal(state.weights['#% to lightning resistance'], 2, 'not weighted down as well: the scoring already ignores what is over');
  assert.equal(state.weights['#% to cold resistance'], 3.5, 'still weighted up for being short');

  // Worn gloves: +45 Life, +30% Fire (26 of it needed to stay at the maximum), +15% Lightning (none of it needed).
  const gloves = state.slots.find((s) => s.key === 'gloves');
  const part = (label) => gloves.parts.find((p) => p.label === label);
  assert.deepEqual([part('Fire Resistance').value, part('Fire Resistance').of], [26, 30]);
  assert.deepEqual([part('Lightning Resistance').value, part('Lightning Resistance').of, part('Lightning Resistance').points], [0, 15, 0]);
  assert.equal(part('maximum Life').of, null);
  assert.equal(gloves.score, round1(45 + 26 * 2 + 96 * 0.04));

  // A copied pair with more Fire than is needed gets credit only up to the maximum, and is told so.
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  const cmp = session.getState().lastComparison;
  assert.ok(cmp.notes.some((n) => /Only 26% of its 31% Fire Resistance counts/.test(n)), cmp.notes.join(' / '));
  assert.ok(cmp.notes.some((n) => /Only 23% of its 27% Cold Resistance counts/.test(n)));

  // The trade site cannot know about the maximum, so a Resistance with no room left is not searched by.
  session.setAuth({ signedIn: true });
  await session.scout('gloves');
  const ids = site.searches()[0].query.stats[0].filters.map((f) => f.id);
  assert.ok(ids.includes('pseudo.pseudo_total_fire_resistance'));
  assert.equal(ids.includes('explicit.stat_1671376347'), false, 'Lightning Resistance is over the maximum without the gloves');
  const point = session.getState().trade.results.gloves.points.find((p) => p.id === 'g1');
  assert.ok(point.notes.some((n) => /Only 26% of its 35% Fire Resistance counts/.test(n)));

  // Switched off, every point counts again and the suggestions go back to weighting an overcapped Resistance down.
  session.setSettings({ capResists: false });
  state = session.getState();
  assert.equal(state.slots.find((s) => s.key === 'gloves').score, round1(45 + 30 * 2 + 15 * 0.8 + 96 * 0.04));
  assert.equal(state.weights['#% to lightning resistance'], 0.8);
  assert.deepEqual(state.trade.results.gloves.points.find((p) => p.id === 'g1').notes, []);
});

function round1(n) {
  return Math.round(n * 10) / 10;
}

test('session: where to start, before and after searching', async () => {
  const site = fakeTradeSite();
  const { session } = makeSession({ fetch: site.fetch });
  assert.equal(session.getState().start, null, 'nothing to go on yet');
  session.importBuild(encodePobCode(fx.POB_XML));
  shownAsSaved(session);
  session.setSettings({ needsFirst: false }); // plain scores here; what is short counting extra is tested apart
  // Of the armour and jewellery, the belt (60 Life and nothing else) is worth least.
  // The bow is left out: weapons score on another scale.
  // An empty slot the character could fill comes first: the Off Hand beside a bow takes a quiver.
  let start = session.getState().start;
  assert.deepEqual([start.kind, start.slot, start.label], ['empty', 'weapon2', 'Off Hand']);
  // With every empty slot set aside, it is the piece worth least.
  for (const gap of session._emptySlots()) session.setSlotUse(gap.key, false);
  start = session.getState().start;
  assert.deepEqual([start.kind, start.slot, start.label, start.score], ['lowest', 'belt', 'Belt', 60]);
  session.setAuth({ signedIn: true });
  await session.scout('gloves');
  start = session.getState().start;
  assert.deepEqual([start.kind, start.slot, start.priceText], ['found', 'gloves', '2 Exalted Orbs']);
});

test('session: weights can be undone, copied, pasted, and are kept for each build', () => {
  const { session, saved } = makeSession();
  assert.throws(() => session.undoWeights(), /Nothing to undo/);
  const file = { path: 'C:\\Builds\\Deadeye.xml', name: 'Deadeye' };
  session.importBuildFile(fx.POB_XML, file);
  assert.equal(session.getState().canUndoWeights, false);
  session.setWeight('# to maximum life', 3);
  session.setWeight('# to spirit', 9);
  session.setLink('attributes', false);
  assert.equal(session.getState().canUndoWeights, true);
  session.undoWeights(); // the unlinking
  session.undoWeights(); // Spirit
  assert.equal(session.weights['# to spirit'], 1.5);
  assert.equal(session.weights['# to maximum life'], 3);
  session.resetWeights('spell');
  assert.equal(session.getState().style, 'spell');
  session.undoWeights();
  assert.equal(session.getState().style, 'attack', 'a reset can be taken back too');
  assert.equal(session.weights['# to maximum life'], 3);
  assert.equal(session.getState().weightsCustom, true);

  // As text, and back again.
  const text = session.exportWeights();
  const parsed = JSON.parse(text);
  assert.equal(parsed.rook, 'weights');
  assert.equal(parsed.weights['# to maximum life'], 3);
  assert.equal('@openPrefix' in parsed.weights, false, 'stats counted as nothing are left out');
  assert.throws(() => session.importWeights('hello'), /does not hold weights copied from Rook/);
  assert.throws(() => session.importWeights('{"rook":"weights","weights":{}}'), /could not be read/);
  session.setWeight('# to maximum life', 1);
  assert.deepEqual(session.importWeights(text), { stats: Object.keys(parsed.weights).length });
  assert.equal(session.weights['# to maximum life'], 3);
  assert.equal(session.weights['@openPrefix'], 0);
  session.importWeights(JSON.stringify({ rook: 'weights', weights: { '# to maximum life': 99999, 'made up stat': 'x', '# to spirit': 2 } }));
  assert.equal(session.weights['# to maximum life'], 1000, 'kept within bounds');
  assert.equal('made up stat' in session.weights, false);
  session.undoWeights();
  assert.equal(session.weights['# to maximum life'], 3);

  // Another build: fresh suggestions for it. Back to the first: its weights are waiting.
  const monk = fx.POB_XML.replace('className="Ranger" ascendClassName="Deadeye"', 'className="Monk" ascendClassName="Invoker"');
  const other = session.importBuildFile(monk, { path: 'C:\\Builds\\Monk.xml', name: 'Monk' });
  assert.equal(other.weightsRestored, undefined);
  assert.equal(session.weights['# to maximum life'], 1);
  assert.equal(session.getState().canUndoWeights, false, 'undo does not reach back into another build');
  assert.ok(saved().weightSets['file:C:\\Builds\\Deadeye.xml'], 'filed under the build they were set for');
  const back = session.importBuildFile(fx.POB_XML, file);
  assert.equal(back.weightsRestored, true);
  assert.equal(session.weights['# to maximum life'], 3);
  assert.equal(session.getState().weightsCustom, true);
  assert.match(session.getState().weightNotes[0], /weights you set for this build before/);
  // Forgetting the build files them as well.
  session.setWeight('# to maximum life', 4);
  session.forgetBuild();
  assert.equal(saved().weightSets['file:C:\\Builds\\Deadeye.xml'].weights['# to maximum life'], 4);
});

test('session: best buys for a budget, the rate snapshot, and prices on copied items', async () => {
  const listings = [
    fx.tradeListing('g1', { life: 95, fire: 35, price: 2 }),
    fx.tradeListing('g2', { life: 120, fire: 38, price: 1, currency: 'divine' }),
    fx.tradeListing('g3', { life: 60, fire: 30, price: 30 }),
  ];
  const site = fakeTradeSite({ listings });
  const { session } = makeSession({ fetch: site.fetch });
  session.importBuild(encodePobCode(fx.POB_XML));
  session.setAuth({ signedIn: true });
  assert.equal(session.getState().trade.plan, null, 'nothing searched, nothing to plan');
  await session.scout('gloves');

  // 250 Exalted Orbs to spend, and no rate for Divine Orbs yet: the Divine-priced pair cannot be weighed.
  let trade = session.getState().trade;
  assert.deepEqual(trade.planBudget, { amount: 250, currency: 'exalted' });
  assert.deepEqual(trade.plan.picks.map((p) => [p.slot, p.id, p.priceText]), [['gloves', 'g1', '2 Exalted Orbs']]);
  assert.equal(trade.plan.spent, 2);
  assert.equal(trade.plan.left, 248);
  assert.equal(trade.plan.picks[0].name, 'Test Grasp, Furtive Wraps');

  // The snapshot that ships with Rook is offered, never applied unasked, and says how far to trust it.
  const snap = trade.snapshot;
  assert.deepEqual(snap.rates, { divine: 669, chaos: 67 });
  assert.equal(snap.asOf, '2026-11-11');
  assert.equal(snap.league, 'Forbidden Rites');
  assert.equal(snap.otherLeague, true, 'the session is on Standard');
  assert.deepEqual(session.settings.rates, { divine: null, chaos: null });
  session.useRateSnapshot();
  assert.deepEqual(session.settings.rates, { divine: 669, chaos: 67 });
  session.setSettings({ league: 'Forbidden Rites' });
  assert.equal(session.getState().trade.snapshot.otherLeague, false);
  // With a rate, the Divine-priced pair is over this budget; a bigger budget buys it.
  assert.deepEqual(session.getState().trade.plan.picks.map((p) => p.id), ['g1']);
  session.setSettings({ planBudget: { amount: 2, currency: 'divine' } });
  trade = session.getState().trade;
  assert.equal(trade.plan.inBase, 1338);
  assert.deepEqual(trade.plan.picks.map((p) => p.id), ['g2']);
  assert.equal(trade.plan.spent, 669);
  assert.deepEqual(trade.tiers.map((t) => t.label), ['5 Exalted Orbs', '50 Exalted Orbs', '250 Exalted Orbs', '1 Divine Orb', '5 Divine Orbs']);
  // A budget in a currency with no rate says what is missing instead of guessing.
  session.setSettings({ rates: { divine: null } });
  assert.equal(session.getState().trade.plan.needsRate, 'divine');
  session.setSettings({ planBudget: { amount: 0 } });
  assert.equal(session.getState().trade.plan, null);

  // An item copied from a Merchant's Tab carries its price in a note.
  const { events } = (() => { const e = []; session.emit = (x) => e.push(x); return { events: e }; })();
  session.onClipboardText(`${fx.GLOVES_UPGRADE_PLAIN}--------\nNote: ~b/o 12 exalted\n`);
  assert.deepEqual(session.getState().lastPrice, { amount: 12, currency: 'exalted', text: '12 Exalted Orbs', cost: 12 });
  assert.match(events.find((x) => x.type === 'item').ack.text, /better than your Gloves, for 12 Exalted Orbs\.$/);
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(session.getState().lastPrice, null);
});

test('session: the stat list can be fetched afresh, listings teach new stats, and a sample build is on hand', async () => {
  const listings = [fx.tradeListing('g1', { life: 95, fire: 35, price: 2 })];
  listings[0].item.explicitMods.push('+14 to [Spirit|Spirit]', '12% increased Light Radius');
  const site = fakeTradeSite({ listings });
  const { session } = makeSession({ fetch: site.fetch });

  const sample = session.importSample();
  assert.equal(sample.slots, 9);
  let state = session.getState();
  assert.equal(state.build.source.kind, 'sample');
  assert.equal(state.build.character.ascendancy, 'Deadeye');
  assert.equal(state.build.health.resists.find((r) => r.label === 'Fire Resistance').short, 34);
  assert.ok(state.slots.find((s) => s.key === 'gloves').item.lookups.some((l) => l.kind === 'base' && l.name === 'Furtive Wraps'));
  assert.ok(state.slots.find((s) => s.key === 'gloves').item.lookups.some((l) => l.kind === 'class' && l.name === 'Gloves'));

  session.setAuth({ signedIn: true });
  await session.scout('gloves');
  state = session.getState();
  assert.equal(state.weights['#% increased light radius'], 0, 'a stat seen on a listing is listed at nothing, ready to be given weight');
  assert.ok(state.weightRows.some((r) => r.key === '#% increased light radius'));
  assert.equal(state.trade.statsSource, 'trade site');
  assert.ok(state.trade.statsAt > 0);
  assert.equal(state.trade.leagueKnown, true, 'until the league list says otherwise');

  const before = site.calls.filter((c) => /data\/stats/.test(c.url)).length;
  assert.deepEqual(await session.refreshStats(), { source: 'trade site', stats: session.statsIndex.size });
  assert.equal(site.calls.filter((c) => /data\/stats/.test(c.url)).length, before + 1, 'asked again, not served from the copy kept for a week');
  await session.loadLeagues();
  session.setSettings({ league: 'A League That Ended' });
  assert.equal(session.getState().trade.leagueKnown, false);
});

const layout = require('../src/renderer/js/layout.js');

test('layout: a window the player dragged or resized keeps its place, on the screen and big enough to use', () => {
  const screen = { w: 1920, h: 1080 };
  assert.deepEqual(layout.boxRect(screen, { x: 0.5, y: 0.25, w: 0.25, h: 0.5 }), { x: 960, y: 270, w: 480, h: 540 });
  // Dragged off the edge, or kept from a bigger screen: held on this one.
  const held = layout.boxRect(screen, { x: 0.95, y: 0.9, w: 0.25, h: 0.5 });
  assert.ok(held.x + held.w <= 1920 - layout.MARGIN && held.y + held.h <= 1080 - layout.MARGIN);
  assert.deepEqual([layout.boxRect(screen, { x: 0.1, y: 0.1, w: 0.01, h: 0.01 }).w, layout.boxRect(screen, { x: 0.1, y: 0.1, w: 0.01, h: 0.01 }).h], [layout.MIN_BOX.w, layout.MIN_BOX.h]);
  // What is kept gives the same pixels back.
  const rect = { x: 400, y: 120, w: 700, h: 600 };
  assert.deepEqual(layout.boxRect(screen, layout.boxOf(screen, rect)), rect);
  // A corner follows the pointer; the opposite corner stays where it was.
  const se = layout.resizeRect(rect, 'se', { dx: 100, dy: -50 }, screen);
  assert.deepEqual(se, { x: 400, y: 120, w: 800, h: 550 });
  const nw = layout.resizeRect(rect, 'nw', { dx: 100, dy: 50 }, screen);
  assert.deepEqual([nw.x, nw.y, nw.x + nw.w, nw.y + nw.h], [500, 170, 1100, 720]);
  // Never smaller than can be used, never off the screen.
  const tiny = layout.resizeRect(rect, 'nw', { dx: 5000, dy: 5000 }, screen);
  assert.deepEqual([tiny.w, tiny.h, tiny.x + tiny.w, tiny.y + tiny.h], [layout.MIN_BOX.w, layout.MIN_BOX.h, 1100, 720]);
  const huge = layout.resizeRect(rect, 'se', { dx: 5000, dy: 5000 }, screen);
  assert.deepEqual([huge.x + huge.w, huge.y + huge.h], [1920 - layout.MARGIN, 1080 - layout.MARGIN]);
});

test('theme: one hue on the colour wheel gives the whole colour scheme, and no hue gives Rook his own', () => {
  const theme = require('../src/renderer/js/theme.js');
  assert.deepEqual(theme.vars(null), {});
  const own = theme.vars(theme.OWN_HUE);
  // Rook's own hue gives back his bronze, near enough (the edge is 196, 158, 98).
  own['--edge-rgb'].split(', ').map(Number).forEach((v, i) => assert.ok(Math.abs(v - [196, 158, 98][i]) <= 4, own['--edge-rgb']));
  const blue = theme.vars(215);
  const [r, g, b] = blue['--edge-rgb'].split(', ').map(Number);
  assert.ok(b > r && b > g, 'a blue hue gives a blue edge');
  for (const name of theme.NAMES) assert.ok(blue[name], name);
  // The ground stays dark enough to read on, whatever the hue.
  for (let h = 0; h < 360; h += 15) assert.ok(theme.vars(h)['--ink-rgb'].split(', ').every((v) => Number(v) < 26));
  assert.deepEqual(theme.vars(400), theme.vars(40));
  // The wheel: red at the top, turning clockwise.
  assert.deepEqual([theme.hueAt(50, 0, 50, 50), theme.hueAt(100, 50, 50, 50), theme.hueAt(50, 100, 50, 50), theme.hueAt(0, 50, 50, 50)], [0, 90, 180, 270]);
});

test('layout: the middle of the screen is the game\'s', () => {
  const screen = { w: 1920, h: 1080 };
  const s = layout.strips(screen, 'regular');
  assert.equal(s.width, 499);
  assert.deepEqual(s.play, { x0: 499, x1: 1421 });
  assert.equal(layout.inPlay(960, screen, 'regular'), true);
  assert.equal(layout.inPlay(200, screen, 'regular'), false);
  assert.ok(layout.strips(screen, 'slim').width < s.width && s.width < layout.strips(screen, 'roomy').width);

  // The window fits inside its strip, on the chosen edge, clear of the bottom of the screen.
  for (const [w, h] of [[1920, 1080], [2560, 1440], [3440, 1440], [1600, 900]]) {
    for (const room of ['slim', 'regular', 'roomy']) {
      const strip = layout.strips({ w, h }, room);
      const left = layout.dockRect({ w, h }, { side: 'left', room, wanted: 664 });
      const right = layout.dockRect({ w, h }, { side: 'right', room, wanted: 664 });
      assert.ok(left.x + left.w <= strip.left.x1, `${w} ${room}: left window stays in its strip`);
      assert.ok(right.x >= strip.right.x0, `${w} ${room}: right window stays in its strip`);
      assert.ok(left.y + left.maxH <= h * 0.8);
    }
  }
  // It opens on the edge away from Rook unless told otherwise.
  // Beside the Inventory: the game opens its Inventory on the right and the stash on the left, each about
  // 61% of the screen's height wide (663 of 1080, measured on screenshots). The window sits in what is left
  // between them, its right edge at the Inventory's left, so neither is covered.
  for (const [w, h] of [[1920, 1080], [2560, 1440], [3440, 1440], [3840, 2160]]) {
    const inv = Math.round(h * layout.INVENTORY);
    const r = layout.dockRect({ w, h }, { side: layout.dockSide('inventory', { x: 0.04 }), room: 'regular', wanted: 664 });
    assert.ok(r.x >= inv && r.x + r.w <= w - inv, `${w}x${h}: ${r.x}..${r.x + r.w} sits between ${inv} and ${w - inv}`);
    assert.equal(r.beside, true);
    assert.ok(r.w >= 300);
  }
  // A screen with no room between the two (4:3) falls back to an edge.
  assert.equal(layout.dockRect({ w: 1280, h: 1024 }, { side: 'inventory', room: 'regular', wanted: 664 }).beside, undefined);
  assert.equal(layout.dockSide('auto', { x: 0.9 }), 'left');
  assert.equal(layout.dockSide('auto', { x: 0.1 }), 'right');
  assert.equal(layout.dockSide('right', { x: 0.9 }), 'right');

  // Rook dropped over the middle goes to the nearest strip; in a strip he stays put.
  const size = { w: 90, h: 78 };
  assert.deepEqual(layout.snapPerch({ x: 900, y: 500 }, size, screen, 'regular'), { x: 409, y: 500 });
  assert.deepEqual(layout.snapPerch({ x: 1000, y: 500 }, size, screen, 'regular'), { x: 1421, y: 500 });
  assert.deepEqual(layout.snapPerch({ x: 1700, y: 800 }, size, screen, 'regular'), { x: 1700, y: 800 });
  // What he shows beside himself stays in his strip too.
  const spot = layout.beside({ x: 1421, y: 500, ...size }, { w: 280, h: 60 }, screen, 'regular');
  assert.ok(spot.x >= 1421 && spot.x + 280 <= 1920);
  assert.equal(layout.beside({ x: 8, y: 10, ...size }, { w: 280, h: 60 }, screen, 'regular').below, true);

  // A screen too narrow for strips (the preview on a phone) reserves nothing.
  const phone = { w: 390, h: 844 };
  assert.equal(layout.strips(phone, 'regular').play, null);
  assert.equal(layout.dockRect(phone, { side: 'left', wanted: 664 }).w, 374);
});

test('layout: on a wide screen Rook can keep to a 16:9 or 21:9 area in the middle', () => {
  const ultra = { w: 3440, h: 1440 };
  const whole = layout.strips(ultra, 'regular');
  assert.equal(whole.left.x0, 0, 'by default the strips are at the screen edges');
  const mid = layout.strips(ultra, { room: 'regular', frame: '16:9' });
  // A 16:9 area 1440 tall is 2560 wide, from 440 to 3000.
  assert.equal(mid.left.x0, 440);
  assert.equal(mid.right.x1, 3000);
  assert.equal(mid.width, Math.round(2560 * 0.26));
  assert.deepEqual(mid.play, { x0: 440 + mid.width, x1: 3000 - mid.width });
  const left = layout.dockRect(ultra, { side: 'left', room: { room: 'regular', frame: '16:9' }, wanted: 372 });
  const right = layout.dockRect(ultra, { side: 'right', room: { room: 'regular', frame: '16:9' }, wanted: 372 });
  assert.equal(left.x, 440 + layout.MARGIN);
  assert.equal(right.x + right.w, 3000 - layout.MARGIN);
  const size = { w: 90, h: 78 };
  assert.ok(layout.snapPerch({ x: 3300, y: 500 }, size, ultra, { room: 'regular', frame: '16:9' }).x + 90 <= 3000, 'Rook dropped past the area comes back inside it');
  assert.ok(layout.snapPerch({ x: 10, y: 500 }, size, ultra, { room: 'regular', frame: '16:9' }).x >= 440);
  const spot = layout.beside({ x: 2800, y: 500, ...size }, { w: 280, h: 60 }, ultra, { room: 'regular', frame: '16:9' });
  assert.ok(spot.x + 280 <= 3000);
  // 21:9 sits between; a screen no wider than the area is unchanged.
  const wide = layout.strips(ultra, { room: 'regular', frame: '21:9' });
  assert.ok(wide.left.x0 > 0 && wide.left.x0 < 440);
  assert.deepEqual(layout.strips({ w: 1920, h: 1080 }, { room: 'regular', frame: '16:9' }), layout.strips({ w: 1920, h: 1080 }, 'regular'));
});

test('session: the donation link shows only when it is a real https address', () => {
  assert.equal(makeSession().session.getState().support.donateUrl, null);
  const data = { donateUrl: 'https://ko-fi.com/someone', donateLabel: 'Buy Rook a worm' };
  const withLink = makeSession({ support: data }).session.getState().support;
  assert.deepEqual(withLink, { donateUrl: 'https://ko-fi.com/someone', donateLabel: 'Buy Rook a worm', hasContact: false });
  assert.equal(makeSession({ support: { contact: 'rook (contact: someone on Discord)' } }).session.getState().support.hasContact, true);
  assert.equal(makeSession({ support: { contact: 'x' } }).session.getState().support.hasContact, false, 'too short to be a way to reach anyone');
  assert.equal(makeSession({ support: { donateUrl: 'javascript:alert(1)' } }).session.getState().support.donateUrl, null);
  assert.equal(makeSession({ support: { donateUrl: 'http://plain.example' } }).session.getState().support.donateUrl, null);
});

test('session: a state file from when Rook had music loads, and the music in it is dropped', () => {
  // 0.26.0 and earlier: "Music while you play" could be ticked in Getting started, and older files may hold more.
  const old = { settings: { greeted: true, league: 'Test League', setupMarks: ['preset', 'music', 'trade'], music: { connected: true }, spotify: { clientId: 'x' } }, music: { hasApp: true, playing: { title: 'Song' } }, spotify: { token: 'T' } };
  const { session, saved } = makeSession({ saved: old });
  session.start();
  const state = session.getState();
  assert.deepEqual(state.settings.setupMarks, ['preset', 'trade']);
  assert.equal(state.settings.league, 'Test League', 'the rest of the file is kept');
  assert.equal('music' in state, false);
  assert.equal('music' in state.settings || 'spotify' in state.settings, false);
  assert.equal(typeof session.setExtra, 'undefined');
  // ...and the next save no longer carries it.
  session.setSettings({ league: 'Another League' });
  assert.doesNotMatch(JSON.stringify(saved()), /music|spotify/i);
});

// ------------------------------------------------------- travel to hideout

const { TradeClient } = require('../src/core/trade-client');
const { RateLimiter } = require('../src/core/rate-limiter');

test('travel: asks for the listing again, then sends the site\'s own request once, and puts refusals into words', async () => {
  const calls = [];
  let listing = { hideout_token: 'TOKEN-1', fee: 1 };
  let answer = { status: 200, body: { success: true } };
  const res = (status, body) => ({ status, headers: { get: () => null }, json: async () => body });
  const client = new TradeClient({
    fetch: async (url, init) => {
      calls.push({ url, method: init.method, body: init.body || null, xhr: init.headers['X-Requested-With'] || null });
      if (init.method === 'GET') return res(200, { result: listing ? [{ id: 'abc', item: {}, listing }] : [] });
      return res(answer.status, answer.body);
    },
    limiter: new RateLimiter({ sleep: async () => {} }),
  });
  assert.equal(await client.travel({ id: 'abc', queryId: 'Q1' }), true);
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
    'GET https://www.pathofexile.com/api/trade2/fetch/abc?query=Q1',
    'POST https://www.pathofexile.com/api/trade2/whisper',
  ]);
  assert.equal(calls[1].body, JSON.stringify({ token: 'TOKEN-1' }));
  assert.equal(calls[1].xhr, 'XMLHttpRequest');

  answer = { status: 400, body: { error: { message: 'Player is offline' } } };
  await assert.rejects(client.travel({ id: 'abc' }), /would not take you there: Player is offline/);
  answer = { status: 403, body: {} };
  await assert.rejects(client.travel({ id: 'abc' }), /signed in/);

  // No token (not signed in, or an In Person seller) and a listing that is gone: nothing is sent.
  calls.length = 0;
  listing = { fee: 1 };
  await assert.rejects(client.travel({ id: 'abc' }), /only does for a signed-in account/);
  listing = { whisper: '@Seller hi' };
  await assert.rejects(client.travel({ id: 'abc' }), /copy the whisper/);
  listing = null;
  await assert.rejects(client.travel({ id: 'abc' }), /probably been sold/);
  assert.ok(calls.every((c) => c.method === 'GET'));
});

test('session: travel needs a sign-in and a listing still in the results', async () => {
  const { session } = makeSession({ fetch: async () => { throw new Error('should not be called'); } });
  session.start();
  await assert.rejects(session.travel('gloves', 'nope'), /no longer in the results/);
});

// ------------------------------------------------------------------ guide

{
  const fs = require('node:fs');
  const path = require('node:path');
  const { guideLink, makeGuide, guideProgress, newlyWearable, buildUniqueBody } = require('../src/core');
  const loadData = () => ({ recipes: recipesFile, leveling, lines, presets, seed, rates: ratesSnapshot, sampleBuild, looks, overlayPresets, checklist: checklistData, vendorSearch: vendorData, orbPrices: orbPricesFile });
  const GUIDE_XML = fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-guide.xml'), 'utf8');
  const SAMPLE_XML = fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-build.xml'), 'utf8');
  const { importBuild: readBuild, encodePobCode: toCode } = require('../src/core');

  const guideSession = (extra = {}) => {
    let saved = {};
    const events = [];
    const s = new Session({
      data: { ...loadData(), ...(extra.support ? { support: extra.support } : {}) },
      store: { load: () => saved, save: (v) => { saved = JSON.parse(JSON.stringify(v)); } },
      emit: (e) => events.push(e),
      now: () => 1794510000000,
      random: () => 0,
      ...extra,
    });
    s.start();
    return { s, events, saved: () => saved };
  };

  test('guide links: pobb.in links become its documented address; poe.ninja links are known but never fetched', () => {
    // pobb.in publishes two addresses for other tools: /<id>/raw and /u/<user>/<id>/raw.
    assert.equal(guideLink(' https://pobb.in/AbC_1-2 ').url, 'https://pobb.in/AbC_1-2/raw');
    assert.equal(guideLink('https://pobb.in/u/some_one/AbC12').url, 'https://pobb.in/u/some_one/AbC12/raw');
    assert.equal(guideLink('https://pobb.in/AbC12/raw').url, 'https://pobb.in/AbC12/raw');
    // poe.ninja keeps its build pages for its own use: the link is recognised so Rook can say so, with nothing to fetch.
    const ninja = guideLink('https://poe.ninja/poe2/pob/1a2b');
    assert.deepEqual([ninja.site, ninja.url, ninja.closed], ['poe.ninja', null, true]);
    assert.equal(guideLink('https://evil.example/poe.ninja/pob/x'), null);
    assert.equal(guideLink('https://poe.ninja/poe2/builds/x/character/y'), null);
    assert.equal(guideLink('https://poe.ninja/poe2/pob/../../x'), null);
    assert.equal(guideLink('eNrtfakeCode'), null);
  });

  test('guide: pieces are staged by the level they can first be worn, and uniques are key pieces', () => {
    const guide = makeGuide(readBuild(GUIDE_XML), leveling.stages);
    assert.equal(guide.pieces.length, 9);
    assert.deepEqual(guide.pieces.filter((p) => p.key).map((p) => p.slot).sort(), ['belt', 'gloves', 'weapon1']);
    const mine = readBuild(SAMPLE_XML);
    const progress = guideProgress(guide, (slot) => mine.equipped[slot] || null, 39, () => 10);
    const act3 = progress.stages.find((s) => s.id === 'act3');
    assert.ok(act3.pieces.some((p) => p.name === 'The Long Patience' && p.status === 'later'));
    assert.equal(progress.next.key, true, 'a key piece that can be worn comes first');
    assert.equal(progress.next.status, 'ready');
    assert.deepEqual(newlyWearable(guide, 43, 44).map((p) => p.name), ['The Long Patience']);
    assert.deepEqual(newlyWearable(guide, 44, 45).map((p) => p.name), ['Vow Locket']);
  });

  test('guide: a search for a unique asks for it by name', () => {
    const body = buildUniqueBody({ name: 'The Long Patience', baseType: 'Utility Belt', price: { max: 50, currency: 'exalted' } });
    assert.equal(body.query.name, 'The Long Patience');
    assert.equal(body.query.type, 'Utility Belt');
    assert.deepEqual(body.sort, { price: 'asc' });
    assert.ok(!JSON.stringify(body).includes('nonunique'));
  });

  test('session: a guide is fetched from a link, kept across restarts, and forgotten on request', async () => {
    const asked = [];
    const { s, saved } = guideSession({ fetchText: async (url) => { asked.push(url); return toCode(GUIDE_XML); }, support: { contact: 'rook-test (contact: someone@example.invalid)' } });
    s.importBuild(SAMPLE_XML);
    // poe.ninja asks tools not to use its build pages: nothing is fetched, and the player is told the other way.
    await assert.rejects(() => s.importGuide('https://poe.ninja/poe2/pob/abc123'), /does not fetch builds from poe\.ninja.*copy the build.s Path of Building code/i);
    assert.deepEqual(asked, []);
    const result = await s.importGuide('https://pobb.in/abc123');
    assert.deepEqual(asked, ['https://pobb.in/abc123/raw']);
    assert.equal(result.pieces, 9);
    assert.equal(result.keys, 3);
    const view = s.getState().guide;
    assert.equal(view.total, 9);
    assert.equal(view.source.label, 'pobb.in');
    assert.ok(saved().guide && saved().guide.build.equipped.belt);

    let again = {};
    const s2 = new Session({ data: loadData(), store: { load: () => saved(), save: (v) => { again = v; } }, emit: () => {}, now: () => 1, random: () => 0 });
    s2.start();
    assert.equal(s2.getState().guide.total, 9, 'the guide comes back after a restart');

    s.forgetGuide();
    assert.equal(s.getState().guide, null);
    await assert.rejects(() => s.importGuide('https://example.com/build'), /reads build links from pobb\.in/);
    await assert.rejects(() => s.importGuide('https://poe.ninja/poe2/builds/abc'), /does not fetch builds from poe\.ninja/);
  });

  test('session: a slot is kept for the guide’s unique only once the character can wear it', async () => {
    const { s } = guideSession();
    s.importBuild(SAMPLE_XML); // level 39
    await s.importGuide(toCode(GUIDE_XML));
    const slots = Object.fromEntries(s.getState().slots.map((x) => [x.key, x]));
    assert.equal(slots.gloves.kept.name, 'Threadbare Promise');
    assert.equal(slots.gloves.kept.held, false);
    assert.equal(slots.belt.kept, null, 'level 44 belt: the slot stays open to ordinary upgrades at level 39');
    assert.equal(slots.helmet.kept, null);
    s.setKeep('gloves', false);
    assert.equal(s.getState().slots.find((x) => x.key === 'gloves').kept, null);
    s.setKeep('helmet', true);
    assert.equal(s.getState().slots.find((x) => x.key === 'helmet').kept.source, 'kept');
  });

  test('session: the guide’s Resistances are compared under the penalty you have met, not the one its file was saved with', async () => {
    const { s } = guideSession();
    s.importBuild(SAMPLE_XML); // level 39, Act 3 by level: 20% lost; the sample file was saved with that setting
    // A guide saved on Path of Building's default (60% off), with Resistances short of the maximum.
    const guideXml = GUIDE_XML
      .replace('stat="FireResist" value="75"', 'stat="FireResist" value="20"')
      .replace('stat="ColdResist" value="75"', 'stat="ColdResist" value="50"');
    await s.importGuide(toCode(guideXml));
    const totals = Object.fromEntries(s.getState().guide.totals.map((t) => [t.label, t]));
    assert.equal(totals['Fire Resistance'].mine, 41);
    assert.equal(totals['Fire Resistance'].guide, 60, '20% with 60% off is 60% with 20% off');
    assert.equal(totals['Cold Resistance'].guide, 75, 'and never past the maximum');
    assert.equal(totals['Chaos Resistance'].guide, 36, 'Chaos has no penalty');
    assert.equal(totals['Life'].guide, readBuild(GUIDE_XML).stats.Life, 'nothing else moves');
  });

  test('session: an item with higher numbers is not called an upgrade over a kept unique', async () => {
    const { s } = guideSession();
    s.importBuild(GUIDE_XML); // wearing the guide's own gear, uniques included
    const RARE_GLOVES = ['Item Class: Gloves', 'Rarity: Rare', 'Storm Grasp', 'Furtive Wraps', '--------', 'Evasion Rating: 400', '--------', 'Item Level: 80', '--------',
      '+190 to maximum Life', '+45% to Fire Resistance', '+45% to Cold Resistance', '+45% to Lightning Resistance', ''].join('\n');
    s.onClipboardText(RARE_GLOVES);
    const cmp = s.getState().lastComparison;
    assert.notEqual(cmp.verdict, 'upgrade');
    assert.match(cmp.warnings[0], /You keep Threadbare Promise/);
    assert.match(cmp.warnings[0], /Your Marks spread/);

    s.setKeep('gloves', false);
    s.onClipboardText(RARE_GLOVES);
    assert.equal(s.getState().lastComparison.verdict, 'upgrade', 'the player can let the slot go');
  });

  test('session: a kept unique is searched for by name, and a level that fits a guide piece is remarked on', async () => {
    const bodies = [];
    const fetch = async (url, init) => {
      const json = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
      if (/\/search\//.test(url)) { bodies.push(JSON.parse(init.body)); return json({ id: 'q1', total: 0, result: [] }); }
      return json({ result: [] });
    };
    const { s, events } = guideSession({ fetch, limiterOptions: { sleep: async () => {} } });
    s.importBuild(SAMPLE_XML);
    await s.importGuide(toCode(GUIDE_XML));
    s.setSettings({ league: 'Standard' });
    await s.scout('gloves');
    assert.equal(bodies.length, 1);
    assert.equal(bodies[0].query.name, 'Threadbare Promise');
    assert.match(s.getState().trade.results.gloves.note, /nothing else/);

    events.length = 0;
    s.setLogStatus('Client.txt', true);
    s.onLogLines(['2026/11/12 20:10:00 111 aa [INFO Client 1] : Wrenna (Ranger) is now level 43', '2026/11/12 20:10:05 112 aa [INFO Client 1] : Wrenna (Ranger) is now level 44']);
    const lines = events.filter((e) => e.type === 'crow').flatMap((e) => e.actions).map((a) => a.text || '');
    assert.ok(lines.some((t) => /The Long Patience/.test(t)), `expected a remark about the belt, got ${JSON.stringify(lines)}`);
  });
}

{
  const fs = require('node:fs');
  const path = require('node:path');
  const { compareTotals, encodePobCode: toCode } = require('../src/core');
  const GUIDE_XML = fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-guide.xml'), 'utf8');
  const SAMPLE_XML = fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-build.xml'), 'utf8');

  test('guide: totals are set side by side only where both builds carry them', () => {
    const rows = compareTotals({ Life: 1000, FireResist: 40, Mana: 0 }, { Life: 2500, FireResist: 75, Mana: 0, Spirit: 100 });
    assert.deepEqual(rows.map((r) => r.label), ['Life', 'Fire Resistance']);
    assert.deepEqual(rows[0], { label: 'Life', unit: '', mine: 1000, guide: 2500, diff: 1500, pct: 150 });
    assert.equal(rows[1].pct, null, 'a percentage of a percentage is not shown');
  });

  test('session: a copied code is compared with the build in hand, which stays the player’s own', async () => {
    const { session: s } = makeSession();
    s.importBuild(SAMPLE_XML);
    const mineBefore = s.getState().slots.find((x) => x.key === 'helmet').item.name;
    assert.equal(s.offerBuild(toCode(GUIDE_XML)), true);
    await s.importPendingGuide();
    const state = s.getState();
    assert.equal(state.pendingBuild, null);
    assert.equal(state.build.character.level, 39, 'the player’s build is untouched');
    assert.equal(state.slots.find((x) => x.key === 'helmet').item.name, mineBefore);
    const g = state.guide;
    assert.ok(g.totals.some((t) => t.label === 'Life' && t.mine === 1120 && t.guide === 2890));
    assert.ok(g.totals.some((t) => t.label === 'Combined DPS' && t.diff > 0));
    assert.equal(g.bySlot.length, 9);
    assert.ok(g.bySlot[0].behind >= g.bySlot[8].behind, 'biggest gap first');
    const helmet = g.bySlot.find((p) => p.slot === 'helmet');
    assert.equal(helmet.mine.name, mineBefore);
    assert.ok(helmet.gaps.some((x) => x.label.includes('Life') && x.diff > 0));
  });
}

// -------------------------------------------------- release 2: the checklist

{
  const { checklist, stageFor } = require('../src/core/checklist');
  const { parseModLine, styleOf } = require('../src/core/text');
  const { summariseItem } = require('../src/core/session');
  const stages = leveling.stages;

  test('checklist: the part of the campaign comes from the log, or from the level when it does not say', () => {
    const t = checklistData.targets;
    assert.equal(stageFor('act2', 5, t, stages), 'act2');
    assert.equal(stageFor('interlude2', 58, t, stages), 'act5', '(1.0) the Interludes are gone: an old area of theirs is judged by level');
    assert.equal(stageFor('act5', 40, t, stages), 'act5');
    assert.equal(stageFor('act6', 40, t, stages), 'act6');
    assert.equal(stageFor('maps', 70, t, stages), 'endgame');
    assert.equal(stageFor(null, 39, t, stages), 'act3');
    assert.equal(stageFor('act7', 64, t, stages), 'act6', 'an act with no row yet is judged by level');
    assert.equal(stageFor(null, null, t, stages), null);
  });

  test('checklist: four lines, pass or fail, and the first that fails is next', () => {
    const boots = { stats: [{ key: '#% increased movement speed', value: 20 }] }; // what Act 3 asks for
    const bow = { name: 'Ashen Wing', requirements: { level: 28 } };
    const worn = (slot) => ({ weapon1: bow, boots }[slot] || null);
    const base = { worn, level: 39, act: 'act3', data: checklistData, stages, startSlot: 'ring2', buildLevel: 39 };
    let c = checklist({ ...base, stats: { FireResist: 41, ColdResist: 75, LightningResist: 58, Life: 1120, EnergyShield: 0 } });
    // No way of dealing damage was given, so the Damage line is there but not judged.
    assert.deepEqual(c.lines.map((l) => [l.id, l.pass]), [['resists', false], ['life', false], ['weapon', false], ['damage', null], ['boots', true]]);
    assert.equal(c.next.id, 'resists');
    assert.equal(c.next.slot, 'ring2');
    assert.match(c.next.text, /^Fire 41%, Lightning 58%\. You want at least 75% of each\.$/);
    assert.equal(c.stale, null);

    // Fixed one by one, the next step moves down the list; a kept weapon is never called outdated.
    c = checklist({ ...base, stats: { FireResist: 75, ColdResist: 75, LightningResist: 76, Life: 1300 }, kept: ['weapon1'], level: 41 });
    assert.deepEqual(c.lines.filter((l) => l.id !== 'damage').map((l) => l.pass), [true, true, true, true]);
    assert.equal(c.next, null);
    assert.deepEqual(c.stale, { buildLevel: 39, level: 41 });

    // More Energy Shield than Life: the two count together. Totals not known: the line is neither pass nor fail.
    c = checklist({ ...base, stats: { FireResist: 75, ColdResist: 75, LightningResist: 75, Life: 300, EnergyShield: 1000 } });
    assert.equal(c.lines[1].label, 'Life and Energy Shield');
    assert.equal(c.lines[1].pass, true);
    c = checklist({ ...base, stats: {} });
    assert.deepEqual(c.lines.slice(0, 2).map((l) => l.pass), [null, null]);
    assert.equal(c.next.id, 'weapon');
    // Act 1 asks for the 10% that boots can have from the very start.
    const bootsLine = (c2) => c2.lines.find((l) => l.id === 'boots');
    assert.equal(bootsLine(checklist({ ...base, act: 'act1', level: 8, stats: {}, worn: () => null })).pass, false);
    const slow = { stats: [{ key: '#% increased movement speed', value: 10 }] };
    assert.equal(bootsLine(checklist({ ...base, act: 'act1', level: 8, stats: {}, worn: (slot) => (slot === 'boots' ? slow : null) })).pass, true);
  });

  test('session: the checklist is in the state, and its first failing line is one notice for each part of the campaign', () => {
    const { session, events } = makeSession();
    session.start();
    assert.equal(session.getState().checklist, null, 'no build, no checklist');
    session.importBuild(sampleBuild);
    let c = session.getState().checklist;
    assert.equal(c.stage.id, 'act3');
    // The sample build has a bow and nothing beside it: an empty slot is the first thing to fix.
    assert.equal(c.next.id, 'slots');
    assert.equal(c.next.text, 'Empty: Off Hand.');
    assert.equal(c.next.slot, 'weapon2');
    session.setSlotUse('weapon2', false);
    c = session.getState().checklist;
    assert.equal(c.lines[0].pass, true);
    assert.equal(c.next.id, 'resists');

    session.setLogStatus({ found: true, path: 'Client.txt' });
    const town = (code, name) => [`2026/11/12 13:10:00 1 2caa22da [DEBUG Client 1] Generating level 30 area "${code}" with seed 1`, `2026/11/12 13:10:01 1 7fbd122f [INFO Client 1] [SCENE] Set Source [${name}]`];
    events.length = 0;
    session.onLogLines(town('G3_town', 'Ziggurat Encampment'));
    let said = events.filter((e) => e.type === 'crow').flatMap((e) => e.actions);
    assert.deepEqual(said.map((a) => [a.category, a.kind]), [['checklist', 'act']]);
    assert.match(said[0].text, /^Resistances: Fire 41%/);
    assert.deepEqual(said[0].buttons.map((b) => b.action), ['open-check']);
    events.length = 0;
    session.onLogLines(town('G3_town', 'Ziggurat Encampment'));
    assert.equal(events.filter((e) => e.type === 'crow').length, 0, 'told once');
  });

  test('items: the range a value rolled in is kept, and Modifiers for another way of dealing damage are marked', () => {
    assert.deepEqual(parseModLine('+58(50-59) to maximum Life').rolls, [{ value: 58, min: 50, max: 59 }]);
    assert.deepEqual(parseModLine('+58 to maximum Life').rolls, []);
    assert.equal(parseModLine('+58(50-59) to maximum Life').text, '+58 to maximum Life');
    assert.equal(styleOf('Adds 9 to 17 Physical Damage to Attacks'), 'attack');
    assert.equal(styleOf('12% increased Cast Speed'), 'spell');
    assert.equal(styleOf('Minions have 10% increased Attack Speed'), 'minion');
    assert.equal(styleOf('+38 to maximum Life'), null);

    const gloves = parseItemText(['Item Class: Gloves', 'Rarity: Rare', 'Storm Grasp', 'Furtive Wraps', '--------', 'Item Level: 36', '--------',
      '{ Prefix Modifier "Robust" (Tier: 6) }', '+58(50-59) to maximum Life', '{ Prefix Modifier "Honed" (Tier: 2) }', 'Adds 3(2-4) to 6(5-8) Physical Damage to Attacks', ''].join('\n'));
    const forSpells = summariseItem(gloves, { '# to maximum life': 1 }, 'spell');
    assert.deepEqual(forSpells.mods[0].rolls, [{ value: 58, min: 50, max: 59 }]);
    assert.equal(forSpells.mods[0].idle, null);
    assert.deepEqual(forSpells.mods[1].idle, { only: 'attacks', build: 'spells' });
    assert.equal(summariseItem(gloves, { '# to maximum life': 1 }, 'attack').mods[1].idle, null);
    assert.equal(summariseItem(gloves, {}, null).mods[1].idle, null, 'no style known: nothing is marked');
  });

  test('session: a copied item says where each Resistance would stand with it on', () => {
    const { session } = makeSession();
    session.start();
    session.importBuild(sampleBuild);
    session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
    const cmp = session.getState().lastComparison;
    assert.ok(Array.isArray(cmp.totals));
    for (const t of cmp.totals) {
      assert.equal(t.cap, 75);
      assert.ok(t.after <= 75 && t.now <= 75);
      assert.notEqual(t.after, undefined);
    }
    assert.ok(cmp.totals.length >= 1, 'the gloves change at least one Resistance');
  });
}

// ------------------------------------------- empty slots, unused slots, uniques

{
  const { buildSearchBody, buildWearableUniquesBody } = require('../src/core/trade-query');

  test('searches: uniques are let in when asked for, and wearable uniques have a search of their own', () => {
    const filters = [{ id: 'explicit.stat_1', weight: 1, key: 'x' }];
    const base = { category: 'armour.gloves', filters, mode: 'plain', minCount: 1 };
    assert.deepEqual(buildSearchBody(base).query.filters.type_filters.filters.rarity, { option: 'nonunique' });
    assert.equal(buildSearchBody({ ...base, uniques: true }).query.filters.type_filters.filters.rarity, undefined);
    const body = buildWearableUniquesBody({ category: 'armour.gloves', maxLevel: 7, maxAttributes: { str: 9, dex: 14, int: 7 }, price: { max: 5, currency: 'exalted' } });
    assert.deepEqual(body.query.filters.type_filters.filters, { category: { option: 'armour.gloves' }, rarity: { option: 'unique' } });
    assert.deepEqual(body.query.filters.req_filters.filters, { lvl: { max: 7 }, str: { max: 9 }, dex: { max: 14 }, int: { max: 7 } });
    assert.deepEqual(body.sort, { price: 'asc' });
    assert.throws(() => buildWearableUniquesBody({}), /item type/);
  });

  test('session: a levelling character is also shown uniques it can wear, and an empty slot is searched', async () => {
    const bodies = [];
    const fetch = async (url, init) => {
      const json = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
      if (/\/search\//.test(url)) { bodies.push(JSON.parse(init.body)); return json({ id: `q${bodies.length}`, total: 0, result: [] }); }
      return json({ result: [] });
    };
    const { session } = makeSession({ fetch, limiterOptions: { sleep: async () => {} } });
    session.start();
    session.importBuild(sampleBuild); // level 39, a bow, nothing in the Off Hand
    session.setSettings({ league: 'Standard' });
    session.setAuth({ signedIn: false });

    await session.scout('gloves');
    const last = bodies.at(-1);
    assert.equal(last.query.filters.type_filters.filters.rarity.option, 'unique', 'the last search is for uniques the character can wear');
    assert.equal(last.query.filters.req_filters.filters.lvl.max, 39);
    assert.ok(bodies.slice(0, -1).every((b) => b.query.filters.type_filters.filters.rarity === undefined), 'the ordinary searches let uniques in');

    // The empty Off Hand beside a bow: quivers are searched, with nothing worn to beat.
    bodies.length = 0;
    const slot = session.getState().slots.find((x) => x.key === 'weapon2');
    assert.equal(slot.item, null);
    assert.equal(slot.category, 'armour.quiver');
    assert.equal(slot.unused, null);
    await session.scout('weapon2');
    assert.ok(bodies.length >= 1);
    assert.ok(bodies.every((b) => b.query.filters.type_filters.filters.category.option === 'armour.quiver'));

    // Switched off, no unique is asked for.
    bodies.length = 0;
    session.setSettings({ includeUniques: false });
    await session.scout('gloves');
    assert.ok(bodies.every((b) => b.query.filters.type_filters.filters.rarity.option === 'nonunique'));
  });

  test('session: the Off Hand is not in use beside a weapon that takes both hands, and the player has the last word', () => {
    const { session } = makeSession();
    session.start();
    session.importBuild(sampleBuild);
    const off = () => session.getState().slots.find((x) => x.key === 'weapon2');
    assert.equal(off().unused, null, 'a bow leaves the Off Hand to a quiver');

    // A quarterstaff in the Main Hand takes both.
    session.build.equipped.weapon1 = { ...session.build.equipped.weapon1, itemClass: 'Quarterstaves', baseType: 'Long Quarterstaff' };
    assert.match(off().unused.reason, /Long Quarterstaff takes both hands/);
    assert.equal(off().category, null);
    assert.ok(!session._emptySlots().some((e) => e.key === 'weapon2'), 'not counted as an empty slot');
    assert.equal(session.getState().checklist.lines.find((l) => l.id === 'slots').pass, true);

    // A passive that frees the hand is something only the player knows: one click says so.
    session.setSlotUse('weapon2', true);
    assert.equal(off().unused, null);
    assert.ok(session._emptySlots().some((e) => e.key === 'weapon2'));
    session.setSlotUse('weapon2', null);
    assert.ok(off().unused);

    // A wand leaves the Off Hand to a focus, any other one-handed weapon to a shield.
    session.build.equipped.weapon1 = { ...session.build.equipped.weapon1, itemClass: 'Wands', baseType: 'Bone Wand' };
    assert.equal(off().category, 'armour.focus');
    session.build.equipped.weapon1 = { ...session.build.equipped.weapon1, itemClass: 'One Hand Maces', baseType: 'Wooden Club' };
    assert.equal(off().category, 'armour.shield');
  });
}

{
  const { planPasses } = require('../src/core/trade-query');

  test('searches: signed out, one matching stat is enough to fill an empty slot', () => {
    const passes = planPasses({ mode: 'plain', current: 0, budget: { amount: 10, currency: 'exalted' }, empty: true });
    assert.equal(passes.length, 1);
    assert.equal(passes[0].minCount, 1);
    assert.deepEqual(passes[0].price, { max: 10, currency: 'exalted' });
    assert.equal(planPasses({ mode: 'plain', current: 0, budget: null, empty: true })[0].price, undefined);
    assert.ok(planPasses({ mode: 'plain', current: 40, budget: null })[0].minCount > 1, 'a worn item still has to be beaten');
    // Low-level gear has one or two Modifiers: the search asks for no more than that.
    assert.equal(planPasses({ mode: 'plain', current: 40, budget: null, maxCount: 1 })[0].minCount, 1);
    assert.deepEqual(planPasses({ mode: 'plain', current: 40, budget: { amount: 50, currency: 'exalted' }, maxCount: 2 }).map((x) => x.minCount), [2, 2, 2]);
    assert.deepEqual(planPasses({ mode: 'plain', current: 40, budget: { amount: 50, currency: 'exalted' } }).map((x) => x.minCount), [2, 2, 3]);
  });

  test('crow: a find for an empty slot is told by its price, not by a gain over nothing', () => {
    const brain = new CrowBrain({ lines, settings: { tone: 'gentle', chattiness: 'normal' }, now: () => 0, random: () => 0 });
    const [found] = brain.handle({ type: 'deal', deal: { id: 'a' }, empty: true, slotLabel: 'Off Hand', gainText: '66 points', priceText: '1 Exalted Orb' });
    assert.equal(found.text, 'Your Off Hand slot is empty: something to wear there costs 1 Exalted Orb.');
    const [none] = brain.handle({ type: 'deal', deal: null, empty: true, slotLabel: 'Off Hand' });
    assert.match(none.text, /Nothing is listed for your empty Off Hand slot/);
  });
}

// ------------------------------------------------------------ vendor search

{
  const { vendorSearch, fragment, validateVendorData } = require('../src/core/vendor-search');

  test('vendor search: a stat becomes its wording without the numbers', () => {
    assert.equal(fragment('#% to fire resistance'), 'fire resistance');
    assert.equal(fragment('adds # to # physical damage to attacks'), 'physical damage to attacks');
    assert.equal(fragment('# to level of all melee skills'), 'level of all melee skills');
    assert.equal(fragment('#% increased attack speed'), 'attack speed');
    assert.equal(fragment('#'), null);
    assert.deepEqual(validateVendorData(vendorData), []);
    assert.ok(validateVendorData({ types: { 'weapon.bow': { term: 'a"b' } } }).length);
  });

  test('vendor search: terms come in order of need, a wider term swallows a narrower one, and the box is never overfilled', () => {
    const lines = [
      { id: 'resists', pass: false, short: ['fire', 'lightning'] },
      { id: 'life', pass: false, shield: false },
      { id: 'weapon', pass: false },
      { id: 'boots', pass: true },
    ];
    const weights = [
      { key: 'adds # to # physical damage to attacks', label: 'Adds # to # Physical Damage to Attacks', weight: 3 },
      { key: 'adds # to # physical damage', label: 'Adds # to # Physical Damage', weight: 4 },
      { key: '#% increased attack speed', label: '#% increased Attack Speed', weight: 8 },
      { key: '@pdps', label: 'Physical DPS', weight: 9 },
      { key: '#% to fire resistance', label: '+#% to Fire Resistance', weight: 3.5 },
      { key: '#% increased rarity of items found', label: '#% increased Rarity of Items found', weight: 0 },
    ];
    const made = vendorSearch({ data: vendorData, empty: [{ key: 'weapon2', label: 'Off Hand', category: 'armour.quiver' }], weapon: 'weapon.bow', checklist: { lines }, weights });
    assert.equal(made.text, '"quiver|[^s]bow|(fire|lightning) resistance|maximum life|attack speed|physical damage"');
    assert.equal(made.length, made.text.length);
    assert.deepEqual(made.terms.map((t) => t.label), ['quivers', 'bows', 'Fire and Lightning Resistance', 'Life', 'Attack Speed', 'Physical Damage']);
    assert.match(made.terms[0].why, /Off Hand slot is empty/);
    assert.deepEqual(made.terms.map((t) => t.need), [true, true, true, true, false, false]);
    assert.ok(!made.text.includes('to attacks'), 'covered by "physical damage"');
    assert.ok(!made.text.includes('rarity'), 'a stat with no weight is not asked for');
    // With the Resistances unknown, the weights speak for them.
    const blind = vendorSearch({ data: vendorData, empty: [], weapon: null, checklist: { lines: [{ id: 'resists', pass: null, short: [] }] }, weights });
    assert.ok(blind.text.includes('fire resistance'));

    // A small box: what does not fit is named, not hidden.
    const small = vendorSearch({ data: { ...vendorData, limit: 30 }, empty: [], weapon: 'weapon.bow', checklist: { lines }, weights });
    assert.ok(small.text.length <= 30);
    assert.ok(small.left.length > 0);
    // No more terms than keeps the string useful.
    const few = vendorSearch({ data: { ...vendorData, maxTerms: 2 }, empty: [], weapon: 'weapon.bow', checklist: { lines }, weights });
    assert.equal(few.terms.length, 2);
    assert.equal(vendorSearch({ data: vendorData, empty: [], weapon: null, checklist: null, weights: [] }), null);
  });

  test('session: the vendor search is in the state, follows the build, and the player can keep strings of their own', () => {
    const { session } = makeSession();
    session.start();
    assert.equal(session.getState().vendor.text, null, 'nothing of his own to go on without a build');
    assert.deepEqual(session.getState().vendor.saved, []);
    assert.throws(() => session.vendorText(null), /needs your build/);
    session.importBuild(sampleBuild); // a bow, nothing in the Off Hand, short of Fire and Lightning Resistance
    const v = session.getState().vendor;
    assert.ok(v.text.startsWith('"quiver|[^s]bow|'));
    assert.match(v.text, /\(fire\|lightning\) resistance/);
    assert.ok(v.length <= v.limit);
    assert.equal(session.vendorText(null), v.text);

    // The Off Hand set aside: quivers are no longer asked for.
    session.setSlotUse('weapon2', false);
    assert.ok(!session.getState().vendor.text.includes('quiver'));

    session.saveVendorSearch('  "crossbow|movement speed"  ');
    session.saveVendorSearch('"wand"');
    session.saveVendorSearch('"crossbow|movement speed"'); // again: moved to the front, not doubled
    assert.deepEqual(session.getState().vendor.saved, ['"crossbow|movement speed"', '"wand"']);
    assert.equal(session.vendorText(1), '"wand"');
    assert.throws(() => session.saveVendorSearch('x'.repeat(251)), /takes 250 characters/);
    assert.throws(() => session.saveVendorSearch('   '), /nothing to keep/);
    for (let i = 0; i < 8; i++) session.saveVendorSearch(`"term${i}"`);
    assert.equal(session.getState().vendor.saved.length, 5, 'no more than five are kept');
    session.forgetVendorSearch(0);
    assert.equal(session.getState().vendor.saved.length, 4);
    session.saveVendorSearch('"sceptre"', 1); // changed where it stands
    assert.equal(session.getState().vendor.saved[1], '"sceptre"');
    assert.equal(session.getState().vendor.saved.length, 4);
    assert.throws(() => session.vendorText(9), /no longer in your list/);
  });
}

// ------------------------------------------------ after the design review

test('checklist: each line says what to do, as the next step reads it', () => {
  const { session } = makeSession();
  session.start();
  session.importBuild(sampleBuild);
  const lines = Object.fromEntries(session.getState().checklist.lines.map((l) => [l.id, l]));
  assert.equal(lines.slots.action, 'fill your empty Off Hand');
  assert.equal(lines.resists.action, 'raise your Fire and Lightning Resistance');
  assert.deepEqual(lines.resists.short, ['fire', 'lightning']);
  assert.equal(lines.life.action, 'get more Life');
  assert.equal(lines.weapon.action, 'replace your weapon');
  assert.equal(lines.boots.action, 'get faster boots');
});

test('settings: the colours for better and worse are one of two sets', () => {
  const { session } = makeSession();
  session.start();
  assert.equal(session.getState().settings.signals, 'greenred');
  session.setSettings({ signals: 'blueorange' });
  assert.equal(session.getState().settings.signals, 'blueorange');
  session.setSettings({ signals: 'rainbow' });
  assert.equal(session.getState().settings.signals, 'blueorange', 'an unknown set changes nothing');
});

// ------------------------------------------------ after the code review (0.13.2)

{
  const { inferClass } = require('../src/core/slots');
  const { vendorSearch, fragment } = require('../src/core/vendor-search');
  const { planPasses, buildSearchBody } = require('../src/core/trade-query');

  test('slots: swords, axes, daggers and claws are known by their base type', () => {
    assert.equal(inferClass('Greatsword'), 'Two Hand Swords');
    assert.equal(inferClass('Broadsword'), 'One Hand Swords');
    assert.equal(inferClass('Splitting Greataxe'), 'Two Hand Axes');
    assert.equal(inferClass('Hand Axe'), 'One Hand Axes');
    assert.equal(inferClass('Cat Claws'), 'Claws');
    assert.equal(inferClass('Recurve Bow'), 'Bows');
  });

  test('session: the Off Hand follows the type picked for the Main Hand, and is not called empty while that is unknown', () => {
    const { session } = makeSession();
    session.start();
    session.importBuild(sampleBuild);
    // A weapon Rook cannot name: the Off Hand may or may not be free.
    session.build.equipped.weapon1 = { ...session.build.equipped.weapon1, itemClass: null, baseType: 'Thing of Legend' };
    let state = session.getState();
    assert.ok(!state.checklist.lines.find((l) => l.id === 'slots').text.includes('Off Hand'));
    assert.notEqual(state.checklist.next.id, 'slots', 'the checklist is not stuck on a slot nobody can search');
    // The player says what it is: two hands, so the Off Hand is not in use.
    session.setCategory('weapon1', 'weapon.twosword');
    state = session.getState();
    assert.match(state.slots.find((s) => s.key === 'weapon2').unused.reason, /takes both hands/);
    // One hand: a shield goes beside it.
    session.setCategory('weapon1', 'weapon.onesword');
    assert.equal(session.getState().slots.find((s) => s.key === 'weapon2').category, 'armour.shield');
    assert.throws(() => session.setCategory('weapon1', 'weapon.lightsaber'), /Unknown item type/);
  });

  test('session: what was said about one build\'s slots does not follow to another, nor block a slot that has an item', () => {
    const { session } = makeSession();
    session.start();
    session.importBuild(sampleBuild);
    session.setSlotUse('weapon2', false);
    session.setKeep('gloves', true);
    // An item put in the slot answers the question.
    session.build.equipped.weapon2 = { ...session.build.equipped.gloves, itemClass: 'Quivers', baseType: 'Broadhead Quiver' };
    assert.equal(session.getState().slots.find((s) => s.key === 'weapon2').unused, null);
    delete session.build.equipped.weapon2;
    assert.ok(session.getState().slots.find((s) => s.key === 'weapon2').unused);
    session.forgetBuild();
    assert.deepEqual([session.slotUse, session.keep], [{}, {}]);
  });

  test('session: a search stopped by the player is not called finished, and Rook does not say nothing was found', async () => {
    let session = null;
    let sent = 0;
    const fetch = async (url) => {
      const json = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
      if (/\/search\//.test(url)) { sent += 1; session.stopScout(); return json({ id: 'q', total: 0, result: [] }); }
      return json({ result: [] });
    };
    const made = makeSession({ fetch });
    session = made.session;
    session.start();
    session.importBuild(sampleBuild);
    session.setSettings({ league: 'Standard' });
    session.setAuth({ signedIn: false });
    made.events.length = 0;
    const result = await session.scout('gloves');
    assert.equal(sent, 1);
    assert.equal(result, null);
    const state = session.getState();
    assert.equal(state.slots.find((s) => s.key === 'gloves').searched, false);
    assert.equal(state.trade.busy, false);
    assert.ok(!made.events.some((e) => e.type === 'crow' && (e.actions || []).some((a) => a.category === 'noDeals')), 'no "nothing found" after a stop');
  });

  test('searches: nothing to search by is said to the player, price bands leave no gap, and settings from a file are put right', () => {
    assert.throws(() => buildSearchBody({ category: 'armour.gloves', filters: [], mode: 'plain' }), (err) => err.userFacing === true);
    const bands = planPasses({ mode: 'plain', current: 10, budget: { amount: 10, currency: 'divine' } }).map((p) => p.price);
    assert.deepEqual(bands.map((b) => [b.min, b.max]), [[undefined, 1], [1, 4], [4, 10]]);

    const { session } = makeSession({ saved: { settings: { vendorSaved: 'oops', signals: 'rainbow', show: { scores: 'yes', bogus: true } } } });
    session.start();
    assert.deepEqual(session.settings.vendorSaved, []);
    assert.equal(session.settings.signals, 'greenred');
    assert.equal(session.settings.show.scores, false);
    assert.ok(!('bogus' in session.settings.show));
    session.setSettings({ vendorSaved: ['"a"', 7, 'x'.repeat(300), '"a"', '"b"', '"c"', '"d"', '"e"', '"f"'] });
    assert.deepEqual(session.settings.vendorSaved, ['"a"', '"b"', '"c"', '"d"', '"e"']);
    assert.throws(() => session.setWeight('x'.repeat(201), 3), /not a stat Rook can weigh/);
  });

  test('vendor search: punctuation ends a term, and a term asked for out of need survives a wider one', () => {
    assert.equal(fragment('#% increased armour, evasion and energy shield'), 'evasion and energy shield');
    const filler = Array.from({ length: 9 }, (_, i) => ({ key: `# to stat${'abcdefghi'[i]}`, label: `Stat ${i}`, weight: 20 - i }));
    const made = vendorSearch({ data: vendorData, empty: [], weapon: null, checklist: { lines: [{ id: 'life', pass: false, shield: true }] }, weights: [{ key: '#% increased energy shield', label: '#% increased Energy Shield', weight: 5 }, ...filler] });
    assert.ok(made.text.startsWith('"maximum life|energy shield|'), made.text);
    assert.equal(made.terms[1].need, true);
  });

  test('crow: told to be silent, a waiting notice is held, not shown, and is still there afterwards', () => {
    let t = 0;
    const brain = new CrowBrain({ lines, settings: { chattiness: 'normal', tone: 'gentle', alerts: 'mark' }, now: () => t, random: () => 0 });
    brain.handle({ type: 'zone', area: { name: 'The Riverbank', code: 'G1_2' }, previous: { town: true } });
    brain.handle({ type: 'check', id: 'life', stage: 'act1', label: 'Life', text: '300. You want at least 400 here.' });
    brain.setSettings({ chattiness: 'silent', tone: 'gentle', alerts: 'mark' });
    assert.deepEqual(brain.handle({ type: 'zone', area: { name: 'Clearfell Encampment', code: 'G1_town', town: true }, previous: { town: false } }), []);
    brain.setSettings({ chattiness: 'normal', tone: 'gentle', alerts: 'mark' });
    t += 60000;
    const said = brain.handle({ type: 'zone', area: { name: 'Clearfell Encampment', code: 'G1_town', town: true }, previous: { town: false } });
    assert.equal(said.length, 1);
    assert.match(said[0].text, /Life/);
  });
}

{
  const zlib = require('node:zlib');
  const reply = (body, status = 200) => ({ ok: status === 200, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
  const withAttributes = (session) => { session.importBuild(sampleBuild); Object.assign(session.build.stats, { Str: 40, Dex: 120, Int: 30 }); session.setSettings({ league: 'Standard' }); session.setAuth({ signedIn: false }); };

  test('session: the attribute limit is given up only when the search works without it', async () => {
    // Refused with the limit and without it: the refusal was about something else.
    let made = makeSession({ fetch: async (url) => (/\/search\//.test(url) ? reply({ error: { code: 2, message: 'Unknown stat provided' } }, 400) : reply({ result: [] })) });
    made.session.start();
    withAttributes(made.session);
    const refused = await made.session.scout('gloves');
    assert.match(refused.error, /Unknown stat provided/);
    assert.notEqual(made.session.attributeFilter, 'refused');
    assert.ok(made.session._wearable(), 'the limit is still sent next time');

    // Refused with the limit, fine without: that limit was what the site would not take.
    made = makeSession({ fetch: async (url, init) => {
      if (!/\/search\//.test(url)) return reply({ result: [] });
      const req = JSON.parse(init.body).query.filters.req_filters;
      return req && 'str' in req.filters ? reply({ error: { code: 2, message: 'Invalid query' } }, 400) : reply({ id: 'q', total: 0, result: [] });
    } });
    made.session.start();
    withAttributes(made.session);
    const result = await made.session.scout('gloves');
    assert.equal(made.session.attributeFilter, 'refused');
    assert.match(result.note, /would not take a limit on Strength/);
  });

  test('session: the link to the trade site asks what the app asks', async () => {
    const { session } = makeSession({ fetch: async () => reply({ result: [] }) });
    session.start();
    withAttributes(session);
    const url = await session.browseUrl('weapon2'); // empty, beside a bow
    const packed = decodeURIComponent(url.split('/').pop().split('?')[0]).replace(/-/g, '+').replace(/_/g, '/');
    const body = JSON.parse(zlib.gunzipSync(Buffer.from(packed, 'base64')).toString('utf8'));
    const query = body.query || body;
    assert.equal(query.filters.type_filters.filters.category.option, 'armour.quiver');
    assert.equal(query.filters.type_filters.filters.rarity, undefined, 'uniques are let in, as in the app');
    assert.deepEqual(query.filters.req_filters.filters, { lvl: { max: 39 }, str: { max: 40 }, dex: { max: 120 }, int: { max: 30 } });
    assert.equal(query.stats[0].value.min, 1, 'an empty slot asks for one stat');
  });

  test('session: weights taken from the guide stay the guide\'s when the Resistance cap is switched', () => {
    const { session } = makeSession();
    session.start();
    session.importBuild(sampleBuild);
    session.importGuide(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'data', 'sample-guide.xml'), 'utf8'));
    session.useGuideWeights();
    assert.match(session.getState().weightNotes[0], /taken from the guide/);
    session.setSettings({ capResists: false });
    assert.match(session.getState().weightNotes[0], /taken from the guide/);
  });
}

// ---------------------------------------- keeping to each site's terms (0.13.3)

test('guide: without a contact to show pobb.in, Rook fetches nothing and says what is missing', async () => {
  const asked = [];
  const { session } = makeSession();
  session.fetchText = async (url) => { asked.push(url); return ''; };
  session.start();
  await assert.rejects(() => session.importGuide('https://pobb.in/abc123'), /contact/);
  assert.deepEqual(asked, []);
});

test('guide: a copied poe.ninja link gets a plain answer, not an offer to fetch it', () => {
  const { session, events } = makeSession({ support: { contact: 'rook-test (contact: someone@example.invalid)' } });
  session.start();
  events.length = 0;
  assert.equal(session.offerGuideLink('https://poe.ninja/poe2/pob/1a2b'), true);
  const said = events.filter((e) => e.type === 'crow').flatMap((e) => e.actions || []);
  assert.equal(said.length, 1);
  assert.match(said[0].text, /poe\.ninja/);
  assert.equal(said[0].kind, 'answer');
  assert.deepEqual(said[0].buttons, [], 'nothing to press: there is nothing he will fetch');
});

test('checklist: boots targets follow the level at which each speed can be found', () => {
  const t = checklistData.targets;
  assert.deepEqual(['act1', 'act2', 'act3', 'act4', 'act5', 'act6', 'endgame'].map((k) => t[k].moveSpeed), [10, 15, 20, 25, 25, 25, 25]);
});

test('settings: one key shows Rook an item; watching the clipboard is gone, and an install that watched moves to the one key', () => {
  const fresh = makeSession();
  fresh.session.start();
  assert.equal(fresh.session.settings.clipboardMode, 'one');
  assert.equal(fresh.session.settings.hotkeys.copyRead, 'Ctrl+C');
  assert.equal(fresh.session.settings.hotkeys.readClipboard, 'Alt+Shift+C');
  for (const saved of [{ league: 'Standard' }, { league: 'Standard', clipboardMode: 'watch' }]) {
    const old = makeSession({ saved: { settings: saved } });
    old.session.start();
    assert.equal(old.session.settings.clipboardMode, 'one');
    old.session.setSettings({ clipboardMode: 'watch' });
    assert.equal(old.session.settings.clipboardMode, 'one', 'watching cannot be chosen any more');
    old.session.setSettings({ clipboardMode: 'key' });
    assert.equal(old.session.settings.clipboardMode, 'key');
  }
  // 0.39.0: the copy key is Ctrl+C. An install on the old default (Ctrl+D) is moved once; a key chosen after that is kept.
  const onD = makeSession({ saved: { settings: { league: 'Standard', oneKey: 1, hotkeys: { copyRead: 'Ctrl+D' } } } });
  assert.equal(onD.session.settings.hotkeys.copyRead, 'Ctrl+C');
  onD.session.setSettings({ hotkeys: { copyRead: 'Ctrl+D' } });
  const keptD = makeSession({ saved: onD.saved() });
  assert.equal(keptD.session.settings.hotkeys.copyRead, 'Ctrl+D', 'chosen by hand after the move: kept');
  const ownKey = makeSession({ saved: { settings: { league: 'Standard', oneKey: 1, hotkeys: { copyRead: 'Alt+X' } } } });
  assert.equal(ownKey.session.settings.hotkeys.copyRead, 'Alt+X', 'a key of the player’s own is never moved');
  // An install from before 0.28.0 had 'key' saved as the old default: it is moved to the one key, once.
  const before = makeSession({ saved: { settings: { league: 'Standard', clipboardMode: 'key' } } });
  assert.equal(before.session.settings.clipboardMode, 'one');
  before.session.setSettings({ clipboardMode: 'key' });
  assert.equal(before.saved().settings.oneKey, 1);
  // Chosen after that, the two-key way is kept.
  const kept = makeSession({ saved: before.saved() });
  assert.equal(kept.session.settings.clipboardMode, 'key', 'the two-key way, once chosen, is kept');
});

test('crow: the greeting names the keys that fit how the clipboard is read', () => {
  const key = new CrowBrain({ lines, settings: { chattiness: 'normal', tone: 'gentle', clipboardMode: 'key', hotkeys: { readClipboard: 'Alt+Shift+C' } }, now: () => 0, random: () => 0 });
  assert.match(key.handle({ type: 'startup' })[0].text, /Ctrl\+Alt\+C, then Alt\+Shift\+C/);
  const one = new CrowBrain({ lines, settings: { chattiness: 'normal', tone: 'gentle', clipboardMode: 'one', hotkeys: { copyRead: 'Ctrl+D' } }, now: () => 0, random: () => 0 });
  const text = one.handle({ type: 'startup' })[0].text;
  assert.match(text, /press Ctrl\+D/);
  assert.ok(!text.includes('then Alt') && !text.includes('Ctrl+Alt+C'));
});

// ------------------------------ Resistances as the game shows them, and damage (0.14.0)

{
  const { inGameResists, penaltyFor } = require('../src/core/resists');
  const { importBuild } = require('../src/core/pob-import');
  const { checklist: runChecklist } = require('../src/core/checklist');
  const withConfig = (xml, penalty) => xml.replace('</Build>', `</Build>\n  <Config activeConfigSet="1"><ConfigSet id="1" title="Default"><Input name="resistancePenalty" number="${penalty}"/></ConfigSet></Config>`);

  test('build: the Resistance penalty Path of Building was set to is read; left alone, it is the endgame one', () => {
    assert.equal(importBuild(fx.POB_XML).config.resistancePenalty, -60);
    assert.equal(importBuild(withConfig(fx.POB_XML, -20)).config.resistancePenalty, -20);
    assert.equal(importBuild(withConfig(fx.POB_XML, 0)).config.resistancePenalty, 0);
  });

  test('resists: the penalty for where the character is, and totals put back to what the game shows', () => {
    const data = checklistData;
    assert.deepEqual(['act1', 'act2', 'act3', 'act4', 'endgame'].map((id) => penaltyFor(data, id, 40)), [0, -10, -20, -30, -60]);
    // (1.0) In Acts 5 and 6 it goes by level, until where the steps fall there is known: three more steps.
    assert.deepEqual([52, 54, 59, 60, 64, 65].map((level) => penaltyFor(data, 'act5', level)), [-30, -40, -40, -50, -50, -60]);
    assert.deepEqual([59, 60, 65].map((level) => penaltyFor(data, 'act6', level)), [-40, -50, -60]);
    assert.equal(penaltyFor(data, 'interludes', 60), null, 'a part of the campaign that no longer exists');
    assert.equal(penaltyFor(data, null, 10), null);

    // Path of Building took 60 off; the character has lost 20: 40 goes back on, up to the maximum.
    const shown = inGameResists({ FireResist: -19, ColdResist: 75, ColdResistOverCap: 6, LightningResist: 40, ChaosResist: -12, Life: 900 }, -60, -20);
    assert.deepEqual([shown.FireResist, shown.ColdResist, shown.ColdResistOverCap, shown.LightningResist, shown.LightningResistOverCap], [21, 75, 46, 75, 5]);
    assert.equal(shown.ChaosResist, -12, 'Chaos Resistance carries no penalty');
    assert.equal(shown.Life, 900);
    // Already set for the right part of the campaign, or nothing known: nothing changes.
    const same = { FireResist: 41, LightningResist: 58 };
    assert.deepEqual(inGameResists(same, -20, -20), same);
    assert.deepEqual(inGameResists(same, -60, null), same);
  });

  test('session: a levelling character is judged on the Resistance the game shows, not on the endgame penalty', () => {
    const { session } = makeSession();
    session.start();
    // The same character saved with Path of Building's setting left at "Endgame (-60%)": every total is 40 lower in the file.
    const xml = sampleBuild.replace(/<Input name="resistancePenalty"[^>]*\/>/, '')
      .replace('stat="FireResist" value="41"', 'stat="FireResist" value="1"')
      .replace('stat="LightningResist" value="58"', 'stat="LightningResist" value="18"')
      .replace('stat="ColdResist" value="75"', 'stat="ColdResist" value="41"').replace(/<PlayerStat stat="ColdResistOverCap"[^>]*\/>/, '');
    assert.notEqual(xml, sampleBuild);
    session.importBuild(xml);
    const line = session.getState().checklist.lines.find((l) => l.id === 'resists');
    assert.match(line.text, /^Fire 41%, Lightning 58%\./, 'the same character, the same reading');
    assert.match(line.note, /Path of Building.*60%.*20%.*40%/);
    // With the setting already right there is nothing to explain.
    session.importBuild(sampleBuild);
    assert.equal(session.getState().checklist.lines.find((l) => l.id === 'resists').note, null);
  });

  test('checklist: the next loss of Resistance is told before it happens', () => {
    const boots = { stats: [{ key: '#% increased movement speed', value: 20 }] };
    const base = { worn: (slot) => (slot === 'boots' ? boots : null), level: 39, act: 'act3', data: checklistData, stages: leveling.stages, buildLevel: 39, penalty: { pob: -20, game: -20, next: { loss: 10, where: 'Act 4' } } };
    // Passing now, but two of the three are within 10% of the target: the next step drops them under it.
    let line = runChecklist({ ...base, stats: { FireResist: 80, ColdResist: 76, LightningResist: 75, Life: 1300 } }).lines.find((l) => l.id === 'resists');
    assert.equal(line.pass, true);
    assert.match(line.ahead, /Act 4 takes another 10%.*Cold and Lightning/);
    // Far enough over: nothing to warn about.
    line = runChecklist({ ...base, stats: { FireResist: 75, FireResistOverCap: 12, ColdResist: 75, ColdResistOverCap: 20, LightningResist: 75, LightningResistOverCap: 10, Life: 1300 } }).lines.find((l) => l.id === 'resists');
    assert.equal(line.ahead, null);
  });

  test('checklist: a damage line counts what the weapon adds, by how the build deals damage', () => {
    const mk = (keys, extra = {}) => ({ name: 'Test Weapon', baseType: 'Recurve Bow', requirements: { level: 36 }, stats: keys.map((key) => ({ key, value: 10 })), ...extra });
    const base = { level: 39, act: 'act3', data: checklistData, stages: leveling.stages, buildLevel: 39, stats: { FireResist: 75, ColdResist: 75, LightningResist: 75, Life: 1300 } };
    const line = (o) => runChecklist({ ...base, ...o }).lines.find((l) => l.id === 'damage');

    // An attack build in Act 3 wants two damage Modifiers on its weapon.
    let d = line({ style: 'attack', worn: (slot) => (slot === 'weapon1' ? mk(['adds # to # physical damage', '#% increased light radius']) : null) });
    assert.equal(d.pass, false);
    assert.match(d.text, /Test Weapon has 1 Modifier that adds damage.*Aim for 2/);
    assert.equal(d.slot, 'weapon1');
    // A Unique's worth is in lines of its own, so it is not marked down by a count.
    d = line({ style: 'attack', worn: (slot) => (slot === 'weapon1' ? mk(['adds # to # physical damage'], { rarity: 'Unique' }) : null) });
    assert.equal(d.pass, true);
    assert.match(d.text, /Unique.*not judged by a count/);
    d = line({ style: 'attack', worn: (slot) => (slot === 'weapon1' ? mk(['adds # to # physical damage', '#% increased attack speed', '# to level of all projectile skills']) : null) });
    assert.equal(d.pass, true);

    // A caster is judged on spell Modifiers, across the weapon and what is held beside it.
    const wand = mk(['#% increased spell damage'], { baseType: 'Bone Wand' });
    const focus = mk(['# to level of all spell skills'], { name: 'Test Focus', baseType: 'Twig Focus' });
    d = line({ style: 'spell', worn: (slot) => ({ weapon1: wand, weapon2: focus }[slot] || null) });
    assert.equal(d.pass, true);
    d = line({ style: 'spell', worn: (slot) => (slot === 'weapon1' ? mk(['adds # to # physical damage'], { baseType: 'Bone Wand' }) : null) });
    assert.equal(d.pass, false, 'attack damage on a wand does nothing for spells');

    // No weapon, a kept weapon, a build Rook cannot place.
    assert.equal(line({ style: 'attack', worn: () => null }).pass, false);
    assert.equal(line({ style: 'attack', kept: ['weapon1'], worn: (slot) => (slot === 'weapon1' ? mk([]) : null) }).pass, true);
    assert.equal(line({ style: null, worn: (slot) => (slot === 'weapon1' ? mk([]) : null) }).pass, null);

    // A caster's weapon is not called old by its level.
    const old = mk(['#% increased spell damage'], { baseType: 'Bone Wand', requirements: { level: 5 } });
    const weaponLine = runChecklist({ ...base, style: 'spell', worn: (slot) => (slot === 'weapon1' ? old : null) }).lines.find((l) => l.id === 'weapon');
    assert.equal(weaponLine.pass, true);
    assert.match(weaponLine.text, /judged by its Modifiers/);
  });
}

// ---------------------------------------------------------------- craft cost and craft or buy (0.15.0)

{
  const MOD_TEXT = {
    hale: '{ Prefix Modifier "Hale" (Tier: 8) — Life }\n+18(15-24) to maximum Life',
    pupil: '{ Suffix Modifier "of the Pupil" (Tier: 8) — Attribute }\n+6(5-8) to Intelligence',
    cobalt: '{ Prefix Modifier "Cobalt" (Tier: 8) — Mana }\n+22(20-29) to maximum Mana',
    shield: '{ Prefix Modifier "Shining" (Tier: 7) — Defences }\n+12(9-14) to maximum Energy Shield',
    speed: '{ Suffix Modifier "of Skill" (Tier: 5) — Attack, Speed }\n5(5-7)% increased Attack Speed',
    light: '{ Suffix Modifier "of Light" (Tier: 2) }\n10(8-12)% increased Light Radius',
  };
  // The same pair of gloves at each stage, as the game writes an item copied with Ctrl+Alt+C.
  // Their Modifiers are weak ones, so that against the sample build they stay "worth crafting" and never "finished".
  const glovesText = (rarity, mods, o = {}) => {
    const base = o.base || 'Linen Wraps';
    const magic = `${mods.includes('hale') ? 'Hale ' : ''}${base}${mods.includes('pupil') ? ' of the Pupil' : ''}`;
    const name = rarity === 'Rare' ? `Storm Grasp\n${base}` : rarity === 'Magic' ? magic : base;
    const parts = [`Item Class: Gloves\nRarity: ${rarity}\n${name}`, 'Energy Shield: 14', 'Item Level: 40'];
    if (mods.length) parts.push(mods.map((m) => MOD_TEXT[m]).join('\n'));
    return parts.join('\n--------\n');
  };
  const RARE3 = ['hale', 'pupil', 'cobalt'];
  const ready = (extra) => {
    const made = makeSession(extra);
    made.session.start();
    made.session.importBuild(sampleBuild);
    return made;
  };
  const coach = (session) => session.getState().coach;
  // Listings as a search leaves them, ranked by the session itself: strong gloves beat the sample's, weak ones do not.
  const STRONG = glovesText('Rare', ['hale']).replace(MOD_TEXT.hale, `${MOD_TEXT.hale}\n{ Suffix Modifier "of the Drake" (Tier: 6) — Elemental, Fire, Resistance }\n+21(16-25)% to Fire Resistance\n{ Suffix Modifier "of the Seal" (Tier: 6) — Elemental, Cold, Resistance }\n+19(16-25)% to Cold Resistance`);
  const WEAK = glovesText('Rare', ['pupil']);
  let listingId = 0;
  const deal = (cost, upgrade = true) => ({
    id: `l${(listingId += 1)}`,
    item: parseItemText(upgrade ? STRONG : WEAK),
    price: cost === null ? { amount: 1, currency: 'divine' } : { amount: cost, currency: 'exalted' },
    seller: 'someone',
  });
  const put = (session, clock, listings) => {
    session.tradeState.results.gloves = { at: clock.t, listings, deals: [] };
    session._rerankDeals();
  };

  test('craft cost: the shipped prices put the cheap orbs below an Exalted Orb', () => {
    const p = shippedOrbPrices.prices;
    assert.ok(p['Orb of Transmutation'] < 1, 'an Orb of Transmutation costs less than an Exalted Orb');
    assert.ok(p['Orb of Augmentation'] < 1, 'an Orb of Augmentation costs less than an Exalted Orb');
    assert.ok(p['Regal Orb'] <= 1, 'a Regal Orb costs no more than an Exalted Orb');
    assert.deepEqual(validateOrbPrices(shippedOrbPrices), []);

    // Ryan's bow, white to Rare with no Exalted Orb used yet, must not read as several Exalted Orbs.
    const { session } = ready({ orbPrices: shippedOrbPrices });
    session.onClipboardText(glovesText('Normal', []));
    session.coachStart('ladder');
    session.onClipboardText(glovesText('Magic', ['hale']));
    session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
    session.onClipboardText(glovesText('Rare', RARE3));
    const spent = session.getState().coach.cost.spent;
    assert.ok(spent.total < 2, `three cheap orbs came to ${spent.total} Exalted Orbs`);
    assert.equal(spent.say, 'Spent so far: about 1 Exalted Orb (1 Orb of Transmutation, 1 Orb of Augmentation and 1 Regal Orb).');
  });

  test('craft cost: what an item has cost so far is counted from one copy to the next', () => {
    const { session } = ready();
    session.onClipboardText(glovesText('Normal', []));
    let c = coach(session).cost;
    assert.equal(coach(session).first.verdict, 'craft');
    assert.equal(c.spent, null, 'nothing spent on an item only just copied');
    assert.equal(c.next.name, 'Orb of Transmutation');
    assert.equal(c.next.say, `The next orb costs ${sayAmount(P('Orb of Transmutation'))}.`);
    assert.equal(c.finish.total, P('Orb of Transmutation') + P('Orb of Augmentation') + P('Regal Orb') + 3);
    assert.equal(c.finish.say, `Filling every empty Modifier costs ${sayAmount(c.finish.total)}.`);
    assert.equal(c.prices.asOf, orbPricesFile.asOf);

    // A recipe is started on it: from here the white item is being crafted on, not just looked at.
    session.coachStart('ladder');
    session.onClipboardText(glovesText('Magic', ['hale']));
    c = coach(session).cost;
    assert.equal(c.spent.total, P('Orb of Transmutation'));
    assert.equal(c.spent.say, `Spent so far: ${sayAmount(P('Orb of Transmutation'))} (1 Orb of Transmutation).`);
    assert.equal(c.finish.say, `Filling every empty Modifier costs ${sayAmount(c.finish.total)} more.`);

    session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
    session.onClipboardText(glovesText('Rare', RARE3));
    c = coach(session).cost;
    assert.equal(coach(session).first.verdict, 'craft');
    const threeOrbs = P('Orb of Transmutation') + P('Orb of Augmentation') + P('Regal Orb');
    assert.ok(Math.abs(c.spent.total - threeOrbs) < 1e-9);
    assert.equal(c.spent.say, `Spent so far: ${sayAmount(threeOrbs)} (1 Orb of Transmutation, 1 Orb of Augmentation and 1 Regal Orb).`);
    assert.equal(c.finish.total, 3);
    assert.equal(c.next.name, 'Exalted Orb');

    // Copying it again unchanged costs nothing more.
    session.onClipboardText(glovesText('Rare', RARE3));
    assert.equal(coach(session).cost.spent.total, 6);

    // A Chaos Orb: one swap seen, however many were used.
    session.onClipboardText(glovesText('Rare', ['hale', 'pupil', 'speed']));
    c = coach(session).cost;
    assert.equal(c.spent.total, 6 + 50);
    assert.match(c.spent.say, /^Spent so far: at least about 56 Exalted Orbs \(.* and 1 Chaos Orb\)\.$/);

    // Another item: the count starts again.
    session.onClipboardText(glovesText('Rare', ['hale', 'cobalt'], { base: 'Furtive Wraps' }));
    assert.equal(coach(session).cost.spent, null);
  });

  test('craft cost: the lines can be switched off, and are on to begin with in every preset', () => {
    const { session } = ready();
    assert.equal(session.getState().settings.show.costs, true);
    for (const preset of overlayPresets.presets) assert.notEqual((preset.sets.show || {}).costs, false, preset.id);
    session.setSettings({ show: { costs: false } });
    assert.equal(session.getState().settings.show.costs, false);
    const again = makeSession({ saved: { settings: { show: { costs: 'no' } } } });
    assert.equal(again.session.getState().settings.show.costs, true, 'a value that is not a switch is put right');
  });

  test('craft cost: the player can start the count again', () => {
    const { session } = ready();
    session.onClipboardText(glovesText('Normal', []));
    session.coachStart('ladder');
    session.onClipboardText(glovesText('Magic', ['hale']));
    assert.equal(coach(session).cost.spent.total, 1);
    session.craftReset();
    assert.equal(coach(session).cost.spent, null);
    session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
    assert.equal(coach(session).cost.spent.total, 1, 'counting goes on from the reset');
    // Importing the build again (after putting new gear on, say) does not lose the count.
    session.importBuild(sampleBuild);
    assert.equal(coach(session).cost.spent.total, 1);
  });

  test('craft cost: with the Essence recipe running, Magic to Rare is an Essence', () => {
    const { session } = ready();
    session.onClipboardText(glovesText('Magic', ['hale']));
    session.coachStart('essence');
    assert.deepEqual(coach(session).cost.finish.orbs.map((o) => o.name), ['Essence', 'Exalted Orb']);
    session.onClipboardText(glovesText('Rare', ['hale', 'cobalt']));
    const c = coach(session).cost;
    assert.deepEqual(c.spent.orbs.map((o) => o.name), ['Essence']);
    assert.equal(c.next.name, 'Exalted Orb');
  });

  test('craft cost: a plain copy gets no finishing cost, and does not lose a count under way', () => {
    const { session } = ready();
    session.onClipboardText('Item Class: Gloves\nRarity: Rare\nStorm Grasp\nLinen Wraps\n--------\nEnergy Shield: 14\n--------\nItem Level: 40\n--------\n+18 to maximum Life\n+6 to Intelligence');
    // The coach names no orb for a Rare he cannot see the empty Modifiers of, so there is no cost to give.
    assert.equal(coach(session).first.verdict, 'craft');
    assert.equal(coach(session).first.use, null);
    assert.equal(coach(session).cost, null);
    session.onClipboardText(glovesText('Magic', ['hale']));
    session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
    assert.equal(coach(session).cost.spent.total, 1);
    session.onClipboardText('Item Class: Gloves\nRarity: Magic\nHale Linen Wraps of the Pupil\n--------\nEnergy Shield: 14\n--------\nItem Level: 40\n--------\n+18 to maximum Life\n+6 to Intelligence');
    assert.equal(coach(session).cost.spent.total, 1, 'what was counted up to the last full copy still stands');
    assert.equal(coach(session).cost.next.name, 'Regal Orb');
    assert.equal(coach(session).cost.finish, null);
    assert.equal(coach(session).cost.needAdvanced, true);
    session.onClipboardText(glovesText('Rare', RARE3));
    assert.equal(coach(session).cost.spent.total, 5, 'one Orb of Augmentation and one Regal Orb, the plain copy between them left alone');
  });

  test('craft cost: nothing is shown for an item not worth crafting on that nothing was spent on', () => {
    const { session } = ready();
    session.onClipboardText(fx.BOW_ADVANCED.replace('Item Level: 80', 'Item Level: 80\n--------\nCorrupted'));
    assert.equal(coach(session).first.verdict, 'skip');
    assert.equal(coach(session).cost, null);
    assert.equal(coach(session).market, null);
  });

  test('craft cost: an item that now beats what is worn shows what it cost, and no more orbs', () => {
    const { session, clock } = ready();
    session.onClipboardText(glovesText('Magic', ['hale']));
    put(session, clock, [deal(2)]);
    session.onClipboardText(STRONG);
    const c = coach(session);
    assert.equal(c.first.verdict, 'done');
    assert.deepEqual(c.cost.spent.orbs.map((o) => `${o.count} ${o.name}`), ['1 Orb of Augmentation', '1 Regal Orb']);
    assert.equal(c.cost.next, null);
    assert.equal(c.cost.finish, null);
    assert.equal(c.market, null, 'nothing to weigh once it is finished');
  });

  test('orb prices: the player’s own prices are kept clean and change the sums', () => {
    const { session, saved } = ready();
    session.setSettings({ orbPrices: { 'Regal Orb': 2, 'Orb of Augmentation': -5, 'Orb of Nonsense': 3, 'Exalted Orb': 7, 'Chaos Orb': 40 } });
    assert.deepEqual(session.getState().settings.orbPrices, { 'Regal Orb': 2 }, 'a Chaos Orb is priced by its exchange rate, in one place');
    assert.deepEqual(saved().settings.orbPrices, { 'Regal Orb': 2 });
    session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
    let c = coach(session).cost;
    assert.equal(c.next.each, 2);
    assert.equal(c.prices.yours, 1);
    assert.deepEqual(c.prices.list.find((o) => o.name === 'Regal Orb'), { name: 'Regal Orb', each: 2, shipped: 4, yours: true });
    assert.equal(c.prices.list.some((o) => o.name === 'Exalted Orb'), false, 'the unit is not a price to change');
    assert.deepEqual(c.prices.list.find((o) => o.name === 'Chaos Orb'), { name: 'Chaos Orb', each: 50, shipped: 50, yours: false, rate: 'chaos' });
    session.setSettings({ rates: { chaos: 61 } });
    assert.equal(coach(session).cost.prices.list.find((o) => o.name === 'Chaos Orb').each, 61);
    // Back to the shipped figure.
    session.setSettings({ orbPrices: { 'Regal Orb': null } });
    assert.deepEqual(session.getState().settings.orbPrices, {});
    c = coach(session).cost;
    assert.equal(c.next.each, 4);
    // A settings file from before, or one edited by hand, is put right as it is read.
    const again = makeSession({ saved: { settings: { orbPrices: ['x'] } } });
    assert.deepEqual(again.session.getState().settings.orbPrices, {});
    session.setSettings({ orbPrices: 'cheap' });
    assert.deepEqual(session.getState().settings.orbPrices, {});
  });

  test('craft or buy: the cost of going on is set against the cheapest better listing Rook has found', () => {
    const { session, clock } = ready();
    session.onClipboardText(glovesText('Rare', RARE3));
    assert.equal(coach(session).first.verdict, 'craft');
    let m = coach(session).market;
    assert.equal(m.state, 'none');
    assert.equal(m.slot, 'gloves');
    assert.equal(m.headline, 'Craft or buy?');
    assert.equal(m.say, 'Rook has not searched the market for your gloves yet, so he cannot say whether buying is cheaper.');
    assert.equal(m.verdict, null);

    put(session, clock, [deal(12), deal(2), deal(0.5, false)]);
    m = coach(session).market;
    assert.equal(m.state, 'found');
    assert.equal(m.price, 2);
    assert.equal(m.at, clock.t);
    assert.equal(m.verdict, 'buy');
    assert.equal(m.headline, 'Buying is cheaper.');
    assert.equal(m.say, 'An upgrade for your gloves is listed from 2 Exalted Orbs. Filling this one costs about 3 Exalted Orbs, and what it rolls is chance.');

    put(session, clock, [deal(12), deal(40)]);
    m = coach(session).market;
    assert.equal(m.verdict, 'craft');
    assert.equal(m.headline, 'Crafting is cheaper.');
    assert.equal(m.say, 'The cheapest upgrade for your gloves Rook found costs 12 Exalted Orbs. Filling this one costs about 3 Exalted Orbs, though what it rolls is chance.');

    put(session, clock, [deal(1, false)]);
    m = coach(session).market;
    assert.equal(m.state, 'nothing');
    assert.equal(m.headline, 'Rook found nothing better for sale.');
    assert.equal(m.say, 'Rook’s last search found nothing better than your gloves, so crafting is the way to try.');
    assert.equal(m.verdict, 'craft');

    put(session, clock, [deal(null)]);
    m = coach(session).market;
    assert.equal(m.state, 'unpriced');
    assert.equal(m.headline, 'Craft or buy?');
    assert.match(m.say, /priced in a currency you have set no rate for/);
    assert.equal(m.verdict, null);

    // The same price either way is called for buying: the bought one is certain.
    put(session, clock, [deal(3)]);
    assert.equal(coach(session).market.verdict, 'buy');

    // A search that failed left nothing to go on.
    session.tradeState.results.gloves = { error: 'The trade site did not answer.' };
    assert.equal(coach(session).market.state, 'none');

    // A ring goes by "your ring", whichever finger Rook compared it with.
    session.onClipboardText('Item Class: Rings\nRarity: Normal\nRuby Ring\n--------\nItem Level: 40');
    m = coach(session).market;
    assert.match(m.slot, /^ring/);
    assert.equal(m.label, 'ring');
    assert.match(m.say, /for your ring yet/);
  });

  test('orb prices: a prices file with mistakes in it is reported, and what is sound in it is still used', () => {
    const made = makeSession({ orbPrices: { asOf: 'last week', prices: { 'Regal Orb': -1, 'Exalted Orb': 1, 'Orb of Augmentation': 1, 'Orb of Transmutation': 1 } } });
    made.session.start();
    made.session.importBuild(sampleBuild);
    made.session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
    const c = coach(made.session);
    assert.equal(c.priceProblems.length, 2);
    assert.equal(c.cost.next.say, 'Rook has no price for Regal Orb.');
    assert.match(c.cost.finish.say, /costs about 3 Exalted Orbs, not counting Regal Orb, which Rook has no price for\.$/);
    assert.equal(c.market, null, 'no verdict on half a sum');
    // No file at all: the coach goes on without costs and says why.
    const none = makeSession({ orbPrices: null, orbPricesError: 'The data file orb-prices.json could not be read: Unexpected token' });
    none.session.start();
    none.session.importBuild(sampleBuild);
    none.session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
    assert.equal(coach(none.session).cost, null);
    assert.deepEqual(coach(none.session).priceProblems, ['The data file orb-prices.json could not be read: Unexpected token']);
    assert.deepEqual(coach(ready().session).priceProblems, []);
  });

  test('craft or buy: money already spent does not change the answer', () => {
    const { session, clock } = ready();
    session.onClipboardText(glovesText('Normal', []));
    session.coachStart('ladder');
    session.onClipboardText(glovesText('Magic', ['hale']));
    session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
    session.onClipboardText(glovesText('Rare', RARE3));
    put(session, clock, [deal(5)]);
    const c = coach(session);
    assert.equal(c.cost.spent.total, 6);
    assert.equal(c.market.verdict, 'craft', '3 more to fill it against 5 to buy: the 6 already spent is gone either way');
  });

  test('craft or buy: with the swap recipe running, the next Chaos Orb is the cost of going on', () => {
    const { session, clock } = ready();
    // Every Modifier filled, one of them no use to the build.
    session.onClipboardText(glovesText('Rare', ['hale', 'shield', 'cobalt', 'pupil', 'speed', 'light']));
    session.coachStart('swap');
    put(session, clock, [deal(20)]);
    const c = coach(session);
    assert.equal(c.advice.use, 'Chaos Orb');
    assert.equal(c.cost.next.each, 50);
    assert.equal(c.market.verdict, 'buy');
    assert.equal(c.market.headline, 'Buying is cheaper.');
    assert.equal(c.market.say, 'An upgrade for your gloves is listed from 20 Exalted Orbs. The next orb alone costs about 50 Exalted Orbs.');
    // And the other way: an upgrade dearer than one more try.
    put(session, clock, [deal(80)]);
    assert.equal(coach(session).market.headline, 'Crafting is cheaper.');
    assert.equal(coach(session).market.say, 'The cheapest upgrade for your gloves Rook found costs 80 Exalted Orbs. The next orb costs about 50 Exalted Orbs, though what it rolls is chance.');
  });

  // ------------------------------------------------ from the independent review of 0.15.0 (fixed in 0.15.1)

  test('review: identifying an item, or copying something that is not gear, counts nothing', () => {
    const { session } = ready();
    session.onClipboardText('Item Class: Gloves\nRarity: Rare\nLinen Wraps\n--------\nEnergy Shield: 14\n--------\nItem Level: 40\n--------\nUnidentified');
    session.onClipboardText(glovesText('Rare', ['hale', 'pupil', 'cobalt', 'speed']));
    assert.equal(coach(session).cost.spent, null, 'the Modifiers were on it all along');
    // A white Waystone, then a Magic one.
    session.onClipboardText('Item Class: Waystones\nRarity: Normal\nWaystone (Tier 5)\n--------\nItem Level: 40');
    session.onClipboardText('Item Class: Waystones\nRarity: Magic\nHale Waystone (Tier 5)\n--------\nItem Level: 40\n--------\n' + MOD_TEXT.hale);
    assert.equal(coach(session).cost, null);
  });

  test('review: another drop of the same base is not the item being crafted', () => {
    const { session } = ready();
    session.onClipboardText(glovesText('Normal', []));
    session.onClipboardText(glovesText('Rare', ['hale', 'pupil', 'cobalt', 'speed']));
    assert.equal(coach(session).cost.spent, null, 'a white item and a Rare of its base, four Modifiers apart');
    // A count under way is not carried onto a look-alike copied plainly, or onto a Unique.
    session.onClipboardText(glovesText('Rare', RARE3));
    session.onClipboardText(glovesText('Rare', [...RARE3, 'speed']));
    assert.equal(coach(session).cost.spent.total, 1);
    session.onClipboardText('Item Class: Gloves\nRarity: Rare\nDoom Clutch\nLinen Wraps\n--------\nEnergy Shield: 14\n--------\nItem Level: 40\n--------\n+18 to maximum Life\n+6 to Intelligence');
    assert.equal((coach(session).cost || {}).spent || null, null, 'another Rare, by its name');
    session.onClipboardText(glovesText('Rare', [...RARE3, 'speed']));
    assert.equal(coach(session).cost.spent, null, 'and the count was let go, not kept for later');
  });

  test('review: a search that failed, or stopped part way with nothing better, is not "nothing for sale"', () => {
    const { session, clock } = ready();
    session.onClipboardText(glovesText('Rare', RARE3));
    // The shape a failed search really leaves behind.
    session.tradeState.results.gloves = { at: clock.t, deals: [], listings: [], error: 'The trade site refused the search: Service unavailable' };
    let m = coach(session).market;
    assert.equal(m.state, 'none');
    assert.equal(m.verdict, null);
    assert.equal(m.say, 'Rook’s last search for your gloves did not finish, so he cannot say whether buying is cheaper.');
    put(session, clock, [deal(1, false)]);
    session.tradeState.results.gloves.partial = true;
    m = coach(session).market;
    assert.equal(m.state, 'none');
    assert.equal(m.verdict, null);
    // Part of a search that did find an upgrade is still an upgrade found.
    put(session, clock, [deal(2)]);
    session.tradeState.results.gloves.partial = true;
    assert.equal(coach(session).market.verdict, 'buy');
  });

  test('review: the buying line does not say "more" of a sum that is not on top of anything', () => {
    const { session, clock } = ready();
    session.onClipboardText(glovesText('Rare', RARE3));
    put(session, clock, [deal(2)]);
    assert.equal(coach(session).market.say, 'An upgrade for your gloves is listed from 2 Exalted Orbs. Filling this one costs about 3 Exalted Orbs, and what it rolls is chance.');
  });

  test('review: when the coach says to stop and names no orb, no cost of going on is given', () => {
    const { session, clock } = ready();
    // Three Modifiers, none of them any use to the build: the ladder says more Exalted Orbs will not fix that.
    const junk = glovesText('Rare', ['light']).replace(MOD_TEXT.light, [MOD_TEXT.light, '{ Suffix Modifier "of Thorns" (Tier: 3) }\n12(10-14) to Thorns damage', '{ Prefix Modifier "Glinting" (Tier: 2) }\n8(6-9)% increased Rarity of Items found'].join('\n'));
    session.onClipboardText(junk);
    session.coachStart('ladder');
    put(session, clock, [deal(30)]);
    const c = coach(session);
    assert.equal(c.advice.use || null, null);
    assert.equal(c.cost, null);
    assert.equal(c.market, null);
  });

  test('review: an over-full Rare copied with Ctrl+Alt+C is not told to copy with Ctrl+Alt+C', () => {
    const { session } = ready();
    const seven = glovesText('Rare', ['hale', 'shield', 'cobalt', 'pupil', 'speed', 'light']) + '\n{ Suffix Modifier "of Thorns" (Tier: 3) }\n12(10-14) to Thorns damage';
    session.onClipboardText(seven);
    session.coachStart('swap');
    const c = coach(session).cost;
    assert.equal(c.next.name, 'Chaos Orb');
    assert.equal(c.needAdvanced, false);
    assert.equal(c.finish, null);
  });

  test('review: a prices file that cannot be read does not cost the player their own prices', () => {
    const first = ready();
    first.session.setSettings({ orbPrices: { 'Regal Orb': 2, Essence: 3 } });
    // The next start, with a slip in the file the player is invited to edit.
    for (const broken of [null, { asOf: '2026-11-21', prices: 'cheap' }, { asOf: '2026-11-21', prices: 7 }]) {
      const bad = makeSession({ saved: first.saved(), orbPrices: broken, orbPricesError: broken ? undefined : 'could not be read' });
      bad.session.start();
      assert.deepEqual(bad.session.getState().settings.orbPrices, { 'Regal Orb': 2, Essence: 3 });
      bad.session.setSettings({ chattiness: 'quiet' });
      assert.deepEqual(bad.saved().settings.orbPrices, { 'Regal Orb': 2, Essence: 3 });
      bad.session.importBuild(sampleBuild);
      bad.session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
      assert.ok(bad.session.getState().coach.priceProblems.length >= 1);
    }
    // And a very small price of one's own is kept as a price, not rounded away to Rook's.
    first.session.setSettings({ orbPrices: { 'Regal Orb': 0.004 } });
    assert.equal(first.session.getState().settings.orbPrices['Regal Orb'], 0.01);
  });

  test('review: a recipe with no rules does not stop items being read', () => {
    const recipes = JSON.parse(JSON.stringify(recipesFile));
    delete recipes.recipes.find((r) => r.id === 'fill').rules;
    const made = makeSession({ recipes });
    made.session.start();
    made.session.importBuild(sampleBuild);
    made.session.onClipboardText(glovesText('Rare', RARE3));
    made.session.coachStart('fill');
    assert.doesNotThrow(() => made.session.onClipboardText(glovesText('Rare', [...RARE3, 'speed'])));
    assert.doesNotThrow(() => made.session.getState());
  });

  test('review: "of them yours" counts the prices on show', () => {
    const { session } = ready();
    session.setSettings({ rates: { chaos: 61, divine: 500 }, orbPrices: { 'Regal Orb': 2 } });
    session.onClipboardText(glovesText('Magic', ['hale', 'pupil']));
    const p = coach(session).cost.prices;
    assert.equal(p.yours, 2);
    assert.equal(p.list.filter((o) => o.yours).length, 2);
    assert.equal(p.allYours, false);
    session.setSettings({ orbPrices: { 'Orb of Transmutation': 1, 'Orb of Augmentation': 1, Essence: 2 } });
    assert.equal(coach(session).cost.prices.allYours, true);
  });
}

// ---------------------------------------------------------------- from the independent review of 0.14.0 (fixed in 0.15.1)

{
  const areaLines = (code, name, level = 30) => [`2026/11/12 13:10:00 1 2caa22da [DEBUG Client 1] Generating level ${level} area "${code}" with seed 1`, `2026/11/12 13:10:01 1 7fbd122f [INFO Client 1] [SCENE] Set Source [${name}]`];
  // The sample character as Path of Building saves it with its setting left alone: the full 60% off, every total 40 lower.
  const DEFAULT_FILE = sampleBuild.replace(/<Input name="resistancePenalty"[^>]*\/>/, '')
    .replace('stat="FireResist" value="41"', 'stat="FireResist" value="1"')
    .replace('stat="LightningResist" value="58"', 'stat="LightningResist" value="18"')
    .replace('stat="ColdResist" value="75"', 'stat="ColdResist" value="41"').replace(/<PlayerStat stat="ColdResistOverCap"[^>]*\/>/, '');
  const atLevel = (xml, n) => { const out = xml.replace('<Build level="39"', `<Build level="${n}"`); assert.notEqual(out, xml); return out; };
  const resists = (session) => session.getState().checklist.lines.find((l) => l.id === 'resists');
  const started = (extra) => { const made = makeSession(extra); made.session.start(); return made; };
  const { nextStep, penaltyFor, inGameResists } = require('../src/core/resists');
  const { importBuild: readBuildXml } = require('../src/core/pob-import');
  const { checklist: runChecklist } = require('../src/core/checklist');
  const fs = require('fs');
  const path = require('path');

  test('review: the penalty is the furthest the character has got, not the area it stands in', () => {
    // An endgame character walking through Act 1.
    let { session } = started();
    session.importBuild(atLevel(DEFAULT_FILE, 90));
    session.onLogLines(areaLines('G1_town', 'Clearfell Encampment', 1));
    assert.deepEqual([session._penalty().pob, session._penalty().game], [-60, -60]);
    assert.equal(resists(session).note, null);
    assert.match(resists(session).text, /^Fire 1%, Cold 41%, Lightning 18%\./);

    // A levelling character going back for a reward it passed.
    ({ session } = started());
    session.importBuild(sampleBuild); // level 39, saved with 20% off
    session.onLogLines(areaLines('G3_town', 'Ziggurat Encampment', 30));
    assert.equal(session._penalty().game, -20);
    session.onLogLines(areaLines('G1_2', 'Clearfell', 2));
    assert.equal(session._penalty().game, -20);
    assert.match(resists(session).text, /^Fire 41%, Lightning 58%\. You want at least 75% of each\./, 'and the target is still Act 3’s');

    // A level ahead of its act is not taken for the next act.
    ({ session } = started());
    session.importBuild(atLevel(sampleBuild, 47));
    session.onLogLines(areaLines('G3_town', 'Ziggurat Encampment', 30));
    assert.equal(session._penalty().game, -20);
  });

  test('review: how far a character has got is remembered, and not passed on to a new character', () => {
    const first = started();
    first.session.importBuild(sampleBuild); // level 39: Act 3 by its level
    first.session.onLogLines(areaLines('G4_town', 'Kingsmarch', 45));
    assert.equal(first.session._penalty().game, -30);
    first.session.onLogLines(areaLines('G1_town', 'Clearfell Encampment', 1));
    assert.equal(first.session._penalty().game, -30);
    // After a restart, before the game's log says where the character is.
    const again = started({ saved: first.saved() });
    assert.equal(again.session._penalty().game, -30);
    // In maps at level 62, then in the hideout: the same penalty in both.
    const mapper = started();
    mapper.session.importBuild(atLevel(DEFAULT_FILE, 62));
    mapper.session.onLogLines(areaLines('MapCrypt', 'Crypt', 66));
    assert.equal(mapper.session._penalty().game, -60);
    mapper.session.onLogLines(areaLines('HideoutFelled', 'Felled Hideout', 1));
    assert.equal(mapper.session._penalty().game, -60);
    // A new character on the same install does not inherit the endgame.
    const fresh = started({ saved: mapper.saved() });
    fresh.session.importBuild(atLevel(DEFAULT_FILE, 5));
    assert.equal(fresh.session._penalty().game, 0);
  });

  test('review: a guide keeps the penalty it was saved with across a restart', async () => {
    const guideXml = fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-guide.xml'), 'utf8')
      .replace('stat="FireResist" value="75"', 'stat="FireResist" value="50"')
      .replace('</Build>', '</Build>\n<Config activeConfigSet="1"><ConfigSet id="1" title="Default"><Input name="resistancePenalty" number="-20"/></ConfigSet></Config>');
    const first = started();
    first.session.importBuild(sampleBuild);
    await first.session.importGuide(encodePobCode(guideXml));
    const fire = (session) => session.getState().guide.totals.find((t) => t.label === 'Fire Resistance').guide;
    assert.equal(fire(first.session), 50);
    const again = started({ saved: first.saved() });
    assert.equal(fire(again.session), 50);
  });

  test('review: a build saved by an older Rook is not corrected on a guess', () => {
    const old = readBuildXml(sampleBuild);
    delete old.config;
    const { session } = started({ saved: { build: old } });
    assert.equal(session._penalty().pob, null);
    const line = resists(session);
    assert.match(line.text, /^Fire 41%, Lightning 58%\./, 'shown as the file has them');
    assert.equal(line.note, 'This build was imported by an older Rook, so he cannot tell which Resistance penalty its totals were worked out with. Import it again and he will show them as the game does.');
    assert.equal(line.ahead, null);
    // Imported again, it is corrected like any other.
    session.importBuild(DEFAULT_FILE);
    assert.equal(session._penalty().pob, -60);
    assert.match(resists(session).note, /^Path of Building took 60% off/);
  });

  test('review: suggested weights follow the Resistances as the penalty grows', () => {
    const { session } = started();
    session.importBuild(atLevel(DEFAULT_FILE, 30)); // Act 2 by its level: 10% lost, Fire 51%
    session.onLogLines(areaLines('G2_town', 'The Ardura Caravan', 20));
    assert.ok(session.getState().weightNotes.some((n) => /Fire Resistance is 51%/.test(n)));
    session.onLogLines(areaLines('G3_town', 'Ziggurat Encampment', 30));
    const notes = session.getState().weightNotes;
    assert.ok(notes.some((n) => /Fire Resistance is 41%/.test(n)), notes.join(' | '));
    assert.ok(notes.some((n) => /Lightning Resistance is 58%/.test(n)), notes.join(' | '));
    // Weights the player set by hand are left alone.
    const mine = started();
    mine.session.importBuild(atLevel(DEFAULT_FILE, 30));
    mine.session.onLogLines(areaLines('G2_town', 'The Ardura Caravan', 20));
    const row = mine.session.getState().weightRows.find((r) => /fire resistance/i.test(r.key));
    mine.session.setWeight(row.key, 9);
    mine.session.onLogLines(areaLines('G3_town', 'Ziggurat Encampment', 30));
    assert.equal(mine.session.getState().weights[row.key], 9);
  });

  test('review: listings are scored again when what the character is short of changes, penalty or no', () => {
    // Act 4 to Act 5: the same 30% lost, but more Life is asked for.
    const { session } = started();
    session.importBuild(atLevel(DEFAULT_FILE, 50));
    session.onLogLines(areaLines('G4_town', 'Kingsmarch', 50));
    const lifeNeed = () => session.getState().needs.find((n) => n.label === 'Life');
    const was = lifeNeed() ? lifeNeed().target : null;
    session.tradeState.results.gloves = { at: 1, listings: [], deals: [], tags: {}, rev: 0 };
    session.onLogLines(areaLines('G5_town', 'A Town in Act 5', 52));
    const now = lifeNeed() ? lifeNeed().target : null;
    assert.notEqual(now, was, 'the target moved');
    assert.ok(session.tradeState.results.gloves.rev > 0, 'so what was found is scored afresh');
  });

  test('review: the Damage line counts Modifiers, not kinds of Modifier', () => {
    const base = { level: 40, data: checklistData, stages: leveling.stages, stats: {} };
    const damage = (o) => runChecklist({ ...base, ...o }).lines.find((l) => l.id === 'damage');
    const stat = (key, group, value = 30) => ({ key, value, group });
    // Two Modifiers that say the same thing are two Modifiers.
    let d = damage({ style: 'attack', act: 'act3', worn: (s) => (s === 'weapon1' ? { name: 'Doom Smasher', stats: [stat('#% increased physical damage', 0), stat('#% increased physical damage', 1)] } : null) });
    assert.equal(d.pass, true);
    assert.match(d.text, /has 2 Modifiers that add damage/);
    // One Modifier with two lines is one Modifier.
    d = damage({ style: 'attack', act: 'act3', worn: (s) => (s === 'weapon1' ? { name: 'Doom Smasher', stats: [stat('#% increased physical damage', 0), stat('adds # to # physical damage', 0)] } : null) });
    assert.equal(d.pass, false);
    assert.match(d.text, /has 1 Modifier that adds damage/);
    // A wand and a focus with the same Modifier each.
    const spell = { stats: [stat('#% increased spell damage', 0)] };
    d = damage({ style: 'spell', act: 'act4', worn: (s) => (s === 'weapon1' ? { name: 'Ashen Wand', ...spell } : s === 'weapon2' ? { name: 'Focus', ...spell } : null) });
    assert.equal(d.pass, true);
    assert.match(d.text, /have 2 Modifiers that add spell damage/);
    // The minion wording speaks of minions.
    d = damage({ style: 'minion', act: 'act4', worn: (s) => (s === 'weapon1' ? { name: 'Bone Sceptre', stats: [] } : null) });
    assert.match(d.fix, /minion/i);
    assert.doesNotMatch(d.fix, /spell/i);
  });

  test('review: the step after Act 4 is warned of, and the wording does not overstate', () => {
    const step = nextStep(checklistData, 'act4', 52, leveling.stages);
    assert.equal(step.loss, 10);
    assert.equal(step.where, 'Around level 54, the campaign');
    assert.equal(nextStep(checklistData, 'act5', 55, leveling.stages).where, 'Around level 60, the campaign');
    assert.equal(nextStep(checklistData, 'endgame', 80, leveling.stages), null);
    assert.equal(penaltyFor(checklistData, 'act4', 52), -30);
    const run = (penalty) => runChecklist({ level: 10, act: 'act1', data: checklistData, stages: leveling.stages, worn: () => null, penalty,
      stats: { FireResist: 32, ColdResist: 35, LightningResist: 60 } }).lines.find((l) => l.id === 'resists');
    // In Act 1 nothing has been taken yet, so the first loss is not "another".
    assert.equal(run({ pob: 0, game: 0, next: { loss: 10, where: 'Act 2' } }).ahead, 'Act 2 takes 10% from each: Fire and Cold would then be under 30%.');
    assert.match(run({ pob: -10, game: -10, next: { loss: 10, where: 'Act 3' } }).ahead, /^Act 3 takes another 10% from each/);
    // With no word from the game's log, the loss so far is a reading from the character's level, and said as one.
    assert.equal(run({ pob: -60, game: -20, guessed: true, next: null }).note, 'Path of Building took 60% off your Resistances for the campaign’s penalty; going by your level you have lost about 20% so far, so Rook has put 40% back.');
    assert.equal(run({ pob: -60, game: -20, next: null }).note, 'Path of Building took 60% off your Resistances for the campaign’s penalty; you have lost 20% so far, so Rook has put 40% back.');
  });

  test('review: small readings of the build file', () => {
    // An empty setting is no setting.
    const blank = sampleBuild.replace(/<Input name="resistancePenalty"[^>]*\/>/, '<Input name="resistancePenalty" number=""/>');
    assert.notEqual(blank, sampleBuild);
    assert.equal(readBuildXml(blank).config.resistancePenalty, -60);
    // A maximum above 75 with nothing past it: the total shown is that maximum.
    const raised = inGameResists({ FireResist: 78 }, -60, -20);
    assert.deepEqual([raised.FireResist, raised.FireResistOverCap], [78, 40]);
    const under = inGameResists({ FireResist: 60 }, -60, -20);
    assert.deepEqual([under.FireResist, under.FireResistOverCap], [75, 25]);
  });

  test('review: the guide comparison says when its Resistances were re-based', async () => {
    const { session } = started();
    session.importBuild(sampleBuild);
    await session.importGuide(encodePobCode(fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-guide.xml'), 'utf8')));
    assert.equal(session.getState().guide.resistsRebased, true, 'the guide was saved with 60% off; the character has lost 20%');
  });
}

// ---------------------------------------------------------------- staged guides: the plan and the switch (0.16.0)

{
  const fs = require('fs');
  const path = require('path');
  const { carryOver, makeGuide: makeGuideOf } = require('../src/core/guide');
  const { importBuild: readBuildXml } = require('../src/core/pob-import');
  const GUIDE = fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-guide.xml'), 'utf8');
  const code = (xml) => encodePobCode(xml);
  const started = (extra) => { const made = makeSession(extra); made.session.start(); made.session.importBuild(sampleBuild); return made; };
  const slotOf = (session, key) => session.getState().slots.find((s) => s.key === key);
  const levelUp = (n) => [`2026/11/12 20:10:00 111 aa [INFO Client 1] : Wrenna (Ranger) is now level ${n}`];

  test('carry-over: what a worn item is worth to the next build', () => {
    const next = makeGuideOf(readBuildXml(GUIDE), leveling.stages);
    const key = next.pieces.find((p) => p.key);
    const rare = next.pieces.find((p) => !p.key);
    assert.ok(key && rare, 'the sample guide has both');
    // The next build's own Unique, worn already.
    assert.deepEqual(carryOver(next, key.slot, key.item), { label: 'key', wants: null });
    // Something else where the next build wears a Unique.
    assert.deepEqual(carryOver(next, key.slot, { name: 'Plain Thing', baseType: 'X', rarity: 'Rare', itemClass: key.item.itemClass, stats: [] }), { label: 'stage', wants: key.item.name });
    // A Rare with most of the stats the next build's Rare has: a judgement, and it carries.
    assert.equal(carryOver(next, rare.slot, { ...rare.item, name: 'Mine' }).label, 'carries');
    // A Rare with none of them does not.
    assert.equal(carryOver(next, rare.slot, { name: 'Mine', rarity: 'Rare', itemClass: rare.item.itemClass, stats: [{ key: '#% increased light radius', value: 10 }] }).label, 'stage');
    // A slot the next build leaves empty, nothing worn, no next build.
    assert.deepEqual(carryOver({ pieces: [] }, 'gloves', rare.item), { label: 'stage', wants: null, empty: true });
    assert.equal(carryOver(next, rare.slot, null), null);
    assert.equal(carryOver(null, rare.slot, rare.item), null);
  });

  test('staged guides: a next build is added beside the guide, with the level it takes over at', async () => {
    const { session } = started();
    await assert.rejects(() => session.importGuide(code(GUIDE), { as: 'next' }), /Take a guide for now first/);
    await session.importGuide(code(sampleBuild));
    const first = session.getState().guide.title;
    assert.equal(session.getState().guide.switch, null);
    await session.importGuide(code(GUIDE), { as: 'next' });
    const g = session.getState().guide;
    assert.equal(g.title, first, 'the guide for now stays the guide');
    assert.equal(g.switch.from, 65, 'from maps onward, until the player says otherwise');
    assert.equal(g.switch.level, 39);
    assert.equal(g.switch.away, 26);
    assert.equal(g.switch.due, false);
    assert.match(g.switch.title, /Deadeye, level 90/);
    assert.equal(g.switch.total, g.switch.pieces.length);
    assert.ok(g.switch.pieces.some((p) => p.key && p.status === 'need'));
    assert.match(g.switch.advice, /^Your next build takes over at level 65, 26 levels away: upgrade freely until then\.$/);
    // Taking another guide for now leaves the next build where it is.
    await session.importGuide(code(sampleBuild));
    assert.equal(session.getState().guide.switch.from, 65);
  });

  test('staged guides: every worn item says whether the next build can use it', async () => {
    const { session } = started();
    await session.importGuide(code(sampleBuild));
    assert.equal(slotOf(session, 'gloves').carry, null, 'no next build, no label');
    await session.importGuide(code(GUIDE), { as: 'next' });
    const gloves = slotOf(session, 'gloves').carry;
    assert.equal(gloves.label, 'stage');
    assert.equal(gloves.text, 'For this build only: your next build wears Threadbare Promise here.');
    // Wearing the next build's own gear: its Uniques are key pieces, its Rares carry over.
    session.importBuild(GUIDE);
    const labels = session.getState().slots.filter((s) => s.carry).map((s) => s.carry.label);
    assert.ok(labels.includes('key') && labels.includes('carries'));
    assert.ok(!labels.includes('stage'));
    assert.equal(slotOf(session, 'gloves').carry.text, 'A key piece of your next build.');
    assert.equal(session.getState().guide.switch.have, session.getState().guide.switch.total);
  });

  test('staged guides: spending advice changes with the distance to the switch', async () => {
    const { session } = started();
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE), { as: 'next' });
    session.setGuideFrom(45);
    assert.match(session.getState().guide.switch.advice, /6 levels away: upgrade freely/);
    session.setGuideFrom(42);
    let s = session.getState().guide.switch;
    assert.equal(s.near, true);
    assert.equal(s.advice, 'Your next build takes over at level 42, 3 levels away: buy only what it can also use.');
    session.setGuideFrom(30);
    s = session.getState().guide.switch;
    assert.equal(s.due, true);
    assert.match(s.advice, /^You are level 39 and your next build is for level 30 on\. .* of its .* pieces are ready/);
    assert.throws(() => session.setGuideFrom('soon'), /level/i);
    session.setGuideFrom(500);
    assert.equal(session.getState().guide.switch.from, 100);
  });

  test('staged guides: "Switch now" decides, and can be undone', async () => {
    const { session, saved } = started();
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE), { as: 'next' });
    session.setKeep('helmet', true);
    const before = session.getState().guide.title;
    session.switchGuide(1);
    let g = session.getState().guide;
    assert.match(g.title, /Deadeye, level 90/);
    assert.equal(g.switch, null, 'nothing after it');
    assert.equal(g.earlier, true);
    assert.notEqual((slotOf(session, 'helmet').kept || {}).source, 'kept', 'choices about the old guide’s pieces do not carry over');
    assert.equal(slotOf(session, 'gloves').carry, null);
    // It is remembered across a restart.
    const again = makeSession({ saved: saved() });
    again.session.start();
    assert.match(again.session.getState().guide.title, /Deadeye, level 90/);
    assert.equal(again.session.getState().guide.earlier, true);
    // And back.
    again.session.switchGuide(-1);
    g = again.session.getState().guide;
    assert.equal(g.title, before);
    assert.equal(g.switch.from, 65);
    assert.throws(() => again.session.switchGuide(-1), /no earlier build/i);
    again.session.switchGuide(1);
    assert.throws(() => again.session.switchGuide(1), /no next build/i);
  });

  test('staged guides: dropping the next build, forgetting everything, and a guide saved by an older Rook', async () => {
    const { session, saved } = started();
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE), { as: 'next' });
    session.dropNextGuide();
    assert.equal(session.getState().guide.switch, null);
    await session.importGuide(code(GUIDE), { as: 'next' });
    session.forgetGuide();
    assert.equal(session.getState().guide, null);
    await session.importGuide(code(GUIDE));
    assert.equal(session.getState().guide.switch, null, 'forgetting took the next build too');
    // The shape 0.15 saved: one guide.
    const old = saved();
    delete old.guides;
    assert.ok(old.guide && old.guide.build);
    const again = makeSession({ saved: old });
    again.session.start();
    assert.match(again.session.getState().guide.title, /Deadeye, level 90/);
    assert.equal(again.session.getState().guide.switch, null);
  });

  test('staged guides: Rook says so once when the level for the next build is reached', async () => {
    const { session } = started();
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE), { as: 'next' });
    session.setGuideFrom(41);
    // Like his other notices it waits as a mark until the character is in town: out in the field here.
    session.onLogLines([`2026/11/12 13:10:00 1 2caa22da [DEBUG Client 1] Generating level 40 area "G3_2" with seed 1`, `2026/11/12 13:10:01 1 7fbd122f [INFO Client 1] [SCENE] Set Source [Jungle Ruins]`]);
    const waiting = () => session.brain.queue.filter((a) => a.category === 'switchDue');
    session.onLogLines(levelUp(40));
    assert.equal(waiting().length, 0);
    session.onLogLines(levelUp(41));
    assert.equal(waiting().length, 1);
    assert.match(waiting()[0].text, /41/);
    session.onLogLines(levelUp(42));
    assert.equal(waiting().length, 1, 'said once, not at every level after');
    // Moving the level asks again, once.
    session.setGuideFrom(44);
    assert.equal(waiting().length, 0, 'the notice for the old level is not left waiting');
    session.onLogLines(levelUp(43));
    assert.equal(waiting().length, 0);
    session.onLogLines(levelUp(44));
    assert.equal(waiting().length, 1);
  });

  test('staged guides: a missing piece of the next build can be priced, one search at a time', async () => {
    const { session } = started();
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE), { as: 'next' });
    await assert.rejects(() => session.priceSwitchPiece('gloves'), /trade site/i);
    const asked = [];
    session.trade = { scout: async (o) => { asked.push(o); o.onListings([{ id: 'a', price: { amount: 3, currency: 'exalted' }, item: {} }, { id: 'b', price: { amount: 1, currency: 'divine' }, item: {} }, { id: 'c', price: { amount: 5, currency: 'exalted' }, item: {} }]); return { url: 'u', total: 3 }; } };
    await session.priceSwitchPiece('gloves');
    assert.equal(asked.length, 1);
    assert.match(JSON.stringify(asked[0].body), /Threadbare Promise/);
    const piece = session.getState().guide.switch.pieces.find((p) => p.slot === 'gloves');
    assert.equal(piece.price.cost, 3);
    assert.equal(piece.price.text, 'listed from 3 Exalted Orbs; another is priced in a currency you have set no rate for, and may be cheaper');
    assert.match(session.getState().guide.switch.costLine, /^The 1 piece Rook has priced costs about 3 Exalted Orbs\./);
    // Only the next build's Uniques can be looked up by name; a Rare cannot be bought again as the same item.
    const rare = session.getState().guide.switch.pieces.find((p) => !p.key);
    await assert.rejects(() => session.priceSwitchPiece(rare.slot), /Unique/);
    // Nothing listed.
    session.trade = { scout: async () => ({ url: 'u', total: 0 }) };
    await session.priceSwitchPiece('gloves');
    assert.equal(session.getState().guide.switch.pieces.find((p) => p.slot === 'gloves').price.text, 'none listed');
  });

  // ------------------------------------------------ from the independent review of 0.16.0 (fixed in 0.16.1)

  // The guide with its second ring made a Unique, and the player's build wearing that ring on the other finger.
  const item = (xml, id) => xml.match(new RegExp(`<Item id="${id}">[\\s\\S]*?</Item>`))[0];
  const GUIDE_RING = GUIDE.replace(item(GUIDE, 8), item(GUIDE, 8).replace('Rarity: RARE\nRift Coil', 'Rarity: UNIQUE\nThe Quiet Vow'));
  const BUILD_RING = sampleBuild.replace(item(sampleBuild, 7), item(GUIDE_RING, 8).replace('<Item id="8">', '<Item id="7">'));

  test('review: Rook keeps three builds and says so instead of failing', async () => {
    const { session } = started();
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE), { as: 'next' });
    assert.equal(session.getState().guide.canAddNext, true);
    session.switchGuide(1);
    await session.importGuide(code(GUIDE), { as: 'next' });
    session.switchGuide(1);
    assert.equal(session.getState().guide.canAddNext, false);
    await assert.rejects(() => session.importGuide(code(GUIDE), { as: 'next' }), /keeps three builds/);
    assert.equal(session.guideList.length, 3);
    assert.throws(() => session.switchGuide(0), /1 or -1|direction/i);
    assert.throws(() => session.switchGuide('forward'), /1 or -1|direction/i);
  });

  test('review: a Unique the next build wears is a key piece on either finger', async () => {
    assert.notEqual(GUIDE_RING, GUIDE);
    assert.notEqual(BUILD_RING, sampleBuild);
    const { session } = started();
    session.importBuild(BUILD_RING);
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE_RING), { as: 'next' });
    assert.equal(slotOf(session, 'ring1').item.name, 'The Quiet Vow');
    assert.deepEqual(slotOf(session, 'ring1').carry, { label: 'key', text: 'A key piece of your next build.' });
    // The other finger is then judged against the next build's other ring, not told to make way for the Unique.
    assert.doesNotMatch(slotOf(session, 'ring2').carry.text, /The Quiet Vow/);
    const vow = session.getState().guide.switch.pieces.find((p) => p.name === 'The Quiet Vow');
    assert.equal(vow.status, 'have');
  });

  test('review: the checklist and the label on the slot use one rule for a Rare', async () => {
    const { session } = started();
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE), { as: 'next' });
    const g = session.getState();
    for (const piece of g.guide.switch.pieces.filter((p) => !p.key)) {
      const carry = g.slots.find((sl) => sl.key === piece.slot).carry;
      assert.equal(piece.status === 'have', Boolean(carry && carry.label === 'carries'), `${piece.slot}: ${piece.status} against ${carry && carry.label}`);
    }
    // A bow is not a wand, however well the bow scores for the build being played.
    const wandNext = GUIDE.replace(item(GUIDE, 1), item(GUIDE, 1).replace(/Rarity: \w+\n[^\n]+\n[^\n]+/, 'Rarity: RARE\nDoom Song\nAttuned Wand'));
    assert.notEqual(wandNext, GUIDE);
    await session.importGuide(code(wandNext), { as: 'next' });
    const main = session.getState().guide.switch.pieces.find((p) => p.slot === 'weapon1');
    assert.notEqual(main.status, 'have');
    assert.equal(slotOf(session, 'weapon1').carry.label, 'stage');
  });

  test('review: the notice that the level is reached is not lost by closing Rook or by silence', async () => {
    const first = started();
    await first.session.importGuide(code(sampleBuild));
    await first.session.importGuide(code(GUIDE), { as: 'next' });
    first.session.setGuideFrom(41);
    // Out in the field, where notices wait for town.
    first.session.onLogLines(['2026/11/12 20:00:00 1 2caa22da [DEBUG Client 1] Generating level 30 area "G3_3" with seed 1', '2026/11/12 20:00:01 1 7fbd122f [INFO Client 1] [SCENE] Set Source [Jungle Ruins]']);
    first.session.onLogLines(levelUp(41));
    assert.equal(first.session.brain.queue.filter((a) => a.category === 'switchDue').length, 1);
    assert.equal(first.saved().switchSaid, false, 'not marked as said until it is shown');
    // Rook is closed before the next town.
    // Raised means waiting for town or shown outright; which of the two is the notice rules' business.
    const raised = (made) => [
      ...made.session.brain.queue,
      ...made.events.filter((e) => e.type === 'crow').flatMap((e) => e.actions),
    ].filter((a) => a.category === 'switchDue');
    const again = makeSession({ saved: first.saved() });
    again.session.start();
    again.session.onLogLines(levelUp(42));
    const waiting = raised(again);
    assert.equal(waiting.length, 1, 'raised again after the restart');
    assert.match(waiting[0].text, /42/);
    assert.match(waiting[0].text, /41/, 'and it names the level the build was planned from');
    // Shown in town: now it is said, and stays said.
    again.session.onLogLines(['2026/11/12 20:20:00 1 2caa22da [DEBUG Client 1] Generating level 30 area "G3_town" with seed 1', '2026/11/12 20:20:01 1 7fbd122f [INFO Client 1] [SCENE] Set Source [Ziggurat Encampment]']);
    assert.equal(again.saved().switchSaid, true);
    again.session.onLogLines(levelUp(43));
    assert.equal(raised(again).length, 1, 'not raised a second time');
    // Going back to the earlier build does not ask again for the same next build.
    again.session.switchGuide(1);
    again.session.switchGuide(-1);
    assert.equal(again.session.switchSaid, true);

    // Silent when the level is reached: said once Rook may speak again.
    const quiet = started();
    await quiet.session.importGuide(code(sampleBuild));
    await quiet.session.importGuide(code(GUIDE), { as: 'next' });
    quiet.session.setGuideFrom(41);
    quiet.session.setSettings({ chattiness: 'silent' });
    quiet.session.onLogLines(levelUp(41));
    assert.equal(quiet.session.switchSaid, false);
    quiet.session.setSettings({ chattiness: 'normal' });
    quiet.session.onLogLines(levelUp(42));
    assert.equal(raised(quiet).length, 1);
  });

  test('review: the advice at the switch speaks of key pieces only when some are missing', async () => {
    const { session } = started();
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE), { as: 'next' });
    session.setGuideFrom(30);
    assert.match(session.getState().guide.switch.advice, /pieces are ready; get its \d key pieces? first, then switch\.$/);
    // A next build with no Unique in it.
    const plain = GUIDE.replace(/Rarity: UNIQUE/g, 'Rarity: RARE');
    await session.importGuide(code(plain), { as: 'next' });
    const s = session.getState().guide.switch;
    assert.equal(s.pieces.some((p) => p.key), false);
    assert.doesNotMatch(s.advice, /key piece/);
    assert.match(s.advice, /(is|are) ready/);
    // Wearing all of it.
    session.importBuild(GUIDE);
    await session.importGuide(code(GUIDE), { as: 'next' });
    assert.match(session.getState().guide.switch.advice, /All \d+ of its pieces are ready: switch when you like\.$/);
  });

  test('review: a slot the next build leaves empty says so', () => {
    assert.deepEqual(carryOver({ pieces: [] }, 'weapon2', { name: 'Old Shield', rarity: 'Rare', stats: [] }), { label: 'stage', wants: null, empty: true });
    const { session } = started();
    assert.equal(session.getState().slots.every((sl) => sl.carry === null), true);
  });

  test('review: a price found says what it could not compare, and can be looked up again', async () => {
    const { session } = started();
    await session.importGuide(code(sampleBuild));
    await session.importGuide(code(GUIDE), { as: 'next' });
    const offer = (listings) => { session.trade = { scout: async (o) => { o.onListings(listings); return { url: 'u', total: listings.length }; } }; };
    const price = () => session.getState().guide.switch.pieces.find((p) => p.slot === 'gloves').price;
    offer([{ id: 'a', price: { amount: 1, currency: 'divine' }, item: {} }, { id: 'b', price: { amount: 40, currency: 'exalted' }, item: {} }]);
    await session.priceSwitchPiece('gloves');
    assert.equal(price().text, 'listed from 40 Exalted Orbs; another is priced in a currency you have set no rate for, and may be cheaper');
    offer([{ id: 'a', price: null, item: {} }]);
    await session.priceSwitchPiece('gloves');
    assert.equal(price().text, 'listed, but with no price on it');
    assert.equal(price().cost, null);
    offer([{ id: 'a', price: { amount: 0.001, currency: 'exalted' }, item: {} }]);
    await session.priceSwitchPiece('gloves');
    assert.ok(price().cost > 0);
    assert.doesNotMatch(session.getState().guide.switch.costLine, /nothing/);
    // A search that fails leaves the lock free and says why.
    session.trade = { scout: async () => { const e = new Error('The trade site is busy.'); e.name = 'TradeError'; e.status = 429; throw e; } };
    await assert.rejects(() => session.priceSwitchPiece('gloves'), /busy/);
    assert.equal(session.getState().trade.busy, false);
  });

  test('review: a damaged list of guides in the state file is put right, not fatal', () => {
    const good = started();
    const slim = (xml) => { const b = readBuildXml(xml); return { game: b.game, character: b.character, stats: b.stats, equipped: b.equipped, config: b.config }; };
    const A = { build: slim(sampleBuild), source: null, from: 1 };
    const B = { build: slim(GUIDE), source: null, from: 65 };
    const load = (guides) => { const made = makeSession({ saved: { ...good.saved(), guides } }); made.session.start(); return made.session; };
    // A next build with no level, or a senseless one, takes over at 65.
    assert.equal(load({ at: 0, list: [A, { ...B, from: null }] }).getState().guide.switch.from, 65);
    assert.equal(load({ at: 0, list: [A, { ...B, from: -4 }] }).getState().guide.switch.from, 2);
    // An entry that cannot be read is dropped, and the guide for now is still the one that was.
    const shifted = load({ at: 1, list: [null, A, B] });
    assert.match(shifted.getState().guide.title, /level 39/);
    assert.match(shifted.getState().guide.switch.title, /level 90/);
    // Damaged items inside a saved build.
    for (const bad of ['abc', null, 5]) {
      const broken = JSON.parse(JSON.stringify(B));
      broken.build.equipped.gloves = bad === 5 ? 5 : { ...broken.build.equipped.gloves, stats: bad };
      assert.doesNotThrow(() => load({ at: 0, list: [A, broken] }).getState(), `stats ${JSON.stringify(bad)}`);
    }
    for (const junk of ['x', 7, { at: 'two', list: 'none' }, { at: 9, list: [A] }]) assert.doesNotThrow(() => load(junk).getState());
    assert.match(load({ at: 9, list: [A] }).getState().guide.title, /level 39/);
  });
}

// ---------------------------------------------------------------- from the second review of the 0.15.1 fixes (fixed in 0.16.1)

{
  const areaLines = (code, name, level = 30) => [`2026/11/12 13:10:00 1 2caa22da [DEBUG Client 1] Generating level ${level} area "${code}" with seed 1`, `2026/11/12 13:10:01 1 7fbd122f [INFO Client 1] [SCENE] Set Source [${name}]`];
  const levelUp = (name, cls, n) => [`2026/11/12 20:10:00 111 aa [INFO Client 1] : ${name} (${cls}) is now level ${n}`];
  const atLevel = (xml, n) => { const out = xml.replace('<Build level="39"', `<Build level="${n}"`); assert.notEqual(out, xml); return out; };
  const WARRIOR = atLevel(sampleBuild, 92).replace('className="Ranger" ascendClassName="Deadeye"', 'className="Warrior" ascendClassName="Titan"');
  const started = (extra) => { const made = makeSession(extra); made.session.start(); return made; };
  const { nextStep } = require('../src/core/resists');
  const { stepsBetween, sameCopy } = require('../src/core/craft-cost');
  const fs = require('fs');
  const path = require('path');
  const GUIDE = fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-guide.xml'), 'utf8');

  test('review 2: one character’s progress is not passed to the next', () => {
    // The same sitting: an endgame character, then a new build for another one.
    const { session, saved } = started();
    session.importBuild(WARRIOR);
    session.onLogLines(levelUp('Grum', 'Warrior', 92));
    session.onLogLines(areaLines('MapCrypt', 'Crypt', 80));
    assert.equal(session._penalty().game, -60);
    session.importBuild(atLevel(sampleBuild, 20)); // a Ranger: not the character the game's log last named
    session.onLogLines(areaLines('G2_town', 'The Ardura Caravan', 16));
    assert.equal(session._level(), 20);
    assert.equal(session._stageId(), 'act2');
    assert.equal(session._penalty().game, -10);
    // What Grum reached is still Grum's.
    assert.equal(saved().stageReached.Grum, 'endgame');

    // The same class, a second character: its build is far below the level last heard.
    const same = started();
    same.session.importBuild(atLevel(sampleBuild, 92));
    same.session.onLogLines(levelUp('Wrenna', 'Ranger', 92));
    same.session.onLogLines(areaLines('MapCrypt', 'Crypt', 80));
    same.session.importBuild(atLevel(sampleBuild, 20));
    same.session.onLogLines(areaLines('G2_town', 'The Ardura Caravan', 16));
    assert.equal(same.session._level(), 20);
    assert.equal(same.session._penalty().game, -10);
    // A file a few levels behind the character is the same character: the level heard stands.
    const lag = started();
    lag.session.importBuild(atLevel(sampleBuild, 45));
    lag.session.onLogLines(levelUp('Wrenna', 'Ranger', 45));
    lag.session.importBuild(sampleBuild); // an older export, level 39
    assert.equal(lag.session._level(), 45);

    // Across sittings, before the game's log has named anyone.
    const b = started({ saved: { stageReached: { _: 'act3' } } });
    b.session.importBuild(atLevel(sampleBuild, 20));
    b.session.onLogLines(areaLines('G2_1', 'Vastiri Outskirts', 16));
    assert.equal(b.session._penalty().game, -10);
    const c = started({ saved: { stageReached: { _: 'act2' } } });
    c.session.importBuild(atLevel(sampleBuild, 3));
    c.session.onLogLines(areaLines('G1_1', 'The Riverbank', 1));
    assert.equal(c.session._penalty().game, 0);
  });

  test('review 2: learning the character’s name does not lose what it had reached', () => {
    const { session, saved } = started();
    session.importBuild(atLevel(sampleBuild, 20));
    session.onLogLines(areaLines('G2_1', 'Vastiri Outskirts', 16));
    assert.deepEqual(saved().stageReached, { _: 'act2' });
    session.onLogLines(levelUp('Bren', 'Ranger', 21));
    assert.deepEqual(saved().stageReached, { Bren: 'act2' }, 'carried to the name, and no longer left for the next unnamed character');
    session.onLogLines(areaLines('G1_town', 'Clearfell Encampment', 1));
    assert.equal(session._penalty().game, -10);
  });

  test('review 2: a penalty step re-ranks searches made with a guide’s weights, it does not throw them away', async () => {
    const { session, saved } = started();
    session.importBuild(atLevel(sampleBuild, 30));
    await session.importGuide(encodePobCode(GUIDE));
    assert.equal(session.weightsFromGuide, true);
    session.onLogLines(areaLines('G2_town', 'The Ardura Caravan', 20));
    session.tradeState.results.helmet = { at: 1, deals: [], listings: [], mode: 'weighted' };
    const weights = JSON.stringify(session.weights);
    session.onLogLines(areaLines('G3_town', 'Ziggurat Encampment', 30));
    assert.equal(session._penalty().game, -20);
    assert.ok(session.tradeState.results.helmet, 'the search is still there');
    assert.equal(JSON.stringify(session.weights), weights, 'a guide’s weights do not depend on the penalty');
    // With the character's own weights they are redone, and saved.
    const own = started();
    own.session.importBuild(atLevel(sampleBuild, 30));
    own.session.onLogLines(areaLines('G2_town', 'The Ardura Caravan', 20));
    own.session.onLogLines(areaLines('G3_town', 'Ziggurat Encampment', 30));
    assert.deepEqual(own.saved().weights, own.session.weights);
    assert.ok(saved());
  });

  test('review 2: a guide whose penalty setting was never kept is not compared as if it were known', async () => {
    const first = started();
    first.session.importBuild(sampleBuild);
    await first.session.importGuide(encodePobCode(GUIDE));
    assert.equal(first.session.getState().guide.resistsRebased, true);
    assert.equal(first.session.getState().guide.resistsUnknown, false);
    // The shape 0.14.0 to 0.15.0 saved: a guide with no config.
    const old = first.saved();
    for (const entry of old.guides.list) delete entry.build.config;
    delete old.guide.build.config;
    const again = started({ saved: old });
    assert.equal(again.session.getState().guide.resistsRebased, false);
    assert.equal(again.session.getState().guide.resistsUnknown, true);
    // The player's own build of unknown setting: nothing is called like for like.
    const mine = first.saved();
    delete mine.build.config;
    const unknown = started({ saved: mine });
    assert.equal(unknown.session._penalty().unknown, true);
    assert.equal(unknown.session.getState().guide.resistsRebased, false);
    assert.equal(unknown.session.getState().guide.resistsUnknown, true);
  });

  test('review 2: an act with no targets of its own is judged by level, and the step after Act 4 is not skipped', () => {
    const { session } = started({ saved: { stageReached: { _: 'act4' } } });
    session.importBuild(atLevel(sampleBuild, 58));
    session.onLogLines(areaLines('G5_1', 'A New Shore', 56));
    assert.equal(session._stageId(), 'act5');
    assert.equal(session._penalty().game, -40);
    // Still in Act 4 at level 55: the next loss is the one on leaving it, not the one after.
    assert.deepEqual(nextStep(checklistData, 'act4', 55, leveling.stages), { loss: 10, where: 'The end of Act 4' });
    assert.equal(nextStep(checklistData, 'act4', 50, leveling.stages).where, 'Around level 54, the campaign');
  });

  // One pair of gloves, as the game writes it copied with Ctrl+Alt+C and with Ctrl+C.
  const HALE = '{ Prefix Modifier "Hale" (Tier: 8) — Life }\n+18(15-24) to maximum Life';
  const PUPIL = '{ Suffix Modifier "of the Pupil" (Tier: 8) — Attribute }\n+6(5-8) to Intelligence';
  const ARMOUR = '{ Prefix Modifier "Reinforced" (Tier: 6) — Defences }\n30(26-32)% increased Armour';
  const HYBRID = '{ Prefix Modifier "Rhino’s" (Tier: 5) — Defences }\n20(18-22)% increased Armour\n+14(12-16) to Stun Threshold';
  const adv = (rarity, name, mods) => parseItemText([`Item Class: Gloves\nRarity: ${rarity}\n${name}`, 'Armour: 40', 'Item Level: 40', mods.join('\n')].filter(Boolean).join('\n--------\n'));
  const plain = (rarity, name, lines) => parseItemText(`Item Class: Gloves\nRarity: ${rarity}\n${name}\n--------\nArmour: 40\n--------\nItem Level: 40\n--------\n${lines.join('\n')}`);

  test('review 2: a white item is only counted from while a recipe is running on it', () => {
    const white = adv('Normal', 'Plate Gauntlets', []);
    const blue = adv('Magic', 'Hale Plate Gauntlets', [HALE]);
    assert.equal(stepsBetween(white, blue), null, 'two drops of one base cannot be told from one orb');
    assert.equal(stepsBetween(white, blue, { fromNormal: true }).orbs[0].name, 'Orb of Transmutation');
    assert.deepEqual(stepsBetween(white, adv('Normal', 'Plate Gauntlets', [])).orbs, []);
    // In the session: nothing counted on a white item just looked at; counted once a recipe is started on it.
    const { session } = started();
    session.importBuild(sampleBuild);
    const text = (rarity, name, mods) => [`Item Class: Gloves\nRarity: ${rarity}\n${name}`, 'Armour: 40', 'Item Level: 40', mods.join('\n')].filter(Boolean).join('\n--------\n');
    session.onClipboardText(text('Normal', 'Plate Gauntlets', []));
    session.onClipboardText(text('Magic', 'Hale Plate Gauntlets', [HALE]));
    assert.equal((session.getState().coach.cost || {}).spent || null, null);
    session.onClipboardText(text('Normal', 'Plate Gauntlets', []));
    session.coachStart('ladder');
    session.onClipboardText(text('Magic', 'Hale Plate Gauntlets', [HALE]));
    assert.equal(session.getState().coach.cost.spent.total, 1);
  });

  test('review 2: a plain copy that shows more than was counted makes the count "at least"', () => {
    const counted = adv('Magic', 'Hale Plate Gauntlets', [HALE]);
    const more = plain('Magic', 'Hale Plate Gauntlets of the Pupil', ['+18 to maximum Life', '+6 to Intelligence']);
    assert.equal(sameCopy(counted, more), true);
    const { session } = started();
    session.importBuild(sampleBuild);
    const text = (mods) => ['Item Class: Gloves\nRarity: Magic\nHale Plate Gauntlets', 'Armour: 40', 'Item Level: 40', mods.join('\n')].join('\n--------\n');
    session.onClipboardText('Item Class: Gloves\nRarity: Normal\nPlate Gauntlets\n--------\nArmour: 40\n--------\nItem Level: 40');
    session.coachStart('ladder');
    session.onClipboardText(text([HALE]));
    assert.equal(session.getState().coach.cost.spent.atLeast, false);
    session.onClipboardText('Item Class: Gloves\nRarity: Magic\nHale Plate Gauntlets of the Pupil\n--------\nArmour: 40\n--------\nItem Level: 40\n--------\n+18 to maximum Life\n+6 to Intelligence');
    const spent = session.getState().coach.cost.spent;
    assert.equal(spent.total, 1);
    assert.equal(spent.atLeast, true, 'something more was done to it that a plain copy cannot be counted from');
    assert.match(spent.say, /^Spent so far: at least about 1 Exalted Orb/);
  });

  test('review 2: a plain copy that adds up two Modifiers of one stat is still the same item', () => {
    const counted = adv('Rare', 'Grim Fist\nPlate Gauntlets', [ARMOUR, HYBRID, PUPIL]);
    // Ctrl+C shows one line for the stat two Modifiers share.
    assert.equal(sameCopy(counted, plain('Rare', 'Grim Fist\nPlate Gauntlets', ['50% increased Armour', '+14 to Stun Threshold', '+6 to Intelligence'])), true);
    // And, should the game list them apart, that too.
    assert.equal(sameCopy(counted, plain('Rare', 'Grim Fist\nPlate Gauntlets', ['30% increased Armour', '20% increased Armour', '+14 to Stun Threshold', '+6 to Intelligence'])), true);
    assert.equal(sameCopy(counted, plain('Rare', 'Grim Fist\nPlate Gauntlets', ['44% increased Armour', '+14 to Stun Threshold', '+6 to Intelligence'])), false);
  });
}

// ---------------------------------------------------------------- 0.17.0: builds from before a reset, and a count that outlasts a restart

{
  const fs = require('fs');
  const path = require('path');
  const { outdatedBy, validateGameVersion } = require('../src/core/game-version');
  const gameVersion = require('../data/game-version.json');
  const GUIDE = fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-guide.xml'), 'utf8');
  const RESET = Date.parse(gameVersion.resets[gameVersion.resets.length - 1].at);
  const DAY = 86400000;
  const at = (t, extra = {}) => { const made = makeSession({ gameVersion, ...extra }); made.clock.t = t; made.session.start(); return made; };

  test('game version: the shipped file names the 1.0 reset, and a faulty one is reported', () => {
    assert.deepEqual(validateGameVersion(gameVersion), []);
    assert.equal(gameVersion.resets[0].name, '1.0');
    assert.ok(validateGameVersion({ resets: [{ name: '', at: 'soon' }] }).length >= 2);
    assert.deepEqual(validateGameVersion(null), ['game-version.json needs a "resets" list.']);
    // Saved before, looked at after: out of date. Saved after, or looked at before: not.
    assert.equal(outdatedBy(gameVersion, RESET - DAY, RESET + DAY).name, '1.0');
    assert.equal(outdatedBy(gameVersion, RESET + 1, RESET + DAY), null);
    assert.equal(outdatedBy(gameVersion, RESET - DAY, RESET - 1), null);
    assert.equal(outdatedBy(null, 0, RESET + DAY), null);
    assert.equal(outdatedBy({ resets: 'x' }, 0, RESET + DAY), null);
  });

  test('game version: a build taken before the reset is called out after it, and a fresh import clears it', async () => {
    const before = at(RESET - 3 * DAY);
    before.session.importBuild(sampleBuild);
    await before.session.importGuide(encodePobCode(sampleBuild));
    await before.session.importGuide(encodePobCode(GUIDE), { as: 'next' });
    assert.equal(before.session.getState().checklist.outdated, null, 'nothing to say before the day');
    // The same state file, opened after the release.
    const after = at(RESET + 2 * DAY, { saved: before.saved() });
    const s = after.session.getState();
    assert.match(s.checklist.outdated, /^This build was saved before 1\.0 \(11 December 2026\)\./);
    assert.match(s.checklist.outdated, /Save it again/);
    assert.match(s.guide.outdated, /^This guide was taken before 1\.0/);
    assert.match(s.guide.switch.outdated, /^This build was taken before 1\.0/);
    after.session.importBuild(sampleBuild);
    await after.session.importGuide(encodePobCode(sampleBuild));
    assert.equal(after.session.getState().checklist.outdated, null);
    assert.equal(after.session.getState().guide.outdated, null);
    assert.match(after.session.getState().guide.switch.outdated, /taken before 1\.0/, 'the next build was not taken again');
    // A build file Rook follows is judged by when the file was saved, not by when Rook read it.
    after.session.importBuildFile(sampleBuild, { path: 'C:/builds/ranger.xml', name: 'ranger', savedAt: RESET - DAY });
    assert.match(after.session.getState().checklist.outdated, /saved before 1\.0/);
    after.session.importBuildFile(sampleBuild, { path: 'C:/builds/ranger.xml', name: 'ranger', savedAt: RESET + DAY });
    assert.equal(after.session.getState().checklist.outdated, null);
    // Without the data file nothing is claimed.
    const none = makeSession({ gameVersion: null, saved: before.saved() });
    none.clock.t = RESET + 2 * DAY;
    none.session.start();
    assert.equal(none.session.getState().checklist.outdated, null);
  });

  test('craft cost: the count outlasts a restart, for a week', () => {
    const HALE = '{ Prefix Modifier "Hale" (Tier: 8) — Life }\n+18(15-24) to maximum Life';
    const PUPIL = '{ Suffix Modifier "of the Pupil" (Tier: 8) — Attribute }\n+6(5-8) to Intelligence';
    const COBALT = '{ Prefix Modifier "Cobalt" (Tier: 8) — Mana }\n+22(20-29) to maximum Mana';
    const text = (rarity, name, mods) => [`Item Class: Gloves\nRarity: ${rarity}\n${name}`, 'Energy Shield: 14', 'Item Level: 40', mods.join('\n')].filter(Boolean).join('\n--------\n');
    const first = makeSession({ gameVersion });
    first.session.start();
    first.session.importBuild(sampleBuild);
    first.session.onClipboardText(text('Magic', 'Hale Linen Wraps', [HALE]));
    first.session.onClipboardText(text('Magic', 'Hale Linen Wraps of the Pupil', [HALE, PUPIL]));
    assert.equal(first.session.getState().coach.cost.spent.total, 1);
    assert.deepEqual(first.saved().craft.orbs, [{ name: 'Orb of Augmentation', count: 1 }]);
    // Rook is closed and opened; the item is copied again, then worked on.
    const again = makeSession({ gameVersion, saved: first.saved() });
    again.clock.t = first.clock.t + DAY;
    again.session.start();
    again.session.onClipboardText(text('Magic', 'Hale Linen Wraps of the Pupil', [HALE, PUPIL]));
    assert.equal(again.session.getState().coach.cost.spent.total, 1);
    again.session.onClipboardText(text('Rare', 'Storm Grasp\nLinen Wraps', [HALE, PUPIL, COBALT]));
    assert.equal(again.session.getState().coach.cost.spent.total, 5);
    again.session.craftReset();
    assert.equal(again.saved().craft, null);
    // A count more than a week old is let go.
    const late = makeSession({ gameVersion, saved: first.saved() });
    late.clock.t = first.clock.t + 8 * DAY;
    late.session.start();
    late.session.onClipboardText(text('Magic', 'Hale Linen Wraps of the Pupil', [HALE, PUPIL]));
    assert.equal((late.session.getState().coach.cost || {}).spent || null, null);
    // A damaged count in the state file is ignored.
    for (const bad of ['x', { item: 5, orbs: 'many' }, { item: { rarity: 'Rare' }, orbs: [{ name: 7, count: 'a' }], at: 1 }]) {
      const made = makeSession({ gameVersion, saved: { ...first.saved(), craft: bad } });
      made.session.start();
      assert.doesNotThrow(() => { made.session.onClipboardText(text('Magic', 'Hale Linen Wraps', [HALE])); made.session.getState(); });
    }
  });
}

// ---------------------------------------------------------------- 0.18.0: a bow that takes its damage from the quiver
{
  const { checklist } = require('../src/core/checklist');
  const { compareItems, quiverBoost } = require('../src/core/upgrade-score');
  const stages = leveling.stages;
  const WIDOWHAIL = `Item Class: Bows
Rarity: Unique
Widowhail
Crude Bow
--------
Physical Damage: 6-9
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Requirements:
Level: 1
--------
Item Level: 40
--------
200% increased bonuses gained from Equipped Quiver`;
  const RARE_BOW = `Item Class: Bows
Rarity: Rare
Storm Horn
Recurve Bow
--------
Physical Damage: 20-38
Critical Hit Chance: 5.00%
Attacks per Second: 1.10
--------
Requirements:
Level: 30
--------
Item Level: 40
--------
Adds 5 to 9 Physical Damage
12% increased Attack Speed`;
  const quiverText = (life) => `Item Class: Quivers
Rarity: Rare
Grim Nock
Fire Quiver
--------
Item Level: 40
--------
Adds 3 to 5 Fire Damage to Attacks (implicit)
--------
+1 to Level of all Projectile Skills
24% increased Elemental Damage with Attacks
Bow Attacks fire an additional Arrow
+${life} to maximum Life
+20% to Cold Resistance`;
  const widow = parseItemText(WIDOWHAIL);
  const rare = parseItemText(RARE_BOW);
  const quiver = parseItemText(quiverText(40));
  const weights = (() => {
    const { session } = makeSession();
    session.start();
    session.importBuild(sampleBuild); // a Ranger with a bow: attack weights
    return session.weights;
  })();

  test('widowhail: its bonus is read from the item', () => {
    assert.equal(quiverBoost(widow), 200);
    assert.equal(quiverBoost(rare), 0);
    assert.equal(quiverBoost(null), 0);
  });

  test('widowhail: a plain bow with more damage is not an upgrade over Widowhail and a good quiver', () => {
    const cmp = compareItems(rare, widow, weights, { quiver });
    assert.notEqual(cmp.verdict, 'upgrade', `a Recurve Bow scored ${cmp.candidate.total} against ${cmp.equipped.total}`);
    assert.ok(cmp.equipped.parts.some((p) => p.key === '@quiverBoost'), 'the quiver share is shown as part of Widowhail');
    assert.ok(cmp.notes.some((n) => /quiver/i.test(n)), 'a note says the plain bow gives up the quiver bonus');
  });

  test('widowhail: copied over a plain bow, with a good quiver, it is an upgrade', () => {
    const cmp = compareItems(widow, rare, weights, { quiver });
    assert.equal(cmp.verdict, 'upgrade', `Widowhail scored ${cmp.candidate.total} against ${cmp.equipped.total}`);
  });

  test('widowhail: with no quiver it is worth no more than its own damage, and says why', () => {
    const cmp = compareItems(widow, rare, weights, {});
    assert.equal(cmp.verdict, 'downgrade');
    assert.ok(cmp.notes.some((n) => /no quiver/i.test(n)));
  });

  test('widowhail: a quiver worn with it counts for more, so a better quiver gains more', () => {
    const better = parseItemText(quiverText(90));
    const plain = compareItems(better, quiver, weights, {});
    const boosted = compareItems(better, quiver, weights, { bowBoost: 200 });
    assert.ok(boosted.delta > plain.delta * 2.5, `${boosted.delta} against ${plain.delta}`);
    assert.ok(boosted.notes.some((n) => /200%/.test(n)));
  });

  test('widowhail: the checklist judges it by the quiver, not by its level 1', () => {
    const base = { level: 39, act: 'act3', data: checklistData, stages, style: 'attack', buildLevel: 39 };
    let c = checklist({ ...base, worn: (slot) => ({ weapon1: widow, weapon2: quiver }[slot] || null) });
    const line = (id) => c.lines.find((l) => l.id === id);
    assert.equal(line('weapon').pass, true, line('weapon').text);
    assert.match(line('weapon').text, /quiver/i);
    assert.equal(line('damage').pass, true, line('damage').text);
    assert.match(line('damage').text, /quiver/i);

    c = checklist({ ...base, worn: (slot) => ({ weapon1: widow }[slot] || null) });
    assert.equal(line('weapon').pass, false);
    assert.match(line('weapon').text, /no quiver/i);
    assert.equal(line('weapon').slot, 'weapon2');
    // 0.26.0: the short name of the problem says what is wrong, not something else.
    assert.equal(line('weapon').problem, 'No quiver');
    if (line('boots').pass === false) assert.equal(line('boots').problem, 'No boots');
  });

  test('widowhail: the session passes the worn quiver and bow to every comparison', () => {
    const { session } = makeSession();
    session.start();
    session.importBuild(sampleBuild);
    session.onClipboardText(WIDOWHAIL);
    const ctx = session._buildContext();
    assert.ok('quiver' in ctx && 'bowBoost' in ctx);
  });
}

// ---------------------------------------------------------------- 0.18.0: the first-run guide
test('setup guide: a new install starts with it to do; an install from before it does not', () => {
  const fresh = makeSession();
  assert.equal(fresh.session.getState().settings.setupDone, false);
  assert.deepEqual(fresh.session.getState().settings.setupMarks, []);

  const old = makeSession({ saved: { settings: { greeted: true, clipboardMode: 'watch' } } });
  assert.equal(old.session.getState().settings.setupDone, true, 'someone already using Rook is not sent through it again');
});

test('setup guide: steps marked by hand are kept clean, and finishing it is saved', () => {
  const { session, saved } = makeSession();
  session.start();
  session.setSettings({ setupMarks: ['preset', 'trade', 'preset', 'nonsense', 7] });
  assert.deepEqual(session.getState().settings.setupMarks, ['preset', 'trade']);
  session.setSettings({ setupMarks: 'all' });
  assert.deepEqual(session.getState().settings.setupMarks, ['preset', 'trade'], 'a list or nothing');
  session.setSettings({ setupDone: true });
  assert.equal(saved().settings.setupDone, true);
  const again = makeSession({ saved: saved() });
  assert.equal(again.session.getState().settings.setupDone, true);
});

test('0.19.0: the Leveling buddy is gone: none of its remarks are made', () => {
  const b = brain({ chattiness: 'chatty' });
  const field = { code: 'G1_2', name: 'Clearfell', town: false };
  const pending = [{ id: 'a1-beira', what: 'Defeat Beira of the Rotten Pack', reward: '+10% to Cold Resistance' }];
  assert.equal(b.handle({ type: 'zone', area: field, firstVisit: true, pending, gap: { state: 'under', diff: -4 } }).length, 0);
  assert.equal(b.handle({ type: 'levelup', level: 10, unlocks: [{ level: 10, name: 'Greater' }] }).length, 0);
  assert.equal(b.handle({ type: 'passed', count: 2, act: 'Act 1', names: [] }).length, 0);
  const inTown = b.handle({ type: 'zone', area: { code: 'G1_town', name: 'Clearfell Encampment', town: true } });
  assert.equal(inTown.length, 0, 'nothing was held back for town either');
});

// ---------------------------------------------------------------- 0.19.0: the Crafting coach plans
{
  const { planFor, baseForSlot } = require('../src/core/craft-plan');
  const { priceBook } = require('../src/core/craft-cost');
  const presetsFile = require('../data/weight-presets.json');
  const attack = { ...presetsFile.base, ...presetsFile.styles.attack.weights };
  const book = priceBook(shippedOrbPrices, {}, Date.parse('2026-11-22'));
  const P = (n) => shippedOrbPrices.prices[n];
  const plan = (text, o = {}) => planFor(parseItemText(text), { data: craftingData, weights: attack, book, level: 40, ...o });
  const NORMAL_BOW = 'Item Class: Bows\nRarity: Normal\nRecurve Bow\n--------\nItem Level: 45';
  const JUNK_GLOVES = 'Item Class: Gloves\nRarity: Magic\nCobalt Rope Cuffs of the Pupil\n--------\nItem Level: 45\n--------\n{ Prefix Modifier "Cobalt" (Tier: 6) }\n+8(6-10) to maximum Mana\n{ Suffix Modifier "of the Pupil" (Tier: 4) }\n+12(11-14) to Intelligence';
  const ROOMY_GLOVES = 'Item Class: Gloves\nRarity: Rare\nGrim Grasp\nRope Cuffs\n--------\nItem Level: 45\n--------\n{ Prefix Modifier "Hale" (Tier: 6) }\n+25(20-29) to maximum Life\n{ Suffix Modifier "of the Pupil" (Tier: 4) }\n+12(11-14) to Intelligence';

  test('craft plan: a plain base gets one path, step by step, with what each step and the whole cost', () => {
    const p = plan(NORMAL_BOW);
    assert.equal(p.kind, 'build');
    assert.ok(p.steps.length >= 3);
    assert.equal(p.steps[0].orb, 'Orb of Transmutation');
    assert.equal(p.steps.at(-1).orb, 'Exalted Orb');
    assert.equal(p.steps.at(-1).count, 3, 'filled to six Modifiers');
    const sum = p.steps.reduce((n, s) => n + (s.each || 0) * s.count, 0);
    assert.ok(Math.abs(p.total.sum - sum) < 0.01);
    assert.ok(p.steps.every((s) => s.does.length > 0));
  });

  test('craft plan: without a build there is still a path, and no Essence is guessed at', () => {
    const p = plan(NORMAL_BOW, { weights: null });
    assert.equal(p.kind, 'build');
    assert.deepEqual(p.steps.map((s) => s.orb), ['Orb of Transmutation', 'Orb of Augmentation', 'Regal Orb', 'Exalted Orb']);
    assert.equal(p.steps[1].check, null);
  });

  test('craft plan: a Magic item with nothing the build wants is not worth going on with', () => {
    const p = plan(JUNK_GLOVES);
    assert.equal(p.kind, 'restart');
    assert.equal(p.steps.length, 0);
    assert.match(p.why, /Rope Cuffs/);
  });

  test('craft plan: a Rare with room is filled with Exalted Orbs, and says which side has room', () => {
    const p = plan(ROOMY_GLOVES);
    assert.equal(p.kind, 'improve');
    assert.deepEqual(p.steps.map((s) => [s.orb, s.count]), [['Exalted Orb', 4]]);
    assert.equal(p.total.sum, 4 * P('Exalted Orb'));
    assert.match(p.why, /2 Prefix and 2 Suffix/);
  });

  test('craft plan: the detail names each Modifier’s tier and what can still roll, the wanted first', () => {
    const d = plan(ROOMY_GLOVES).detail;
    assert.deepEqual([d.prefixes.used, d.prefixes.max, d.suffixes.used, d.suffixes.max], [1, 3, 1, 3]);
    assert.equal(d.have[0].tier, 6);
    assert.ok(d.have[0].tiers >= 6);
    assert.ok(d.canRoll.length > 10);
    assert.ok(!d.canRoll.some((c) => /^\+\(\d+-\d+\) to maximum Life$/.test(c.text)), 'Life is on it already: no second Life Modifier of that kind');
    const firstUnwanted = d.canRoll.findIndex((c) => !c.wanted);
    assert.ok(firstUnwanted > 0 && d.canRoll.slice(firstUnwanted).every((c) => !c.wanted), 'the wanted ones come first');
    assert.equal(d.counts.prefix.all + d.counts.suffix.all, d.canRoll.length);
  });

  test('craft plan: what no orb can change is said plainly', () => {
    assert.equal(plan(ROOMY_GLOVES.replace('Rarity: Rare', 'Rarity: Unique')).kind, 'cannot');
    assert.equal(plan(`${ROOMY_GLOVES}\n--------\nCorrupted`).kind, 'cannot');
    assert.equal(plan('Item Class: Gloves\nRarity: Normal\nGloves Nobody Made\n--------\nItem Level: 45').kind, 'unknown');
  });

  test('craft plan: a plain Ctrl+C copy of a Magic or Rare item is never counted from', () => {
    // Five Modifiers, one of them written on two lines (Armour and Evasion Rating): a plain copy shows six
    // lines and no Prefix or Suffix. Counting the lines would call it full, which it is not.
    const PLAIN_RARE = 'Item Class: Body Armours\nRarity: Rare\nDoom Shell\nChain Mail\n--------\nItem Level: 40\n--------\n+30 to Armour\n+20 to Evasion Rating\n+45 to maximum Life\n+20% to Fire Resistance\n+18% to Cold Resistance\n+15% to Lightning Resistance';
    const p = plan(PLAIN_RARE);
    assert.equal(p.kind, 'cannot');
    assert.equal(p.steps.length, 0);
    assert.match(p.why, /Ctrl\+Alt\+C/);
    assert.doesNotMatch(`${p.headline} ${p.why}`, /\d of its|full|Finished|empty Modifier/i, 'no count is claimed');
    assert.equal(p.detail, null, 'and no Prefix or Suffix room is shown');
    // The same for a Magic item: whether an Orb of Augmentation still fits depends on the count.
    const PLAIN_MAGIC = 'Item Class: Body Armours\nRarity: Magic\nSupple Chain Mail\n--------\nItem Level: 40\n--------\n+12 to Armour\n+8 to Evasion Rating';
    assert.equal(plan(PLAIN_MAGIC).kind, 'cannot');
    assert.match(plan(PLAIN_MAGIC).why, /Ctrl\+Alt\+C/);
    // A plain base has no Modifiers to miscount: its plan stands however it was copied.
    assert.equal(plan(NORMAL_BOW).kind, 'build');
    // The keys named are the ones this player has to press (Rook's own key too, when he reads on a press).
    assert.match(plan(PLAIN_RARE, { copyKeys: 'Ctrl+Alt+C, then Alt+Shift+C' }).why, /Ctrl\+Alt\+C, then Alt\+Shift\+C/);
    // Only gear Rook plans for is sent back for a detailed copy: an orb or a jewel has none worth making.
    const ORB = 'Item Class: Stackable Currency\nRarity: Currency\nExalted Orb\n--------\nStack Size: 3/20\n--------\nAugments a Rare item with a new random modifier';
    assert.doesNotMatch(`${plan(ORB).headline} ${plan(ORB).why}`, /detailed copy|Ctrl\+Alt\+C/);
    const PLAIN_JEWEL = 'Item Class: Jewels\nRarity: Rare\nDoom Shard\nRuby\n--------\nItem Level: 40\n--------\n+8% to Fire Resistance\n10% increased Fire Damage';
    assert.equal(plan(PLAIN_JEWEL).kind, 'unknown');
  });

  test('craft plan: with no plan for a plain copy, craft or buy is not worked out from its lines either', () => {
    const { session } = makeSession();
    session.start();
    session.importBuild(sampleBuild);
    session.onClipboardText('Item Class: Gloves\nRarity: Magic\nHale Rope Cuffs\n--------\nItem Level: 45\n--------\n+25 to maximum Life');
    const c = session.getState().coach;
    assert.equal(c.plan.kind, 'cannot');
    assert.equal(c.market, null, 'no "next orb" is priced for an item whose Modifiers were not counted');
  });

  test('craft plan: a new piece for a slot is built on the best base of the same kind the character can wear', () => {
    const b = baseForSlot('gloves', parseItemText(ROOMY_GLOVES), 40, craftingData);
    assert.equal(b.type, 'Gloves');
    assert.ok(b.level <= 40);
    assert.ok(b.tags.includes('str_int_armour'), 'Rope Cuffs are Armour and Energy Shield gloves: the new base is too');
  });

  test('craft plan: the session answers for the Modifiers wanted on the item last copied, and keeps nothing', () => {
    const { session } = makeSession();
    session.start();
    assert.equal(session.craftWanted([]), null, 'nothing copied yet');
    session.importBuild(sampleBuild);
    session.onClipboardText(ROOMY_GLOVES);
    const before = JSON.stringify(session.getState().coach);
    const open = session.craftWanted();
    assert.equal(open.ok, true);
    assert.ok(open.options.some((x) => x.wanted), 'with a build, what it wants is marked');
    const pick = open.options.find((x) => x.type === 'suffix');
    const w = session.craftWanted([pick.id, 42, null]);
    assert.deepEqual(w.picks, [pick.id]);
    assert.equal(w.steps.at(-1).orb, 'Exalted Orb');
    assert.equal(w.steps.at(-1).each, P('Exalted Orb'));
    assert.equal(JSON.stringify(session.getState().coach), before, 'the picks live in the page, not in the state');
  });

  test('craft plan: the session shows the plan for the item last copied, and the piece to craft next', () => {
    const { session } = makeSession();
    session.start();
    session.importBuild(sampleBuild);
    session.onClipboardText(NORMAL_BOW);
    const c = session.getState().coach;
    assert.equal(c.plan.kind, 'build');
    assert.ok(c.plan.total.sum > 0);
    assert.ok(c.plan.detail, 'the detail is there; the page decides whether to show it');
    assert.ok(c.next, 'something to craft next');
    assert.ok(c.next.slot && c.next.base && c.next.plan.steps.length);
    assert.match(c.next.why, new RegExp(c.next.label, 'i'));
  });

  test('craft plan: without the crafting data the coach says so rather than failing', () => {
    const { session } = makeSession({ crafting: null });
    session.start();
    session.onClipboardText(NORMAL_BOW);
    const c = session.getState().coach;
    assert.equal(c.plan.kind, 'cannot');
    assert.equal(c.next, null);
  });
}

test('0.39.0: how solid the window is, its colour, and where it was dragged to are settings, kept clean', () => {
  const { session, saved } = makeSession();
  session.start();
  const s = () => session.getState().settings;
  assert.deepEqual([s().opacity, s().tint, s().windowBox], [98, null, null]);
  session.setSettings({ opacity: 62.4, tint: 400, windowBox: { x: 0.9, y: -1, w: 0.3, h: 0.5 } });
  assert.equal(s().opacity, 62);
  assert.equal(s().tint, 40, 'a hue goes round the wheel');
  assert.deepEqual(s().windowBox, { x: 0.7, y: 0, w: 0.3, h: 0.5 }, 'kept on the screen');
  assert.equal(saved().settings.opacity, 62);
  // Nonsense is refused; too see-through to read, or too small to use, is held at the limit.
  session.setSettings({ opacity: 'clear' });
  assert.equal(s().opacity, 62);
  session.setSettings({ opacity: 5, windowBox: { x: 0.2, y: 0.2, w: 0.01, h: 0.01 } });
  assert.equal(s().opacity, 40);
  assert.deepEqual([s().windowBox.w, s().windowBox.h], [0.12, 0.15]);
  session.setSettings({ windowBox: { x: 'left' } });
  assert.equal(s().windowBox, null);
  // Sent to an edge, the window gives up the place it was dragged to. Rook's own colour is "no hue".
  session.setSettings({ windowBox: { x: 0.2, y: 0.2, w: 0.3, h: 0.5 } });
  session.setSettings({ dock: 'left', tint: null });
  assert.deepEqual([s().windowBox, s().tint], [null, null]);
  // What was chosen before the slider and the wheel carries over once.
  const old = makeSession({ saved: { settings: { league: 'Standard', surface: 'glass', skin: 'feather' } } });
  old.session.start();
  assert.deepEqual([old.session.settings.opacity, old.session.settings.tint], [80, 183]);
  assert.equal('surface' in old.session.settings || 'skin' in old.session.settings, false, 'the old settings themselves are dropped');
});

test('0.20.0: size, wide-screen area, window background and contrast are settings, kept clean', () => {
  const { session, saved } = makeSession();
  session.start();
  const s = () => session.getState().settings;
  assert.equal(s().uiScale, 'auto');
  assert.equal(s().frame, 'full');
  assert.equal(s().contrast, 'normal');
  session.setSettings({ uiScale: 1.5, frame: '16:9', contrast: 'high' });
  assert.deepEqual([s().uiScale, s().frame, s().contrast], [1.5, '16:9', 'high']);
  assert.equal(saved().settings.uiScale, 1.5);
  // Nonsense is refused and the setting stands.
  session.setSettings({ uiScale: 9, frame: '4:3', contrast: 'loud' });
  assert.deepEqual([s().uiScale, s().frame, s().contrast], [1.5, '16:9', 'high']);
  session.setSettings({ uiScale: 'auto' });
  assert.equal(s().uiScale, 'auto');
  // A file edited by hand is put right on reading.
  const odd = makeSession({ saved: { settings: { uiScale: 'huge', frame: 7 } } });
  assert.equal(odd.session.getState().settings.uiScale, 'auto');
  assert.equal(odd.session.getState().settings.frame, 'full');
});

test('0.26.0 layout: low at an edge, a short line goes beside Rook, not over the stash above him', () => {
  const screen = { w: 1920, h: 1080 };
  const crow = { x: 40, y: 760, w: 90, h: 78 };
  const line = layout.beside(crow, { w: 300, h: 60 }, screen, 'regular');
  assert.equal(line.beside, true);
  assert.ok(line.x >= crow.x + crow.w, 'to his right, towards the middle');
  assert.ok(line.y < crow.y + crow.h && line.y + 60 > crow.y, 'level with him');
  // On the right edge it goes to his left.
  const right = layout.beside({ x: 1790, y: 760, w: 90, h: 78 }, { w: 300, h: 60 }, screen, 'regular');
  assert.equal(right.beside, true);
  assert.ok(right.x + 300 <= 1790);
  // A tall thing (his card) still opens upward, and a line said from high on the screen is placed as before.
  assert.notEqual(layout.beside(crow, { w: 272, h: 400 }, screen, 'regular').beside, true);
  assert.notEqual(layout.beside({ x: 40, y: 200, w: 90, h: 78 }, { w: 300, h: 60 }, screen, 'regular').beside, true);
});

test('0.26.0 layout: at a larger size the strip and the window grow with it', () => {
  const screen = { w: 1280, h: 720 }; // a 1920 screen at 150%, in the page's own pixels
  const plain = layout.strips(screen, 'regular');
  const scaled = layout.strips(screen, { room: 'regular', scale: 1.5 });
  assert.ok(scaled.width > plain.width, 'more of the screen is given to a bigger Rook');
  assert.ok(scaled.width <= screen.w * 0.46 + 1, 'but never half of it');
  const r = layout.dockRect(screen, { side: 'left', room: { room: 'regular', scale: 1.5 }, wanted: 664 });
  assert.ok(r.x >= 0 && r.x + r.w <= screen.w);
});

test('0.27.0 typed start: a few numbers from the character sheet are enough for the checklist', () => {
  const { session } = makeSession();
  session.start();
  assert.throws(() => session.typeBuild({ level: 22, life: 0, fire: 10, cold: -5, lightning: 30 }), /Life/);
  assert.throws(() => session.typeBuild({ level: 22, life: 600, fire: 10, cold: 'x', lightning: 30 }), /Resistance/);
  assert.throws(() => session.typeBuild({ level: 0, life: 600, fire: 10, cold: 0, lightning: 30 }), /level/i);

  session.typeBuild({ level: 22, life: 600, fire: 10, cold: -5, lightning: 30, style: 'attack' });
  let state = session.getState();
  assert.equal(state.build.source.kind, 'typed');
  assert.equal(state.build.character.level, 22);
  assert.equal(state.build.stats.Life, 600);
  assert.equal(state.build.stats.ColdResist, -5, 'shown as typed: the numbers are the game’s own');
  const line = (id) => state.checklist.lines.find((l) => l.id === id);
  assert.ok(state.checklist, 'the checklist runs');
  assert.equal(line('resists').pass, false);
  assert.match(line('resists').text, /Cold/);
  // What Rook has not been shown is not called empty or missing.
  assert.equal(line('slots'), undefined, 'no claim about empty slots');
  assert.notEqual(line('weapon').pass, false);
  assert.match(line('weapon').text, /not seen|show/i);
  assert.notEqual(line('boots').pass, false);
  assert.deepEqual(state.slots.filter((s) => s.item).length, 0);
  assert.equal(state.build.typed.at > 0, true);

  // Typing again updates the numbers and keeps what he has been shown.
  session.typeBuild({ level: 23, life: 700, fire: 40, cold: 40, lightning: 40 });
  state = session.getState();
  assert.equal(state.build.stats.Life, 700);
  assert.equal(state.build.source.kind, 'typed');
});

test('0.27.0 typed start: nothing is judged against gear Rook has not seen, and the numbers follow the acts', () => {
  const area = (code, name, level) => [`2026/11/12 13:10:00 1 2caa22da [DEBUG Client 1] Generating level ${level} area "${code}" with seed 1`, `2026/11/12 13:10:01 1 7fbd122f [INFO Client 1] [SCENE] Set Source [${name}]`];
  const { session, events } = makeSession();
  session.start();
  // No area heard yet: the act is a guess from the level, so the numbers are shown as typed.
  session.typeBuild({ level: 33, life: 900, fire: 25, cold: 25, lightning: 90, style: 'attack' });
  let state = session.getState();
  assert.deepEqual([state.build.stats.FireResist, state.build.stats.ColdResist], [25, 25]);
  assert.equal(state.build.stats.LightningResist, 75, 'the figure in brackets is kept as what is past the maximum');
  // The log then says Act 2: still as typed (they were typed there), not shifted by the guess.
  session.onLogLines(area('G2_town', 'The Ardura Caravan', 16));
  state = session.getState();
  assert.deepEqual([state.build.stats.FireResist, state.build.stats.ColdResist], [25, 25], 'the first act heard is the one the numbers belong to');
  // Act 3 takes another 10%: off the typed numbers, and off what was past the maximum first.
  session.onLogLines(area('G3_town', 'Ziggurat Encampment', 44));
  state = session.getState();
  assert.deepEqual([state.build.stats.FireResist, state.build.stats.ColdResist, state.build.stats.LightningResist], [15, 15, 75]);
  const res = state.checklist.lines.find((l) => l.id === 'resists');
  assert.doesNotMatch(JSON.stringify(state.checklist), /Path of Building (took|file)/, 'typed numbers are never called a Path of Building build');
  assert.match(res.note || '', /since you typed your numbers/);
  assert.equal(state.checklist.outdated, null);

  // A copied item for a slot he has not seen is not an upgrade over nothing.
  events.length = 0;
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  state = session.getState();
  assert.equal(state.lastComparison, null);
  assert.ok(!crowSays(events).includes('upgrade'));
  session.setEquippedFromLastItem('gloves');
  // With gloves shown, a helmet is still not compared with nothing.
  events.length = 0;
  session.onClipboardText(fx.HELMET_PLAIN);
  state = session.getState();
  assert.equal(state.lastComparison, null, 'the helmet slot has not been seen');
  assert.ok(!crowSays(events).includes('upgrade'));
  assert.ok(!(state.needs || []).some((n) => /Movement/.test(n.label)), 'boots he has not seen are not counted as slow');
  // Gloves against the gloves he was shown: compared as usual.
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.ok(session.getState().lastComparison);
});

test('0.29.0 what keeps killing you: the kind picked is what Rook leans on, in his words, his needs and his searches', () => {
  const { session, saved } = makeSession({ killers: require('../data/killers.json') });
  session.start();
  session.importSample();
  let state = session.getState();
  assert.equal(state.killer.picked, null);
  assert.deepEqual(state.killer.kinds.map((k) => k.id), ['fire', 'cold', 'lightning', 'chaos', 'physical', 'unsure']);
  const fireBefore = state.build.stats.FireResist;
  const needBefore = (state.needs || []).find((n) => /Fire/.test(n.label));

  session.setKiller('fire');
  state = session.getState();
  assert.equal(state.killer.picked.id, 'fire');
  assert.match(state.killer.picked.say, new RegExp(`Your Fire Resistance is ${fireBefore}%, so ${100 - fireBefore}% of every Fire hit gets through`));
  const need = state.needs.find((n) => /Fire/.test(n.label));
  assert.equal(need.target, 75, 'while Fire is the killer, Fire Resistance is wanted up to its maximum');
  assert.ok(!needBefore || needBefore.target <= 75);
  assert.equal(saved().killer.kind, 'fire', 'kept across a restart');
  assert.throws(() => session.setKiller('boredom'), /kind/i);

  // Big hits: Life, asked for a quarter above the act's figure, and said to be a judgement.
  session.setKiller('physical');
  state = session.getState();
  const life = state.needs.find((n) => n.label === 'Life');
  const lifeLine = state.checklist.lines.find((l) => l.id === 'life');
  assert.ok(life && life.target > Number(String(lifeLine.want).replace(/\D/g, '')) , 'more Life than the act asks for');
  assert.match(state.killer.picked.say, /judgement/);

  session.setKiller(null);
  assert.equal(session.getState().killer.picked, null);
  assert.equal(saved().killer, null);
});

test('0.29.0 what keeps killing you: with no number Rook still says what to do, and three deaths in one place make him ask', () => {
  const area = (code, name, level) => [`2026/11/12 13:10:00 1 2caa22da [DEBUG Client 1] Generating level ${level} area "${code}" with seed 1`, `2026/11/12 13:10:01 1 7fbd122f [INFO Client 1] [SCENE] Set Source [${name}]`];
  const died = '2026/11/12 13:12:00 1 aa [INFO Client 1] : Wrenna has been slain.';
  const { session, events } = makeSession({ killers: require('../data/killers.json') });
  session.start();
  session.typeBuild({ level: 22, life: 600, fire: 10, cold: -5, lightning: 30, style: 'attack' });
  session.setKiller('chaos');
  let k = session.getState().killer.picked;
  assert.match(k.say, /does not know your Chaos Resistance/);
  assert.equal(k.counted, false, 'nothing is said to count for more when Rook has no figure to count from');
  // Typed at 55% in a part of the campaign that asks for less: Fire is still wanted to its maximum, and said to count.
  session.typeBuild({ level: 22, life: 900, fire: 55, cold: 55, lightning: 55, style: 'attack' });
  session.setKiller('fire');
  k = session.getState().killer.picked;
  assert.equal(k.counted, true);
  assert.ok(session.getState().weightNotes.every((n) => !/Fire Resistance is 55%, under what this part of the campaign asks for/.test(n)), 'no false reason for it');
  // Just under the maximum is not called the maximum; at it, the fix is said to be elsewhere and nothing is counted.
  session.typeBuild({ level: 22, life: 900, fire: 75, cold: 55, lightning: 55, style: 'attack' });
  k = session.getState().killer.picked;
  assert.equal(k.capped, true);
  assert.equal(k.counted, false);
  assert.match(k.say, /already at its maximum/);
  // "Not sure" leans on nothing, and says nothing of counting.
  session.setKiller('unsure');
  assert.equal(session.getState().killer.picked.counted, false);
  session.setKiller(null);
  session.areaDeaths = { code: null, n: 0, asked: false };

  session.onLogLines(area('G2_3', 'Mawdun Quarry', 20));
  // Before the log has named the character, a death in it may be a stranger's: none count towards the question.
  events.length = 0;
  session.onLogLines([died, died, died, died]);
  assert.ok(!crowSays(events).includes('killerAsk'), 'nobody is asked about deaths that may not be theirs');
  session.onLogLines(['2026/11/12 13:11:00 1 aa [INFO Client 1] : Wrenna (Ranger) is now level 22']);
  events.length = 0;
  session.onLogLines([died]);
  session.onLogLines([died]);
  assert.ok(!crowSays(events).includes('killerAsk'), 'not after two');
  session.onLogLines([died]);
  assert.ok(crowSays(events).includes('killerAsk'), 'after the third death in one area he asks what is doing it');
  events.length = 0;
  session.onLogLines([died]);
  assert.ok(!crowSays(events).includes('killerAsk'), 'asked once for an area, not every death');
  // Once told, he does not ask again there.
  session.setKiller('fire');
  session.onLogLines(area('G2_4', 'Mawdun Mine', 21));
  session.onLogLines([died, died, died]);
  assert.ok(!crowSays(events).includes('killerAsk'));
});

test('0.29.0 ask for help: one press makes a summary a stranger can read, with nothing private in it', () => {
  const { session } = makeSession({ killers: require('../data/killers.json') });
  session.start();
  assert.throws(() => session.helpSummary(), /character/i, 'nothing to summarise before Rook knows the character');
  session.importSample();
  session.setKiller('fire');
  const text = session.helpSummary();
  const state = session.getState();
  assert.match(text, /Path of Exile 2/);
  assert.match(text, new RegExp(`level ${state.level}`));
  assert.match(text, new RegExp(`Life ${state.build.stats.Life}`));
  assert.match(text, new RegExp(`Fire ${state.build.stats.FireResist}%`));
  assert.match(text, /Keeps killing me: Fire/);
  for (const line of state.checklist.lines.filter((l) => l.pass === false)) assert.ok(text.includes(line.problem), `${line.problem} is in it`);
  assert.match(text, /My question:/);
  assert.doesNotMatch(text, /[A-Z]:\\|@|Users|\.xml/, 'no file paths, no account names');
  assert.ok(text.split('\n').length <= 14 && text.length < 1200, 'short enough to paste anywhere');
});

test('0.30.0 keep or sell: a copied item gets a verdict on what to do with it, in the state and in the note beside Rook', () => {
  const { session, events } = makeSession();
  session.start();
  session.importSample();
  const copy = (text) => { events.length = 0; session.onClipboardText(text); return { what: session.getState().lastWhat, note: events.filter((e) => e.type === 'item').map((e) => e.ack.text).pop() }; };

  // An upgrade it cannot wear yet is kept, and the note says so.
  let r = copy(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(r.what.kind, 'later');
  assert.match(r.note, /Keep it for level 40\.$/);
  // A Unique that loses on plain stats is priced first, never called worthless.
  r = copy(fx.UNIQUE_BELT);
  assert.equal(r.what.kind, 'price');
  assert.match(r.note, /Price it before you get rid of it\.$/);
  // Nothing of note: how to be rid of it for nothing, by its rarity; the note is left short.
  r = copy(fx.MAGIC_ONE_MOD);
  assert.equal(r.what.kind, 'leave');
  assert.match(r.what.what, /Transmutation Shards/);
  assert.doesNotMatch(r.note, /Not for you/);
  // (0.35.2) A two-handed weapon is judged against the Main Hand, not an empty Off Hand: here it is no better than the bow.
  r = copy(fx.MACE_MAGIC_ADVANCED);
  assert.equal(r.what.kind, 'leave');
  assert.match(r.what.why, /Main Hand/);
  for (const text of [fx.GLOVES_UPGRADE_PLAIN, fx.UNIQUE_BELT, fx.MAGIC_ONE_MOD]) {
    const w = copy(text).what;
    assert.doesNotMatch(`${w.title} ${w.why} ${w.what}`, /\d+ (Exalted|Divine|Chaos)/, 'never a price');
  }
  // Said to be worn, the verdict goes with the comparison.
  copy(fx.MAGIC_ONE_MOD);
  session.setEquippedFromLastItem('gloves');
  assert.equal(session.getState().lastWhat, null);
  // The piece that is worn, copied again, is not told to be disenchanted: nothing is said about it.
  r = copy(fx.MAGIC_ONE_MOD);
  assert.equal(r.what, null, 'it is what is worn');
  // Better but for a higher level: Rook says to keep it, not to put it on.
  r = copy(fx.GLOVES_UPGRADE_PLAIN);
  assert.ok(crowSays(events).includes('later') && !crowSays(events).includes('upgrade'));
  // A slot kept on purpose: the comparison says why, and no verdict is added.
  session.setKeep('gloves', true);
  r = copy(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(r.what, null);
  session.setKeep('gloves', false);
  // Taking the piece off again forgets what was said against it.
  copy(fx.UNIQUE_BELT);
  session.clearEquipped('gloves');
  assert.equal(session.getState().lastComparison, null);
});

test('0.31.0 survival: a copied item and a listing say how much bigger a hit would be survived, as a sum of the character\'s own figures', () => {
  const { session } = makeSession();
  session.start();
  session.importSample();
  const before = session.getState().build.stats.FireResist;
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  const cmp = session.getState().lastComparison;
  const fire = (cmp.totals || []).find((t) => /Fire/.test(t.label));
  const line = (cmp.survival || []).find((l) => l.kind === 'Fire');
  assert.ok(fire && line, 'the gloves change Fire Resistance, and the calculator says what that is worth');
  const expected = Math.round(((100 - fire.now) / (100 - fire.after) - 1) * 100);
  // ("at least" when the same piece also adds to the pool, "about" when it does not.)
  assert.match(line.text, new RegExp(`^You would survive a Fire hit (about|at least) ${expected}% bigger\\.$`));
  assert.ok(Array.isArray(cmp.gates));
  // What keeps killing you: what one more point is worth just now, from the same sum.
  session.setKiller('fire');
  const worth = Math.round((1 / (100 - before)) * 1000) / 10;
  assert.match(session.getState().killer.picked.say, new RegExp(`One more point lets you survive a Fire hit about ${String(worth).replace('.', '\\.')}% bigger\\.`));
});

test('0.32.0 signals: a Mana-stacking build is recognised from its file, weighed for it, and told why', () => {
  const xml = fx.POB_XML.replace('</PathOfBuilding2>', `  <Tree activeSpec="1"><Spec treeVersion="0_5" nodes="45918,57513,19044"/></Tree>
  <Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true"><Gem nameSpec="Archmage" enabled="true"/></Skill></SkillSet></Skills>
</PathOfBuilding2>`);
  const plain = makeSession();
  plain.session.start();
  plain.session.importBuild(encodePobCode(fx.POB_XML));
  const before = plain.session.getState();
  assert.deepEqual(before.build.signals.list, [], 'an ordinary build has nothing unusual said about it');

  const { session } = makeSession();
  session.start();
  session.importBuild(encodePobCode(xml));
  // The test character holds a bow: Archmage and Spell Damage do nothing for attacks, and Rook does not say they do.
  let state = session.getState();
  assert.ok(!state.build.signals.list.some((sig) => sig.id === 'mana-damage'), 'not for a build of attacks');
  assert.ok(state.build.signals.list.some((sig) => sig.id === 'mana-takes-hits'), 'Mind Over Matter holds whatever the build fights with');
  // Told it is a build of spells (as a wand or staff in hand would tell him), the Mana rule holds.
  session.resetWeights('spell');
  state = session.getState();
  assert.equal(state.build.signals.applied, true);
  const says = state.build.signals.list.map((sig) => sig.say).join(' | ');
  assert.match(says, /Maximum Mana counts as damage for you \(Archmage and Arcane Intensity\)/);
  assert.match(says, /Mana takes hits before your Life \(Mind Over Matter\)/);
  assert.match(says, /Energy Shield becomes Mana \(Eldritch Battery\)/);
  const w = session.weights;
  assert.ok(w['# to maximum mana'] >= w['# to maximum life'], 'Mana is weighed at least as Life is');
  assert.equal(w['# to maximum energy shield'], w['# to maximum mana']);
  assert.ok(w['# to maximum mana'] > plain.session.weights['# to maximum mana']);
  // A weight set by hand is the player's: the signals are still said, and the page is told they are not in the weights.
  session.setWeight('# to maximum mana', 0.1);
  assert.equal(session.getState().build.signals.applied, false);
  session.resetWeights('spell');
  assert.ok(session.weightNotes.some((n) => /Maximum Mana counts as damage.*A judgement/.test(n)), 'the reason is among the notes on the weights, and called a judgement');
  // A build saved for another version of the tree: its passives are not read, and Rook says so (the gem still counts).
  const other = makeSession();
  other.session.start();
  other.session.importBuild(encodePobCode(xml.replace('treeVersion="0_5"', 'treeVersion="1_0"')));
  other.session.resetWeights('spell');
  const o = other.session.getState().build.signals;
  assert.match(o.unread, /saved for another version of the passive tree \(1\.0\)/);
  assert.deepEqual(o.list.map((sig) => sig.id), ['mana-damage']);

  // Chaos Inoculation: nothing asks for Life or Chaos Resistance, and Chaos is not offered as what is killing you.
  const ci = makeSession();
  ci.session.start();
  ci.session.importBuild(encodePobCode(fx.POB_XML.replace('</PathOfBuilding2>', '<Tree activeSpec="1"><Spec treeVersion="0_5" nodes="56349"/></Tree></PathOfBuilding2>')));
  const c = ci.session.getState();
  assert.ok(c.build.signals.list.some((sig) => sig.id === 'no-life'));
  const chaos = c.checklist.checkup.lines.find((line) => line.id === 'chaos');
  assert.equal(chaos.pass, true);
  assert.match(chaos.text, /immune/);
  ci.session.setKiller('chaos');
  assert.match(ci.session.getState().killer.picked.say, /Chaos Inoculation: Chaos damage cannot hurt you/);
  assert.equal(ci.session.getState().killer.picked.counted, false);
});

test('0.33.0 price it: a link the trade site runs itself, for items like the one copied, with no request of Rook\'s', async () => {
  const site = fakeTradeSite();
  const { session } = makeSession({ fetch: site.fetch });
  session.start();
  session.importBuild(encodePobCode(fx.POB_XML));
  await assert.rejects(() => session.itemSearchUrl(), /Copy an item/);

  // A Unique is looked up by its name.
  session.onClipboardText(fx.UNIQUE_BELT);
  let query = unpackQuery((await session.itemSearchUrl()).split('/').pop());
  assert.equal(query.name, session.lastItem.name);
  assert.equal(query.type, session.lastItem.baseType);

  // A Rare: its type, and its own Modifiers at four fifths of their rolls, all but one of them wanted.
  session.onClipboardText(fx.RING_ADVANCED);
  const url = await session.itemSearchUrl();
  assert.match(url, /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Standard\/[A-Za-z0-9_-]+=*$/);
  query = unpackQuery(url.split('/').pop());
  assert.equal(query.filters.type_filters.filters.category.option, 'accessory.ring');
  const group = query.stats[0];
  assert.equal(group.type, 'count');
  assert.ok(group.filters.length >= 2, 'its Modifiers are asked for');
  assert.equal(group.value.min, group.filters.length >= 3 ? group.filters.length - 1 : group.filters.length, 'from three up one of them may be missing: items like it, not only its twin');
  assert.equal(query.filters.type_filters.filters.rarity.option, 'nonunique');
  for (const f of group.filters) assert.ok(f.value && f.value.min >= 1, 'each with a floor');
  const life = session.lastItem.stats.find((s) => s.key === '# to maximum life');
  if (life) assert.ok(group.filters.some((f) => f.value.min === Math.floor(life.value * 0.8)), 'four fifths of the roll');
  assert.equal(site.searches().length, 0, 'the link is the search: Rook sends none of his own');
  // An item not yet identified has nothing to search by, and is not looked up as a Unique of its base\'s name.
  session.lastItem = { ...session.lastItem, rarity: 'Unique', name: session.lastItem.baseType, flags: { unidentified: true } };
  await assert.rejects(() => session.itemSearchUrl(), /Identify it first/);
});

test('0.33.0 what now: Rook always has one next thing, and it follows what has happened', () => {
  const { session } = makeSession();
  session.start();
  let now = session.getState().whatNow;
  assert.equal(now.kind, 'start');
  assert.match(now.text, /Tell Rook about your character/);
  assert.equal(now.open.panel, 'start');

  session.importSample();
  now = session.getState().whatNow;
  assert.equal(now.kind, 'checklist');
  const next = session.getState().checklist.next;
  assert.ok(now.text.toLowerCase().includes(String(next.action || next.label).toLowerCase()), 'the checklist\'s next step, in a few words');
  assert.ok(now.why && now.why.length < 140);
  assert.equal(now.open.panel, 'gear');

  // Told what keeps killing them, that comes first.
  session.setKiller('fire');
  now = session.getState().whatNow;
  assert.equal(now.kind, 'killer');
  assert.match(now.text, /Fire Resistance/);
  session.setKiller(null);

  // One sentence each, never a paragraph.
  for (const field of ['text', 'why']) assert.ok(!/\n/.test(now[field] || ''));

  // From typed numbers, with nothing failing: Rook has not seen the gear, so he asks to, and does not say all is well.
  const typed = makeSession();
  typed.session.start();
  typed.session.typeBuild({ level: 22, life: 5000, fire: 75, cold: 75, lightning: 75, style: 'attack' });
  now = typed.session.getState().whatNow;
  assert.equal(now.kind, 'show');
  assert.match(now.text, /^Show Rook your /);
  assert.doesNotMatch(`${now.text} ${now.why}`, /Nothing needs fixing|better than you wear/);
  // What they say kills them is at its maximum: Rook's own words on that, not "nothing needs fixing" beside it.
  typed.session.setKiller('fire');
  now = typed.session.getState().whatNow;
  assert.doesNotMatch(now.text, /Nothing needs fixing just now/);
  // A craft under way is the next thing.
  const crafting = makeSession();
  crafting.session.start();
  crafting.session.importSample();
  crafting.session.coach.active = true;
  crafting.session.coach.advice = { say: 'Use an Orb of Augmentation. It adds a second Modifier.' };
  now = crafting.session.getState().whatNow;
  assert.equal(now.kind, 'craft');
  assert.equal(now.why, 'Use an Orb of Augmentation.');
  assert.equal(now.open.panel, 'coach');
});

test('0.34.0 stages: Rook offers the next stage once when he sees progress (the Quiet stage is gone: three remain)', () => {
  const { session, events, saved } = makeSession();
  session.start();
  session.importSample();
  let state = session.getState();
  assert.deepEqual(state.presets.map((x) => x.id), ['simple', 'standard', 'full']);
  assert.equal(state.settings.preset, 'simple');

  // Not on a few copies, nor before a first trade.
  const copy = () => { events.length = 0; session.onClipboardText(fx.MAGIC_ONE_MOD); return crowSays(events); };
  for (let i = 0; i < 45; i += 1) assert.ok(!copy().includes('stageOffer'), 'no offer before the first trade is done');
  session.setSettings({ tradeIntro: false });
  const said = copy();
  assert.ok(said.includes('stageOffer'), 'with the walkthrough behind them and enough items shown, he offers to say less');
  const offer = events.filter((e) => e.type === 'crow').flatMap((e) => e.actions).find((a) => a.category === 'stageOffer');
  assert.deepEqual(offer.buttons.map((b) => b.action), ['preset-standard']);
  assert.equal(offer.kind, 'ask');
  assert.ok(saved().settings.offered.includes('standard'));
  // (0.34.0 review) The item still gets its own plain answer, first; the offer comes after it and does not stand in for it.
  const itemAt = events.findIndex((e) => e.type === 'item');
  const offerAt = events.findIndex((e) => e.type === 'crow' && e.actions.some((a) => a.category === 'stageOffer'));
  assert.ok(itemAt >= 0 && offerAt > itemAt);
  assert.equal(events[itemAt].spoken, false, 'the plain note about the item still shows');
  assert.ok(events[itemAt].ack.text);
  // Simple to Standard shows more, so the question is about numbers, not about saying less.
  assert.doesNotMatch(offer.text, /say less/i);
  assert.match(offer.text, /numbers/i);
  // The offer waits in Settings until it is answered, so a mark that was never read is not lost.
  assert.deepEqual(session.getState().stageOffer, { to: 'standard', name: 'Standard' });
  assert.equal(saved().settings.offerPending, 'standard');
  for (let i = 0; i < 5; i += 1) assert.ok(!copy().includes('stageOffer'), 'asked once, never again');
  assert.equal(session.getState().settings.preset, 'simple', 'he never switches by himself');
  session.dismissNotice('stage:standard');
  assert.equal(session.getState().stageOffer, null, 'waved away: gone from Settings too');
  // Silent: nothing is said, so nothing is used up; he asks once he may speak again.
  {
    const mute = makeSession();
    mute.session.start(); mute.session.importSample(); mute.session.setSettings({ tradeIntro: false });
    mute.session.settings = { ...mute.session.settings, chattiness: 'silent' };
    mute.session.brain.setSettings(mute.session.settings);
    for (let i = 0; i < 45; i += 1) { mute.events.length = 0; mute.session.onClipboardText(fx.MAGIC_ONE_MOD); assert.ok(!crowSays(mute.events).includes('stageOffer')); }
    assert.ok(!(mute.saved().settings.offered || []).includes('standard'), 'an offer nobody saw is not counted as made');
    assert.equal(mute.session.getState().stageOffer, null);
    mute.session.settings = { ...mute.session.settings, chattiness: 'normal' };
    mute.session.brain.setSettings(mute.session.settings);
    mute.events.length = 0; mute.session.onClipboardText(fx.MAGIC_ONE_MOD);
    assert.ok(crowSays(mute.events).includes('stageOffer'));
  }

  // Taken up: Standard. Nothing follows it: the Quiet stage was Standard with less talk, and is no longer offered.
  session.applyPreset('standard');
  for (let i = 0; i < 200; i += 1) assert.ok(!copy().includes('stageOffer'), 'Standard is the last stage offered');
  assert.equal(session.getState().stageOffer, null, 'answered');
  assert.deepEqual(saved().settings.offered, ['standard']);
  assert.throws(() => session.applyPreset('quiet'), /does not exist/);
  state = session.getState();
  assert.equal(state.settings.show.scores, true);
  // Back to Simple puts his voice back.
  session.setSettings({ chattiness: 'quiet' });
  session.applyPreset('simple');
  assert.equal(session.getState().settings.chattiness, 'normal');
  // (0.34.0 review) How much he says is part of a stage: changed by hand, the name no longer fits.
  session.applyPreset('standard');
  session.setSettings({ chattiness: 'chatty' });
  assert.equal(session.getState().settings.preset, 'custom');
  session.setSettings({ chattiness: 'normal' });
  assert.equal(session.getState().settings.preset, 'standard');
  session.applyPreset('simple');
  session.hush();
  assert.equal(session.getState().settings.preset, 'custom', 'hushed by hand');
  session.applyPreset('simple');
  // A player who had chosen Quiet is on Standard now, and Rook talks as little as he did for them.
  {
    const was = makeSession({ saved: { settings: { preset: 'quiet', chattiness: 'quiet', alerts: 'answers', tidy: true, offered: ['standard', 'quiet'], offerPending: 'quiet', show: { scores: true, graph: true, bestBuys: true, weights: false, recipes: true, craftDetail: true } } } });
    was.session.start();
    const st = was.session.getState();
    assert.equal(st.settings.preset, 'standard');
    assert.equal(st.settings.chattiness, 'quiet', 'the quieter talk is kept');
    assert.equal(st.settings.alerts, 'answers', 'and so is how he tells them things');
    assert.equal(st.settings.show.scores, true);
    assert.equal(st.stageOffer, null, 'an offer of a stage that is gone does not wait in Settings');
    was.session.setSettings({ tradeIntro: false });
    assert.equal(was.saved().settings.preset, 'standard');
    assert.equal(was.saved().settings.chattiness, 'quiet');
  }
  // A player on Full, or with settings of their own, is never offered a stage.
  const full = makeSession();
  full.session.start(); full.session.importSample(); full.session.applyPreset('full'); full.session.setSettings({ tradeIntro: false });
  for (let i = 0; i < 260; i += 1) { full.events.length = 0; full.session.onClipboardText(fx.MAGIC_ONE_MOD); assert.ok(!crowSays(full.events).includes('stageOffer')); }
});

test('0.34.0 check-up: a Life flask a tier or more behind what the level allows is said, with the fix that costs no orbs', () => {
  const { checkup } = require('../src/core/checkup');
  const tiers = leveling.flasks;
  const run = (flasks, level) => checkup({ stats: {}, level, data: checklistData.checkup, worn: () => null, slots: [], flasks, flaskTiers: tiers }).lines.find((l) => l.id === 'flask');
  let line = run([{ itemClass: 'Life Flasks', baseType: 'Medium Life Flask' }], 23);
  assert.equal(line.pass, false);
  assert.match(line.text, /Medium Life Flask.*Giant/);
  assert.match(line.fix, /vendor/);
  assert.doesNotMatch(line.fix, /Exalted|orb to/i);
  // (0.35.0) Only said when there is something to do: a flask that is fine, unknown or Unique takes no room.
  assert.equal(run([{ itemClass: 'Life Flasks', baseType: 'Giant Life Flask' }], 23), undefined);
  assert.equal(run([{ itemClass: 'Life Flasks', baseType: 'Giant Life Flask' }], 29), undefined, 'the newest it can use');
  assert.equal(run([{ itemClass: 'Mana Flasks', baseType: 'Lesser Mana Flask' }], 23), undefined, 'no Life flask seen: not judged');
  assert.equal(run([], 23), undefined);
  assert.equal(run(undefined, 23), undefined);
  assert.equal(run([{ itemClass: 'Life Flasks', baseType: 'Odd Life Flask' }], 23), undefined, 'a name Rook does not know: not judged');
  // A Magic flask carries its affixes in its name; a Unique one is not judged by its tier; "an" before a vowel.
  line = run([{ itemClass: 'Life Flasks', rarity: 'Magic', baseType: 'Seething Medium Life Flask of the Doctor' }], 23);
  assert.equal(line.pass, false);
  assert.equal(run([{ itemClass: 'Life Flasks', rarity: 'Magic', baseType: 'Seething Giant Life Flask of the Doctor' }], 23), undefined);
  assert.equal(run([{ itemClass: 'Life Flasks', rarity: 'Unique', name: 'Odd One', baseType: 'Medium Life Flask' }], 60), undefined);
  line = run([{ itemClass: 'Life Flasks', baseType: 'Lesser Life Flask' }], 90);
  assert.doesNotMatch(`${line.text} ${line.want}`, /\ba [AEIOU]/);
  // One sentence and the fix; no second line of reasons.
  assert.ok(line.text.length < 90);
  // In the session the line is absent when the build file carries no flask.
  const { session } = makeSession();
  session.start(); session.importSample();
  assert.ok(!session.getState().checklist.checkup.lines.some((l) => l.id === 'flask'));
});

test('0.35.2: a two-handed weapon is weighed against the main hand, never an empty off hand', () => {
  const { candidateSlots } = require('../src/core/slots');
  assert.deepEqual(candidateSlots('Bows'), ['weapon1', 'weapon2'], 'asked without the gear, both hands are named as before');
  assert.deepEqual(candidateSlots('Bows', { weapon1: { itemClass: 'Bows' }, weapon2: null }), ['weapon1']);
  assert.deepEqual(candidateSlots('Bows', { weapon1: { itemClass: 'Bows' }, weapon2: { itemClass: 'Quivers' } }), ['weapon1']);
  // Two two-handers worn at once (a passive allows it): the off hand is then a place for one.
  assert.deepEqual(candidateSlots('Two Hand Maces', { weapon1: { itemClass: 'Two Hand Maces' }, weapon2: { itemClass: 'Two Hand Maces' } }), ['weapon1', 'weapon2']);
  assert.deepEqual(candidateSlots('Wands', { weapon1: { itemClass: 'Wands' }, weapon2: null }), ['weapon1', 'weapon2'], 'a one-hander is untouched');
  const { session } = makeSession();
  session.start();
  session.importSample();
  assert.equal(session._equipped('weapon2'), null, 'the sample wears a bow and nothing in the off hand');
  assert.equal(session._equipped('weapon1').itemClass, 'Bows');
  session.onClipboardText(fx.BOW_ADVANCED);
  assert.equal(session.lastSlot, 'weapon1');
});

test('0.37.0: after a release that rebuilt the game, Rook says his own lists are older than it, until they are refreshed', () => {
  const before = makeSession({ gameVersion: require('../data/game-version.json') });
  before.clock.t = Date.parse('2026-12-10T12:00:00Z');
  before.session.start();
  assert.equal(before.session.getState().dataStale, null, 'not before the release');
  const after = makeSession({ gameVersion: require('../data/game-version.json') });
  after.clock.t = Date.parse('2026-12-12T12:00:00Z');
  after.session.start();
  const stale = after.session.getState().dataStale;
  assert.equal(stale.name, '1.0');
  assert.match(stale.text, /before 1\.0/);
  assert.ok(stale.text.length < 120, 'one short line');
  // Lists made after the release: nothing to say.
  after.session.data = { ...after.session.data, book: { ...after.session.data.book, madeAt: '2026-12-20' }, gems: { ...after.session.data.gems, made: '2026-12-20' } };
  assert.equal(after.session.getState().dataStale, null);
});

test('prices: the session uses the published prices of the player\'s own league, and says what a copied stack is worth', () => {
  const feed = require('../src/core/price-feed');
  const { session, events } = makeSession();
  const overview = (rate, lines) => ({ core: { primary: 'divine', rates: { exalted: rate } }, lines: lines.map(([id, v, vol]) => ({ id, primaryValue: v, volumePrimaryValue: vol })), items: lines.map(([id, , , name]) => ({ id, name })) });
  const published = feed.makeFile([
    { id: 'Standard', name: 'Standard', overviews: [overview(1000, [['regal', 0.0002, 50, 'Regal Orb'], ['ess', 0.012, 90, 'Greater Essence of Haste'], ['aug', 0.00001, 0.00001, 'Orb of Augmentation']])] },
    { id: 'Hardcore', name: 'Hardcore', overviews: [overview(500, [['ess', 0.1, 90, 'Greater Essence of Haste']])] },
  ], session.now());
  session.setSettings({ league: 'Standard' });
  session.setPublishedPrices(published);
  let list = session._priceList();
  assert.equal(list.source, 'published');
  assert.equal(list.list.find((o) => o.name === 'Regal Orb').each, 0.2);
  assert.equal(list.list.find((o) => o.name === 'Orb of Transmutation').each, P('Orb of Transmutation'), 'not in the file: as shipped');

  const essence = 'Item Class: Stackable Currency\nRarity: Currency\nGreater Essence of Haste\n--------\nStack Size: 3/10\n--------\nUpgrades a Magic item to a Rare item\n';
  session.onClipboardText(essence);
  const said = () => events.filter((e) => e.type === 'item').pop().ack.text;
  assert.match(said(), /^Worth about 12 Exalted Orbs each, about 36 Exalted Orbs for these 3\. \(poe\.ninja, Standard, /);
  session.onClipboardText('Item Class: Stackable Currency\nRarity: Currency\nOrb of Augmentation\n--------\nStack Size: 40/40\n');
  assert.match(said(), /^About 100 of these make 1 Exalted Orb; these 40 are worth less than 1 Exalted Orb\. Few are traded, so that is rough\./);

  // Another league: its own price, never Standard's; and an item it does not list gets no price at all.
  session.setSettings({ league: 'Hardcore' });
  assert.equal(session._priceList().source, 'shipped');
  session.onClipboardText(essence);
  assert.match(said(), /^Worth about 50 Exalted Orbs each/);
  session.onClipboardText('Item Class: Stackable Currency\nRarity: Currency\nOrb of Augmentation\n--------\nStack Size: 40/40\n');
  assert.equal(said(), 'Rook only judges equipment.');
  session.setPublishedPrices('rubbish');
  session.onClipboardText(essence);
  assert.equal(said(), 'Rook only judges equipment.');
});

test('rates: with none set by the player, Rook uses his published prices for the league; the player\'s own figure wins', () => {
  const feed = require('../src/core/price-feed');
  const { session } = makeSession();
  const overview = { core: { primary: 'divine', rates: { exalted: 100 } }, lines: [{ id: 'divine', primaryValue: 1, volumePrimaryValue: 50 }, { id: 'chaos', primaryValue: 0.05, volumePrimaryValue: 50 }, { id: 'annul', primaryValue: 0.3, volumePrimaryValue: 50 }], items: [{ id: 'divine', name: 'Divine Orb' }, { id: 'chaos', name: 'Chaos Orb' }, { id: 'annul', name: 'Orb of Annulment' }] };
  session.setSettings({ league: 'Standard' });
  assert.deepEqual(session.getState().trade.rates.used, {}, 'nothing known: nothing used');
  session.setPublishedPrices(feed.makeFile([{ id: 'Standard', name: 'Standard', overviews: [overview] }], session.now()));
  let rates = session.getState().trade.rates;
  assert.equal(rates.used.divine, 100);
  assert.equal(rates.used.chaos, 5);
  assert.equal(rates.used.annul, 30, 'any currency the trade site prices in');
  assert.equal(rates.from.divine, 'published');
  assert.ok(rates.made, 'and says how old the figures are');
  assert.equal(session.getState().settings.rates.divine, null, 'the setting itself is left alone');
  session.setSettings({ rates: { divine: 120 } });
  rates = session.getState().trade.rates;
  assert.equal(rates.used.divine, 120);
  assert.equal(rates.from.divine, 'yours');
  assert.equal(rates.used.chaos, 5);
  // Another league has its own list, or none: never this one's.
  session.setSettings({ league: 'Hardcore' });
  rates = session.getState().trade.rates;
  assert.equal(rates.used.chaos, undefined);
  assert.equal(rates.used.divine, 120);
});

test('orbs: copying an orb says what it does and whether to use it, before what it is worth', () => {
  const feed = require('../src/core/price-feed');
  const orbs = { orbs: [{ name: 'Regal Orb', does: 'Turns a Magic item into a Rare one.', advice: 'Use it on gear you wear.' }] };
  const { session, events } = makeSession({ orbs });
  const said = () => events.filter((e) => e.type === 'item').pop().ack;
  const regal = 'Item Class: Stackable Currency\nRarity: Currency\nRegal Orb\n--------\nStack Size: 4/20\n';
  // With no price for it, the help alone.
  session.onClipboardText(regal);
  assert.equal(said().text, 'Turns a Magic item into a Rare one. Use it on gear you wear.');
  assert.equal(said().tone, 'info');
  // With a price, the help first and the worth after.
  const overview = { core: { primary: 'divine', rates: { exalted: 1000 } }, lines: [{ id: 'regal', primaryValue: 0.002, volumePrimaryValue: 50 }], items: [{ id: 'regal', name: 'Regal Orb' }] };
  session.setSettings({ league: 'Standard' });
  session.setPublishedPrices(feed.makeFile([{ id: 'Standard', name: 'Standard', overviews: [overview] }], session.now()));
  session.onClipboardText(regal);
  assert.match(said().text, /^Turns a Magic item into a Rare one\. Use it on gear you wear\. Worth about 2 Exalted Orbs each, about 8 Exalted Orbs for these 4\. \(poe\.ninja, Standard, /);
  // Something he has no entry for is left as it was; and gear is never answered this way.
  session.onClipboardText('Item Class: Stackable Currency\nRarity: Currency\nMystery Shard\n--------\nStack Size: 1/20\n');
  assert.equal(said().text, 'Rook only judges equipment.');
});

test('declutter: settings and state that no page uses are gone, and an old state file is put right', () => {
  const old = makeSession({ saved: { settings: { league: 'Standard', preset: 'custom', hotkeys: { toggleOverlay: 'Alt+Shift+O', summon: 'Alt+Shift+R' }, show: { recipes: true, allRewards: true, leveling: false, scores: true } } } });
  old.session.start();
  const st = old.session.getState();
  // The key that hid the whole overlay is gone (the summon key puts Rook away); the others stand.
  assert.deepEqual(Object.keys(st.settings.hotkeys).sort(), ['copyRead', 'readClipboard', 'summon']);
  assert.equal(st.settings.hotkeys.summon, 'Alt+Shift+R');
  old.session.setSettings({ hotkeys: { toggleOverlay: 'F9' } });
  assert.equal('toggleOverlay' in old.session.getState().settings.hotkeys, false);
  assert.equal('toggleOverlay' in old.saved().settings.hotkeys, false);
  // Switches for pages taken out long ago.
  assert.deepEqual(Object.keys(st.settings.show).sort(), ['bestBuys', 'coach', 'costs', 'craftDetail', 'graph', 'guide', 'scores', 'weights']);
  assert.equal(st.settings.show.scores, true);
  old.session.setSettings({ show: { recipes: true } });
  assert.equal('recipes' in old.session.getState().settings.show, false);
  // The old recipe list is no longer sent to the page (the coach's plans replaced it); a mistake in the file is still found.
  assert.equal('recipes' in st, false);
  assert.equal('recipeProblems' in st, false);
  assert.deepEqual(old.session.recipeProblems, []);
});

// ------------------------------------------------ "Read what I'm wearing": one press in Rook, then a copy on each piece

const sweepItem = (cls, name, base, line) => `Item Class: ${cls}\nRarity: Rare\n${name}\n${base}\n--------\nItem Level: 30\n--------\n${line || '+40 to maximum Life'}\n`;
const SWEEP_RING_B = fx.RING_ADVANCED.replace('Dusk Coil', 'Ember Loop');
const SWEEP_RING_C = fx.RING_ADVANCED.replace('Dusk Coil', 'Third Band');
const lastAck = (events) => events.filter((e) => e.type === 'item').at(-1).ack;

test('sweep: two rings land in Ring 1 and Ring 2, a second copy of one is not placed twice, a third ring changes nothing', () => {
  const { session, events } = makeSession();
  session.start();
  session.importBuild(encodePobCode(fx.POB_XML));
  assert.equal(session.getState().sweep.on, false);
  session.sweepStart();
  let sweep = session.getState().sweep;
  assert.equal(sweep.on, true);
  assert.deepEqual(sweep.slots.map((s) => s.key), ['weapon1', 'weapon2', 'helmet', 'body', 'gloves', 'boots', 'amulet', 'ring1', 'ring2', 'belt']);
  assert.deepEqual([sweep.count, sweep.total, sweep.last], [0, 10, null]);

  events.length = 0;
  assert.equal(session.onClipboardText(fx.RING_ADVANCED), true);
  assert.equal(lastAck(events).text, 'Ring 1 read. 1 of 10.');
  assert.deepEqual(crowSays(events), [], 'what is worn is not judged: no verdict, nothing said aloud');
  assert.equal(session.getState().lastComparison, null);
  session.onClipboardText(SWEEP_RING_B);
  assert.equal(lastAck(events).text, 'Ring 2 read. 2 of 10.');
  assert.equal(session.overrides.ring1.name, 'Dusk Coil');
  assert.equal(session.overrides.ring2.name, 'Ember Loop');

  session.onClipboardText(fx.RING_ADVANCED);
  assert.equal(lastAck(events).text, 'Already read: Ring 1.');
  assert.equal(session.overrides.ring2.name, 'Ember Loop');

  const before = JSON.stringify(session.overrides);
  session.onClipboardText(SWEEP_RING_C);
  assert.match(lastAck(events).text, /^Not placed: Ring 1 and Ring 2 are already read\./);
  assert.equal(JSON.stringify(session.overrides), before);

  sweep = session.getState().sweep;
  assert.deepEqual([sweep.count, sweep.total], [2, 10]);
  assert.deepEqual(sweep.slots.filter((s) => s.read).map((s) => [s.key, s.name]), [['ring1', 'Dusk Coil'], ['ring2', 'Ember Loop']]);
  assert.match(sweep.last.text, /^Not placed/);
  assert.doesNotThrow(() => JSON.stringify(session.getState()));
});

test('sweep: weapons and off hands go where the game allows, unidentified gear is refused, other things are answered as before', () => {
  const { session, events } = makeSession();
  session.start();
  session.sweepStart();
  // A one-handed weapon, a second one, then a shield: Main Hand, Off Hand, and nowhere left.
  session.onClipboardText(sweepItem('One Hand Maces', 'Grim Knell', 'Wooden Club'));
  session.onClipboardText(sweepItem('One Hand Maces', 'Dire Knell', 'Wooden Club'));
  assert.deepEqual([session.overrides.weapon1.name, session.overrides.weapon2.name], ['Grim Knell', 'Dire Knell']);
  session.onClipboardText(sweepItem('Shields', 'Grim Ward', 'Braced Tower Shield'));
  assert.match(lastAck(events).text, /^Not placed: Off Hand is already read\./);
  assert.equal(session.overrides.weapon2.name, 'Dire Knell');

  // A two-handed weapon goes in the Main Hand only; with a bow there, the quiver goes in the Off Hand.
  session.sweepStart();
  session.onClipboardText(fx.BOW_ADVANCED);
  assert.equal(session.overrides.weapon1.name, 'Gale Song');
  session.onClipboardText(fx.MACE_MAGIC_ADVANCED);
  assert.match(lastAck(events).text, /^Not placed: Main Hand is already read\./);
  session.onClipboardText(sweepItem('Quivers', 'Storm Quill', 'Broadhead Quiver'));
  assert.equal(session.overrides.weapon2.name, 'Storm Quill');
  assert.equal(session.overrides.weapon1.name, 'Gale Song');

  const before = JSON.stringify(session.overrides);
  session.onClipboardText(sweepItem('Helmets', 'Grim Crest', 'Iron Greathelm', 'Unidentified'));
  assert.match(lastAck(events).text, /^Unidentified/);
  assert.equal(JSON.stringify(session.overrides), before);

  // Not gear: said as it always is, and the sweep stays on.
  session.onClipboardText(sweepItem('Life Flasks', 'Brisk Flask', 'Lesser Life Flask', 'Recovers 80 Life over 3 Seconds'));
  assert.equal(lastAck(events).text, 'Rook only judges equipment.');
  assert.equal(JSON.stringify(session.overrides), before);
  assert.equal(session.getState().sweep.on, true);
});

test('sweep: with a Path of Building build, typed numbers or no build at all, it leaves what “I’m wearing this” leaves', () => {
  const setups = {
    'Path of Building': (s) => s.importBuild(encodePobCode(fx.POB_XML)),
    'typed numbers': (s) => s.typeBuild({ level: 22, life: 600, fire: 10, cold: -5, lightning: 30, style: 'attack' }),
    'no build': () => {},
  };
  for (const [name, setup] of Object.entries(setups)) {
    const byHand = makeSession();
    byHand.session.start();
    setup(byHand.session);
    for (const [text, slot] of [[fx.GLOVES_UPGRADE_PLAIN, 'gloves'], [fx.HELMET_PLAIN, 'helmet'], [fx.RING_ADVANCED, 'ring1'], [SWEEP_RING_B, 'ring2']]) {
      byHand.session.onClipboardText(text);
      byHand.session.setEquippedFromLastItem(slot);
    }
    const swept = makeSession();
    swept.session.start();
    setup(swept.session);
    swept.session.sweepStart();
    for (const text of [fx.RING_ADVANCED, fx.HELMET_PLAIN, SWEEP_RING_B, fx.GLOVES_UPGRADE_PLAIN]) swept.session.onClipboardText(text);
    swept.session.sweepStop();
    assert.deepEqual(Object.keys(swept.session.overrides).sort(), ['gloves', 'helmet', 'ring1', 'ring2'], name);
    assert.deepEqual(swept.session.overrides, byHand.session.overrides, name);
    assert.deepEqual(swept.saved().overrides, byHand.saved().overrides, `${name}: saved the same`);
    assert.deepEqual(swept.session.weights, byHand.session.weights, `${name}: the same weights`);
    const tiles = (s) => s.getState().slots.map((x) => [x.key, x.source, x.item && x.item.name]);
    assert.deepEqual(tiles(swept.session), tiles(byHand.session), name);
    assert.equal(swept.session.getState().lastComparison, null, name);
    assert.equal('sweep' in swept.saved(), false, 'a sweep is not kept on disk');
  }
});

test('sweep: Done keeps what was read, it ends by itself after ten minutes or when every slot is read, and off it changes nothing', () => {
  const { session, events, clock } = makeSession();
  session.start();
  session.importBuild(encodePobCode(fx.POB_XML));

  // No sweep: a copy is judged as ever, and nothing is put on.
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(session.getState().lastComparison.verdict, 'upgrade');
  assert.match(lastAck(events).text, /better than your Gloves/);
  assert.deepEqual(session.overrides, {});

  session.sweepStart();
  session.onClipboardText(fx.HELMET_PLAIN);
  session.sweepStop();
  assert.equal(session.getState().sweep.on, false);
  assert.equal(session.overrides.helmet.name, 'Grim Crest');
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(session.getState().lastComparison.verdict, 'upgrade', 'after Done a copy is a candidate again');
  assert.equal(session.overrides.gloves, undefined);

  // Ten minutes: seen when the state is read, and when the next item arrives. No timer runs.
  session.sweepStart();
  session.onClipboardText(fx.RING_ADVANCED);
  clock.t += 9 * 60 * 1000;
  assert.equal(session.getState().sweep.on, true);
  clock.t += 61 * 1000;
  assert.equal(session.getState().sweep.on, false);
  assert.equal(session.overrides.ring1.name, 'Dusk Coil');
  session.sweepStart();
  clock.t += 10 * 60 * 1000 + 1;
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(session.overrides.gloves, undefined, 'the sweep had lapsed: the gloves are judged, not put on');
  assert.equal(session.getState().lastComparison.verdict, 'upgrade');

  // Every slot read: it ends itself and says so.
  session.sweepStart();
  const all = [
    sweepItem('One Hand Maces', 'Grim Knell', 'Wooden Club'), sweepItem('Shields', 'Grim Ward', 'Braced Tower Shield'), fx.HELMET_PLAIN,
    sweepItem('Body Armours', 'Dusk Shell', 'Fur Plate'), fx.GLOVES_UPGRADE_PLAIN, sweepItem('Boots', 'Swift Tread', 'Rough Greaves'),
    sweepItem('Amulets', 'Pale Charm', 'Crimson Amulet'), fx.RING_ADVANCED, SWEEP_RING_B,
  ];
  for (const text of all) session.onClipboardText(text);
  assert.equal(session.getState().sweep.count, 9);
  session.onClipboardText(fx.UNIQUE_BELT);
  assert.match(lastAck(events).text, /^Belt read\. That is all 10\b/);
  assert.equal(session.getState().sweep.on, false);
  assert.equal(Object.keys(session.overrides).length, 10);

  // Both hands on the weapon: the Off Hand is not waited for.
  const two = makeSession();
  two.session.start();
  two.session.sweepStart();
  two.session.onClipboardText(fx.MACE_MAGIC_ADVANCED);
  assert.equal(lastAck(two.events).text, 'Main Hand read. 1 of 9.');
  assert.equal(two.session.getState().sweep.slots.find((s) => s.key === 'weapon2').unused, true);
});
