'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const check = require('../src/core/update-check');
const { Updater } = require('../src/main/updater');

const asset = (name, size) => ({ name, size, browser_download_url: `https://github.com/AnarKits/Rook/releases/download/v0.41.0/${name}` });
const release = (over) => ({ tag_name: 'v0.41.0', body: '## What changed\n\n- **Installer.** A setup file.\n- Second thing.\n', assets: [asset('Rook-Setup-0.41.0.exe', 90e6), asset('Rook-Setup-0.41.0.exe.sha256', 90)], ...over });

test('update: versions are compared as numbers, and only a plain release counts', () => {
  assert.equal(check.newer('0.41.0', '0.40.0'), true);
  assert.equal(check.newer('v0.100.0', '0.99.9'), true);
  assert.equal(check.newer('0.40.0', '0.40.0'), false);
  assert.equal(check.newer('0.39.9', '0.40.0'), false);
  assert.equal(check.newer('0.41.0-pob.1', '0.40.0'), false, 'an experiment is not a release');
  assert.equal(check.newer('0.41.0', '0.40.0-pob.7'), false, 'and an experiment is never told to replace itself');
  assert.equal(check.newer('nonsense', '0.40.0'), false);
});

test('update: the latest release is read, and a setup file is only taken from Rook\'s own releases', () => {
  const found = check.readRelease(release(), '0.40.0');
  assert.equal(found.version, '0.41.0');
  assert.deepEqual(found.notes, ['What changed', 'Installer. A setup file.', 'Second thing.']);
  assert.equal(found.setup.name, 'Rook-Setup-0.41.0.exe');
  assert.match(found.setup.sumUrl, /Rook-Setup-0\.41\.0\.exe\.sha256$/);
  assert.equal(check.readRelease(release(), '0.41.0'), null, 'nothing newer');
  assert.equal(check.readRelease(release({ prerelease: true }), '0.40.0'), null);
  assert.equal(check.readRelease(release({ draft: true }), '0.40.0'), null);
  assert.equal(check.readRelease(null, '0.40.0'), null);
  // A file from anywhere else, or by another name, is not a setup file.
  const elsewhere = release({ assets: [{ name: 'Rook-Setup-0.41.0.exe', size: 90e6, browser_download_url: 'https://example.com/Rook-Setup-0.41.0.exe' }] });
  assert.equal(check.readRelease(elsewhere, '0.40.0').setup, null);
  assert.equal(check.readRelease(release({ assets: [asset('Other.exe', 90e6)] }), '0.40.0').setup, null);
  assert.equal(check.readSum(`${'a'.repeat(64)}  Rook-Setup-0.41.0.exe\n`), 'a'.repeat(64));
  assert.equal(check.readSum('not a checksum'), null);
});

function world(over) {
  const bytes = Buffer.alloc(2e6, 7);
  const sum = crypto.createHash('sha256').update(bytes).digest('hex');
  const rel = release({ assets: [asset('Rook-Setup-0.41.0.exe', bytes.length), asset('Rook-Setup-0.41.0.exe.sha256', 90)] });
  const w = { asked: [], written: [], removed: [], spawned: [], quit: 0, states: [], bytes, sumText: `${sum}  Rook-Setup-0.41.0.exe`, release: rel, ...over };
  const answer = (body, ok = true) => ({ ok, status: ok ? 200 : 404, json: async () => body, text: async () => String(body), arrayBuffer: async () => body });
  w.updater = new Updater({
    version: '0.40.0',
    packaged: w.packaged !== false,
    platform: 'win32',
    fetch: async (url, init) => {
      w.asked.push({ url, init });
      if (w.offline) throw new Error('offline');
      if (url === check.LATEST_URL) return answer(w.release);
      if (url.endsWith('.sha256')) return answer(w.sumText);
      return answer(w.bytes);
    },
    fs: { promises: { mkdir: async () => {}, writeFile: async (file, data) => { w.written.push({ file, size: data.length }); }, rm: async (file) => { w.removed.push(file); } } },
    path,
    tempDir: '/tmp/rook-update',
    spawn: (file, args, opts) => { w.spawned.push({ file, args, opts }); return w.child || { unref() {} }; },
    quit: () => { w.quit += 1; },
    onChange: (s) => w.states.push(s),
  });
  return w;
}

test('update: one look says what is out, sends nothing but Rook\'s version, and installs nothing by itself', async () => {
  const w = world();
  const seen = await w.updater.check(false);
  assert.equal(seen.status, 'available');
  assert.equal(seen.version, '0.41.0');
  assert.equal(seen.canInstall, true);
  assert.equal(w.asked.length, 1);
  assert.equal(w.asked[0].url, check.LATEST_URL);
  assert.equal(w.asked[0].init.headers['User-Agent'], 'rook-overlay/0.40.0');
  assert.equal(w.asked[0].init.credentials, 'omit');
  assert.deepEqual([w.written.length, w.spawned.length, w.quit], [0, 0, 0], 'nothing fetched or run until the player says so');
});

test('update: on a yes the setup file is fetched, checked against its checksum, run once, and Rook quits', async () => {
  const w = world();
  await w.updater.check(false);
  await w.updater.install();
  assert.equal(w.written.length, 1);
  assert.equal(w.written[0].size, w.bytes.length);
  assert.equal(w.spawned.length, 1);
  assert.match(w.spawned[0].file, /Rook-Setup-0\.41\.0\.exe$/);
  assert.deepEqual(w.spawned[0].args, ['/S']);
  assert.equal(w.spawned[0].opts.detached, true);
  assert.equal(w.quit, 1);
});

test('update: a setup file that does not match its checksum is never run', async () => {
  const w = world({ sumText: `${'0'.repeat(64)}  Rook-Setup-0.41.0.exe` });
  await w.updater.check(false);
  const after = await w.updater.install();
  assert.deepEqual([w.written.length, w.spawned.length, w.quit], [0, 0, 0]);
  assert.equal(after.status, 'available');
  assert.match(after.problem, /does not match its checksum/);
  // No checksum published at all: the same.
  const bare = world();
  bare.release.assets = bare.release.assets.slice(0, 1);
  await bare.updater.check(false);
  await bare.updater.install();
  assert.deepEqual([bare.spawned.length, bare.quit], [0, 0]);
});

test('update: the source folder is told of a newer Rook but cannot install over itself; no network is quiet unless asked', async () => {
  const source = world({ packaged: false });
  const seen = await source.updater.check(false);
  assert.equal(seen.status, 'available');
  assert.equal(seen.canInstall, false);
  await source.updater.install();
  assert.equal(source.spawned.length, 0);
  const off = world({ offline: true });
  assert.equal((await off.updater.check(false)).status, 'idle', 'a look nobody asked for fails quietly');
  const asked = await off.updater.check(true);
  assert.equal(asked.status, 'failed');
  assert.match(asked.problem, /could not reach GitHub/);
  const same = world();
  same.release.tag_name = 'v0.40.0';
  assert.equal((await same.updater.check(true)).status, 'current');
});

test('release notes: the README section for one version, and nothing of the next', () => {
  const { notesFor } = require('../scripts/release-notes');
  const readme = '# Rook\n\n## What changed in 0.41.0\n\n- A setup file.\n- An offer.\n\n## What changed in 0.40.0\n\n- Older.\n';
  assert.equal(notesFor(readme, '0.41.0'), '- A setup file.\n- An offer.');
  assert.equal(notesFor(readme, '0.39.0'), null);
});

test('update: a setup file Windows will not run leaves Rook open, with the reason', async () => {
  // As Node does it: the failure arrives as an 'error' event after spawn has returned.
  const child = { unref() {}, once(name, fn) { if (name === 'error') setImmediate(() => fn(Object.assign(new Error('spawn EACCES'), { code: 'EACCES' }))); } };
  const w = world({ child });
  await w.updater.check(false);
  const after = await w.updater.install();
  assert.equal(w.quit, 0, 'Rook stays open');
  assert.equal(after.status, 'available');
  assert.match(after.problem, /would not run the setup file \(EACCES\)/);
});

test('update: the folder name on GitHub is read in either case, and no release yet is not a failure', async () => {
  const lower = JSON.parse(JSON.stringify(world().release).replace(/AnarKits\/Rook\/releases\/download/g, 'AnarKits/rook/releases/download'));
  assert.ok(check.readRelease(lower, '0.40.0').setup, 'the setup file is still accepted');
  const w = world({ release: null });
  const real = w.updater.deps.fetch;
  w.updater.deps.fetch = async (url, init) => (url === check.LATEST_URL ? { ok: false, status: 404 } : real(url, init));
  const seen = await w.updater.check(true);
  assert.equal(seen.status, 'current');
  assert.equal(seen.problem, null);
});
