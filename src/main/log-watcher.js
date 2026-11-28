'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

/**
 * Follows the game's Client.txt, the way `tail -f` would.
 *
 * The file is checked on a timer rather than with file-system change events,
 * because Windows does not reliably report changes to a file another program
 * is still writing.
 *
 * Events:
 *   'lines'  (lines: string[], info: { silent: boolean })
 *   'status' ({ path: string, found: boolean })
 */
class LogWatcher extends EventEmitter {
  /**
   * @param {{intervalMs?: number, tailBytes?: number, maxChunk?: number}} [opts]
   */
  constructor(opts = {}) {
    super();
    this.intervalMs = opts.intervalMs || 500;
    this.tailBytes = opts.tailBytes || 256 * 1024;
    this.maxChunk = opts.maxChunk || 4 * 1024 * 1024;
    this.file = null;
    this.offset = 0;
    this.partial = '';
    this.timer = null;
    this.reading = false;
    this.found = false;
  }

  /** Start following a file. Old lines near the end are replayed silently to learn where the character is. */
  async start(file) {
    this.stop();
    this.file = file || null;
    if (!this.file) {
      this._status(false);
      return;
    }
    try {
      const stat = await fs.promises.stat(this.file);
      const from = Math.max(0, stat.size - this.tailBytes);
      const text = await this._read(from, stat.size);
      const lines = text.split(/\r?\n/);
      if (from > 0) lines.shift(); // the first line is probably cut in half
      this.partial = lines.pop() || '';
      this.offset = stat.size;
      this._status(true);
      if (lines.length) this.emit('lines', lines, { silent: true });
    } catch (_) {
      this.offset = 0;
      this._status(false);
    }
    this.timer = setInterval(() => {
      this._poll().catch(() => {});
    }, this.intervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.partial = '';
    this.reading = false;
  }

  _status(found) {
    this.found = found;
    this.emit('status', { path: this.file || '', found });
  }

  async _read(from, to) {
    const handle = await fs.promises.open(this.file, 'r');
    try {
      const length = to - from;
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, from);
      return buffer.toString('utf8', 0, bytesRead);
    } finally {
      await handle.close();
    }
  }

  async _poll() {
    if (this.reading || !this.file) return;
    this.reading = true;
    try {
      let stat;
      try {
        stat = await fs.promises.stat(this.file);
      } catch (_) {
        if (this.found) this._status(false);
        return;
      }
      if (!this.found) {
        // The file has appeared (game installed or started later): begin at its end.
        this.offset = stat.size;
        this.partial = '';
        this._status(true);
        return;
      }
      if (stat.size < this.offset) {
        // The game starts a new log when the old one gets large.
        this.offset = 0;
        this.partial = '';
      }
      if (stat.size === this.offset) return;
      const to = Math.min(stat.size, this.offset + this.maxChunk);
      const text = this.partial + (await this._read(this.offset, to));
      this.offset = to;
      const lines = text.split(/\r?\n/);
      this.partial = lines.pop() || '';
      if (lines.length) this.emit('lines', lines, { silent: false });
    } finally {
      this.reading = false;
    }
  }
}

/** Places Client.txt usually lives. */
function candidateLogPaths() {
  const tail = ['Path of Exile 2', 'logs', 'Client.txt'];
  const out = [];
  if (process.platform === 'win32') {
    out.push(path.win32.join('C:\\Program Files (x86)\\Grinding Gear Games', ...tail));
    out.push(path.win32.join('C:\\Program Files (x86)\\Steam\\steamapps\\common', ...tail));
    out.push(path.win32.join('C:\\Program Files\\Steam\\steamapps\\common', ...tail));
    out.push(path.win32.join('C:\\Program Files\\Epic Games\\PathOfExile2', 'logs', 'Client.txt'));
    for (const drive of ['C', 'D', 'E', 'F', 'G', 'H']) {
      out.push(path.win32.join(`${drive}:\\SteamLibrary\\steamapps\\common`, ...tail));
      out.push(path.win32.join(`${drive}:\\Steam\\steamapps\\common`, ...tail));
      out.push(path.win32.join(`${drive}:\\Games`, ...tail));
      out.push(path.win32.join(`${drive}:\\Grinding Gear Games`, ...tail));
    }
  } else {
    const home = os.homedir();
    out.push(path.join(home, '.local/share/Steam/steamapps/common', ...tail));
    out.push(path.join(home, '.steam/steam/steamapps/common', ...tail));
    out.push(path.join(home, 'Library/Caches/com.GGG.PathOfExile/Logs/Client.txt'));
  }
  return out;
}

/** The most recently written Client.txt among the usual places, or null. */
function findLog() {
  let best = null;
  for (const candidate of candidateLogPaths()) {
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile() && (!best || stat.mtimeMs > best.mtimeMs)) best = { file: candidate, mtimeMs: stat.mtimeMs };
    } catch (_) {
      /* not there */
    }
  }
  return best ? best.file : null;
}

module.exports = { LogWatcher, candidateLogPaths, findLog };
