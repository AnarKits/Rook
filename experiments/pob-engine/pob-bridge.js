'use strict';
// Rook <-> Path of Building (PoE2) bridge: the Node side.  SPIKE, not shipped.
//
// Starts LuaJIT once as a long-lived child process running driver.lua inside a
// private copy of Path of Building's `src` folder, and talks to it in JSON
// lines.  No native Node module, no network, nothing on a timer.

const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');
const zlib = require('node:zlib');

/** A Path of Building build code (the text of "Export build") to its XML. Node does the unzip; headless PoB cannot. */
function buildCodeToXml(code) {
  const b64 = String(code).trim().replace(/-/g, '+').replace(/_/g, '/');
  return zlib.inflateSync(Buffer.from(b64, 'base64')).toString('utf8');
}

/**
 * @param {object} opts
 * @param {string} opts.luajit  path to luajit (luajit.exe on Windows)
 * @param {string} opts.pobSrc  path to the private copy of Path of Building's `src`
 * @param {string} opts.pobLua  path to Path of Building's `runtime/lua` (dkjson, xml, base64, sha1…)
 */
function startEngine(opts) {
  const driver = path.join(__dirname, 'driver.lua');
  const sep = path.sep;
  const luaPath = [`${opts.pobLua}${sep}?.lua`, `${opts.pobLua}${sep}?${sep}init.lua`, ';'].join(';');
  const env = { ...process.env, LUA_PATH: luaPath };
  // On Windows the C modules (lua-utf8.dll…) sit beside luajit.exe; LUA_CPATH's default finds them there.

  const child = spawn(opts.luajit, [driver], { cwd: opts.pobSrc, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const pending = new Map();
  let nextId = 1;
  let stderrTail = '';
  let closed = null;

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => { stderrTail = (stderrTail + d).slice(-4000); });

  let readyResolve; let readyReject;
  const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });

  const rl = readline.createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    let msg;
    try { msg = JSON.parse(line); } catch { return; } // not ours
    if ('ready' in msg) {
      if (msg.ready) readyResolve(msg); else readyReject(new Error(msg.error));
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.ok) p.resolve(msg); else p.reject(new Error(msg.error));
  });

  function fail(err) {
    closed = err;
    readyReject(err);
    for (const p of pending.values()) p.reject(err);
    pending.clear();
  }
  child.on('error', fail);
  child.on('exit', (code) => fail(new Error(`Path of Building engine stopped (code ${code}). ${stderrTail.slice(-600)}`)));
  ready.catch(() => {}); // callers see it through call()

  function call(cmd, args = {}, timeoutMs = 60000) {
    return ready.then(() => new Promise((resolve, reject) => {
      if (closed) { reject(closed); return; }
      const id = nextId++;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${cmd}: no answer in ${timeoutMs} ms`)); }, timeoutMs);
      pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      child.stdin.write(`${JSON.stringify({ id, cmd, ...args })}\n`);
    }));
  }

  return {
    ready,
    pid: child.pid,
    call,
    load: (xml) => call('load', { xml }),
    compare: (item, slot) => call('compare', { item, slot }),
    equip: (item, slot) => call('equip', { item, slot }),
    stats: () => call('stats'),
    stop: () => { if (!closed) { child.stdin.end(`${JSON.stringify({ cmd: 'quit' })}\n`); } },
    stderr: () => stderrTail,
  };
}

module.exports = { startEngine, buildCodeToXml };
