'use strict';

/**
 * A newer Rook: look once, offer it, and install it if the player says yes.
 *
 * (Ryan, 9 Dec 2026: Rook should "automatically check for updates and offer to install those".)
 *   - He looks once when he starts, and again only when "Check now" is pressed. Never on a repeating timer.
 *   - The look is one request to GitHub for Rook's latest release. It sends Rook's version and nothing about
 *     the player or the game. It can be switched off (Settings, Advanced, About).
 *   - Nothing is downloaded or installed until the player presses the button. The setup file comes only from
 *     Rook's own releases, is checked against the checksum published beside it, and is then run: it closes
 *     nothing by itself, so Rook quits first and the setup file starts him again.
 *   - A copy run from the source folder (start.bat) cannot install a setup file over itself: it is told to
 *     use update.bat instead.
 */

const crypto = require('node:crypto');
const check = require('../core/update-check');

class Updater {
  /**
   * @param {object} deps
   * @param {string} deps.version the version running
   * @param {boolean} deps.packaged whether this is the installed app (not the source folder)
   * @param {string} deps.platform process.platform
   * @param {(url: string, init?: object) => Promise<Response>} deps.fetch
   * @param {object} deps.fs node:fs (promises used: writeFile, rm, mkdir)
   * @param {object} deps.path node:path
   * @param {string} deps.tempDir where the setup file is kept while it is checked
   * @param {Function} deps.spawn child_process.spawn
   * @param {() => void} deps.quit
   * @param {(state: object) => void} deps.onChange told whenever what the page should show changes
   * @param {(line: string) => void} [deps.log]
   */
  constructor(deps) {
    this.deps = deps;
    this.state = { status: 'idle', canInstall: Boolean(deps.packaged) && deps.platform === 'win32' };
    this.busy = false;
  }

  _log(line) { if (this.deps.log) this.deps.log(line); }

  _set(patch) {
    this.state = { ...this.state, ...patch };
    this.deps.onChange(this.view());
  }

  /** What the page is shown. */
  view() {
    const s = this.state;
    return { status: s.status, installed: s.canInstall, version: s.version || null, notes: s.notes || [], page: s.page || check.RELEASES_PAGE, canInstall: s.canInstall && Boolean(s.setup), problem: s.problem || null, checkedAt: s.checkedAt || null, progress: s.progress || null };
  }

  /** One look at Rook's latest release. `asked` is true when the player pressed "Check now". */
  async check(asked) {
    if (this.busy) return this.view();
    this.busy = true;
    if (asked) this._set({ status: 'checking', problem: null });
    try {
      const response = await this.deps.fetch(check.LATEST_URL, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': `rook-overlay/${this.deps.version}` }, credentials: 'omit', signal: AbortSignal.timeout(15000) });
      // 404: no release has been published yet, which is an answer (nothing newer), not a failure.
      if (!response.ok && response.status !== 404) throw new Error(`GitHub answered ${response.status}`);
      const found = response.ok ? check.readRelease(await response.json(), this.deps.version) : null;
      if (found) {
        this._log(`Update check: ${found.version} is out (running ${this.deps.version}).`);
        this._set({ status: 'available', version: found.version, notes: found.notes, page: found.page, setup: found.setup, problem: null, checkedAt: Date.now() });
      } else {
        this._log(`Update check: ${this.deps.version} is the newest.`);
        this._set({ status: 'current', version: null, setup: null, problem: null, checkedAt: Date.now() });
      }
    } catch (err) {
      this._log(`Update check failed: ${err && err.message}`);
      // A look nobody asked for fails quietly: no network is not the player's problem to hear about.
      // An offer already on show stays: a look that failed does not take it away.
      if (this.state.status === 'available' || (this.state.status === 'checking' && this.state.setup)) this._set({ status: 'available' });
      else this._set(asked ? { status: 'failed', problem: 'Rook could not reach GitHub to look. Try again later.' } : { status: 'idle' });
    }
    this.busy = false;
    return this.view();
  }

  /** A setup file left from the last update is removed (it is some ninety megabytes). Called once at start. */
  async tidy() {
    try { await this.deps.fs.promises.rm(this.deps.tempDir, { recursive: true, force: true }); } catch (_) { /* still in use, or never there */ }
  }

  /** The player pressed "Install it": fetch the setup file, check it, run it, and quit so it can do its work. */
  async install() {
    const s = this.state;
    if (this.busy || s.status !== 'available' || !s.setup || !s.canInstall) return this.view();
    this.busy = true;
    const { fs, path } = this.deps;
    const file = path.join(this.deps.tempDir, s.setup.name);
    try {
      this._set({ status: 'downloading', progress: 0, problem: null });
      if (!s.setup.sumUrl) throw new Error('the release has no checksum to check the file against');
      const sumResponse = await this.deps.fetch(s.setup.sumUrl, { credentials: 'omit', signal: AbortSignal.timeout(20000) });
      if (!sumResponse.ok) throw new Error(`the checksum could not be fetched (${sumResponse.status})`);
      const wanted = check.readSum(await sumResponse.text());
      if (!wanted) throw new Error('the checksum file could not be read');
      const response = await this.deps.fetch(s.setup.url, { credentials: 'omit', signal: AbortSignal.timeout(30 * 60 * 1000) });
      if (!response.ok) throw new Error(`the setup file could not be fetched (${response.status})`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length !== s.setup.size) throw new Error('the setup file came back the wrong size');
      const got = crypto.createHash('sha256').update(bytes).digest('hex');
      if (got !== wanted) throw new Error('the setup file does not match its checksum');
      await fs.promises.mkdir(this.deps.tempDir, { recursive: true });
      await fs.promises.writeFile(file, bytes);
      this._log(`Update: ${s.setup.name} fetched and checked (${bytes.length} bytes). Starting it and quitting.`);
      this._set({ status: 'installing', progress: null });
      // /S: no questions (the player already said yes here). The setup file waits for Rook to close, replaces
      // the program, and starts the new Rook. Settings in %APPDATA%\Rook are not touched.
      const child = this.deps.spawn(file, ['/S'], { detached: true, stdio: 'ignore', windowsHide: false });
      // Windows says whether the setup file started only afterwards (an 'error' event, not a throw): Rook
      // closes only once it has, so a file that would not run leaves him open with the reason shown.
      if (child && typeof child.once === 'function') {
        await new Promise((resolve, reject) => {
          child.once('spawn', resolve);
          child.once('error', (err) => reject(new Error(`Windows would not run the setup file (${err && (err.code || err.message)})`)));
        });
      }
      if (child && typeof child.unref === 'function') child.unref();
      this.busy = false;
      this.deps.quit();
    } catch (err) {
      this._log(`Update failed: ${err && err.message}`);
      try { await fs.promises.rm(file, { force: true }); } catch (_) { /* nothing to remove */ }
      this.busy = false;
      this._set({ status: 'available', progress: null, problem: `That did not work: ${err && err.message}. Nothing was changed. You can fetch the setup file yourself from Rook’s page.` });
    }
    return this.view();
  }
}

module.exports = { Updater };
