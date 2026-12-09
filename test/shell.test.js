'use strict';

// The shell is tested without Path of Building's calculator (test/pob-engine.test.js has that).
delete process.env.ROOK_LUAJIT;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const { JsonStore } = require('../src/main/store');
const { LogWatcher, candidateLogPaths } = require('../src/main/log-watcher');
const { ClipboardWatcher } = require('../src/main/clipboard-watcher');
const { BuildWatcher, candidateBuildDirs, listBuilds, readBuildFile, buildName } = require('../src/main/build-watcher');
const { plannerDirs, listPlans, readPlanFile, planName } = require('../src/main/plan-files');
const { encodePobCode } = require('../src/core/pob-import');
const { unpackQuery } = require('../src/core/trade-client');
const { makeFakeElectron } = require('./fake-electron');
const fx = require('./fixtures');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rook-test-'));
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

// -------------------------------------------------------------------- store

test('store: saves, reloads and survives a damaged file', () => {
  const dir = tmp();
  const file = path.join(dir, 'nested', 'state.json');
  const store = new JsonStore(file, { delayMs: 0 });
  assert.deepEqual(store.load(), {});
  store.save({ a: 1, list: [1, 2] });
  assert.deepEqual(new JsonStore(file).load(), { a: 1, list: [1, 2] });
  assert.equal(fs.existsSync(`${file}.tmp`), false, 'the temporary file is renamed away');

  fs.writeFileSync(file, '{ not json');
  const notes = [];
  assert.deepEqual(new JsonStore(file, { log: (m) => notes.push(m) }).load(), {});
  assert.equal(fs.readFileSync(`${file}.damaged`, 'utf8'), '{ not json');
  assert.equal(notes.length, 1);
});

test('store: a burst of saves is one write', async () => {
  const file = path.join(tmp(), 'state.json');
  const store = new JsonStore(file, { delayMs: 20 });
  store.save({ n: 1 });
  store.save({ n: 2 });
  store.save({ n: 3 });
  assert.equal(fs.existsSync(file), false);
  store.flush();
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { n: 3 });
  store.flush(); // nothing pending: no error
});

// -------------------------------------------------------------- log watcher

test('log watcher: replays the tail silently, then follows new lines', async () => {
  const file = path.join(tmp(), 'Client.txt');
  fs.writeFileSync(file, 'old one\r\nold two\r\nhalf a li');
  const watcher = new LogWatcher({ intervalMs: 60_000 });
  const seen = [];
  const status = [];
  watcher.on('lines', (lines, info) => seen.push({ lines, silent: info.silent }));
  watcher.on('status', (s) => status.push(s.found));
  await watcher.start(file);
  assert.deepEqual(seen, [{ lines: ['old one', 'old two'], silent: true }]);
  assert.deepEqual(status, [true]);

  fs.appendFileSync(file, 'ne finished\r\nnew line\r\npartial');
  await watcher._poll();
  assert.deepEqual(seen[1], { lines: ['half a line finished', 'new line'], silent: false });

  fs.appendFileSync(file, ' done\n');
  await watcher._poll();
  assert.deepEqual(seen[2].lines, ['partial done']);

  await watcher._poll();
  assert.equal(seen.length, 3, 'nothing new, nothing reported');

  // The game starts the file afresh.
  fs.writeFileSync(file, 'fresh start\n');
  await watcher._poll();
  assert.deepEqual(seen[3].lines, ['fresh start']);
  watcher.stop();
});

test('log watcher: a missing file is reported and picked up when it appears', async () => {
  const file = path.join(tmp(), 'Client.txt');
  const watcher = new LogWatcher({ intervalMs: 60_000 });
  const status = [];
  const seen = [];
  watcher.on('status', (s) => status.push(s.found));
  watcher.on('lines', (lines) => seen.push(lines));
  await watcher.start(file);
  assert.deepEqual(status, [false]);
  fs.writeFileSync(file, 'history\n');
  await watcher._poll();
  assert.deepEqual(status, [false, true]);
  assert.deepEqual(seen, [], 'history from before it appeared is not replayed as new');
  fs.appendFileSync(file, 'now\n');
  await watcher._poll();
  assert.deepEqual(seen, [['now']]);
  watcher.stop();

  const none = new LogWatcher();
  const s2 = [];
  none.on('status', (s) => s2.push(s));
  await none.start(null);
  assert.deepEqual(s2, [{ path: '', found: false }]);
});

test('log watcher: only the end of a long file is replayed', async () => {
  const file = path.join(tmp(), 'Client.txt');
  const lines = Array.from({ length: 400 }, (_, i) => `line number ${i}`);
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  const watcher = new LogWatcher({ intervalMs: 60_000, tailBytes: 200 });
  let got = null;
  watcher.on('lines', (l) => { got = l; });
  await watcher.start(file);
  assert.ok(got.length > 5 && got.length < 20);
  assert.equal(got[got.length - 1], 'line number 399');
  assert.match(got[0], /^line number \d+$/, 'the cut-off first line is dropped');
  watcher.stop();
});

test('candidate log paths cover the usual installs', () => {
  const paths = candidateLogPaths();
  assert.ok(paths.length >= 3);
  assert.ok(paths.every((p) => /Client\.txt$/.test(p)));
});

// --------------------------------------------------------- clipboard watcher

test('clipboard watcher: reports items and build codes, only when they change', () => {
  const clipboard = { text: 'whatever was there before', readText() { return this.text; } };
  const watcher = new ClipboardWatcher(clipboard, { intervalMs: 60_000 });
  const seen = [];
  watcher.on('item', () => seen.push('item'));
  watcher.on('build', (code) => seen.push(`build:${code.length}`));
  watcher.on('link', (url) => seen.push(`link:${url}`));
  watcher.start();
  assert.equal(watcher.check(), false, 'what was already on the clipboard is not news');
  clipboard.text = 'a password, say';
  assert.equal(watcher.check(), false);
  clipboard.text = fx.RING_ADVANCED;
  assert.equal(watcher.check(), true);
  assert.equal(watcher.check(), false, 'the same text twice is reported once');
  assert.equal(watcher.check(true), true, 'unless asked to look again');
  const code = encodePobCode(fx.POB_XML);
  clipboard.text = code;
  assert.equal(watcher.check(), true);
  clipboard.text = ' https://pobb.in/AbCdEf123 ';
  assert.equal(watcher.check(), true);
  assert.deepEqual(seen, ['item', 'item', `build:${code.length}`, 'link:https://pobb.in/AbCdEf123']);
  // Text Rook put there himself is not news.
  clipboard.text = fx.GLOVES_UPGRADE_PLAIN;
  watcher.ignore(clipboard.text);
  assert.equal(watcher.check(), false);
  clipboard.readText = () => { throw new Error('clipboard busy'); };
  assert.equal(watcher.check(), false);
  watcher.stop();
});

// ------------------------------------------------------------ saved builds

test('saved builds: where Path of Building keeps them', async () => {
  const docs = tmp();
  const user = path.join(docs, 'Path of Building (PoE2)');
  assert.deepEqual(candidateBuildDirs([docs, '', docs]), [path.join(user, 'Builds')], 'the default folder, once');
  assert.deepEqual(await listBuilds(path.join(user, 'Builds')), [], 'a folder that is not there is simply empty');

  // The player moved the builds folder in Path of Building's options: that choice comes first.
  const moved = path.join(docs, 'My builds');
  fs.mkdirSync(user, { recursive: true });
  fs.writeFileSync(path.join(user, 'Settings.xml'), `<PathOfBuilding2><Mode mode="LIST"/><Misc buildSortMode="NAME" buildPath="${moved}${path.sep}" proxyURL=""/></PathOfBuilding2>`);
  assert.deepEqual(candidateBuildDirs([docs]), [path.normalize(`${moved}${path.sep}`), path.join(user, 'Builds')]);

  fs.mkdirSync(path.join(moved, 'a', 'b', 'c', 'd', 'e'), { recursive: true });
  fs.writeFileSync(path.join(moved, 'One.xml'), fx.POB_XML);
  fs.writeFileSync(path.join(moved, 'a', 'Two.XML'), fx.POB_XML);
  fs.writeFileSync(path.join(moved, 'a', 'b', 'c', 'd', 'e', 'Too deep.xml'), fx.POB_XML);
  fs.utimesSync(path.join(moved, 'One.xml'), new Date(1_700_000_000_000), new Date(1_700_000_000_000));
  const list = await listBuilds(moved);
  assert.deepEqual(list.map((f) => [f.name, f.folder]), [['Two', 'a'], ['One', '']]);
  assert.equal(buildName('C:\\Builds\\My Monk.xml'.replace(/\\/g, path.sep)), 'My Monk');
  assert.equal(await readBuildFile(path.join(moved, 'One.xml')), fx.POB_XML);
  await assert.rejects(readBuildFile(path.join(moved, 'Gone.xml')), /not there any more/);
  await assert.rejects(readBuildFile(moved), /a folder, not a saved build/);
});

test('saved builds: a followed file is read again when it is saved, and only when whole', async () => {
  const file = path.join(tmp(), 'Deadeye.xml');
  fs.writeFileSync(file, fx.POB_XML);
  const watcher = new BuildWatcher({ intervalMs: 60_000 });
  const builds = [];
  const problems = [];
  watcher.on('build', (xml, info) => builds.push({ length: xml.length, info }));
  watcher.on('problem', (message) => problems.push(message));
  await watcher.start(file);
  await watcher._poll();
  assert.equal(builds.length, 0, 'what was there when following began has already been read');

  // Caught half-written (Path of Building writes the file in place): wait for the rest.
  const half = fx.POB_XML.slice(0, 400);
  fs.writeFileSync(file, half);
  fs.utimesSync(file, new Date(1_800_000_000_000), new Date(1_800_000_000_000));
  await watcher._poll();
  assert.equal(builds.length, 0);
  const whole = fx.POB_XML.replace('level="62"', 'level="63"');
  fs.writeFileSync(file, whole);
  fs.utimesSync(file, new Date(1_800_000_005_000), new Date(1_800_000_005_000));
  await watcher._poll();
  assert.deepEqual(builds, [{ length: whole.length, info: { path: file, name: 'Deadeye' } }]);
  await watcher._poll();
  assert.equal(builds.length, 1, 'nothing saved, nothing read');

  // Deleted or renamed: said once, and picked up again if it comes back.
  fs.unlinkSync(file);
  await watcher._poll();
  await watcher._poll();
  assert.equal(problems.length, 1);
  assert.match(problems[0], /not there any more/);
  fs.writeFileSync(file, fx.POB_XML);
  await watcher._poll();
  assert.equal(builds.length, 2);
  assert.deepEqual(problems.slice(1), [null], 'and the problem is withdrawn');

  // Following something that is stale reads it at the first look.
  const stale = new BuildWatcher({ intervalMs: 60_000 });
  let got = 0;
  stale.on('build', () => { got += 1; });
  await stale.start(file, { stale: true });
  await stale._poll();
  assert.equal(got, 1);
  stale.stop();
  watcher.stop();
  await watcher._poll(); // stopped: does nothing, throws nothing
});

// ------------------------------------------------------------- the shell

test('shell: boots, opens a click-through window and answers commands', async () => {
  const userData = tmp();
  // An install from before 0.13.3: it watched the clipboard, and still does until its owner chooses otherwise.
  fs.writeFileSync(path.join(userData, 'state.json'), JSON.stringify({ settings: { chattiness: 'normal' } }));
  // ...and from before 0.27.0, when Rook had music: the Spotify sign-in it kept, and the store's copies of it.
  const oldSignIn = ['spotify.json', 'spotify.json.tmp', 'spotify.json.damaged'].map((name) => path.join(userData, name));
  for (const file of oldSignIn) fs.writeFileSync(file, JSON.stringify({ clientId: '0123456789abcdef0123456789abcdef', token: 'a-refresh-token', sealed: false }));
  const { electron, record } = makeFakeElectron(userData);
  const fakePath = path.join(__dirname, '__fake_electron__.js');
  const mainPath = require.resolve('../src/main/main.js');
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function resolve(request, ...rest) {
    if (request === 'electron') return fakePath;
    return originalResolve.call(this, request, ...rest);
  };
  require.cache[fakePath] = { id: fakePath, filename: fakePath, loaded: true, exports: electron, children: [], paths: [] };
  delete require.cache[mainPath];
  try {
    require(mainPath);
  } finally {
    Module._resolveFilename = originalResolve;
  }
  await tick(30);

  assert.deepEqual(record.errors, [], 'no start-up error box');
  // Music is gone, so the sign-in it kept has no use: deleted at start-up, and the log says so.
  assert.deepEqual(oldSignIn.filter((file) => fs.existsSync(file)), [], 'the old Spotify sign-in is deleted');
  await tick(30); // the log is written a moment later
  assert.match(fs.readFileSync(path.join(userData, 'rook.log'), 'utf8'), /saved Spotify sign-in \(spotify\.json\) was deleted/);
  assert.equal(record.windows.length, 1);
  const win = record.windows[0];
  const o = win.options;
  assert.equal(o.transparent, true);
  assert.equal(o.frame, false);
  assert.equal(o.alwaysOnTop, true);
  assert.equal(o.skipTaskbar, true);
  assert.equal(o.focusable, false, 'the overlay can never take the keyboard from the game by being clicked');
  assert.deepEqual([o.x, o.y, o.width, o.height], [0, 0, 1920, 1079]);
  assert.equal(o.webPreferences.contextIsolation, true);
  assert.equal(o.webPreferences.nodeIntegration, false);
  assert.equal(o.webPreferences.sandbox, true);
  assert.ok(fs.existsSync(o.webPreferences.preload), 'the preload script exists');
  assert.ok(fs.existsSync(win.loadedFile), 'the overlay page exists');
  assert.deepEqual(win.calls[0], ['setAlwaysOnTop', true, 'screen-saver']);
  assert.deepEqual(win.calls[1], ['setIgnoreMouseEvents', true, { forward: true }]);
  assert.deepEqual(win.calls[2], ['showInactive'], 'shown without taking focus');
  assert.equal(win.visible, true);
  assert.equal(record.trays.length, 1);
  assert.match(record.trays[0].icon.file, /tray\.png$/);

  const types = () => record.sent.map((s) => s.payload.type);
  assert.ok(types().includes('state'));
  const crow = record.sent.find((s) => s.payload.type === 'crow');
  assert.equal(crow.payload.actions[0].category, 'greeting');
  assert.ok(record.sent.every((s) => s.channel === 'rook:event'));

  const invoke = (command, payload, sender = win.webContents) => record.ipcHandlers['rook:invoke']({ sender }, command, payload);

  // Only our own page may give commands.
  assert.deepEqual(await invoke('state', null, {}), { ok: false, error: 'Not allowed.' });
  assert.deepEqual(await invoke('launch.missiles'), { ok: false, error: 'Unknown command: launch.missiles' });
  assert.deepEqual(await invoke('constructor'), { ok: false, error: 'Unknown command: constructor' });

  const state = await invoke('state');
  assert.equal(state.ok, true);
  assert.equal(state.value.version, '0.1.0-test');
  assert.equal(state.value.log.found, false);
  assert.equal('recipes' in state.value, false, 'the old recipe list is not sent to the page');

  // Size on screen: Auto on a 1080p screen is 100%; a chosen size is applied to the page and reported.
  assert.equal(record.zoom, 1);
  const display = record.sent.filter((e) => e.payload.type === 'display').at(-1).payload;
  assert.deepEqual([display.autoScale, display.zoom], [1, 1]);
  await invoke('settings.set', { uiScale: 1.5 });
  assert.equal(record.zoom, 1.5);
  assert.equal(record.sent.filter((e) => e.payload.type === 'display').at(-1).payload.zoom, 1.5);
  await invoke('settings.set', { uiScale: 'auto' });
  assert.equal(record.zoom, 1);

  // Settings are filtered: unknown keys and bad values never get in.
  const set = await invoke('settings.set', {
    chattiness: 'deafening', tone: 'gentle', league: '  Test League ', evil: true, rates: { divine: '140', mirror: 5 }, perch: { x: 5, y: 0.5 },
    pet: 'lively', crowSize: 'enormous', budget: { amount: '35', currency: 'gold' }, clearClipboard: 'yes',
  });
  assert.equal(set.ok, true);
  assert.equal(set.value.chattiness, 'normal');
  assert.equal(set.value.tone, 'gentle');
  assert.equal(set.value.league, 'Test League');
  assert.equal(set.value.evil, undefined);
  assert.deepEqual(set.value.rates, { divine: 140, chaos: null });
  assert.deepEqual(set.value.perch, { x: 0.98, y: 0.5 });
  assert.equal(set.value.pet, 'lively');
  assert.equal(set.value.crowSize, 'medium');
  assert.deepEqual(set.value.budget, { amount: 35, currency: 'exalted' });
  assert.equal(set.value.clearClipboard, false);
  assert.deepEqual((await invoke('settings.set', { budget: { amount: null, currency: 'divine' } })).value.budget, { amount: null, currency: 'divine' });
  await invoke('settings.set', { budget: { amount: 20, currency: 'exalted' } });

  // The newer settings are filtered the same way.
  const more = await invoke('settings.set', { capResists: 'no', planBudget: { amount: '400', currency: 'mirror' } });
  assert.equal(more.value.capResists, true);
  assert.deepEqual(more.value.planBudget, { amount: 400, currency: 'exalted' });
  assert.equal((await invoke('settings.set', { capResists: false })).value.capResists, false);
  await invoke('settings.set', { capResists: true, planBudget: { amount: 250 } });

  // Hotkeys: the summon key and the copy key; a bad one is reported to the page. No key hides the whole overlay
  // (hiding and re-showing it over the game stops it being clickable): the summon key puts Rook away instead.
  // Off Windows the one key cannot work, so the two-key way's read key is registered from the start.
  assert.deepEqual(Object.keys(electron.globalShortcut.registered).sort(), process.platform === 'win32' ? ['Ctrl+C', 'Shift+Tab'] : ['Alt+Shift+C', 'Shift+Tab']);
  electron.globalShortcut.registered['Shift+Tab']();
  assert.equal(types().at(-1), 'summon', 'the summon key tells the page to bring Rook up or put him away');
  assert.equal(win.visible, true);
  // A state file or a page that still names the old key gets nowhere with it.
  assert.equal('toggleOverlay' in (await invoke('settings.set', { hotkeys: { toggleOverlay: 'Alt+Shift+O' } })).value.hotkeys, false);
  assert.equal('Alt+Shift+O' in electron.globalShortcut.registered, false);
  await invoke('settings.set', { hotkeys: { summon: 'Bad+Key', toggleMenu: 'Alt+Shift+R' } });
  assert.equal(types().at(-1), 'notice');
  assert.deepEqual(Object.keys(electron.globalShortcut.registered).filter((k) => k !== 'Alt+Shift+C' && k !== 'Ctrl+D' && k !== 'Ctrl+C'), [], 'the bad key is not registered; the copy key is beside the point here');
  // Two of Rook's own hotkeys on one key: only one of them can work, and the player is told so in those words
  // (not that "another program" has the key). The one already working keeps working.
  await invoke('settings.set', { clipboardMode: 'key', hotkeys: { summon: 'Alt+Shift+O', readClipboard: 'Alt+Shift+O' } });
  assert.match(record.sent.at(-1).payload.text, /Two of Rook’s hotkeys are both set to Alt\+Shift\+O/);
  electron.globalShortcut.registered['Alt+Shift+O']();
  assert.equal(types().at(-1), 'summon', 'the key still calls Rook');
  await invoke('settings.set', { hotkeys: { summon: 'Bad+Key', readClipboard: 'Alt+Shift+C' } });
  await invoke('settings.set', { clipboardMode: 'one' });

  // Music was removed in 0.27.0: the page is told nothing about it and its commands are gone. No donation page is set, so none opens.
  assert.equal('music' in (await invoke('state')).value, false);
  for (const command of ['music.pasteApp', 'music.connect', 'music.refresh', 'music.control', 'music.disconnect', 'open.spotifyDashboard']) {
    assert.equal((await invoke(command)).ok, false, `${command} is no longer a command`);
  }
  assert.equal((await invoke('state')).value.support.donateUrl, null);
  assert.match((await invoke('open.donate')).error, /No donation page/);

  // Importing a build, good and bad.
  const bad = await invoke('build.import', 'not a code!!');
  assert.equal(bad.ok, false);
  assert.match(bad.error, /does not look like a Path of Building code/);
  const good = await invoke('build.import', encodePobCode(fx.POB_XML));
  assert.deepEqual(good, { ok: true, value: { slots: 5, warnings: [], update: false, gearChanged: true } });

  // The same import straight from the clipboard, saying what is there whenever it is not a build.
  electron.clipboard.text = '';
  assert.match((await invoke('build.importClipboard')).error, /clipboard is empty/);
  electron.clipboard.text = fx.GLOVES_UPGRADE_PLAIN;
  assert.match((await invoke('build.importClipboard')).error, /holds an item from the game, not a build/);
  electron.clipboard.text = 'https://pobb.in/AbCdEf123';
  assert.match((await invoke('build.importClipboard')).error, /a link to a build, not the build itself.*Generate, then Copy/);
  electron.clipboard.text = 'milk, eggs, a Divine Orb';
  assert.match((await invoke('build.importClipboard')).error, /holds 24 characters of other text, not a Path of Building code/);
  assert.equal((await invoke('state')).value.clip.check.kind, 'other', 'what was found is shown in the window, not only in a passing notice');
  // A code that arrived wrapped over several lines and in quotes still imports.
  electron.clipboard.text = `  "${encodePobCode(fx.POB_XML).replace(/(.{64})/g, '$1\r\n')}"\n`;
  assert.deepEqual(await invoke('build.importClipboard'), { ok: true, value: { slots: 5, warnings: [], update: true, gearChanged: false } });

  // Copying a code in Path of Building is noticed, and offered; "Check the clipboard now" offers it again.
  assert.deepEqual(await invoke('clipboard.test'), { ok: true, value: { kind: 'build-code' } });
  assert.equal((await invoke('state')).value.pendingBuild.who, 'Deadeye, level 62');
  assert.equal(record.sent.filter((s) => s.payload.type === 'crow').at(-1).payload.actions[0].category, 'buildOfferGuide', 'with a build in hand, a second code is offered for comparison first');
  assert.equal((await invoke('build.importPending')).ok, true);
  assert.equal((await invoke('state')).value.pendingBuild, null);
  assert.match((await invoke('build.importPending')).error, /no build waiting/);

  // Copying an item: read from the clipboard, sent on with the cursor position.
  electron.clipboard.text = fx.GLOVES_UPGRADE_PLAIN;
  const before = record.sent.length;
  assert.deepEqual(await invoke('clipboard.recheck'), { ok: true, value: true });
  const after = record.sent.slice(before).map((s) => s.payload);
  const said = after.find((p) => p.type === 'crow');
  assert.equal(said.actions[0].category, 'upgrade');
  assert.deepEqual(said.cursor, { x: 640, y: 360 });
  assert.equal(after.find((p) => p.type === 'state').state.lastItem.name, 'Storm Grasp');
  // Every copy is acknowledged, and counted where the player can see it.
  const ack = after.find((p) => p.type === 'item');
  assert.equal(ack.ack.title, 'Storm Grasp');
  assert.equal(ack.spoken, true);
  assert.equal((await invoke('state')).value.clip.count, 1);

  // "Did my copy arrive?" says what the clipboard holds without showing its text.
  electron.clipboard.text = 'a shopping list';
  assert.deepEqual(await invoke('clipboard.test'), { ok: true, value: { kind: 'other' } });
  electron.clipboard.text = '';
  assert.deepEqual(await invoke('clipboard.test'), { ok: true, value: { kind: 'empty' } });
  electron.clipboard.text = fx.RING_ADVANCED;
  assert.deepEqual(await invoke('clipboard.test'), { ok: true, value: { kind: 'item' } });
  const clip = (await invoke('state')).value.clip;
  assert.equal(clip.check.kind, 'item');
  assert.equal(clip.count, 2, 'an item found by the check is read too');

  // Optional: empty the clipboard after reading, so the same item copied twice is noticed.
  await invoke('settings.set', { clearClipboard: true });
  electron.clipboard.text = fx.GLOVES_UPGRADE_PLAIN;
  await invoke('clipboard.recheck');
  assert.equal(electron.clipboard.text, '', 'the clipboard was emptied');
  electron.clipboard.text = fx.GLOVES_UPGRADE_PLAIN;
  assert.deepEqual(await invoke('clipboard.recheck'), { ok: true, value: true });
  await invoke('settings.set', { clearClipboard: false });

  // Mouse pass-through follows what the page reports; strangers are ignored.
  record.ipcListeners['rook:interactive']({ sender: win.webContents }, true);
  assert.deepEqual(win.calls.at(-1), ['setIgnoreMouseEvents', false, { forward: true }]);
  record.ipcListeners['rook:interactive']({ sender: {} }, false);
  assert.deepEqual(win.calls.at(-1), ['setIgnoreMouseEvents', false, { forward: true }]);

  // Shown afresh (after typing, after the game reloads), the overlay says again that clicks pass
  // through and that it is on top, and the page is told to look again at what is under the pointer.
  {
    const from = win.calls.length;
    win.emit('show');
    const names = win.calls.slice(from).map((c) => c[0]);
    assert.ok(names.includes('setIgnoreMouseEvents') && names.includes('setAlwaysOnTop'));
    assert.deepEqual(win.calls.slice(from).find((c) => c[0] === 'setIgnoreMouseEvents').slice(1), [true, { forward: true }]);
    assert.equal(record.sent.at(-1).payload.type, 'pointer-reset');
    // The page is told where the pointer is without relying on mouse movement reaching it.
    await tick(200);
    assert.ok(record.sent.some((e) => e.payload.type === 'cursor' && Number.isFinite(e.payload.x)));
  }

  // Keyboard: the overlay only ever holds it in typing mode, and gives it back.
  assert.equal(win.isFocused(), false);
  const typingEvents = () => record.sent.filter((s) => s.payload.type === 'typing').map((s) => s.payload.on);
  record.ipcListeners['rook:typing']({ sender: {} }, true);
  assert.equal(win.isFocused(), false, 'strangers cannot switch typing mode on');
  let mark = win.calls.length;
  const held = Object.keys(electron.globalShortcut.registered).sort();
  assert.ok(held.length > 0);
  record.ipcListeners['rook:typing']({ sender: win.webContents }, true);
  assert.equal(win.isFocused(), true);
  assert.equal(win.visible, true);
  // Hidden while its focus setting changes, so nothing else is disturbed.
  assert.deepEqual(win.calls.slice(mark).map((c) => c[0]), ['hide', 'setFocusable', 'setSkipTaskbar', 'show', 'setAlwaysOnTop', 'focus']);
  assert.deepEqual(win.calls.filter((c) => c[0] === 'setFocusable').at(-1), ['setFocusable', true]);
  assert.deepEqual(typingEvents(), [true]);
  // While Rook has the keyboard his hotkeys are let go, so one can be chosen and Tab works in a field.
  assert.deepEqual(Object.keys(electron.globalShortcut.registered), []);
  mark = win.calls.length;
  record.ipcListeners['rook:typing']({ sender: win.webContents }, false);
  assert.equal(win.isFocused(), false);
  assert.equal(win.focusable, false);
  assert.equal(win.visible, true);
  // Hidden first: that is what hands the keyboard back to the game.
  assert.deepEqual(win.calls.slice(mark).map((c) => c[0]), ['hide', 'setFocusable', 'showInactive', 'setAlwaysOnTop']);
  assert.deepEqual(typingEvents(), [true, false]);
  assert.deepEqual(Object.keys(electron.globalShortcut.registered).sort(), held, 'and they are taken up again afterwards');
  // With nothing to give back, nothing is touched (no flicker).
  mark = win.calls.length;
  record.ipcListeners['rook:typing']({ sender: win.webContents }, false);
  assert.equal(win.calls.length, mark);
  // Clicking back into the game while typing ends typing mode.
  record.ipcListeners['rook:typing']({ sender: win.webContents }, true);
  win.blur();
  assert.equal(win.focusable, false);
  assert.deepEqual(typingEvents(), [true, false, true, false]);
  // However typing ends, the hotkeys come back.
  record.ipcListeners['rook:typing']({ sender: win.webContents }, true);
  assert.equal(win.isFocused(), true);
  win.blur();
  assert.equal(win.isFocused(), false);
  assert.deepEqual(Object.keys(electron.globalShortcut.registered).sort(), held);
  // If something else hands the overlay the keyboard, it is passed straight back.
  win.focusable = true;
  win.focus();
  assert.equal(win.isFocused(), false);
  assert.equal(win.focusable, false);
  assert.equal(win.visible, true);
  mark = win.calls.length;
  record.ipcListeners['rook:release-focus']({ sender: win.webContents });
  assert.equal(win.calls.length, mark, 'already with the game');

  // The fallback, from the tray menu only: let a click take the keyboard, and hand it back on request.
  const never = record.trays[0].menu.find((m) => m.label === 'Never take the keyboard from the game');
  assert.equal(never.type, 'checkbox');
  assert.equal(never.checked, true);
  never.click({ checked: false });
  assert.equal(win.focusable, true);
  assert.equal(win.visible, true);
  assert.equal((await invoke('state')).value.settings.noFocus, false);
  win.focus();
  assert.equal(win.isFocused(), true, 'in the fallback a click may take the keyboard');
  mark = win.calls.length;
  record.ipcListeners['rook:release-focus']({ sender: win.webContents });
  assert.equal(win.isFocused(), false);
  assert.deepEqual(win.calls.slice(mark).map((c) => c[0]), ['hide', 'showInactive', 'setAlwaysOnTop'], 'hidden for an instant so Windows returns the keyboard to the game');
  assert.equal(win.focusable, true);
  await invoke('settings.set', { noFocus: true });
  assert.equal((await invoke('state')).value.settings.noFocus, false, 'the page cannot change this; only the tray menu can');
  never.click({ checked: true });
  assert.equal(win.focusable, false);
  assert.equal((await invoke('state')).value.settings.noFocus, true);

  // Links: only pages on the official trade site are opened, in a window of Rook's own
  // that shares his sign-in and shows that site and nothing else.
  assert.equal((await invoke('open.trade', 'https://evil.example/trade2/search')).ok, false);
  assert.equal((await invoke('open.trade', 'https://www.pathofexile.com/account')).ok, false);
  assert.equal((await invoke('open.trade', 'https://www.pathofexile.com.evil.example/trade2/search')).ok, false);
  assert.equal(record.windows.length, 1);
  assert.deepEqual(await invoke('open.trade', 'https://www.pathofexile.com/trade2/search/poe2/Standard/abc'), { ok: true, value: { where: 'rook' } });
  assert.deepEqual(record.opened, [], 'nothing was handed to the browser');
  assert.equal(record.windows.length, 2);
  const tradeWin = record.windows[1];
  assert.equal(tradeWin.options.webPreferences.partition, 'persist:poe');
  assert.equal(tradeWin.options.webPreferences.preload, undefined, 'nothing of ours runs inside the trade site');
  assert.equal(tradeWin.options.webPreferences.nodeIntegration, false);
  assert.equal(tradeWin.options.webPreferences.sandbox, true);
  assert.equal(tradeWin.webContents.getURL(), 'https://www.pathofexile.com/trade2/search/poe2/Standard/abc');
  assert.equal(tradeWin.visible, true);
  await tick(5);
  assert.equal(tradeWin.title, 'Trade site: www.pathofexile.com');
  // It stays on the official site: anything else goes to the player's browser.
  const leave = { prevented: false, preventDefault() { this.prevented = true; } };
  tradeWin.webContents.emit('will-navigate', leave, 'https://example.com/elsewhere');
  assert.equal(leave.prevented, true);
  assert.deepEqual(record.opened, ['https://example.com/elsewhere']);
  const stay = { prevented: false, preventDefault() { this.prevented = true; } };
  tradeWin.webContents.emit('will-navigate', stay, 'https://www.pathofexile.com/trade2/search/poe2/Standard/other');
  assert.equal(stay.prevented, false);
  assert.deepEqual(tradeWin.webContents.openHandler({ url: 'javascript:alert(1)' }), { action: 'deny' });
  assert.equal(record.opened.length, 1, 'only https links are ever passed on');
  // A second page reuses the window.
  await invoke('open.trade', 'https://www.pathofexile.com/trade2/search/poe2/Standard/def');
  assert.equal(record.windows.length, 2);
  assert.equal(tradeWin.webContents.getURL(), 'https://www.pathofexile.com/trade2/search/poe2/Standard/def');
  // Or the player's own browser, if they prefer it.
  assert.equal((await invoke('settings.set', { tradeIn: 'tab' })).value.tradeIn, 'rook', 'only the two known choices get in');
  await invoke('settings.set', { tradeIn: 'browser' });
  assert.deepEqual(await invoke('open.trade', 'https://www.pathofexile.com/trade2/search/poe2/Standard/ghi'), { ok: true, value: { where: 'browser' } });
  assert.equal(record.opened.at(-1), 'https://www.pathofexile.com/trade2/search/poe2/Standard/ghi');
  await invoke('settings.set', { tradeIn: 'rook' });

  // With the trade site answering: one listing, opened on its own, and the buttons beside it.
  const listings = [
    fx.tradeListing('g1', { life: 95, fire: 35, price: 2 }),
    fx.tradeListing('g2', { life: 120, fire: 38, price: 3, inPerson: true }),
  ];
  const jar = electron.session.fromPartition('persist:poe');
  // The site's own limit headers, generous here so the test does not sit waiting.
  const limits = { 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '100:1:60', 'x-rate-limit-ip-state': '1:1:0' };
  const answer = (status, payload) => ({ status, headers: { get: (name) => limits[String(name).toLowerCase()] || null }, json: async () => payload });
  jar.respond = (url) => {
    if (/data\/stats/.test(url)) return answer(200, fx.TRADE_STATS);
    if (/\/search\//.test(url)) return answer(200, { id: 'QQ', total: 2, result: ['g1', 'g2'] });
    if (/\/fetch\//.test(url)) return answer(200, { result: listings });
    return answer(404, {});
  };
  assert.equal((await invoke('trade.scout', { slot: 'gloves' })).ok, true);
  assert.equal((await invoke('state')).value.trade.results.gloves.points.length, 2);
  assert.deepEqual(await invoke('listing.show', { slot: 'gloves', id: 'g1' }), { ok: true, value: { where: 'rook' } });
  // Travel is asked of the trade site itself, and only for a signed-in account.
  assert.match((await invoke('listing.travel', { slot: 'gloves', id: 'g1' })).error, /Sign in to the trade site first/);
  const exact = unpackQuery(tradeWin.webContents.getURL().split('/').pop());
  assert.deepEqual(exact.filters.trade_filters.filters.account, { input: 'sellerg1#1234' });
  assert.equal(tradeWin.visible, true);
  assert.match((await invoke('listing.travel', { slot: 'gloves', id: 'gone' })).error, /no longer in the results/);
  // A listing only being looked at stays up when the character arrives in a town.
  const logFile = path.join(userData, 'Client.txt');
  fs.writeFileSync(logFile, `${fx.LOG_LINES.slice(0, 3).join('\r\n')}\r\n`);
  // The log's place is never taken from the page: a setting sent for it is dropped, and the file dialog is the way.
  await invoke('settings.set', { logPath: logFile });
  assert.notEqual((await invoke('state')).value.settings.logPath, logFile);
  electron.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [logFile] });
  assert.equal((await invoke('log.pick')).value, logFile);
  electron.dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  await tick(20);
  assert.equal(tradeWin.visible, true, 'old lines read while catching up do not count as arriving');
  fs.appendFileSync(logFile, `${fx.LOG_LINES.slice(4, 6).join('\r\n')}\r\n`);
  await tick(750);
  assert.equal((await invoke('state')).value.log.area.name, 'Clearfell Encampment');
  assert.equal(tradeWin.visible, true);
  // A listing left showing is put away, with Rook's own window, when the character walks out of town...
  assert.equal((await invoke('listing.show', { slot: 'gloves', id: 'g1' })).ok, true);
  fs.appendFileSync(logFile, `${fx.LOG_LINES.slice(6, 8).join('\r\n')}\r\n`);
  await tick(750);
  assert.equal(tradeWin.visible, false);
  assert.ok(record.sent.some((e) => e.payload.type === 'tidy'), 'the page is told to put the window away');
  assert.equal((await invoke('state')).value.where, 'field');
  // ...unless that is switched off.
  assert.equal((await invoke('settings.set', { tidy: false, alerts: 'mark', wake: 'rest', dock: 'right', room: 'slim', pointAt: 'fly', game: true })).value.tidy, false);
  assert.equal((await invoke('settings.set', { alerts: 'loud', wake: 'never', dock: 'top', room: 'vast', pointAt: 'moon' })).value.alerts, 'mark', 'only known choices get in');
  assert.equal((await invoke('listing.show', { slot: 'gloves', id: 'g1' })).ok, true);
  fs.appendFileSync(logFile, `${fx.LOG_LINES.slice(4, 8).join('\r\n')}\r\n`);
  await tick(750);
  assert.equal(tradeWin.visible, true);
  await invoke('settings.set', { tidy: true, alerts: 'line', wake: 'auto', dock: 'auto', room: 'regular', pointAt: 'perch' });
  // The game's commands answer in words when refused.
  // Looks and presets through the shell: a look from the data file is set, an unknown one is not; a preset is put in force.
  assert.equal((await invoke('settings.set', { look: 'bone', show: { graph: true, 'not a switch': true }, wearableOnly: false })).value.look, 'bone');
  assert.equal((await invoke('settings.set', { look: 'peacock' })).value.look, 'bone');
  assert.equal((await invoke('state')).value.settings.show.graph, true);
  assert.equal((await invoke('state')).value.settings.preset, 'custom');
  assert.equal((await invoke('preset.apply', 'simple')).value.preset, 'simple');
  assert.equal((await invoke('state')).value.settings.show.graph, false);
  assert.equal((await invoke('preset.apply', 'nope')).ok, false);
  assert.equal((await invoke('notice.dismiss', 'link:https://pobb.in/x')).ok, true);
  assert.equal((await invoke('bond.look', 'raven')).ok, false, 'the nest is gone');
  // Whisper and item text go to the clipboard for the player to paste; Rook types nothing.
  assert.equal((await invoke('listing.whisper', { slot: 'gloves', id: 'g2' })).ok, true);
  assert.match(electron.clipboard.text, /^@sellerg2 Hi, I would like to buy your/);
  assert.match((await invoke('listing.whisper', { slot: 'gloves', id: 'g1' })).error, /Instant Buyout/);
  assert.equal((await invoke('listing.copyItem', { slot: 'gloves', id: 'g1' })).ok, true);
  assert.match(electron.clipboard.text, /^Rarity: RARE\nTest Grasp\nFurtive Wraps\n/);
  // Commands no page calls are gone.
  for (const gone of ['listing.copyLink', 'help.copy', 'coach.start', 'coach.stop', 'reward.toggle', 'clipboard.read']) {
    assert.deepEqual(await invoke(gone, { slot: 'gloves', id: 'g2' }), { ok: false, error: `Unknown command: ${gone}` });
  }
  const copies = (await invoke('state')).value.clip.count;
  await invoke('clipboard.recheck');
  assert.equal((await invoke('state')).value.clip.count, copies, 'what Rook copied himself is not read back as an item');
  jar.respond = null;

  // The page cannot make the app fetch anything else, and a failed search is an answer, not a crash.
  const scout = await invoke('trade.scout', { slot: 'gloves' });
  assert.equal(scout.ok, true);
  const tradeState = (await invoke('state')).value.trade;
  assert.match(tradeState.results.gloves.error, /Could not reach the trade site/);
  // Trade requests use the sign-in session's cookie jar and go nowhere but the official site.
  assert.ok(jar.fetched.length > 0);
  assert.ok(jar.fetched.every((f) => f.url.startsWith('https://www.pathofexile.com/api/trade2/') && f.init.credentials === 'include'));

  // A search can also be shown on the trade site itself: the link carries the search.
  assert.equal((await invoke('trade.browse', 'gloves')).ok, true);
  assert.match(tradeWin.webContents.getURL(), /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Test%20League\/[A-Za-z0-9_-]+=*$/);
  assert.equal(unpackQuery(tradeWin.webContents.getURL().split('/').pop()).stats[0].type, 'count', 'signed out: the search the site runs for anyone');


  // Database pages open in the player's browser, and only ever on poe2db.tw.
  const openedBefore = record.opened.length;
  assert.equal((await invoke('open.lookup', { kind: 'base', name: 'Furtive Wraps' })).ok, true);
  assert.equal(record.opened.at(-1), 'https://poe2db.tw/us/Furtive_Wraps');
  assert.equal((await invoke('open.lookup', { kind: 'class', name: 'Body Armours' })).ok, true);
  assert.equal(record.opened.at(-1), 'https://poe2db.tw/us/Body_Armours#Modifiers');
  assert.equal((await invoke('open.lookup', { kind: 'base', name: 'https://evil.example/x' })).ok, true, 'a name is only ever a page name');
  assert.equal(record.opened.at(-1), 'https://poe2db.tw/us/httpsevilexamplex');
  assert.match((await invoke('open.lookup', { kind: 'base', name: '' })).error, /no database page/);
  assert.equal(record.opened.length, openedBefore + 3);

  // Weights as text: copied out, changed, undone, pasted back.
  assert.equal((await invoke('weights.copy')).ok, true);
  const copied = JSON.parse(electron.clipboard.text);
  assert.equal(copied.rook, 'weights');
  await invoke('weights.set', { key: '# to maximum life', value: 7 });
  assert.equal((await invoke('state')).value.weights['# to maximum life'], 7);
  assert.equal((await invoke('weights.undo')).ok, true);
  assert.equal((await invoke('state')).value.weights['# to maximum life'], copied.weights['# to maximum life']);
  await invoke('weights.set', { key: '# to maximum life', value: 7 });
  assert.equal((await invoke('weights.paste')).ok, true);
  assert.equal((await invoke('state')).value.weights['# to maximum life'], copied.weights['# to maximum life']);
  electron.clipboard.text = 'not weights';
  assert.match((await invoke('weights.paste')).error, /does not hold weights copied from Rook/);

  // The rate snapshot is taken only when asked for.
  assert.deepEqual((await invoke('state')).value.settings.rates, { divine: 140, chaos: null });
  assert.equal((await invoke('rates.useSnapshot')).ok, true);
  assert.deepEqual((await invoke('state')).value.settings.rates, { divine: 669, chaos: 67 });

  // Path of Building's saved builds: found in its folder, followed, and re-read.
  assert.deepEqual((await invoke('build.files')).value.files, [], 'none saved yet');
  const builds = path.join(userData, 'Path of Building (PoE2)', 'Builds');
  fs.mkdirSync(path.join(builds, 'League start'), { recursive: true });
  fs.writeFileSync(path.join(builds, 'Old Monk.xml'), fx.POB_XML.replace('ascendClassName="Deadeye"', 'ascendClassName="Invoker"'));
  fs.utimesSync(path.join(builds, 'Old Monk.xml'), new Date(Date.now() - 86_400_000), new Date(Date.now() - 86_400_000));
  fs.writeFileSync(path.join(builds, 'League start', 'Deadeye.xml'), fx.POB_XML);
  fs.writeFileSync(path.join(builds, 'notes.txt'), 'not a build');
  const files = (await invoke('build.files')).value;
  assert.equal(files.dir, builds);
  assert.deepEqual(files.files.map((f) => [f.name, f.folder]), [['Deadeye', 'League start'], ['Old Monk', '']], 'newest first, sub-folders included, builds only');
  assert.match((await invoke('build.follow', path.join(userData, 'state.json'))).error, /Choose the build from the list/, 'the page cannot make Rook read any file it likes');
  const followed = await invoke('build.follow', files.files[0].path);
  assert.equal(followed.ok, true);
  const source = (await invoke('state')).value.build.source;
  assert.deepEqual([source.kind, source.name], ['file', 'Deadeye']);
  assert.equal((await invoke('build.resync')).value.update, true);
  assert.equal((await invoke('build.unfollow')).ok, true);
  assert.equal((await invoke('state')).value.build.source.kind, 'code');
  assert.match((await invoke('build.resync')).error, /not following a saved build/);
  // The clipboard on a key press: watching stops, Rook's key is held, and one press is one read.
  {
    const items = () => record.sent.filter((m) => m.payload.type === 'item').length;
    const seenBefore = items();
    // The one key needs a Windows helper to send the game's copy key: anywhere else Rook falls back to two keys.
    if (process.platform !== 'win32') assert.equal((await invoke('state')).value.settings.clipboardMode, 'key');
    await invoke('settings.set', { clipboardMode: 'key' });
    assert.ok(Object.keys(electron.globalShortcut.registered).includes('Alt+Shift+C'));
    electron.clipboard.text = fx.RING_ADVANCED;
    await tick(700);
    assert.equal(items(), seenBefore, 'a copy alone is not read: nothing watches the clipboard');
    electron.globalShortcut.registered['Alt+Shift+C']();
    await tick(60);
    assert.equal(items(), seenBefore + 1, 'one press, one read');
    // Watching is gone, and off Windows the one key cannot be chosen: no key is registered for it, nothing is sent.
    await invoke('settings.set', { clipboardMode: 'watch' });
    assert.equal((await invoke('state')).value.settings.clipboardMode, 'key');
    await invoke('settings.set', { clipboardMode: 'one' });
    if (process.platform !== 'win32') {
      assert.equal((await invoke('state')).value.settings.clipboardMode, 'key', 'not on offer off Windows');
      assert.ok(!Object.keys(electron.globalShortcut.registered).includes('Ctrl+C'));
    }
    // Numbers typed from the character sheet make a build, and bad ones are refused in plain words.
    const typed = await invoke('build.type', { level: '22', life: '600', fire: '10', cold: '-5', lightning: '30', style: 'attack' });
    assert.equal(typed.ok, true);
    assert.equal((await invoke('state')).value.build.source.kind, 'typed');
    assert.equal((await invoke('build.type', { level: 22, life: 'lots', fire: 1, cold: 1, lightning: 1 })).ok, false);
    await invoke('build.forget');
  }
  assert.equal((await invoke('build.pick')).value, null, 'cancelling the file dialog changes nothing');
  // The game's own build files: listed only when asked, read once when chosen, and only from that list or a file dialog.
  {
    const planner = path.join(userData, 'My Games', 'Path of Exile 2', 'BuildPlanner');
    const found = (await invoke('plan.files')).value;
    assert.deepEqual([found.dir, found.files], [planner, []], 'none there yet; the folder is found from Documents, not from a user name');
    fs.mkdirSync(path.join(planner, 'Maxroll'), { recursive: true });
    const sample = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
    fs.writeFileSync(path.join(planner, 'Lightning Arrow Deadeye [0.5].build'), sample('lightning-arrow-deadeye.build'));
    fs.utimesSync(path.join(planner, 'Lightning Arrow Deadeye [0.5].build'), new Date(Date.now() - 86_400_000), new Date(Date.now() - 86_400_000));
    fs.writeFileSync(path.join(planner, 'Maxroll', 'Archmage Spark.build'), sample('archmage-spark-stormweaver.build'));
    fs.writeFileSync(path.join(planner, 'broken.BUILD'), '{ not json');
    fs.utimesSync(path.join(planner, 'broken.BUILD'), new Date(Date.now() - 2 * 86_400_000), new Date(Date.now() - 2 * 86_400_000));
    fs.writeFileSync(path.join(planner, 'readme.txt'), 'not a build');
    const before = fs.readdirSync(planner).map((n) => [n, fs.statSync(path.join(planner, n)).mtimeMs]);
    const files = (await invoke('plan.files')).value.files;
    assert.deepEqual(files.map((f) => [f.name, f.folder]), [['Archmage Spark', 'Maxroll'], ['Lightning Arrow Deadeye [0.5]', ''], ['broken', '']], 'newest first, sub-folders included, build files only');
    assert.match((await invoke('plan.use', path.join(userData, 'state.json'))).error, /Choose the build from the list/, 'the page cannot make Rook read any file it likes');
    assert.match((await invoke('plan.use', path.join(planner, 'readme.txt'))).error, /Choose the build from the list/);
    assert.match((await invoke('plan.use', files[2].path)).error, /not JSON/, 'a file that is not a build is refused in plain words');
    assert.equal((await invoke('state')).value.plan, null);
    const used = await invoke('plan.use', files[0].path);
    assert.deepEqual([used.ok, used.value.name, used.value.mainSkill, used.value.weighted], [true, 'Archmage Spark Stormweaver', 'Spark', true]);
    let now = (await invoke('state')).value;
    assert.equal(now.plan.title, 'Following: Archmage Spark Stormweaver, by Ilse Quill');
    assert.equal(now.build, null, 'a plan is not a character');
    assert.equal(now.style, 'spell');
    assert.equal(now.slots.find((sl) => sl.key === 'helmet').planNote, 'Mana and Intelligence');
    // A file picked in the system's dialog is read too; one that is not a .build file is not, wherever it came from.
    assert.equal((await invoke('plan.pick')).value, null, 'cancelling the file dialog changes nothing');
    electron.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.join(planner, 'readme.txt')] });
    assert.match((await invoke('plan.pick')).error, /not a build file from the game/);
    electron.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [files[1].path] });
    assert.equal((await invoke('plan.pick')).value.mainSkill, 'Lightning Arrow');
    electron.dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
    now = (await invoke('state')).value;
    assert.equal(now.plan.name, 'Lightning Arrow Deadeye - League Start');
    assert.equal(now.style, 'attack');
    // Rook only reads: the folder is as it was, to the file and the time.
    assert.deepEqual(fs.readdirSync(planner).map((n) => [n, fs.statSync(path.join(planner, n)).mtimeMs]), before);
    assert.equal((await invoke('plan.forget')).value, true);
    assert.equal((await invoke('state')).value.plan, null);
  }
  // A made-up build to look around with.
  const sample = await invoke('build.sample');
  assert.equal(sample.value.slots, 9);
  assert.equal((await invoke('state')).value.build.source.kind, 'sample');
  await invoke('build.import', encodePobCode(fx.POB_XML));
  // Asking for the stat list afresh, with no network, says so instead of pretending.
  assert.match((await invoke('trade.refreshStats')).error, /did not send its stat list/);
  assert.equal(win.visible, true, 'the overlay steps aside for the dialog and comes back');

  // Signing in: the official login page, in its own window, sharing that one cookie jar.
  assert.equal(tradeState.auth.signedIn, false, 'no session cookie at start-up means signed out');
  assert.equal((await invoke('auth.signIn')).ok, true);
  await tick(5);
  assert.equal(record.windows.length, 3);
  const login = record.windows[2];
  assert.equal(login.options.webPreferences.partition, 'persist:poe');
  assert.equal(login.options.webPreferences.preload, undefined, 'nothing of ours runs inside the login page');
  assert.equal(login.options.webPreferences.nodeIntegration, false);
  assert.equal(login.webContents.getURL(), 'https://www.pathofexile.com/login');
  assert.equal(login.title, 'Sign in: www.pathofexile.com', 'the title names the site, since there is no address bar');
  // Still on the official site but not signed in (the account page bounces to login): nothing changes.
  login.webContents.url = 'https://www.pathofexile.com/';
  login.webContents.emit('did-navigate', {}, login.webContents.url);
  await tick(5);
  assert.equal((await invoke('state')).value.trade.auth.signedIn, false);
  // Sign-in through another site (Steam, say) is shown for what it is, and proves nothing.
  login.webContents.url = 'https://steamcommunity.com/openid/login';
  login.webContents.emit('did-navigate', {}, login.webContents.url);
  assert.equal(login.title, 'Sign in: steamcommunity.com');
  assert.equal((await invoke('state')).value.trade.auth.signedIn, false);
  // Back on the official site, past its login page: signed in, and the window closes itself.
  record.cookies = [{ name: 'POESESSID' }];
  record.probe = 'in';
  login.webContents.url = 'https://www.pathofexile.com/my-account';
  login.webContents.emit('did-navigate', {}, login.webContents.url);
  await tick(5);
  assert.deepEqual((await invoke('state')).value.trade.auth, { signedIn: true, mode: 'weighted' });
  assert.deepEqual(record.sent.filter((s) => s.payload.type === 'notice').at(-1).payload.tone, 'ok');
  await tick(700);
  assert.equal(login.destroyed, true);
  // The check asks the account page, with the session's cookies, without following the redirect.
  assert.deepEqual(await invoke('auth.check'), { ok: true, value: true });
  assert.equal(record.requests.at(-1).url, 'https://www.pathofexile.com/my-account');
  assert.equal(record.requests.at(-1).redirect, 'manual');
  record.probe = 'out';
  assert.deepEqual(await invoke('auth.check'), { ok: true, value: false });
  record.probe = 'error';
  assert.deepEqual(await invoke('auth.check'), { ok: true, value: null }, 'when the site cannot be asked, say so rather than guess');
  // Signing out deletes the saved session, and closes the window that was using it.
  assert.equal((await invoke('auth.signOut')).ok, true);
  assert.equal(jar.cleared, 1);
  assert.equal(tradeWin.destroyed, true);
  assert.equal((await invoke('state')).value.trade.auth.signedIn, false);

  // Windows open links nowhere and navigate nowhere.
  assert.deepEqual(win.webContents.openHandler({ url: 'https://example.com' }), { action: 'deny' });

  // Typing happens in a small box of its own: the overlay is never hidden, re-shown or given the keyboard.
  {
    const before = win.calls.length;
    const count = record.windows.length;
    const held = Object.keys(electron.globalShortcut.registered).sort();
    const asked = invoke('ask.text', { value: 'life', label: 'Find a stat', kind: 'text', rect: { x: 100, y: 200, w: 180, h: 28 } });
    await tick(30);
    assert.equal(record.windows.length, count + 1);
    const box = record.windows.at(-1);
    assert.match(box.loadedFile, /prompt\.html$/);
    assert.equal(box.options.frame, false);
    assert.equal(box.visible, true);
    assert.deepEqual(Object.keys(electron.globalShortcut.registered), [], 'hotkeys are let go while the box is up');
    assert.ok(!win.calls.slice(before).some((c) => ['hide', 'setFocusable', 'show', 'focus'].includes(c[0])), 'the overlay itself is left alone');
    // Only the box is listened to.
    record.ipcListeners['rook:prompt-done']({ sender: win.webContents }, 'hacked');
    record.ipcListeners['rook:prompt-ready']({ sender: box.webContents });
    assert.deepEqual(record.sent.at(-1), { channel: 'rook:prompt-init', payload: { kind: 'text', value: 'life', label: 'Find a stat', placeholder: '' } });
    record.ipcListeners['rook:prompt-done']({ sender: box.webContents }, 'life regen');
    assert.deepEqual(await asked, { ok: true, value: 'life regen' });
    assert.equal(box.destroyed, true);
    assert.deepEqual(Object.keys(electron.globalShortcut.registered).sort(), held);
    assert.equal(record.sent.at(-1).payload.type, 'pointer-reset', 'and the overlay looks again at what is under the pointer');

    // Clicking away keeps what was typed so far; for a hotkey it cancels. Esc cancels.
    const away = invoke('ask.text', { value: '', kind: 'number' });
    await tick(30);
    const second = record.windows.at(-1);
    record.ipcListeners['rook:prompt-value']({ sender: second.webContents }, '42');
    second.emit('blur');
    assert.deepEqual(await away, { ok: true, value: '42' });
    const keys = invoke('ask.text', { kind: 'keys' });
    await tick(30);
    record.windows.at(-1).emit('blur');
    assert.deepEqual(await keys, { ok: true, value: null });
    const esc = invoke('ask.text', { value: 'x' });
    await tick(30);
    record.ipcListeners['rook:prompt-done']({ sender: record.windows.at(-1).webContents }, null);
    assert.deepEqual(await esc, { ok: true, value: null });
    // Asking again, or closing Rook's window, ends a box that is still open.
    const first = invoke('ask.text', { value: 'a' });
    await tick(30);
    assert.equal((await invoke('ask.cancel')).ok, true);
    assert.deepEqual(await first, { ok: true, value: null });
  }

  // Quitting writes the state file without waiting for its timer. Nothing of Spotify's is written back, and no Spotify address was asked or opened.
  electron.app.emit('before-quit');
  assert.equal(fs.existsSync(path.join(userData, 'spotify.json')), false);
  assert.deepEqual([...record.opened, ...record.requests.map((r) => String(r.url || r))].filter((u) => /spotify/i.test(u)), []);
  const saved = JSON.parse(fs.readFileSync(path.join(userData, 'state.json'), 'utf8'));
  assert.equal(saved.settings.league, 'Test League');
  assert.equal(saved.build.character.className, 'Ranger');
  assert.ok(fs.existsSync(path.join(userData, 'rook.log')));
  electron.app.emit('will-quit');
  assert.deepEqual(electron.globalShortcut.registered, {});
});

test('page scripts: no file declares one function name twice (the later one would silently replace the earlier)', () => {
  const dir = path.join(__dirname, '..', 'src', 'renderer', 'js');
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'demo-fixtures.js')) {
    const seen = new Map();
    fs.readFileSync(path.join(dir, name), 'utf8').split('\n').forEach((line, n) => {
      // Functions at the top of a file's own scope: two spaces in, as every page script is written.
      const m = line.match(/^ {2}(?:async )?function (\w+)\(/);
      if (!m) return;
      assert.equal(seen.has(m[1]), false, `${name}: function ${m[1]} is declared on line ${seen.get(m[1])} and again on line ${n + 1}`);
      seen.set(m[1], n + 1);
    });
  }
});

test('clipboard: every change is reported by kind, and an item in another language is told apart', () => {
  const { clipboardKind } = require('../src/core/clipboard-kind');
  const spanish = ['Clase de objeto: Guantes', 'Rareza: Raro', 'Garra de tormenta', 'Vendas furtivas', '--------', 'Evasión: 63', '--------', 'Nivel de objeto: 36', '--------', '+58 de vida máxima', ''].join('\r\n');
  assert.equal(clipboardKind(spanish), 'item-foreign');
  assert.equal(clipboardKind(fx.RING_ADVANCED), 'item');
  assert.equal(clipboardKind('notes: buy milk\nthen: go home\n--------\nmore'), 'other');
  assert.equal(clipboardKind('https://poe.ninja/poe2/pob/1a2b'), 'build-link');

  const clipboard = { text: '', readText() { return this.text; } };
  const watcher = new ClipboardWatcher(clipboard, { intervalMs: 60_000 });
  const seen = [];
  watcher.on('seen', (kind, length) => seen.push([kind, length]));
  watcher.on('foreign', () => seen.push(['foreign']));
  watcher.on('link', (l) => seen.push(['link', l]));
  watcher.on('item', () => {});
  clipboard.text = 'hello';
  watcher.check();
  clipboard.text = spanish;
  watcher.check();
  clipboard.text = 'https://pobb.in/AbC12';
  watcher.check();
  assert.deepEqual(seen, [['other', 5], ['item-foreign', spanish.length], ['foreign'], ['build-link', 21], ['link', 'https://pobb.in/AbC12']]);
});

test('clipboard watcher: reads a clipboard that answers with a promise of the text', async () => {
  const clipboard = { text: 'old', readText() { return Promise.resolve(this.text); } };
  const watcher = new ClipboardWatcher(clipboard, { intervalMs: 60_000 });
  const got = [];
  watcher.on('item', (t) => got.push(['item', t.length]));
  watcher.on('seen', (kind, length) => got.push([kind, length]));
  watcher.start();
  assert.equal(await watcher.check(), false, 'nothing is reported before the first read is back, nor for what was already there');
  assert.equal(await watcher.check(), false);
  clipboard.text = fx.RING_ADVANCED;
  assert.equal(await watcher.check(), true);
  assert.equal(await watcher.check(), false, 'the same text twice is reported once');
  assert.deepEqual(got, [['item', fx.RING_ADVANCED.length], ['item', fx.RING_ADVANCED.length]]);
  watcher.stop();
});

test('plan files: the Build Planner folder is found under Documents, and a file is read with care', async () => {
  const docs = tmp();
  assert.deepEqual(plannerDirs([docs, null, docs]), [path.join(docs, 'My Games', 'Path of Exile 2', 'BuildPlanner')]);
  assert.deepEqual(plannerDirs(null), []);
  const dir = plannerDirs([docs])[0];
  assert.deepEqual(await listPlans(dir), [], 'no folder: nothing found, nothing made');
  assert.equal(fs.existsSync(dir), false, 'Rook does not make the game\'s folder');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'A.build'), '{"name":"A"}');
  fs.mkdirSync(path.join(dir, 'Folder.build'));
  assert.deepEqual((await listPlans(dir)).map((f) => f.name), ['A']);
  assert.equal(planName(path.join(dir, 'My Build [0.5].build')), 'My Build [0.5]');
  assert.equal(await readPlanFile(path.join(dir, 'A.build')), '{"name":"A"}');
  await assert.rejects(readPlanFile(path.join(dir, 'gone.build')), /not there any more/);
  await assert.rejects(readPlanFile(path.join(dir, 'Folder.build')), /a folder/);
  await assert.rejects(readPlanFile(path.join(docs, 'state.json')), /ends in \.build/);
  fs.writeFileSync(path.join(dir, 'huge.build'), Buffer.alloc(2 * 1024 * 1024 + 1, 32));
  await assert.rejects(readPlanFile(path.join(dir, 'huge.build')), /too large/);
});
