'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseModLine, canonicalKey, stripMarkup, expandStats } = require('../src/core/text');
const { parseItemText, looksLikeItem } = require('../src/core/item-parser');
const { parseLine, LogTracker, isTownCode, actOfCode } = require('../src/core/log-parser');
const { decodePobCode, encodePobCode, parsePobXml, parsePobItem, importBuild, importBuildXml, applyRange } = require('../src/core/pob-import');
const { clipboardKind, tidyCode } = require('../src/core/clipboard-kind');
const { itemTextForPob } = require('../src/core/item-text');
const { parseXml } = require('../src/core/xml-lite');
const { inferClass, candidateSlots, categoryForSlot } = require('../src/core/slots');
const fx = require('./fixtures');

// ---------------------------------------------------------------- mod lines

test('modifier lines become a key and a value', () => {
  assert.deepEqual(pick(parseModLine('+142(130-149) to maximum Life')), { key: '# to maximum life', value: 142 });
  assert.deepEqual(pick(parseModLine('+33% to Fire Resistance (rune)')), { key: '#% to fire resistance', value: 33 });
  assert.deepEqual(pick(parseModLine('Adds 5(1-5) to 82(62-89) Lightning Damage')), { key: 'adds # to # lightning damage', value: 43.5 });
  assert.deepEqual(pick(parseModLine('98(92-100)% increased Energy Shield')), { key: '#% increased energy shield', value: 98 });
  assert.deepEqual(pick(parseModLine('Cannot be Chilled')), { key: 'cannot be chilled', value: 1 });
  assert.deepEqual(parseModLine('+12% to Fire Resistance (rune)').markers, ['rune']);
  assert.deepEqual(parseModLine('+5 to Strength (desecrated) (fractured)').markers.sort(), ['desecrated', 'fractured']);
});

test('"reduced" lines are stored as negative "increased"', () => {
  assert.deepEqual(pick(parseModLine('12% reduced Movement Speed')), { key: '#% increased movement speed', value: -12 });
  assert.deepEqual(canonicalKey('#% reduced Attribute Requirements'), { key: '#% increased attribute requirements', inverted: true });
  assert.deepEqual(canonicalKey('+#% total to Cold Resistance'), { key: '#% total to cold resistance', inverted: false });
});

test('trade markup is removed', () => {
  assert.equal(stripMarkup('+31% to [Resistances|Fire Resistance]'), '+31% to Fire Resistance');
  assert.equal(stripMarkup('30% increased [Charm] Effect Duration'), '30% increased Charm Effect Duration');
  assert.equal(parseModLine('14% increased [ItemRarity|Rarity of Items] found').key, '#% increased rarity of items found');
});

test('composite stats split into the stats people weigh', () => {
  const out = expandStats([{ key: '#% to all elemental resistances', value: 8 }, { key: '# to maximum life', value: 50 }]);
  assert.deepEqual(out.map((s) => s.key), ['#% to fire resistance', '#% to cold resistance', '#% to lightning resistance', '# to maximum life']);
  assert.ok(out.slice(0, 3).every((s) => s.value === 8));
});

// -------------------------------------------------------------------- items

test('advanced copy of a rare bow', () => {
  const item = parseItemText(fx.BOW_ADVANCED);
  assert.equal(item.itemClass, 'Bows');
  assert.equal(item.rarity, 'Rare');
  assert.equal(item.name, 'Gale Song');
  assert.equal(item.baseType, 'Rider Bow');
  assert.equal(item.itemLevel, 80);
  assert.equal(item.advanced, true);
  assert.deepEqual(item.requirements, { level: 51, dex: 103 });
  assert.equal(item.mods.length, 4);
  assert.deepEqual(item.mods.map((g) => g.affix), ['prefix', 'prefix', 'prefix', 'suffix']);
  assert.deepEqual(item.mods.map((g) => g.tier), [4, 5, 8, 1]);
  assert.equal(item.mods[3].lines.length, 2, 'a hybrid modifier keeps both lines under one affix');
  assert.deepEqual(item.mods[0].tags, ['Damage', 'Elemental', 'Lightning', 'Attack']);
  assert.deepEqual(
    { p: item.affixes.prefixes, s: item.affixes.suffixes, op: item.affixes.openPrefixes, os: item.affixes.openSuffixes, known: item.affixes.known },
    { p: 3, s: 1, op: 0, os: 2, known: true },
  );
  // 48.5 physical and 86 elemental average, at 1.2 attacks per second
  assert.equal(Math.round(item.weapon.pdps * 10) / 10, 58.2);
  assert.equal(Math.round(item.weapon.edps * 10) / 10, 103.2);
  assert.equal(item.family, 'weapon');
  assert.equal(item.category, 'weapon.bow');
});

test('implicit modifiers are kept apart from affixes', () => {
  const item = parseItemText(fx.RING_ADVANCED);
  assert.deepEqual(item.mods.map((g) => g.kind), ['implicit', 'explicit', 'explicit', 'explicit']);
  assert.equal(item.affixes.prefixes, 1);
  assert.equal(item.affixes.suffixes, 2);
  assert.equal(item.affixes.open, 3);
  const cold = item.stats.filter((s) => s.key === '#% to cold resistance').map((s) => s.value);
  assert.deepEqual(cold.sort((a, b) => a - b), [8, 15], 'all-resistance implicit counts towards cold too');
});

test('plain copy: runes, properties, sockets and flags', () => {
  const item = parseItemText(fx.HELMET_PLAIN);
  assert.equal(item.advanced, false);
  assert.equal(item.quality, 12);
  assert.equal(item.defences.evasion, 158);
  assert.equal(item.sockets, 1);
  assert.equal(item.flags.corrupted, true);
  assert.deepEqual(item.mods.map((g) => g.kind), ['rune', 'explicit', 'explicit', 'explicit']);
  assert.equal(item.affixes.known, false);
  assert.equal(item.affixes.total, 3);
  assert.equal(item.affixes.prefixes, null);
});

test('normal, magic and unique items', () => {
  const white = parseItemText(fx.BODY_NORMAL);
  assert.equal(white.rarity, 'Normal');
  assert.equal(white.mods.length, 0);
  assert.equal(white.affixes.known, true);
  assert.equal(white.affixes.open, 0);
  assert.equal(white.defences.energyShield, 61);

  const magic = parseItemText(fx.MACE_MAGIC_ADVANCED);
  assert.equal(magic.rarity, 'Magic');
  assert.equal(magic.name, 'Crackling Temple Maul of the Brute');
  assert.equal(magic.affixes.open, 0);

  const one = parseItemText(fx.MAGIC_ONE_MOD);
  assert.equal(one.affixes.openSuffixes, 1);
  assert.equal(one.affixes.openPrefixes, 0);

  const unique = parseItemText(fx.UNIQUE_BELT);
  assert.equal(unique.rarity, 'Unique');
  assert.equal(unique.mods.length, 3, 'flavour text is not a modifier');
  assert.equal(unique.affixes.maxPrefixes, null);
});

test('status lines and help text are not modifiers', () => {
  const fractured = parseItemText(fx.RING_ADVANCED + '--------\nFractured Item\n');
  assert.equal(fractured.flags.fractured, true);
  assert.equal(fractured.mods.length, 4);
  assert.equal(fractured.affixes.known, true);

  const unidentified = parseItemText('Item Class: Rings\nRarity: Magic\nSapphire Ring\n--------\nItem Level: 54\n--------\n{ Implicit Modifier \u2014 Elemental, Cold, Resistance }\n+23(20-30)% to Cold Resistance\n--------\nUnidentified (Tier 4)\n');
  assert.equal(unidentified.flags.unidentified, true);
  assert.deepEqual(unidentified.mods.map((g) => g.kind), ['implicit']);

  const charm = parseItemText('Item Class: Charms\nRarity: Magic\nSprouting Thawing Charm\n--------\nItem Level: 40\n--------\n{ Prefix Modifier "Sprouting" (Tier: 5) \u2014 Charm, Life }\nRecover 106(96-130) Life when Used\n--------\nUsed automatically when condition is met. Can only hold charges while in belt. Refill at Wells or by killing monsters.\n');
  assert.equal(charm.mods.length, 1);

  const requires = parseItemText('Item Class: Boots\nRarity: Rare\nDunerunner Sandals\n--------\nEnergy Shield: 58\n--------\nRequires: 78 (unmet) Intelligence\n--------\nItem Level: 68\n--------\nUnidentified\n');
  assert.deepEqual(requires.requirements, { int: 78 });
  assert.equal(requires.flags.unidentified, true);
});

test('things that are not items are ignored', () => {
  assert.equal(looksLikeItem('hello world'), false);
  assert.equal(parseItemText('Rarity: Rare\nNo class line'), null);
  assert.equal(parseItemText(null), null);
  assert.equal(parseItemText(''), null);
});

test('windows line endings are handled', () => {
  const item = parseItemText(fx.RING_ADVANCED.replace(/\n/g, '\r\n'));
  assert.equal(item.mods.length, 4);
  assert.equal(item.name, 'Dusk Coil');
});

// ---------------------------------------------------------------------- log

test('log lines', () => {
  const [area, , scene, level] = fx.LOG_LINES.map(parseLine);
  assert.deepEqual(area, { type: 'area', level: 1, code: 'G1_1', seed: '3424458294' });
  assert.deepEqual(scene, { type: 'scene', name: 'The Riverbank' });
  assert.deepEqual(level, { type: 'levelup', character: 'Tester', className: 'Mercenary', level: 2 });
  assert.deepEqual(parseLine(fx.LOG_LINES[1]), { type: 'scene-clear' });
  assert.deepEqual(parseLine(fx.LOG_LINES[10]), { type: 'death', character: 'Tester' });
  assert.equal(parseLine(fx.LOG_LINES[11]).text, '+10% to Cold Resistance');
  assert.deepEqual(parseLine(fx.LOG_LINES[12]), { type: 'reward', text: '2 Weapon Set Passive Skill Points', points: 2, pointType: 'Weapon Set Passive' });
  assert.equal(parseLine(fx.LOG_LINES[13]), null, 'a chat message cannot fake a level-up');
  assert.equal(parseLine(fx.LOG_LINES[14]), null, 'NPC dialogue is not a reward');
  assert.equal(parseLine(''), null);
});

test('the tracker follows zones and ignores the world map', () => {
  const tracker = new LogTracker();
  const events = [];
  for (const line of fx.LOG_LINES) events.push(...tracker.feed(parseLine(line)));
  const zones = events.filter((e) => e.type === 'zone').map((e) => e.area.name);
  assert.deepEqual(zones, ['The Riverbank', 'Clearfell Encampment', 'Clearfell']);
  assert.deepEqual(tracker.area, { code: 'G1_2', level: 2, name: 'Clearfell', town: false, act: 'act1' });
  assert.deepEqual(tracker.character, { name: 'Tester', className: 'Mercenary', level: 2 });
  assert.equal(tracker.deaths, 1);
  assert.equal(events.filter((e) => e.type === 'reward').length, 2);
  assert.equal(events.find((e) => e.type === 'zone' && e.area.name === 'Clearfell Encampment').area.town, true);
});

test('only our own character counts as a death', () => {
  const tracker = new LogTracker();
  tracker.feed({ type: 'levelup', character: 'Me', className: 'Monk', level: 5 });
  assert.equal(tracker.feed({ type: 'death', character: 'SomeoneElse' }).length, 0);
  assert.equal(tracker.feed({ type: 'death', character: 'Me' }).length, 1);
});

test('area ids', () => {
  assert.equal(isTownCode('G1_town'), true);
  assert.equal(isTownCode('P2_Town'), true);
  assert.equal(isTownCode('HideoutSummit'), true);
  assert.equal(isTownCode('G1_2'), false);
  assert.equal(actOfCode('G3_6_1'), 'act3');
  assert.equal(actOfCode('P2_6'), 'interlude2');
  assert.equal(actOfCode('MapSpiderWoods'), 'maps');
});

// ------------------------------------------------------------ Path of Building

test('build codes round-trip', () => {
  const code = encodePobCode(fx.POB_XML);
  assert.match(code, /^[A-Za-z0-9_-]+=*$/);
  assert.equal(decodePobCode(code), fx.POB_XML);
  assert.equal(decodePobCode(`  ${code.slice(0, 40)}\n${code.slice(40)}  `), fx.POB_XML, 'whitespace inside a pasted code is fine');
  assert.equal(decodePobCode(fx.POB_XML), fx.POB_XML, 'raw XML is accepted too');
});

test('bad build codes give a plain explanation', () => {
  assert.throws(() => decodePobCode(''), /Paste a Path of Building code/);
  assert.throws(() => decodePobCode('https://pobb.in/abc'), /link/);
  assert.throws(() => decodePobCode('not a code!!'), /does not look like/);
  assert.throws(() => decodePobCode('QUJDREVGRw=='), /could not be unpacked/);
  assert.throws(() => parsePobXml('<Other/>'), /not a Path of Building build/);
});

test('a build gives the character, stats and equipped items', () => {
  const build = importBuild(encodePobCode(fx.POB_XML));
  assert.equal(build.game, 'poe2');
  assert.deepEqual(build.character, { level: 62, className: 'Ranger', ascendancy: 'Deadeye' });
  assert.equal(build.stats.Life, 1840);
  assert.equal(build.stats.ColdResist, 52);
  assert.deepEqual(Object.keys(build.equipped).sort(), ['belt', 'gloves', 'ring1', 'ring2', 'weapon1']);
  assert.deepEqual(build.warnings, []);

  const bow = build.equipped.weapon1;
  assert.equal(bow.itemClass, 'Bows');
  assert.equal(bow.name, 'Storm Reach');
  assert.equal(bow.itemLevel, 70);
  assert.equal(bow.sockets, 2);
  assert.deepEqual(bow.mods.map((g) => g.affix), ['prefix', 'suffix']);
  assert.equal(bow.stats[0].key, 'adds # to # physical damage');
  assert.equal(bow.stats[0].value, 31);

  const gloves = build.equipped.gloves;
  assert.equal(gloves.itemClass, 'Gloves');
  assert.equal(gloves.defences.evasion, 96);
  assert.equal(gloves.stats.find((s) => s.key === '#% to lightning resistance').value, 15, 'a ranged roll uses its {range}');
  assert.equal(gloves.affixes.prefixes, 1);
  assert.equal(gloves.affixes.suffixes, 2);

  const ring = build.equipped.ring1;
  assert.deepEqual(ring.mods.map((g) => g.kind), ['implicit', 'explicit']);

  const magicRing = build.equipped.ring2;
  assert.equal(magicRing.rarity, 'Magic');
  assert.equal(magicRing.stats.some((s) => s.key === '# to maximum life'), false, 'disabled lines are skipped');

  const belt = build.equipped.belt;
  assert.equal(belt.stats.find((s) => s.key === '# to maximum life').value, 60, 'only the selected variant counts');
});

test('range maths', () => {
  assert.equal(applyRange('+(10-20) to maximum Life', 0.5), '+15 to maximum Life');
  assert.equal(applyRange('(100-160)% increased Chaos Damage', 0.5), '130% increased Chaos Damage');
  assert.equal(applyRange('Adds (1-3) to (10-20) Damage', 1), 'Adds 3 to 20 Damage');
  assert.equal(applyRange('(0.5-1.5)% of Life', 0.25), '0.75% of Life');
  assert.equal(applyRange('+142(130-149) to maximum Life', 0.5), '+142(130-149) to maximum Life', 'game-style rolls are left alone');
});

test('PoB item without an Implicits line', () => {
  const item = parsePobItem('Rarity: RARE\nTest Subject\nGelid Staff\n{tags:chaos,damage}130% increased Chaos Damage', { slotName: 'Weapon 1' });
  assert.equal(item.itemClass, 'Staves');
  assert.equal(item.mods.length, 1);
  assert.deepEqual(item.mods[0].tags, ['chaos', 'damage']);
});

test('xml reader copes with the awkward parts', () => {
  const doc = parseXml('<?xml version="1.0"?><!-- c --><a x="1 &gt; 0" y=\'q\'><b/>text &amp; more<![CDATA[<raw>]]><c d="e>f"></c></a>');
  const a = doc.children[0];
  assert.equal(a.name, 'a');
  assert.deepEqual(a.attrs, { x: '1 > 0', y: 'q' });
  assert.equal(a.text, 'text & more<raw>');
  assert.deepEqual(a.children.map((c) => c.name), ['b', 'c']);
  assert.equal(a.children[1].attrs.d, 'e>f');
  assert.throws(() => parseXml('<a><b'), /cut off/);
});

// -------------------------------------------------------------------- slots

test('slots and categories', () => {
  assert.equal(inferClass('Rider Bow', 'Weapon 1'), 'Bows');
  assert.equal(inferClass('Makeshift Crossbow', 'Weapon 1'), 'Crossbows');
  assert.equal(inferClass('Striking Quarterstaff', 'Weapon 1'), 'Quarterstaves');
  assert.equal(inferClass('Gelid Staff', 'Weapon 1'), 'Staves');
  assert.equal(inferClass('Something Odd', 'Weapon 1'), null);
  assert.equal(inferClass('Whatever', 'Helmet'), 'Helmets');
  assert.deepEqual(candidateSlots('Rings'), ['ring1', 'ring2']);
  assert.deepEqual(candidateSlots('Shields'), ['weapon2']);
  assert.deepEqual(candidateSlots('Waystones'), []);
  assert.equal(categoryForSlot('helmet', null), 'armour.helmet');
  assert.equal(categoryForSlot('weapon1', { itemClass: 'Bows' }), 'weapon.bow');
  assert.equal(categoryForSlot('weapon1', null), null);
});

function pick(parsed) {
  return { key: parsed.key, value: parsed.value };
}

// ------------------------------------------------ clipboard and build codes

test('what is on the clipboard: an item, a build code, a link, or none of Rook’s business', () => {
  const code = encodePobCode(fx.POB_XML);
  assert.equal(clipboardKind(''), 'empty');
  assert.equal(clipboardKind('  \r\n'), 'empty');
  assert.equal(clipboardKind(fx.GLOVES_UPGRADE_PLAIN), 'item');
  assert.equal(clipboardKind(code), 'build-code');
  assert.equal(clipboardKind(`  ${code}\r\n`), 'build-code');
  // Chat programs and web pages wrap long codes, or put them in quotes.
  const wrapped = code.replace(/(.{76})/g, '$1\n');
  assert.equal(clipboardKind(wrapped), 'build-code');
  assert.equal(clipboardKind(`"${code}"`), 'build-code');
  assert.equal(tidyCode(` "${wrapped}" `), code);
  assert.equal(clipboardKind('https://pobb.in/AbCdEf123'), 'build-link');
  assert.equal(clipboardKind('https://poe.ninja/poe2/pob/12ab'), 'build-link');
  assert.equal(clipboardKind('https://maxroll.gg/poe2/pob/zz9'), 'build-link');
  assert.equal(clipboardKind('https://www.pathofexile.com/trade2/search/poe2/Standard/abc'), 'other');
  assert.equal(clipboardKind('lunch at one?'), 'other');
  assert.equal(clipboardKind('eJshort'), 'other', 'too short to be a build');
  assert.equal(clipboardKind(`${'A'.repeat(400)}`), 'other', 'long base64 that is not compressed data');
});

test('build codes: wrapped, quoted, and a link in plain words', () => {
  const code = encodePobCode(fx.POB_XML);
  const wrapped = `"${code.replace(/(.{60})/g, '$1\r\n')}"`;
  assert.equal(importBuild(wrapped).character.ascendancy, 'Deadeye');
  assert.throws(() => importBuild('https://pobb.in/AbCdEf123'), /link to a build, not the build itself.*Generate and then Copy/);
  assert.equal(importBuildXml(`﻿${fx.POB_XML}`).character.className, 'Ranger', 'a saved file may start with a byte-order mark');
  assert.throws(() => importBuildXml(''), /empty/);
});

test('saved builds: the second weapon set, and lines that belong to a base variant', () => {
  const xml = `<PathOfBuilding2><Build level="80" className="Monk" ascendClassName="Invoker"/>
    <Items activeItemSet="1" useSecondWeaponSet="true">
      <Item id="1">Rarity: RARE\nFirst Staff\nGelid Staff\nImplicits: 0\n10% increased Cast Speed</Item>
      <Item id="2">Rarity: RARE\nSecond Stick\nWrapped Quarterstaff\nImplicits: 0\nAdds 10 to 20 Physical Damage</Item>
      <Item id="3" variant="2">Rarity: UNIQUE\nOdd Hat\nFelt Cap\nVariant: Old\nVariant: New\n{variant:1}Evasion: 10\nImplicits: 0\n{variant:1}+10 to maximum Life\n{variant:2}+30 to maximum Life</Item>
      <ItemSet id="1" useSecondWeaponSet="true">
        <Slot name="Weapon 1" itemId="1"/><Slot name="Weapon 1 Swap" itemId="2"/><Slot name="Helmet" itemId="3"/>
      </ItemSet>
    </Items></PathOfBuilding2>`;
  const build = parsePobXml(xml);
  assert.equal(build.equipped.weapon1.name, 'Second Stick', 'the weapons in use are the ones Rook checks');
  assert.equal(build.equipped.weapon1.itemClass, 'Quarterstaves');
  assert.equal(build.other['Weapon 1'].name, 'First Staff');
  assert.ok(build.warnings.some((w) => /second weapon set/.test(w)));
  const hat = build.equipped.helmet;
  assert.deepEqual(hat.stats.map((s) => [s.key, s.value]), [['# to maximum life', 30]], 'only the chosen variant counts, and a base line is not a modifier');

  // With the first set active, nothing changes.
  const first = parsePobXml(xml.replace(/useSecondWeaponSet="true"/g, 'useSecondWeaponSet="false"'));
  assert.equal(first.equipped.weapon1.name, 'First Staff');
  assert.equal(first.warnings.length, 0);
});

test('an item written out for Path of Building', () => {
  const rare = parseItemText(fx.GLOVES_UPGRADE_PLAIN);
  const text = itemTextForPob(rare);
  const lines = text.split('\n');
  assert.equal(lines[0], 'Rarity: RARE');
  assert.equal(lines[1], 'Storm Grasp');
  assert.ok(lines.includes('Implicits: 0'));
  assert.ok(lines.indexOf('Implicits: 0') < lines.length - 1, 'the modifiers follow the count');
  // Path of Building reads it back as the same item.
  const back = parsePobItem(text, { slotName: 'Gloves' });
  assert.deepEqual(back.stats.map((s) => [s.key, s.value]).sort(), rare.stats.map((s) => [s.key, s.value]).sort());
  assert.equal(back.name, rare.name);
  assert.equal(back.baseType, rare.baseType);

  // Magic items have one name line; implicits, runes and enchants are counted and marked.
  const magic = {
    rarity: 'Magic', name: 'Sturdy Wraps of the Lynx', baseType: 'Furtive Wraps', itemLevel: 40, quality: 0, requirements: {}, defences: { evasion: 60 }, flags: { corrupted: true },
    mods: [
      { kind: 'rune', lines: [{ text: '+12% to Fire Resistance' }] },
      { kind: 'enchant', lines: [{ text: '+5% to Quality of all Skills' }] },
      { kind: 'implicit', lines: [{ text: '+20 to Accuracy Rating' }] },
      { kind: 'explicit', fractured: true, lines: [{ text: '+30 to maximum Life' }] },
    ],
  };
  assert.equal(itemTextForPob(magic), [
    'Rarity: MAGIC',
    'Sturdy Wraps of the Lynx',
    'Evasion: 60',
    'Item Level: 40',
    'Implicits: 3',
    '{enchant}{rune}+12% to Fire Resistance',
    '{enchant}+5% to Quality of all Skills',
    '+20 to Accuracy Rating',
    '{fractured}+30 to maximum Life',
    'Corrupted',
  ].join('\n'));
  assert.equal(itemTextForPob(null), '');
});
