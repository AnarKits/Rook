'use strict';

// Path of Building's calculator beside Rook (EXPERIMENT 0.35.0-pob.1): the sentence, the session's side of
// the asking, and the helper program's keeper. The last tests run the real engine, and only when ROOK_LUAJIT
// names a LuaJIT built from the commit in engine/VERSION.json:
//   ROOK_LUAJIT=/path/to/luajit npm test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { engineSentence } = require('../src/core/engine-verdict');
const { PobEngine, askAfterCopy, keepBuildXml, restoreBuildXml } = require('../src/main/pob-engine');
const { Session } = require('../src/core/session');
const { encodePobCode } = require('../src/core/pob-import');
const fx = require('./fixtures');

const ROOT = path.join(__dirname, '..');
const BUILD_XML = fs.readFileSync(path.join(__dirname, 'fixtures', 'pob-ranger-62.xml'), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------- the sentence

const answer = (before, after) => ({ usable: true, before, after });

test('engine sentence: damage and survival, in whole percent, with whose numbers they are', () => {
  const s = engineSentence(answer({ CombinedDPS: 1000, TotalEHP: 2000 }, { CombinedDPS: 1090, TotalEHP: 1920 }));
  assert.equal(s.text, 'For your build: 9% more damage, 4% less survival (Path of Building’s numbers).');
  assert.equal(s.tone, 'mixed');
  assert.equal(engineSentence(answer({ CombinedDPS: 1000, TotalEHP: 2000 }, { CombinedDPS: 1000, TotalEHP: 2140 })).text,
    'For your build: no real change in damage, 7% more survival (Path of Building’s numbers).');
  assert.equal(engineSentence(answer({ CombinedDPS: 1000, TotalEHP: 2000 }, { CombinedDPS: 700, TotalEHP: 2000 })).text,
    'For your build: 30% less damage, no real change in survival (Path of Building’s numbers).');
});

test('engine sentence: under one percent is no real change', () => {
  const s = engineSentence(answer({ CombinedDPS: 1000, TotalEHP: 2000 }, { CombinedDPS: 1009, TotalEHP: 1985 }));
  assert.equal(s.text, 'For your build: no real change in damage or survival (Path of Building’s numbers).');
  assert.equal(s.tone, 'same');
});

test('engine sentence: the build’s own full damage figure is used when it has one', () => {
  const s = engineSentence(answer({ FullDPS: 5000, CombinedDPS: 1000, TotalEHP: 2000 }, { FullDPS: 5500, CombinedDPS: 1000, TotalEHP: 2000 }));
  assert.equal(s.damageFrom, 'FullDPS');
  assert.match(s.text, /10% more damage/);
  assert.equal(engineSentence(answer({ FullDPS: 0, CombinedDPS: 1000, TotalEHP: 2000 }, { FullDPS: 0, CombinedDPS: 1200, TotalEHP: 2000 })).damageFrom, 'CombinedDPS');
});

test('engine sentence: nothing at all when a number is not sound', () => {
  assert.equal(engineSentence(null), null);
  assert.equal(engineSentence({ usable: false, why: 'no tree' }), null);
  assert.equal(engineSentence(answer({ CombinedDPS: 0, TotalEHP: 2000 }, { CombinedDPS: 50, TotalEHP: 2000 })), null, 'no damage to begin with');
  assert.equal(engineSentence(answer({ TotalEHP: 2000 }, { TotalEHP: 2100 })), null, 'no damage figure');
  assert.equal(engineSentence(answer({ CombinedDPS: 1000 }, { CombinedDPS: 1100 })), null, 'no survival figure');
  assert.equal(engineSentence(answer({ CombinedDPS: 1000, TotalEHP: 2000 }, { CombinedDPS: NaN, TotalEHP: 2000 })), null);
  assert.equal(engineSentence(answer({ CombinedDPS: 1000, TotalEHP: 2000 }, { CombinedDPS: Infinity, TotalEHP: 2000 })), null);
  assert.equal(engineSentence(answer({ CombinedDPS: 1000, TotalEHP: 2000 }, { CombinedDPS: '1100', TotalEHP: 2000 })), null);
  assert.equal(engineSentence({ usable: true }), null);
});

// -------------------------------------------------------------- the session

function makeSession(saved = {}) {
  const read = (name) => require(`../data/${name}`);
  let kept = saved;
  const session = new Session({
    data: {
      recipes: read('recipes.json'), leveling: read('leveling.json'), lines: read('crow-lines.json'), presets: read('weight-presets.json'),
      seed: read('trade-stats-seed.json'), rates: read('rates-snapshot.json'), looks: read('looks.json'), overlayPresets: read('overlay-presets.json'),
      checklist: read('checklist.json'), vendorSearch: read('vendor-search.json'), orbPrices: read('orb-prices.json'), fit: read('fit.json'),
      needs: read('needs.json'), gems: read('gems.json'), killers: read('killers.json'), keepSell: read('keep-sell.json'), book: read('book.json'),
      signals: read('signals.json'), crafting: read('crafting.json'), sampleBuild: fs.readFileSync(path.join(ROOT, 'data', 'sample-build.xml'), 'utf8'),
    },
    store: { load: () => kept, save: (s) => { kept = JSON.parse(JSON.stringify(s)); } },
    emit: () => {},
    now: () => 1_700_000_000_000,
    random: () => 0,
    version: 'test',
  });
  return { session, saved: () => kept };
}

const GOOD = answer({ CombinedDPS: 1000, TotalEHP: 2000 }, { CombinedDPS: 1090, TotalEHP: 1920 });

test('session: a copied item is asked about against the slot Rook compared it with, and the answer lands on the comparison', () => {
  const { session } = makeSession();
  session.start();
  assert.equal(session.engineRequest(), null, 'no build, nothing to ask');
  session.importBuildFile(BUILD_XML, { path: 'C:\\builds\\ranger.xml', name: 'ranger' });
  assert.equal(session.engineRequest(), null, 'nothing copied yet');

  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  const ask = session.engineRequest();
  assert.equal(ask.slot, 'Gloves');
  assert.equal(ask.item, fx.GLOVES_UPGRADE_PLAIN, 'the text exactly as copied');
  assert.equal(ask.xml, BUILD_XML);
  assert.deepEqual(ask.worn, []);
  assert.equal(session.getState().lastComparison.engine, undefined);

  assert.equal(session.setEngineVerdict(ask.copyId, ask.key, GOOD), true);
  assert.deepEqual(session.getState().lastComparison.engine, { text: 'For your build: 9% more damage, 4% less survival (Path of Building’s numbers).', tone: 'mixed' });
});

test('session: a ring is asked about in the ring slot Rook compared it with', () => {
  const { session } = makeSession();
  session.start();
  session.importBuildFile(BUILD_XML, { path: 'C:\\builds\\ranger.xml', name: 'ranger' });
  session.onClipboardText(fx.RING_ADVANCED);
  const state = session.getState();
  const ask = session.engineRequest();
  assert.ok(['Ring 1', 'Ring 2'].includes(ask.slot));
  assert.equal(ask.slot, state.lastSlot === 'ring1' ? 'Ring 1' : 'Ring 2');
});

test('session: an answer that is late, or for another build, or not sound, is dropped', () => {
  const { session } = makeSession();
  session.start();
  session.importBuildFile(BUILD_XML, { path: 'C:\\builds\\ranger.xml', name: 'ranger' });
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  const first = session.engineRequest();

  // Another item is copied before the answer comes.
  session.onClipboardText(fx.RING_ADVANCED);
  assert.equal(session.setEngineVerdict(first.copyId, first.key, GOOD), false);
  assert.equal(session.getState().lastComparison.engine, undefined);

  // The answer is not sound: nothing is shown.
  const second = session.engineRequest();
  assert.equal(session.setEngineVerdict(second.copyId, second.key, { usable: false, why: 'no tree' }), false);
  assert.equal(session.setEngineVerdict(second.copyId, second.key, null), false);
  assert.equal(session.setEngineVerdict(second.copyId, second.key, answer({ CombinedDPS: 0, TotalEHP: 1 }, { CombinedDPS: 0, TotalEHP: 1 })), false);

  // The build file is saved again with something changed before the answer comes.
  session.importBuildFile(BUILD_XML.replace('level="62"', 'level="63"'), { path: 'C:\\builds\\ranger.xml', name: 'ranger' });
  assert.equal(session.setEngineVerdict(second.copyId, second.key, GOOD), false);
  assert.equal(session.engineRequest(), null, 'the item is asked about again only when copied again');
});

test('session: what the player says they wear goes to the calculator too, and changes which build it is', () => {
  const { session } = makeSession();
  session.start();
  session.importBuildFile(BUILD_XML, { path: 'C:\\builds\\ranger.xml', name: 'ranger' });
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  const before = session.engineRequest();
  session.setEquippedFromLastItem('gloves');
  assert.equal(session.engineRequest(), null, 'it is what is worn now: nothing to compare');

  session.onClipboardText(fx.MAGIC_ONE_MOD);
  const ask = session.engineRequest();
  assert.equal(ask.slot, 'Gloves');
  assert.equal(ask.worn.length, 1);
  assert.equal(ask.worn[0].slot, 'Gloves');
  assert.match(ask.worn[0].item, /Storm Grasp\nFurtive Wraps/);
  assert.match(ask.worn[0].item, /\+88 to maximum Life/);
  assert.notEqual(ask.key, before.key);
});

test('session: a typed or sample build is never sent to the calculator; a build code is', () => {
  const { session } = makeSession();
  session.start();
  session.typeBuild({ level: 30, life: 900, fire: 20, cold: 10, lightning: 0 });
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(session.engineRequest(), null);
  assert.equal(session.engineBuild(), null);

  session.importSample();
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(session.engineRequest(), null);

  session.importBuild(encodePobCode(BUILD_XML));
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(session.engineRequest().xml, BUILD_XML);

  session.forgetBuild();
  assert.equal(session.engineBuild(), null);
  assert.equal(session.engineRequest(), null);
});

test('session: the build’s XML is not written to state.json, and is taken back after a restart only if it is that build’s', () => {
  const first = makeSession();
  first.session.start();
  first.session.importBuild(encodePobCode(BUILD_XML));
  const kept = first.session.engineBuild();
  assert.equal(kept.xml, BUILD_XML);
  const text = JSON.stringify(first.saved());
  assert.ok(!text.includes('PathOfBuilding2'), 'no XML in the saved state');
  assert.ok(text.length < 60000);
  assert.equal(first.saved().engineKey, kept.key);

  const again = makeSession(first.saved());
  again.session.start();
  assert.equal(again.session.engineBuild(), null);
  assert.equal(again.session.restoreEngineBuild(BUILD_XML.replace('level="62"', 'level="12"')), false, 'another build’s XML');
  assert.equal(again.session.restoreEngineBuild(BUILD_XML), true);
  again.session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(again.session.engineRequest().slot, 'Gloves');
});

test('session: a weapon that takes both hands is tried in the main hand; a one-hander is not tried beside one', () => {
  const { session } = makeSession();
  session.start();
  session.importBuildFile(BUILD_XML, { path: 'C:\\builds\\ranger.xml', name: 'ranger' }); // a bow, nothing in the off hand
  session.onClipboardText(fx.BOW_ADVANCED);
  const ask = session.engineRequest();
  assert.equal(session.getState().lastSlot, 'weapon2', 'Rook weighs it against the empty off hand');
  assert.equal(ask.slot, 'Weapon 1');
  assert.equal(session.setEngineVerdict(ask.copyId, ask.key, GOOD), true);
  assert.equal(session.getState().lastComparison.engine.text, 'For your build, in place of your Main Hand: 9% more damage, 4% less survival (Path of Building’s numbers).');

  session.onClipboardText(fx.BOW_ADVANCED.replace('Item Class: Bows', 'Item Class: One Hand Maces'));
  assert.equal(session.engineRequest(), null);
});

// ------------------------------------------------- the helper program's keeper

function fakeEngine(extra = {}, env = {}) {
  const lines = [];
  const engine = new PobEngine({
    root: ROOT,
    spawn,
    log: (line) => lines.push(line),
    env: { ...process.env, ...env },
    command: { exe: process.execPath, args: [path.join(__dirname, 'fake-pob-engine.js')] },
    ...extra,
  });
  return { engine, lines };
}
const ASK = { key: 'k1', xml: '<PathOfBuilding2/>', worn: [], item: 'Rarity: Rare\nGloves', slot: 'Gloves' };

test('engine keeper: starts on the first question, reads a build once, answers', async (t) => {
  const { engine, lines } = fakeEngine();
  t.after(() => engine.stop());
  assert.equal(engine.running(), false, 'not started until asked');
  const a = await engine.verdict(ASK);
  assert.equal(a.usable, true);
  assert.equal(a.slot, 'Gloves');
  assert.deepEqual(a.after, { CombinedDPS: 1090, TotalEHP: 1920 });
  assert.ok(Number.isFinite(a.ms));
  await engine.verdict(ASK);
  await engine.verdict({ ...ASK, key: 'k2' });
  assert.equal(engine.starts, 1);
  assert.equal(lines.filter((l) => /build read in/.test(l)).length, 2, 'read again only when the build changed');
});

test('engine keeper: a build with no tree or skills is answered “not usable”, and the item is not asked about', async (t) => {
  const { engine } = fakeEngine();
  t.after(() => engine.stop());
  const a = await engine.verdict({ ...ASK, xml: '<PathOfBuilding2>NOTREE</PathOfBuilding2>', item: 'HANG' });
  assert.deepEqual({ usable: a.usable, why: a.why }, { usable: false, why: 'the build has no passive tree or no skills' });
});

test('engine keeper: one question at a time, and one no longer wanted is skipped', async (t) => {
  const { engine } = fakeEngine();
  t.after(() => engine.stop());
  let wanted = true;
  const first = engine.verdict(ASK);
  const second = engine.verdict(ASK, () => wanted);
  wanted = false;
  assert.equal((await first).usable, true);
  assert.equal(await second, null);
});

test('engine keeper: an item Path of Building cannot read is no answer, logged, and the program stays up', async (t) => {
  const { engine, lines } = fakeEngine();
  t.after(() => engine.stop());
  assert.equal(await engine.verdict({ ...ASK, item: 'NOTITEM' }), null);
  assert.match(lines.at(-1), /no answer \(Path of Building could not read that item/);
  assert.equal(engine.running(), true);
  assert.equal((await engine.verdict(ASK)).usable, true);
  assert.equal(engine.starts, 1);
});

test('engine keeper: if the program dies it is started once more for the question in hand', async (t) => {
  const flag = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rook-fake-')), 'crashed');
  const { engine, lines } = fakeEngine({}, { FAKE_CRASH_FLAG: flag });
  t.after(() => engine.stop());
  const a = await engine.verdict({ ...ASK, item: 'CRASH' });
  assert.equal(a.usable, true);
  assert.equal(engine.starts, 2);
  assert.ok(lines.some((l) => /stopped unexpectedly .*PANIC/.test(l)));
});

test('engine keeper: if it dies twice the question is given up, without throwing; the next question starts it again', async (t) => {
  const { engine, lines } = fakeEngine();
  t.after(() => engine.stop());
  assert.equal(await engine.verdict({ ...ASK, item: 'CRASH' }), null);
  assert.equal(engine.starts, 2);
  assert.match(lines.at(-1), /no answer/);
  assert.equal((await engine.verdict(ASK)).usable, true);
  assert.equal(engine.starts, 3);
});

test('engine keeper: a question that takes too long is given up and the program stopped', async (t) => {
  const { engine, lines } = fakeEngine({ settings: { compareTimeoutSeconds: 0.3 } });
  t.after(() => engine.stop());
  assert.equal(await engine.verdict({ ...ASK, item: 'HANG' }), null);
  assert.match(lines.at(-1), /compare took longer/);
  assert.equal(engine.running(), false);
  assert.equal((await engine.verdict(ASK)).usable, true);
});

test('engine keeper: a program that never starts is given up', async () => {
  const { engine, lines } = fakeEngine({ settings: { startTimeoutSeconds: 0.3 } }, { FAKE_NEVER_READY: '1' });
  assert.equal(await engine.verdict(ASK), null);
  assert.match(lines.at(-1), /did not start in time/);
  assert.equal(engine.running(), false);
});

test('engine keeper: no program to run means no answer, said once in the log', async () => {
  const lines = [];
  const missing = new PobEngine({ root: path.join(os.tmpdir(), 'no-rook-here'), spawn, log: (l) => lines.push(l), platform: 'win32', env: {} });
  assert.equal(missing.available(), false);
  assert.equal(await missing.verdict(ASK), null);
  assert.equal(await missing.verdict(ASK), null);
  assert.equal(lines.length, 1);
  const noLuajit = new PobEngine({ root: ROOT, spawn, platform: 'linux', env: {} });
  assert.equal(noLuajit.available(), false, 'off Windows the engine runs only when ROOK_LUAJIT names a LuaJIT');
  const broken = new PobEngine({ root: ROOT, spawn, log: (l) => lines.push(l), command: { exe: path.join(os.tmpdir(), 'no-such-program-rook'), args: [] } });
  assert.equal(await broken.verdict(ASK), null);
});

test('engine keeper: stopped after a while with nothing to do, and started again when asked', async (t) => {
  const { engine, lines } = fakeEngine({ settings: { idleStopSeconds: 0.25 } });
  t.after(() => engine.stop());
  await engine.verdict(ASK);
  const child = engine.child;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  await exited;
  assert.equal(engine.running(), false);
  assert.ok(lines.some((l) => /nothing asked for a while, stopped/.test(l)));
  assert.equal((await engine.verdict(ASK)).usable, true);
  assert.equal(engine.starts, 2);
});

// ------------------------------------------------------- copy, ask, show

test('after a copy: the calculator is asked and its sentence appears; a second copy meanwhile wins', async (t) => {
  const { engine, lines } = fakeEngine();
  t.after(() => engine.stop());
  const { session } = makeSession();
  session.start();
  assert.equal(await askAfterCopy({ session, engine, log: (l) => lines.push(l) }), false, 'no build: nothing asked');
  assert.equal(engine.running(), false, 'and the program is not started for nothing');

  session.importBuildFile(BUILD_XML, { path: 'C:\\builds\\ranger.xml', name: 'ranger' });
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(await askAfterCopy({ session, engine, log: (l) => lines.push(l) }), true);
  assert.equal(session.getState().lastComparison.engine.text, 'For your build: 9% more damage, 4% less survival (Path of Building’s numbers).');
  assert.match(lines.at(-1), /answered in \d+ ms for the Gloves slot; shown/);

  // Two copies in quick succession: the first answer is not put on the second item.
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  const first = askAfterCopy({ session, engine });
  session.onClipboardText(fx.RING_ADVANCED);
  const second = askAfterCopy({ session, engine });
  assert.deepEqual(await Promise.all([first, second]), [false, true]);
  assert.match(session.getState().lastComparison.engine.text, /^For your build: 9% more damage/);
});

test('after a copy: a build with no tree, a dead engine or a broken session never throw and show nothing', async (t) => {
  const { engine, lines } = fakeEngine();
  t.after(() => engine.stop());
  const { session } = makeSession();
  session.start();
  session.importBuildFile(BUILD_XML.replace('<Build ', '<Build note="NOTREE" '), { path: 'C:\\builds\\bare.xml', name: 'bare' });
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  assert.equal(await askAfterCopy({ session, engine, log: (l) => lines.push(l) }), false);
  assert.match(lines.at(-1), /no “For your build” line \(the build has no passive tree or no skills\)/);
  assert.equal(session.getState().lastComparison.engine, undefined);

  assert.equal(await askAfterCopy({ session, engine: null }), false);
  assert.equal(await askAfterCopy({ session, engine: { verdict: async () => { throw new Error('boom'); } }, log: (l) => lines.push(l) }), false);
  assert.match(lines.at(-1), /boom/);
  assert.equal(await askAfterCopy({ session: { engineRequest() { throw new Error('bad'); } }, engine }), false);
});

test('a build code’s XML is kept in Rook’s own folder for the next start, and removed when the build goes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rook-keep-'));
  const file = path.join(dir, 'pob-build.xml');
  const first = makeSession();
  first.session.start();
  const state = { key: null };
  first.session.importBuild(encodePobCode(BUILD_XML));
  keepBuildXml({ session: first.session, file, state });
  assert.equal(fs.readFileSync(file, 'utf8'), BUILD_XML);

  const again = makeSession(first.saved());
  again.session.start();
  const state2 = { key: null };
  assert.equal(restoreBuildXml({ session: again.session, file, state: state2 }), true);
  assert.equal(again.session.engineBuild().xml, BUILD_XML);

  // A followed file is read again at start-up, so nothing is kept for it; nor for no build at all.
  again.session.importBuildFile(BUILD_XML, { path: 'C:\\builds\\ranger.xml', name: 'ranger' });
  keepBuildXml({ session: again.session, file, state: state2 });
  assert.equal(fs.existsSync(file), false);
  again.session.forgetBuild();
  keepBuildXml({ session: again.session, file, state: state2 });
  assert.equal(restoreBuildXml({ session: again.session, file, state: state2 }), false);
});

// ------------------------------------------------------------ the real engine

const LUAJIT = process.env.ROOK_LUAJIT;
const real = { skip: LUAJIT ? false : 'set ROOK_LUAJIT to a LuaJIT built from the commit in engine/VERSION.json to run the real engine' };

function listFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p)); else out.push(`${p}:${fs.statSync(p).size}:${fs.statSync(p).mtimeMs}`);
  }
  return out;
}

test('real engine: gloves and a bow against a whole build; a bare build is refused; nothing is written; it exits when idle', real, async (t) => {
  const lines = [];
  const engine = new PobEngine({ root: ROOT, spawn, log: (l) => lines.push(l), platform: 'linux', env: process.env, settings: { idleStopSeconds: 1 } });
  t.after(() => engine.stop());
  const filesBefore = listFiles(path.join(ROOT, 'engine'));
  assert.ok(engine.available());

  const { session } = makeSession();
  session.start();
  session.importBuildFile(BUILD_XML, { path: 'C:\\builds\\ranger.xml', name: 'ranger' });

  // Gloves, as the game copies them with Ctrl+C: +88 Life against +45, Cold Resistance gained, Lightning lost.
  session.onClipboardText(fx.GLOVES_UPGRADE_PLAIN);
  let ask = session.engineRequest();
  let a = await engine.verdict(ask);
  assert.equal(a.usable, true);
  assert.equal(a.mainSkill, 'Lightning Arrow');
  const life = a.after.Life - a.before.Life;
  assert.ok(life > 43 && life < 50, `+43 flat Life, and the tree’s increases on top: ${life}`);
  assert.equal(a.after.ColdResist - a.before.ColdResist, 27);
  assert.equal(a.after.LightningResist - a.before.LightningResist, -15);
  assert.equal(a.after.CombinedDPS, a.before.CombinedDPS);
  assert.equal(session.setEngineVerdict(ask.copyId, ask.key, a), true);
  const gloves = session.getState().lastComparison.engine.text;
  assert.match(gloves, /^For your build: no real change in damage, \d+% more survival \(Path of Building’s numbers\)\.$/);

  // A bow, as the game copies it with Ctrl+Alt+C (rolls shown as 5(1-5)): less damage than the one worn.
  session.onClipboardText(fx.BOW_ADVANCED);
  ask = session.engineRequest();
  assert.equal(ask.slot, 'Weapon 1');
  a = await engine.verdict(ask);
  assert.equal(session.setEngineVerdict(ask.copyId, ask.key, a), true);
  const bow = session.getState().lastComparison.engine.text;
  // (Rook's own verdict weighs a second weapon against the empty off hand; a bow can only replace the bow.)
  assert.match(bow, /^For your build, in place of your Main Hand: \d+% less damage, no real change in survival \(Path of Building’s numbers\)\.$/);
  t.diagnostic(`gloves: ${gloves}`);
  t.diagnostic(`bow: ${bow}`);

  // The advanced copy's "+8(7-10)%" is read as the 8 that is on the item, not the middle of its range.
  // (The build's Ring 2 is empty, so the whole of the ring counts: +8% all, and +15% more Cold.)
  a = await engine.verdict({ ...ask, item: fx.RING_ADVANCED, slot: 'Ring 2' });
  assert.equal(a.after.FireResist - a.before.FireResist, 8);
  assert.equal(a.after.LightningResist - a.before.LightningResist, 8);
  assert.equal(a.after.ColdResist - a.before.ColdResist, 23);

  // What the player says they wear is put on inside the calculator too.
  a = await engine.verdict({ ...ask, key: 'worn', worn: [{ slot: 'Ring 2', item: 'Rarity: RARE\nTest Loop\nRuby Ring\nImplicits: 1\n+25% to Fire Resistance\n+100 to maximum Life' }], item: fx.RING_ADVANCED, slot: 'Ring 2' });
  assert.equal(a.after.FireResist - a.before.FireResist, 8 - 25);
  assert.ok(a.after.Life < a.before.Life);

  // Rook's cut-down test build has gear but no passives and no skills: Path of Building would still give
  // numbers (for a bare character), so it is refused.
  a = await engine.verdict({ key: 'bare', xml: fx.POB_XML, worn: [], item: fx.GLOVES_UPGRADE_PLAIN, slot: 'Gloves' });
  assert.equal(a.usable, false);
  assert.equal(engineSentence(a), null);

  // Text that is no item: no answer, no crash.
  assert.equal(await engine.verdict({ ...ask, item: 'this is not an item' }), null);
  assert.equal(engine.starts, 1);

  // Nothing was written into engine/, and the program leaves when idle.
  assert.deepEqual(listFiles(path.join(ROOT, 'engine')), filesBefore);
  const child = engine.child;
  await new Promise((resolve) => child.once('exit', resolve));
  assert.equal(engine.running(), false);
  await wait(50);
  assert.throws(() => process.kill(child.pid, 0), 'the process is really gone');
});
