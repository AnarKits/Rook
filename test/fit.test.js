'use strict';

/**
 * 0.22.0: the full check-up (everything Path of Building's totals can say a build still needs), and
 * what an upgrade brings beyond its score (utility, tech, synergy), which a unique is never ranked above.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseItemText } = require('../src/core/item-parser');
const { checkup } = require('../src/core/checkup');
const { fitReasons } = require('../src/core/fit');
const { needsFor } = require('../src/core/needs');
const { rankListings, highlightDeals, buildMatrix } = require('../src/core/price-matrix');
const { compareItems } = require('../src/core/upgrade-score');
const presets = require('../data/weight-presets.json');
const checklistData = require('../data/checklist.json');
const fitData = require('../data/fit.json');
const needsData = require('../data/needs.json');

const item = (cls, rarity, name, lines, extra = '') => parseItemText(`Item Class: ${cls}\nRarity: ${rarity}\n${name}\n${rarity === 'Magic' || rarity === 'Normal' ? '' : 'Plain Base\n'}--------\n${extra}Item Level: 40\n--------\n${lines.join('\n')}`);
const run = (stats, o = {}) => checkup({ stats, style: 'attack', level: 40, stageId: 'act3', data: checklistData.checkup, worn: () => null, slots: [], ...o });
const line = (out, id) => out.lines.find((l) => l.id === id);

test('check-up: nothing is judged from a total the build file does not carry', () => {
  const out = run({});
  assert.ok(out.lines.length >= 5);
  assert.ok(out.lines.every((l) => l.pass === null), 'every line is "not known yet"');
  assert.equal(out.next, null);
  assert.equal(out.failed, 0);
  assert.equal(run(null).failed, 0);
});

test('check-up: attributes, Spirit, Mana, hit chance and Chaos Resistance, each as Path of Building counts it', () => {
  const out = run({ Str: 40, ReqStr: 52, Dex: 90, ReqDex: 80, Int: 20, ReqInt: 0, Spirit: 100, SpiritUnreserved: -30, Mana: 300, ManaUnreserved: 300, ManaCost: 42, HitChance: 81, ChaosResist: -20 }, { stageId: 'endgame' });
  const attr = line(out, 'attributes');
  assert.equal(attr.pass, false);
  assert.match(attr.text, /Strength 40, and your gear and gems need 52/);
  assert.doesNotMatch(attr.text, /Dexterity/, 'what is met is not listed as a problem');
  const spirit = line(out, 'spirit');
  assert.equal(spirit.pass, false);
  assert.match(spirit.text, /30 more Spirit than you have/);
  assert.equal(line(out, 'mana').pass, true);
  const hit = line(out, 'accuracy');
  assert.equal(hit.pass, false);
  assert.match(hit.text, /81%/);
  const chaos = line(out, 'chaos');
  assert.equal(chaos.pass, false);
  assert.equal(out.next.id, out.lines.find((l) => l.pass === false).id, 'the first that fails is the next step');
  assert.equal(out.failed, 4);

  // Mana: a main skill that costs more than is left to spend cannot be used at all.
  assert.equal(line(run({ Mana: 300, ManaUnreserved: 30, ManaCost: 42 }), 'mana').pass, false);
  // Hit chance is an attack build's business; Chaos Resistance is not asked for early in the campaign.
  assert.equal(line(run({ HitChance: 60 }, { style: 'spell' }), 'accuracy').pass, null);
  assert.equal(line(run({ ChaosResist: -30 }, { stageId: 'act1' }), 'chaos').pass, null);
  // All met.
  const fine = run({ Str: 60, ReqStr: 52, Dex: 90, ReqDex: 80, Int: 20, ReqInt: 0, Spirit: 100, SpiritUnreserved: 10, Mana: 300, ManaUnreserved: 300, ManaCost: 42, HitChance: 96, ChaosResist: 10 }, { stageId: 'endgame' });
  assert.equal(fine.failed, 0);
  assert.equal(fine.next, null);
});

test('check-up: gear in the build that the character cannot wear yet, and the weakest side, as told', () => {
  const helm = item('Helmets', 'Rare', 'Far Crest', ['+40 to maximum Life'], 'Requires: Level 52\n--------\n');
  const out = run({ PhysicalMaximumHitTaken: 2100, FireMaximumHitTaken: 3000, ColdMaximumHitTaken: 2900, LightningMaximumHitTaken: 1240, ChaosMaximumHitTaken: 1800 }, { worn: (slot) => (slot === 'helmet' ? helm : null), slots: [{ key: 'helmet', label: 'Helmet' }] });
  const wear = line(out, 'wearable');
  assert.equal(wear.pass, false);
  assert.match(wear.text, /Far Crest \(Helmet\) needs level 52/);
  const hit = line(out, 'maxhit');
  assert.equal(hit.pass, null, 'told, not judged: Rook has no target for it');
  assert.match(hit.text, /Lightning/);
  assert.match(hit.text, /Path of Building/);
  assert.equal(out.failed, 1);
});

test('needs: Spirit reserved past what there is, and Chaos Resistance where it is asked for, count as gaps too', () => {
  const weights = { '# to spirit': 1.5, '#% to chaos resistance': 1.5 };
  const list = needsFor({ stats: { Spirit: 100, SpiritUnreserved: -30, ChaosResist: -20 }, targets: { chaos: 0 }, weights, config: needsData }).filter((n) => n.short > 0);
  const spirit = list.find((n) => n.key === '# to spirit');
  assert.deepEqual([spirit.have, spirit.target, spirit.short], [100, 130, 30]);
  const chaos = list.find((n) => n.key === '#% to chaos resistance');
  assert.deepEqual([chaos.have, chaos.target, chaos.short], [-20, 0, 20]);
  assert.equal(needsFor({ stats: { Spirit: 100, SpiritUnreserved: 5, ChaosResist: -20 }, targets: { chaos: null }, weights, config: needsData }).filter((n) => n.short > 0).length, 0);
});

// ------------------------------------------------------------------ what an upgrade brings

const attack = { ...presets.base, ...presets.styles.attack.weights };
const signature = Object.keys(presets.styles.attack.weights).filter((k) => !k.startsWith('@'));
const ctx = { data: fitData, signature, weights: attack };

test('fit: utility, tech and synergy are named from what the piece adds over the one worn', () => {
  const worn = item('Rings', 'Rare', 'Old Loop', ['+30 to maximum Life']);
  const kinds = (candidate, o = {}) => fitReasons(candidate, worn, { ...ctx, ...o }).map((r) => r.kind);
  assert.deepEqual(kinds(item('Rings', 'Rare', 'Plain Loop', ['+60 to maximum Life'])), [], 'more of the same is an upgrade, and nothing else');
  const speedy = fitReasons(item('Boots', 'Rare', 'Fleet', ['20% increased Movement Speed']), null, ctx);
  assert.deepEqual(speedy.map((r) => r.kind), ['utility']);
  assert.match(speedy[0].text, /Movement Speed/);
  assert.deepEqual(kinds(item('Amulets', 'Rare', 'Deep Charm', ['+2 to Level of all Projectile Skills'])), ['tech']);
  // Two or more of the build's own damage stats on one piece work on each other.
  const combo = fitReasons(item('Rings', 'Rare', 'War Loop', ['Adds 4 to 9 Physical Damage to Attacks', '+80 to Accuracy Rating']), worn, ctx);
  assert.deepEqual(combo.map((r) => r.kind), ['synergy']);
  assert.match(combo[0].text, /together/);
  assert.deepEqual(kinds(item('Rings', 'Rare', 'One Loop', ['+80 to Accuracy Rating'])), [], 'one alone is not a combination');
  // A gap closed is a synergy with the character as it stands.
  const gap = fitReasons(item('Rings', 'Rare', 'Ember Loop', ['+30% to Fire Resistance']), worn, { ...ctx, gaps: [{ key: '#% to fire resistance', label: 'Fire Resistance', closes: 30, short: 34 }] });
  assert.deepEqual(gap.map((r) => r.kind), ['synergy']);
  assert.match(gap[0].text, /Fire Resistance you are short of/);
  // Nothing is claimed for what the worn piece already gives as much of.
  const fleet = item('Boots', 'Rare', 'Fleet', ['20% increased Movement Speed']);
  assert.deepEqual(fitReasons(item('Boots', 'Rare', 'Fleet Two', ['20% increased Movement Speed', '+50 to maximum Life']), fleet, ctx), []);
});

test('uniques: checked and shown, but never ranked above an upgrade that brings utility, tech or synergy', () => {
  const worn = item('Rings', 'Rare', 'Old Loop', ['+10 to maximum Life']);
  const listing = (id, it, amount) => ({ id, price: { amount, currency: 'exalted' }, item: it });
  const unique = listing('u', item('Rings', 'Unique', 'The Big One', ['+200 to maximum Life']), 2);
  const plain = listing('p', item('Rings', 'Rare', 'Plain Loop', ['+60 to maximum Life']), 2);
  const combo = listing('c', item('Rings', 'Rare', 'War Loop', ['+20 to maximum Life', 'Adds 4 to 9 Physical Damage to Attacks', '+80 to Accuracy Rating']), 2);
  const build = { fit: ctx, uniquesAfterFit: true };

  // The unique scores highest by far on ordinary stats. With an upgrade that fits the build on the list, it comes after it.
  const deals = rankListings([unique, plain, combo], worn, attack, {}, build);
  const order = deals.map((d) => d.id);
  assert.ok(order.indexOf('c') < order.indexOf('u'), order.join(','));
  assert.equal(deals.find((d) => d.id === 'u').unique, true);
  assert.equal(deals.find((d) => d.id === 'u').upgrade, true, 'still an upgrade, still on the list');
  assert.deepEqual(deals.find((d) => d.id === 'c').fits.map((f) => f.kind), ['synergy']);
  assert.match(deals.find((d) => d.id === 'u').notes.join(' '), /unique.*after/i);
  const tags = highlightDeals(deals);
  assert.equal(tags.u, undefined, 'and it takes none of the labels');
  assert.ok(Object.values(tags).includes('Best value'));

  // With nothing on the list that fits, the unique is ranked by its score, as before.
  const free = rankListings([unique, plain], worn, attack, {}, build);
  assert.equal(free[0].id, 'u');
  assert.equal(highlightDeals(free).u, 'Best value');
  // And with the switch off, by score always.
  assert.equal(rankListings([unique, plain, combo], worn, attack, {}, { fit: ctx, uniquesAfterFit: false })[0].id, 'u');
});

// ------------------------------------------------------------ found by the independent review (0.22.0)

test('review: a reason is given only where there is one', () => {
  const worn = item('Rings', 'Rare', 'Old Loop', ['+30 to maximum Life', '+60 to Accuracy Rating', 'Adds 3 to 6 Physical Damage to Attacks']);
  const kinds = (candidate, against = worn, o = {}) => fitReasons(candidate, against, { ...ctx, ...o }).map((x) => x.kind);
  // The same stats rolled a little higher are a better roll, not a combination: the worn piece has them already.
  assert.deepEqual(kinds(item('Rings', 'Rare', 'Better Loop', ['+35 to maximum Life', '+80 to Accuracy Rating', 'Adds 4 to 9 Physical Damage to Attacks'])), []);
  // A weapon's own damage lines are its damage, which the score already counts as Damage per Second.
  const bow = (name, lines) => parseItemText(`Item Class: Bows\nRarity: Rare\n${name}\nRecurve Bow\n--------\nPhysical Damage: 20-40\nAttacks per Second: 1.20\n--------\nItem Level: 40\n--------\n${lines.join('\n')}`);
  assert.deepEqual(kinds(bow('New Bow', ['Adds 11 to 21 Physical Damage', '61% increased Physical Damage']), bow('Old Bow', ['+10 to maximum Life'])), []);
  // An empty slot has nothing to combine with: anything in it is a gain, and is called no more than that.
  assert.deepEqual(kinds(item('Rings', 'Rare', 'War Loop', ['Adds 4 to 9 Physical Damage to Attacks', '+80 to Accuracy Rating']), null), []);
  // Skill levels for skills this build does not use change nothing it does.
  assert.deepEqual(kinds(item('Amulets', 'Rare', 'Spell Charm', ['+3 to Level of all Spell Skills'])), []);
  // A line that makes leech worse is not leech gained.
  assert.deepEqual(kinds(item('Rings', 'Rare', 'Slow Loop', ['Leech Life 20% slower']), worn, { weights: { ...attack, 'leech life #% slower': 1 } }), []);
  // A sliver of what is short is not a gap closed; a good part of it is. And it is named once, not as utility too.
  const speed = '#% increased movement speed';
  const boots = item('Boots', 'Rare', 'Fleet', ['20% increased Movement Speed']);
  assert.deepEqual(kinds(boots, null, { gaps: [{ key: speed, label: 'Movement Speed', closes: 2, short: 25 }] }), ['utility']);
  assert.deepEqual(kinds(boots, null, { gaps: [{ key: speed, label: 'Movement Speed', closes: 20, short: 25 }] }), ['synergy']);
});

test('review: a unique listed after the upgrades that fit is after them everywhere', () => {
  const worn = item('Rings', 'Rare', 'Old Loop', ['+10 to maximum Life']);
  const listing = (id, it, amount) => ({ id, price: { amount, currency: 'exalted' }, item: it });
  const deals = rankListings([
    listing('u', item('Rings', 'Unique', 'The Big One', ['+200 to maximum Life']), 2),
    listing('c', item('Rings', 'Rare', 'Fleet Loop', ['+20 to maximum Life', '+30 to Spirit']), 2),
  ], worn, attack, {}, { fit: ctx, uniquesAfterFit: true });
  const u = deals.find((d) => d.id === 'u');
  assert.equal(u.after, true);
  assert.equal(u.frontier, false, 'it does not mark the line the others are measured against');
  assert.equal(deals.find((d) => d.id === 'c').frontier, true);
  const matrix = buildMatrix({ ring1: deals }, [{ id: 'e1', label: '5', max: 5 }]);
  assert.equal(matrix.rows[0].cells[0].dealId, 'c', 'nor is it the best buy of a budget');
  assert.equal(matrix.bestPerTier[0].dealId, 'c');
});

test('review: the weakest side is told only where one side really is weakest, and estimates are worded as estimates', () => {
  const hits = (o, extra = {}) => line(run({ PhysicalMaximumHitTaken: 5000, FireMaximumHitTaken: 3000, ColdMaximumHitTaken: 3000, LightningMaximumHitTaken: 3000, ChaosMaximumHitTaken: 4000, ...o }, extra), 'maxhit');
  const tie = hits({});
  assert.match(tie.text, /Fire, Cold and Lightning/, 'three that tie are named together');
  assert.doesNotMatch(`${tie.text} ${tie.fix}`, /More Fire Resistance/);
  const even = hits({ PhysicalMaximumHitTaken: 3000, ChaosMaximumHitTaken: 3000 });
  assert.equal(even.told, false, 'nothing to tell when every side is the same');
  // Path of Building's elemental figures were worked out with another Resistance penalty than the character has met.
  const shifted = hits({ LightningMaximumHitTaken: 1000 }, { elementalShifted: true });
  assert.doesNotMatch(shifted.text, /Lightning/);
  // The targets Rook made up are said to be his.
  const out = run({ HitChance: 81, ChaosResist: -20 }, { stageId: 'endgame' });
  assert.match(line(out, 'accuracy').text, /Path of Building/);
  assert.match(line(out, 'accuracy').text, /rule of thumb/);
  assert.match(line(out, 'chaos').text, /rule of thumb/);
  // No Spirit at all is not a reading.
  assert.equal(line(run({ Spirit: 0, SpiritUnreserved: 0 }), 'spirit').pass, null);
  // The words and the number in "get N more" agree.
  const attr = line(run({ Str: 40, ReqStr: 52.4 }), 'attributes');
  assert.match(attr.action, /12 more Strength/);
});

test('review: a gap measured from under nought reads as one', () => {
  const weights = { '#% to chaos resistance': 1.5 };
  const needs = needsFor({ stats: { ChaosResist: -20 }, targets: { chaos: 0 }, weights, config: needsData });
  const cmp = compareItems(item('Rings', 'Rare', 'Dusk Loop', ['+15% to Chaos Resistance']), null, weights, { stats: { ChaosResist: -20 }, needs });
  assert.match(cmp.notes.join(' '), /Chaos Resistance \(20% under the 0% wanted here\)/);
  assert.doesNotMatch(cmp.notes.join(' '), /-20% of 0%/);
});

// ------------------------------------------------------------ the build's main skill (0.24.0)

const { mainSkillOf, fitToSkill } = require('../src/core/main-skill');
const { importBuildXml } = require('../src/core/pob-import');
const { suggestWeights } = require('../src/core/stat-weights');
const gemsData = require('../data/gems.json');

const BUILD = (skills, main = 1) => `<PathOfBuilding2><Build level="40" className="Ranger" ascendClassName="Deadeye" mainSocketGroup="${main}"><PlayerStat stat="Life" value="1000"/></Build>
<Skills activeSkillSet="1"><SkillSet id="1">${skills}</SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">Rarity: NORMAL
Recurve Bow
Recurve Bow
</Item><ItemSet id="1"><Slot name="Weapon 1" itemId="1"/></ItemSet></Items></PathOfBuilding2>`;
const GROUP = (gems, mainActive = 1) => `<Skill enabled="true" mainActiveSkill="${mainActive}">${gems.map(([name, id]) => `<Gem nameSpec="${name}" gemId="${id}" enabled="true"/>`).join('')}</Skill>`;

test('main skill: read from the build file as Path of Building names it', () => {
  const xml = BUILD(GROUP([['Herald of Ash', 'Metadata/Items/Gems/SkillGemHeraldOfAsh']]) + GROUP([['Martial Tempo', 'Metadata/Items/Gems/SupportGemMartialTempo'], ['Lightning Arrow', 'Metadata/Items/Gems/SkillGemLightningArrow']]), 2);
  const build = importBuildXml(xml);
  assert.equal(build.mainSkill.name, 'Lightning Arrow', 'the second group is the main one, and a support gem is not a skill');
  const skill = mainSkillOf(build.mainSkill, gemsData);
  assert.ok(skill.tags.includes('projectile') && skill.tags.includes('attack') && !skill.tags.includes('melee'));
  // No skills in the file, a group number past the end, or a gem Rook's list does not have: no main skill, and nothing breaks.
  assert.equal(importBuildXml(BUILD('')).mainSkill, null);
  assert.equal(importBuildXml(BUILD(GROUP([['Lightning Arrow', 'x']]), 7)).mainSkill, null);
  assert.equal(mainSkillOf({ name: 'A Skill Nobody Made' }, gemsData), null);
  assert.equal(mainSkillOf(null, gemsData), null);
});

test('main skill: Modifiers that raise skills the build does not use are weighted at nothing, and the player is told why', () => {
  const MELEE = '# to level of all melee skills';
  const PROJ = '# to level of all projectile skills';
  const bow = { equipped: { weapon1: parseItemText('Item Class: Bows\nRarity: Normal\nRecurve Bow\n--------\nItem Level: 45') }, stats: {} };
  // Before: a bow build valued Melee levels as highly as Projectile levels.
  assert.equal(presets.styles.attack.weights[MELEE], presets.styles.attack.weights[PROJ]);
  const withSkill = suggestWeights(presets, { ...bow, mainSkill: mainSkillOf({ name: 'Lightning Arrow' }, gemsData) });
  assert.equal(withSkill.weights[MELEE], 0);
  assert.equal(withSkill.weights[PROJ], presets.styles.attack.weights[PROJ]);
  assert.match(withSkill.notes.join(' '), /main skill in Path of Building is Lightning Arrow.*levels for melee skills/);
  // No main skill in the file: a bow still settles that much.
  const byBow = suggestWeights(presets, bow);
  assert.equal(byBow.weights[MELEE], 0);
  assert.match(byBow.notes.join(' '), /With a bow in hand, levels for melee skills/);
  // A spear can be thrown or thrust: with no main skill nothing is ruled out.
  const spear = suggestWeights(presets, { equipped: { weapon1: parseItemText('Item Class: Spears\nRarity: Normal\nHardwood Spear\n--------\nItem Level: 45') }, stats: {} });
  assert.ok(spear.weights[MELEE] > 0 && spear.weights[PROJ] > 0);

  // A Cold spell: spell levels and Cold spell levels stay; Fire and Lightning spell levels, and their damage, go.
  const w = { ...presets.styles.spell.weights };
  const notes = [];
  const dropped = fitToSkill(w, mainSkillOf({ name: 'Ice Nova' }, gemsData), 'Wands', notes);
  assert.ok(w['# to level of all spell skills'] > 0 && w['# to level of all cold spell skills'] > 0);
  assert.equal(w['# to level of all fire spell skills'], 0);
  assert.equal(w['# to level of all lightning spell skills'], 0);
  assert.equal(w['#% increased fire damage'], 0);
  assert.ok(w['#% increased cold damage'] > 0);
  assert.ok(dropped.length >= 4 && notes.length === 1);
});
