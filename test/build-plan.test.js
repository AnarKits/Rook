'use strict';

/** The game's own build files (0.36.0): read as a plan, never as the character. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseBuildPlan, cleanPlan, stripMarkup, planMain, planNote, planTitle, planStale, SLOT_BY_INVENTORY } = require('../src/core/build-plan');
const { Session } = require('../src/core/session');
const { SLOT_BY_KEY } = require('../src/core/slots');
const gems = require('../data/gems.json');
const book = require('../data/book.json');

const read = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const DEADEYE = read('lightning-arrow-deadeye.build');
const ARCHMAGE = read('archmage-spark-stormweaver.build');
const data = { gems, book };
const MANA = '# to maximum mana';
const LIFE = '# to maximum life';

function makeSession(saved = {}) {
  let kept = saved;
  const load = (name) => require(`../data/${name}.json`);
  const session = new Session({
    data: { recipes: load('recipes'), leveling: load('leveling'), lines: load('crow-lines'), presets: load('weight-presets'), seed: load('trade-stats-seed'), rates: load('rates-snapshot'), looks: load('looks'), overlayPresets: load('overlay-presets'), checklist: load('checklist'), vendorSearch: load('vendor-search'), orbPrices: load('orb-prices'), fit: load('fit'), needs: load('needs'), gems, killers: load('killers'), keepSell: load('keep-sell'), book, signals: load('signals'), sampleBuild: fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-build.xml'), 'utf8') },
    store: { load: () => kept, save: (s) => { kept = JSON.parse(JSON.stringify(s)); } },
    emit: () => {},
    now: () => 1_800_000_000_000,
    random: () => 0,
    version: 'test',
  });
  return { session, saved: () => kept };
}

test('build files: the data carries the game’s ids for gems, passives and ascendancies', () => {
  const names = new Set([...Object.keys(gems.gems), ...gems.supports]);
  assert.ok(Object.keys(gems.ids).length > 900);
  for (const name of Object.values(gems.ids)) assert.ok(names.has(name), `${name} is a gem of the list`);
  assert.equal(gems.ids[`${'Metadata/Items/Gems/SkillGemLightningArrow'.slice(gems.idPrefix.length)}`], 'Lightning Arrow');
  assert.equal(book.nodes[book.ids.passive_keystone_mind_over_matter].name, 'Mind Over Matter');
  for (const [id, number] of Object.entries(book.ids)) assert.ok(book.nodes[number], `${id} leads to a node of the book`);
  assert.ok(book.small.length > 3000 && !book.small.some((id) => id in book.ids), 'the small nodes are listed apart');
  assert.deepEqual(book.ascendancies.Ranger1, { name: 'Deadeye', className: 'Ranger' });
  for (const key of Object.values(SLOT_BY_INVENTORY)) assert.ok(SLOT_BY_KEY[key], `${key} is a slot Rook checks`);
});

test('build files: markup comes out as plain words on one line', () => {
  assert.equal(stripMarkup('<b>{<red>{Any bow}} with <rgb(255, 0, 0)>{Attack Speed}'), 'Any bow with Attack Speed');
  assert.equal(stripMarkup('<bold>{Life}\n<italic>{then Resistances}'), 'Life; then Resistances');
  assert.equal(stripMarkup('Mana < 40? Use <a flask>'), 'Mana < 40? Use <a flask>', 'a "<" that opens no tag is text');
  assert.equal(stripMarkup('<script>{alert(1)}</script>'), 'alert(1)</script>', 'whatever it says, it is only ever text');
  assert.equal(stripMarkup(`a${String.fromCharCode(0)}b${String.fromCharCode(0x202e)}c${String.fromCharCode(0x200b)}`), 'a b c');
  assert.equal(stripMarkup('x'.repeat(500)).length, 240);
  assert.match(stripMarkup('x'.repeat(500)), /…$/);
  assert.equal(stripMarkup(42), '');
  assert.equal(stripMarkup({ toString: () => 'x' }), '');
});

test('build files: a Lightning Arrow Deadeye as Path of Building writes it', () => {
  const plan = parseBuildPlan(DEADEYE, data);
  assert.equal(plan.name, 'Lightning Arrow Deadeye - League Start');
  assert.equal(plan.author, 'Wren of the Vale');
  assert.deepEqual([plan.ascendancy, plan.className], ['Deadeye', 'Ranger']);
  assert.equal(plan.description, 'Lightning Arrow into Lightning Rods. Cap your Resistances before the end of Act 3.');
  assert.deepEqual(plan.skills.map((s) => s.name), ['Lightning Arrow', 'Lightning Rod', 'Herald of Thunder', 'Wind Dancer'], 'every skill is one Rook knows');
  assert.deepEqual(plan.skills[0].supports, ['Elemental Armament I', 'Lightning Attunement', 'Chain I']);
  assert.equal(plan.skills[0].note, 'Level 14');
  assert.deepEqual(plan.passives.map((n) => book.nodes[n].name).sort(), ['Blur', 'Endless Munitions', 'Far Shot', 'Feathered Fletching', 'Gathering Winds', 'Lightning Quick', 'Projectile Speed', 'Sniper']);
  assert.deepEqual(plan.counts, { passives: 12, unknownPassives: 0, skills: 4, unknownGems: 0, otherSlots: 1, cut: 0 }, 'four small passives are counted, not unknown; the charm is not a slot Rook checks');
  assert.equal(planStale(plan), null);
  assert.deepEqual(Object.keys(plan.slotNotes).sort(), ['body', 'boots', 'ring1', 'ring2', 'weapon1', 'weapon2']);
  assert.equal(planNote(plan, 'weapon1', 20), 'Storm Thirst; Advanced Shortbow; Adds 12 to 21 Physical Damage; Adds 3 to 58 Lightning Damage; 14% increased Attack Speed');
  assert.equal(planNote(plan, 'body', null), 'Evasion base. Life first, then the Resistance you are short of.');
  assert.equal(planNote(plan, 'boots', 5), 'Movement Speed above all else.');
  assert.equal(planNote(plan, 'ring2', 5), 'Resistances and Mana < 40? Mana on kill');
  assert.equal(planNote(plan, 'helmet', 5), null);
  assert.equal(planTitle(plan), 'Following: Lightning Arrow Deadeye - League Start, by Wren of the Vale');
  assert.deepEqual(planMain(plan, gems, 14), { name: 'Lightning Arrow', style: 'attack' }, 'the damage skill with the most supports; the herald is passed over');
  const words = [plan.name, plan.author, plan.description, ...plan.skills.map((sk) => sk.note || ''), ...Object.values(plan.slotNotes).flat().map((n) => n.text)].join(' ');
  assert.doesNotMatch(words, /<\w+>|[{}]/, 'no markup is kept');
  assert.doesNotMatch(JSON.stringify(plan), /Metadata/, 'nor a raw id');
});

test('build files: a guide site’s file, with short forms, level spans and the Mana-stacking passives', () => {
  const plan = parseBuildPlan(ARCHMAGE, data);
  assert.deepEqual([plan.ascendancy, plan.className], ['Stormweaver', 'Sorceress']);
  assert.deepEqual(plan.skills.map((s) => s.name), ['Spark', 'Orb of Storms', 'Archmage', 'Mana Remnants']);
  assert.deepEqual(plan.skills[1], { name: 'Orb of Storms', supports: ['Overcharge'], to: 30 });
  assert.deepEqual(plan.skills[2], { name: 'Archmage', supports: [], note: 'The heart of the build', from: 52 });
  assert.ok(['Arcane Intensity', 'Mind Over Matter', 'Eldritch Battery', 'Raw Mana'].every((name) => plan.passives.some((n) => book.nodes[n].name === name)));
  assert.equal(plan.counts.passives, 10);
  assert.equal(plan.counts.unknownPassives + plan.counts.unknownGems, 0);
  assert.deepEqual(planMain(plan, gems, 12), { name: 'Spark', style: 'spell' });
  // A slot with a note for each span of levels: the one for the character's level is shown.
  assert.equal(planNote(plan, 'weapon1', 12), 'Any wand with Spell Damage');
  assert.equal(planNote(plan, 'weapon1', 45), 'Wand: + to Level of all Lightning Spell Skills, Mana');
  assert.equal(planNote(plan, 'weapon1', null), 'Any wand with Spell Damage', 'level not known: the first');
  assert.equal(planNote(plan, 'amulet', 45), 'the unique Everlasting Gaze');
  assert.ok(!('link' in plan), 'a link in the file is not kept: Rook fetches nothing for it');
});

test('build files: an untrusted file is refused or cut down, never trusted', () => {
  for (const [text, why] of [['', /empty/], ['<xml/>', /not JSON/], ['[1,2]', /Build Planner/], ['null', /Build Planner/], ['{"name":"x"}', /no skills, passives or gear notes/], ['{"name":"x","skills":"Spark","passives":{}}', /no skills/], [`{"name":"${'x'.repeat(2 * 1024 * 1024)}"}`, /too large/]]) {
    assert.throws(() => parseBuildPlan(text, data), why);
  }
  // Wrong kinds everywhere: read without throwing, and nothing of it kept.
  const odd = parseBuildPlan(JSON.stringify({
    name: { evil: true }, author: 7, description: ['x'], ascendancy: 'Ranger99',
    passives: [null, 5, {}, { id: 7 }, 'not_a_real_passive_9', '__proto__', 'constructor', 'bow14', 'bow14'],
    skills: [null, 3, { id: null }, 'Metadata/Items/Gems/SkillGemFromNextPatch', 'constructor', { id: 'Metadata/Items/Gems/SkillGemSpark', support_skills: ['toString', { id: 'Metadata/Items/Gems/SupportGemNewOne' }, 9, 'Metadata/Items/Gems/SupportGemPierce'], additional_text: 12, level_interval: ['a', {}] }, 'Metadata/Items/Gems/SupportGemPierce'],
    inventory_slots: ['x', { inventory_id: 5 }, { inventory_id: '__proto__', additional_text: 'x' }, { inventory_id: 'Helm1', slot_x: 1, additional_text: 'not the helmet' }, { inventory_id: 'Helm1', additional_text: { a: 1 } }, { inventory_id: 'Gloves1', additional_text: 'ok' }],
  }), { ...data, fileName: 'My <b>{file}.build' });
  assert.equal(odd.name, 'My file', 'no name in the file: the file’s own name, as plain words');
  assert.equal(odd.author, '');
  assert.equal(odd.ascendancy, null);
  assert.deepEqual(odd.skills, [{ name: 'Spark', supports: ['Pierce I'] }], 'a support listed as a skill is not one');
  assert.deepEqual(odd.passives.map((n) => book.nodes[n].name), ['Sniper']);
  assert.deepEqual(odd.slotNotes, { gloves: [{ text: 'ok' }] });
  assert.deepEqual(odd.counts, { passives: 4, unknownPassives: 3, skills: 4, unknownGems: 4, otherSlots: 2, cut: 0, unknownAscendancy: 1 });
  assert.equal(planStale(odd), 'Rook’s data is older than this build file: he does not know 4 of its gems, 3 of its passives and its Ascendancy, and leaves them out.');
  // Lists are cut to a length.
  const long = parseBuildPlan(JSON.stringify({ name: 'n'.repeat(500), passives: Array.from({ length: 5000 }, (_, i) => `made_up_${i}`), skills: Array.from({ length: 100 }, () => ({ id: 'Metadata/Items/Gems/SkillGemSpark', support_skills: Array.from({ length: 50 }, () => 'Metadata/Items/Gems/SupportGemPierce') })) }), data);
  assert.equal(long.name.length, 80);
  assert.equal(long.skills.length, 60);
  assert.equal(long.counts.passives, 3000);
  assert.equal(long.counts.cut, 2040);
  // What a state file says the plan was is checked the same way.
  assert.equal(cleanPlan('x', data), null);
  const cleaned = cleanPlan({ name: '<b>{N}', skills: [{ name: 'Spark', supports: ['Pierce I', 'Not A Gem', 5] }, { name: 'constructor' }, { name: 'Made Up' }], passives: [book.ids.bow14, 999999999, 'x', -1], slotNotes: { helmet: [{ text: '<red>{Life}' }, { text: 5 }], constructor: [{ text: 'x' }], weapon9: [{ text: 'x' }] }, counts: { passives: 3, bad: 'x', '__proto__': 1 } }, data);
  assert.deepEqual(cleaned, { name: 'N', author: '', description: '', ascendancy: null, className: null, skills: [{ name: 'Spark', supports: ['Pierce I'] }], passives: [book.ids.bow14], counts: { passives: 3 }, slotNotes: { helmet: [{ text: 'Life' }] } });
});

test('build files: with no Path of Building, the build followed names the main skill and sets the weights', () => {
  const { session, saved } = makeSession();
  assert.equal(session.getState().plan, null);
  assert.throws(() => session.importPlan('not json', { name: 'x.build' }), /not JSON/);
  const result = session.importPlan(DEADEYE, { name: 'Lightning Arrow Deadeye.build' });
  assert.deepEqual([result.name, result.skills, result.passives, result.notes, result.mainSkill, result.weighted, result.stale], ['Lightning Arrow Deadeye - League Start', 4, 8, 6, 'Lightning Arrow', true, null]);
  let state = session.getState();
  assert.equal(state.build, null, 'a plan is not a character: there is still no build, no Life, no Resistances');
  assert.equal(state.checklist, null);
  assert.equal(state.plan.title, 'Following: Lightning Arrow Deadeye - League Start, by Wren of the Vale');
  assert.deepEqual([state.plan.leads, state.plan.mainSkill, state.plan.ascendancy, state.plan.passives, state.plan.notes], [true, 'Lightning Arrow', 'Deadeye', 8, 6]);
  assert.equal(state.style, 'attack');
  assert.ok(state.weights['# to level of all projectile skills'] > 0, 'levels for the kind of skill the build uses count');
  assert.equal(state.weights['# to level of all melee skills'], 0, 'and those for a kind it does not use are worth nothing');
  assert.match(state.weightNotes.join(' '), /Rook takes Lightning Arrow for the main skill of the build you follow in game .*a judgement/);
  assert.match(state.weightNotes.join(' '), /The build you follow in game looks to deal its damage with Lightning Arrow/);
  assert.doesNotMatch(state.weightNotes.join(' '), /Path of Building/);
  assert.equal(state.slots.find((s) => s.key === 'boots').planNote, 'Movement Speed above all else.');
  assert.equal(state.slots.find((s) => s.key === 'helmet').planNote, null);
  assert.equal(state.slots.find((s) => s.key === 'boots').item, null, 'the note is the author’s; nothing is worn because of it');
  // What is saved is small: names and numbers, not the file.
  assert.ok(JSON.stringify(saved().plan).length < 2500);
  assert.doesNotMatch(JSON.stringify(saved().plan), /Metadata|[<{]b>/);
  // It is there after a restart, and a state file edited by hand is put right as it is read.
  const again = makeSession({ ...saved(), plan: { ...saved().plan, skills: [...saved().plan.skills, { name: 'Bogus', supports: [] }], slotNotes: { ...saved().plan.slotNotes, evil: [{ text: 'x' }] } } }).session;
  assert.deepEqual(again.getState().plan.skills.map((s) => s.name), ['Lightning Arrow', 'Lightning Rod', 'Herald of Thunder', 'Wind Dancer']);
  assert.equal(again.getState().plan.file, 'Lightning Arrow Deadeye.build');

  // Forgetting it takes back what it set.
  assert.equal(session.forgetPlan(), true);
  state = session.getState();
  assert.equal(state.plan, null);
  assert.equal(state.slots.find((s) => s.key === 'boots').planNote, null);
  assert.ok(state.weights['# to level of all melee skills'] > 0, 'no main skill named any more');
  assert.equal(session.forgetPlan(), false);
});

test('build files: a plan that scales off Mana makes Mana count, said as the build you follow', () => {
  const { session } = makeSession();
  session.typeBuild({ level: 30, life: 700, fire: 20, cold: 20, lightning: 20, style: 'attack' });
  const before = session.getState().weights[MANA];
  session.importPlan(ARCHMAGE, { name: 'Archmage Spark.build' });
  const state = session.getState();
  assert.equal(state.build.stats.Life, 700, 'the numbers stay the ones typed in: none is taken from the plan');
  assert.equal(state.style, 'spell', 'the build followed deals its damage with a spell');
  assert.equal(state.plan.mainSkill, 'Spark');
  assert.ok(state.weights[MANA] >= state.weights[LIFE] && state.weights[MANA] > before, 'Mana counts at least as Life does');
  assert.ok(state.weights['# to intelligence'] >= 0.6);
  const says = state.build.signals.list.map((s) => s.say);
  assert.deepEqual(says, ['In the build you follow: Maximum Mana counts as damage (Archmage and Arcane Intensity).', 'In the build you follow: Mana takes hits before your Life (Mind Over Matter), so it counts like Life.', 'In the build you follow: A share of each hit comes off your Mana first (Force of Will), so Mana counts a little for survival.']);
  assert.deepEqual(state.plan.signals.list.map((s) => s.say), says);
  assert.equal(state.build.signals.applied, true);
  // Eldritch Battery would turn Energy Shield into Mana: Rook cannot tell when it is taken, so he says it and changes nothing for it.
  assert.equal(state.plan.signals.held.length, 1);
  assert.match(state.plan.signals.held[0].say, /^Later in the build you follow: Your Energy Shield becomes Mana \(Eldritch Battery\).* left your weights as they are/);
  assert.notEqual(state.weights['# to maximum energy shield'], state.weights[MANA]);
  assert.match(state.weightNotes.join(' '), /In the build you follow: Maximum Mana counts as damage/);
  assert.equal(state.slots.find((s) => s.key === 'weapon1').planNote, 'Any wand with Spell Damage', 'the note for level 30');

  // A keystone the plan takes later that would put Life to nothing does not: the character still lives on Life.
  session.importPlan(JSON.stringify({ name: 'CI', passives: [Object.keys(book.ids).find((id) => book.nodes[book.ids[id]].name === 'Chaos Inoculation')], skills: ['Metadata/Items/Gems/SkillGemSpark'] }), { name: 'ci.build' });
  assert.ok(session.getState().weights[LIFE] > 0);
  assert.match(session.getState().plan.signals.held[0].say, /Chaos Inoculation/);
  assert.equal(session._hasSignal('no-life'), false);
});

test('build files: weights set by hand are left alone, and Path of Building wins over the plan', () => {
  const { session } = makeSession();
  session.typeBuild({ level: 30, life: 700, fire: 20, cold: 20, lightning: 20, style: 'attack' });
  session.setWeight(MANA, 0.05);
  const mine = { ...session.getState().weights };
  const result = session.importPlan(ARCHMAGE, { name: 'a.build' });
  assert.equal(result.weighted, false);
  let state = session.getState();
  assert.deepEqual(state.weights, mine, 'not a weight is touched');
  assert.equal(state.style, 'attack');
  assert.equal(state.build.signals.applied, false, 'and the page can say the weights are the player’s own');
  assert.equal(state.plan.title, 'Following: Archmage Spark Stormweaver, by Ilse Quill');

  // A real build from Path of Building: it says what the character has, and the plan only adds its notes.
  session.importSample();
  state = session.getState();
  assert.equal(state.plan.leads, false);
  assert.equal(state.plan.mainSkill, null);
  assert.equal(state.plan.signals, null);
  assert.ok(!state.build.signals.list.some((s) => /build you follow/.test(s.say)), 'planned passives are not read as the character’s');
  assert.doesNotMatch(state.weightNotes.join(' '), /build you follow/);
  assert.ok(state.slots.find((s) => s.key === 'helmet').planNote, 'the author’s notes stay beside the slots');
  const withPob = { ...state.weights };
  session.forgetPlan();
  assert.deepEqual(session.getState().weights, withPob, 'forgetting a plan that did not lead changes no weight');
  // And when Path of Building's build goes, the plan leads again.
  session.importPlan(ARCHMAGE, { name: 'a.build' });
  session.forgetBuild();
  assert.equal(session.getState().plan.leads, true);
  assert.equal(session.getState().style, 'spell');
});
