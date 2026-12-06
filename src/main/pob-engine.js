'use strict';

/**
 * Path of Building's own calculator, kept beside Rook as a helper program (EXPERIMENT, 0.35.0-pob.1).
 *
 * Rook ships a private copy of Path of Building's calculation code (engine/pob, MIT) and a small program that
 * runs it (engine/win/luajit.exe, LuaJIT, MIT). This file owns that program:
 *   - it is started the first time a number is wanted, never at start-up;
 *   - it is asked one thing at a time, each with a time limit;
 *   - it is stopped after a while with nothing to do (data/engine.json), so its memory is given back;
 *   - if it dies it is started once more for the question in hand, then that question is given up;
 *   - nothing here ever throws into the app: a failure is a line in rook.log and no answer.
 * The program reads nothing but engine/ and what Rook hands it (the build's XML and an item's text), opens no
 * connection and writes no file. The player's own Path of Building is never touched. Nothing runs on a timer
 * except the idle stop.
 */

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const DEFAULTS = { idleStopSeconds: 120, startTimeoutSeconds: 45, loadTimeoutSeconds: 30, compareTimeoutSeconds: 15 };

class PobEngine {
  /**
   * @param {object} opts
   * @param {string} opts.root        Rook's folder (the one holding engine/)
   * @param {Function} opts.spawn     child_process.spawn
   * @param {Function} [opts.log]     writes a line to rook.log
   * @param {string} [opts.platform]  process.platform
   * @param {object} [opts.env]       process.env
   * @param {object} [opts.settings]  data/engine.json
   * @param {{exe: string, args: string[], cwd?: string}} [opts.command] another program to run instead (tests)
   */
  constructor(opts) {
    this.root = opts.root;
    this.spawn = opts.spawn;
    this.log = opts.log || (() => {});
    this.platform = opts.platform || process.platform;
    this.env = opts.env || process.env;
    this.settings = { ...DEFAULTS, ...(opts.settings || {}) };
    this.command = opts.command || null;
    this.child = null;
    this.ready = null; // a promise while the program is up (or coming up)
    this.pending = null; // the one question out: { id, resolve, reject, timer }
    this.nextId = 1;
    this.queue = Promise.resolve();
    this.loaded = null; // { key, usable, why } for the build now inside the program
    this.idleTimer = null;
    this.stderrTail = '';
    this.unavailableSaid = false;
    this.starts = 0;
  }

  _command() {
    if (this.command) return this.command;
    const engine = path.join(this.root, 'engine');
    const exe = this.platform === 'win32' ? path.join(engine, 'win', 'luajit.exe') : (this.env.ROOK_LUAJIT || '');
    // The program is told where things are from its working folder (engine/pob/src), not by full paths: it
    // opens files the old Windows way, which cannot spell a folder with letters outside the PC's own code page
    // (a user name such as "Zoë"). Node sets the working folder itself, and that way has no such limit.
    return { exe, args: [path.join('..', '..', 'driver.lua')], cwd: path.join(engine, 'pob', 'src'), lua: path.join('..', 'runtime', 'lua') };
  }

  /** Is there an engine to run at all? (Not on a copy of Rook without the engine folder, or off Windows without ROOK_LUAJIT.) */
  available() {
    try {
      const c = this._command();
      if (!c.exe) return false;
      if (this.command) return true;
      return fs.existsSync(c.exe) && fs.existsSync(path.join(c.cwd, 'HeadlessWrapper.lua'));
    } catch (_) {
      return false;
    }
  }

  /**
   * What Path of Building makes of one item in one slot of one build.
   * @param {{key: string, xml: string, worn?: {slot: string, item: string}[], item: string, slot: string}} ask
   * @param {() => boolean} [stillWanted] asked just before the work starts; false means the answer is no longer wanted
   * @returns {Promise<object|null>} { usable, why?, slot, before, after, mainSkill, ms } or null (never rejects)
   */
  verdict(ask, stillWanted) {
    const run = async () => {
      try {
        if (!ask || !ask.xml || !ask.item || !ask.slot) return null;
        if (stillWanted && !stillWanted()) return null;
        if (!this.available()) {
          if (!this.unavailableSaid) {
            this.unavailableSaid = true;
            this.log('Path of Building engine: not present in this copy of Rook (no engine folder, or no program to run it). No “For your build” line.');
          }
          return null;
        }
        const started = Date.now();
        let result;
        try {
          result = await this._ask(ask);
        } catch (err) {
          if (!err || !err.engineDied) throw err;
          // It died under this question: start it once more and ask again.
          this.log(`Path of Building engine stopped unexpectedly (${err.message}). Starting it once more.`);
          result = await this._ask(ask);
        }
        if (result) result.ms = Date.now() - started;
        return result;
      } catch (err) {
        this.log(`Path of Building engine: no answer (${String((err && err.message) || err).slice(0, 300)}).`);
        return null;
      } finally {
        this._idleSoon();
      }
    };
    const out = this.queue.then(run, run);
    this.queue = out.catch(() => {});
    return out;
  }

  async _ask(ask) {
    await this._start();
    if (!this.loaded || this.loaded.key !== ask.key) {
      this.loaded = null;
      const t = Date.now();
      const res = await this._call('load', { xml: ask.xml, worn: ask.worn || [] }, this.settings.loadTimeoutSeconds * 1000);
      // Without passives or skills Path of Building still answers, with numbers for a bare character: not shown.
      const usable = Number(res.passives) > 0 && Number(res.skillGroups) > 0;
      this.loaded = { key: ask.key, usable, why: usable ? null : 'the build has no passive tree or no skills' };
      this.log(`Path of Building engine: build read in ${Date.now() - t} ms (${res.passives} passives, ${res.skillGroups} skill groups, main skill ${res.mainSkill || 'none'}).`);
    }
    if (!this.loaded.usable) return { usable: false, why: this.loaded.why };
    const res = await this._call('compare', { item: ask.item, slot: ask.slot }, this.settings.compareTimeoutSeconds * 1000);
    return { usable: true, slot: res.slot, before: res.before || {}, after: res.after || {}, mainSkill: res.mainSkill || null };
  }

  _start() {
    if (this.ready) return this.ready;
    const c = this._command();
    const started = Date.now();
    this.starts += 1;
    this.loaded = null;
    this.stderrTail = '';
    const env = { ...this.env };
    if (c.lua) env.LUA_PATH = [path.join(c.lua, '?.lua'), path.join(c.lua, '?', 'init.lua'), ';'].join(';');
    let child;
    try {
      child = this.spawn(c.exe, c.args, { cwd: c.cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (err) {
      return Promise.reject(err);
    }
    this.child = child;
    let settle;
    const ready = new Promise((resolve, reject) => { settle = { resolve, reject }; });
    ready.catch(() => {});
    this.ready = ready;
    const startTimer = setTimeout(() => {
      settle.reject(new Error('it did not start in time'));
      this._kill(child);
    }, this.settings.startTimeoutSeconds * 1000);

    const gone = (why) => {
      clearTimeout(startTimer);
      if (this.child !== child) return;
      this.child = null;
      this.ready = null;
      this.loaded = null;
      const err = new Error(`${why}${this.stderrTail ? `: ${this.stderrTail.trim().split('\n').slice(-2).join(' / ').slice(0, 300)}` : ''}`);
      err.engineDied = true;
      settle.reject(err);
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        clearTimeout(p.timer);
        p.reject(err);
      }
    };
    child.on('error', (err) => gone(`could not be run (${err.message})`));
    child.on('exit', (code, signal) => gone(`exited (${signal || code})`));
    if (child.stdin) child.stdin.on('error', () => {});
    if (child.stderr) {
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (d) => { this.stderrTail = (this.stderrTail + d).slice(-2000); });
    }
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      let msg;
      try { msg = JSON.parse(line); } catch (_) { return; }
      if (!msg || typeof msg !== 'object') return;
      if ('ready' in msg) {
        clearTimeout(startTimer);
        if (msg.ready) {
          this.log(`Path of Building engine started in ${Date.now() - started} ms (Path of Building ${msg.version || '?'}, tree ${msg.treeVersion || '?'}).`);
          settle.resolve(msg);
        } else {
          settle.reject(new Error(`Path of Building did not start: ${String(msg.error).slice(0, 300)}`));
          this._kill(child);
        }
        return;
      }
      const p = this.pending;
      if (!p || msg.id !== p.id) return;
      this.pending = null;
      clearTimeout(p.timer);
      if (msg.ok) p.resolve(msg);
      else p.reject(new Error(String(msg.error || 'it said no').slice(0, 300)));
    });
    return ready;
  }

  _call(cmd, args, timeoutMs) {
    return new Promise((resolve, reject) => {
      const child = this.child;
      if (!child) { const err = new Error('it is not running'); err.engineDied = true; reject(err); return; }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        if (this.pending && this.pending.id === id) this.pending = null;
        // What it is doing is unknown now: stop it, so the next question starts clean.
        this._kill(child);
        reject(new Error(`${cmd} took longer than ${Math.round(timeoutMs / 1000)} s`));
      }, timeoutMs);
      this.pending = { id, resolve, reject, timer };
      try {
        child.stdin.write(`${JSON.stringify({ id, cmd, ...args })}\n`);
      } catch (err) {
        this.pending = null;
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  _kill(child) {
    if (this.child === child) {
      this.child = null;
      this.ready = null;
      this.loaded = null;
    }
    try { child.kill(); } catch (_) { /* already gone */ }
  }

  _idleSoon() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.child && !this.pending) {
        this.log('Path of Building engine: nothing asked for a while, stopped (its memory is given back).');
        this.stop();
      }
    }, this.settings.idleStopSeconds * 1000);
    if (this.idleTimer.unref) this.idleTimer.unref();
  }

  /** Is the helper program up right now? */
  running() {
    return Boolean(this.child);
  }

  /** Stop the helper program now (idle, or Rook is closing). */
  stop() {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    const child = this.child;
    if (!child) return;
    this.child = null;
    this.ready = null;
    this.loaded = null;
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      clearTimeout(p.timer);
      p.reject(new Error('stopped'));
    }
    try { child.stdin.end(`${JSON.stringify({ cmd: 'quit' })}\n`); } catch (_) { /* gone */ }
    const hard = setTimeout(() => { try { child.kill(); } catch (_) { /* gone */ } }, 1500);
    if (hard.unref) hard.unref();
    child.once('exit', () => clearTimeout(hard));
  }
}

/**
 * After an item is copied: ask the calculator about it, if the session has something to ask, and hand the
 * answer back. An answer for an item no longer on show is dropped by the session. Never throws.
 * @returns {Promise<boolean>} whether a sentence was shown
 */
async function askAfterCopy({ session, engine, log = () => {} }) {
  try {
    const ask = session.engineRequest();
    if (!ask || !engine) return false;
    const stillWanted = () => {
      const now = session.engineRequest();
      return Boolean(now && now.copyId === ask.copyId && now.key === ask.key);
    };
    const started = Date.now();
    const result = await engine.verdict(ask, stillWanted);
    if (!result) return false;
    if (!result.usable) {
      log(`Path of Building engine: no “For your build” line (${result.why}).`);
      return false;
    }
    const shown = session.setEngineVerdict(ask.copyId, ask.key, result);
    log(`Path of Building engine: answered in ${Date.now() - started} ms for the ${ask.slot} slot; ${shown ? 'shown' : 'not shown (another item was copied, the build changed, or a number was not sound)'}.`);
    return shown;
  } catch (err) {
    log(`Path of Building engine: ${String((err && err.message) || err).slice(0, 300)}`);
    return false;
  }
}

/**
 * A build brought in as a code exists nowhere on disk, so its XML is kept in Rook's own data folder
 * (pob-build.xml) for the calculator to have it again after Rook is restarted. A followed build file is
 * simply read again, so nothing is kept for it. Never throws.
 */
function keepBuildXml({ session, file, state, log = () => {} }) {
  try {
    const held = session.buildSource && session.buildSource.kind === 'code' ? session.engineBuild() : null;
    const key = held ? held.key : null;
    if (state.key === key) return;
    state.key = key;
    if (held) fs.writeFileSync(file, held.xml, 'utf8');
    else if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch (err) {
    log(`pob-build.xml: ${err.message}`);
  }
}

/** At start-up: give the session back the XML of the build it still holds. */
function restoreBuildXml({ session, file, state, log = () => {} }) {
  try {
    if (!session.buildSource || session.buildSource.kind !== 'code' || !fs.existsSync(file)) return false;
    const ok = session.restoreEngineBuild(fs.readFileSync(file, 'utf8'));
    if (ok) state.key = session.engineBuild().key;
    return ok;
  } catch (err) {
    log(`pob-build.xml: ${err.message}`);
    return false;
  }
}

module.exports = { PobEngine, DEFAULTS, askAfterCopy, keepBuildXml, restoreBuildXml };
