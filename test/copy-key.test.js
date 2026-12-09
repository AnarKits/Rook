'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { CopyKey, SCRIPT } = require('../src/main/copy-key');

function fakeSpawn() {
  const made = [];
  const spawn = (cmd, args, opts) => {
    const child = new EventEmitter();
    child.cmd = cmd; child.args = args; child.opts = opts;
    child.written = [];
    child.stdin = Object.assign(new EventEmitter(), { write: (s) => child.written.push(s), end: () => { child.ended = true; } });
    child.stdout = new EventEmitter();
    child.kill = () => { child.killed = true; };
    made.push(child);
    return child;
  };
  return { spawn, made };
}

test('copy key: one press asks for one copy, and the clipboard is read only when the game was sent the key', () => {
  const { spawn, made } = fakeSpawn();
  let sent = 0; let notGame = 0;
  const clock = { t: 1000 };
  const key = new CopyKey({ spawn, platform: 'win32', now: () => clock.t, onSent: () => { sent += 1; }, onNotGame: () => { notGame += 1; } });
  assert.equal(made.length, 0, 'nothing runs until the key is pressed');
  assert.equal(key.press(), true);
  assert.equal(made.length, 1);
  assert.equal(made[0].cmd, 'powershell.exe');
  assert.deepEqual(made[0].written, ['copy\n'], 'one press, one request');
  assert.equal(sent, 0, 'nothing is read before the helper says the key went to the game');
  made[0].stdout.emit('data', 'ready\r\nse');
  made[0].stdout.emit('data', 'nt\r\n');
  assert.equal(sent, 1);
  // Another window in front: nothing was sent, so nothing is read.
  clock.t += 1000;
  key.press();
  made[0].stdout.emit('data', 'notgame Some Browser\r\n');
  assert.equal(sent, 1);
  assert.equal(notGame, 1);
  assert.equal(made.length, 1, 'the same helper serves every press');
  assert.equal(made[0].written.length, 2);
  key.stop();
  assert.equal(made[0].killed, true);
});

test('copy key: off Windows it does nothing, and a helper that dies is started again on the next press', () => {
  const a = fakeSpawn();
  const mac = new CopyKey({ spawn: a.spawn, platform: 'darwin', onSent: () => assert.fail('never') });
  assert.equal(mac.available(), false);
  assert.equal(mac.press(), false);
  assert.equal(a.made.length, 0);

  const b = fakeSpawn();
  const problems = [];
  const clock = { t: 1000 };
  const win = new CopyKey({ spawn: b.spawn, platform: 'win32', now: () => clock.t, onSent: () => {}, onProblem: (m) => problems.push(m) });
  win.press();
  b.made[0].emit('exit', 1);
  clock.t += 1000;
  win.press();
  assert.equal(b.made.length, 2);
  // A pipe that has gone is not a crash.
  b.made[1].stdin.emit('error', new Error('EPIPE'));
  // It keeps stopping: after three in a row the player is told, and nothing more is started.
  b.made[1].emit('exit', 1);
  clock.t += 1000; win.press(); b.made[2].emit('exit', 1);
  assert.equal(problems.length, 1);
  clock.t += 1000;
  assert.equal(win.press(), false);
  assert.equal(b.made.length, 3);
  win.reset();
  clock.t += 1000;
  assert.equal(win.press(), true, 'changing the setting allows a fresh start');
  const bad = new CopyKey({ spawn: () => { throw new Error('no powershell'); }, platform: 'win32', onSent: () => {}, onProblem: (m) => problems.push(m) });
  assert.equal(bad.press(), false);
  assert.equal(problems.length, 2, 'told once for the helper that kept stopping, once for the one that would not start');
});

test('copy key: the helper sends the game\'s copy key once, only to the game, and has no timer or loop of its own', () => {
  assert.match(SCRIPT, /SendWait\('\^%c'\)/);
  assert.equal(SCRIPT.match(/SendWait\('\^%c'\)/g).length, 1);
  // The only other key it can press is plain Ctrl+C, and only when told to hand a press back.
  assert.equal(SCRIPT.match(/SendWait/g).length, 2);
  assert.match(SCRIPT, /-eq 'pass'\) \{ \[System\.Windows\.Forms\.SendKeys\]::SendWait\('\^c'\)/);
  assert.match(SCRIPT, /-eq 'Path of Exile 2'/);
  assert.doesNotMatch(SCRIPT, /Start-Sleep|Timer|Register-ObjectEvent/);
});

test('copy key: a held key, or presses while one is being served, send nothing more', () => {
  const { spawn, made } = fakeSpawn();
  const clock = { t: 1000 };
  const key = new CopyKey({ spawn, platform: 'win32', now: () => clock.t, onSent: () => {} });
  assert.equal(key.press(), true);
  for (let i = 0; i < 20; i += 1) { clock.t += 30; assert.equal(key.press(), false); } // the key held down, repeating
  assert.deepEqual(made[0].written, ['copy\n']);
  made[0].stdout.emit('data', 'sent\n');
  for (let i = 0; i < 5; i += 1) { clock.t += 30; assert.equal(key.press(), false, 'still the same hold'); }
  clock.t += 500;
  assert.equal(key.press(), true, 'a new press, once the key was let go');
  assert.equal(made[0].written.length, 2);
});

test('copy key: a key that would loop or be misread by the game is refused', () => {
  assert.equal(CopyKey.safeKey('Ctrl+D'), true);
  assert.equal(CopyKey.safeKey('Alt+X'), true);
  assert.equal(CopyKey.safeKey('Ctrl+Alt+C'), false, 'the game\'s own key: Rook would hear himself');
  assert.equal(CopyKey.safeKey('Ctrl+C'), true, 'the game is sent Ctrl+Alt+C, which is another key');
  assert.equal(CopyKey.safeKey('Alt+C'), false);
  assert.equal(CopyKey.safeKey('Alt+Shift+D'), false, 'Shift would be held while Ctrl+Alt+C is sent');
  assert.equal(CopyKey.safeKey('D'), false);
  assert.equal(CopyKey.safeKey(''), false);
});

test('copy key: a press made in another program is handed back once, and only when asked', () => {
  const { spawn, made } = fakeSpawn();
  let passed = 0;
  const clock = { t: 1000 };
  const key = new CopyKey({ spawn, platform: 'win32', now: () => clock.t, onSent: () => assert.fail('nothing was sent to the game'), onNotGame: () => {}, onPassed: () => { passed += 1; } });
  assert.equal(key.pass(), false, 'no helper, nothing to hand back with');
  key.warm();
  assert.equal(made.length, 1, 'the helper is started ahead of the first press');
  assert.deepEqual(made[0].written, [], 'and is asked for nothing');
  key.press();
  made[0].stdout.emit('data', 'notgame Notepad\n');
  assert.deepEqual(made[0].written, ['copy\n'], 'the helper presses nothing by itself');
  assert.equal(key.pass(), true);
  assert.deepEqual(made[0].written, ['copy\n', 'pass\n']);
  made[0].stdout.emit('data', 'passed\n');
  assert.equal(passed, 1);
});
