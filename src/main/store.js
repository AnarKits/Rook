'use strict';

const fs = require('fs');
const path = require('path');

/**
 * A small JSON file on disk. Writes are batched (so a burst of changes is one
 * write) and atomic (written to a temporary file, then renamed), which means
 * a crash mid-save cannot leave a half-written file behind.
 */
class JsonStore {
  /**
   * @param {string} file full path of the JSON file
   * @param {{delayMs?: number, log?: (msg: string) => void}} [opts]
   */
  constructor(file, opts = {}) {
    this.file = file;
    this.delayMs = opts.delayMs === undefined ? 250 : opts.delayMs;
    this.log = opts.log || (() => {});
    this.pending = null;
    this.timer = null;
  }

  load() {
    let text;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') this.log(`Could not read ${this.file}: ${err.message}`);
      return {};
    }
    try {
      const data = JSON.parse(text);
      return data && typeof data === 'object' ? data : {};
    } catch (err) {
      // Keep the damaged file for inspection instead of silently overwriting it.
      const bad = `${this.file}.damaged`;
      try {
        fs.copyFileSync(this.file, bad);
      } catch (_) {
        /* nothing more we can do */
      }
      this.log(`${this.file} was not valid JSON; a copy was kept as ${bad}.`);
      return {};
    }
  }

  save(data) {
    this.pending = data;
    if (this.delayMs <= 0) {
      this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), this.delayMs);
      if (this.timer.unref) this.timer.unref(); // quitting flushes explicitly
    }
  }

  /** Write any pending change now. Call before the app quits. */
  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pending === null) return;
    const data = this.pending;
    this.pending = null;
    const tmp = `${this.file}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      this.log(`Could not save ${this.file}: ${err.message}`);
    }
  }
}

module.exports = { JsonStore };
