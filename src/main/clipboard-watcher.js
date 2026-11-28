'use strict';

const { EventEmitter } = require('events');
const { clipboardKind } = require('../core/clipboard-kind');

/**
 * Notices when the player copies an item in game, or a build in Path of
 * Building.
 *
 * Hovering an item and pressing Ctrl+C (or Ctrl+Alt+C) is a feature of the
 * game itself: it puts the item's text on the clipboard. Path of Building's
 * Copy button does the same with a build code. This class only looks at the
 * clipboard a few times a second and reports text that is one of those. It
 * never presses keys, and anything else on the clipboard is ignored and never
 * stored.
 *
 * Events:
 *   'item'  (text: string)   an item copied in game
 *   'build' (code: string)   a Path of Building code
 *   'link'  (url: string)    a link to a build on a sharing site, which is not the build itself
 *   'foreign' ()             an item copied from a game set to a language Rook cannot read
 *   'seen'  (kind, length)   every change, by kind and size only, for the log
 */
class ClipboardWatcher extends EventEmitter {
  /**
   * @param {{readText: () => string}} clipboard Electron's clipboard module
   * @param {{intervalMs?: number}} [opts]
   */
  constructor(clipboard, opts = {}) {
    super();
    this.clipboard = clipboard;
    this.intervalMs = opts.intervalMs || 250;
    this.last = null;
    this.timer = null;
  }

  /**
   * What the clipboard holds: text, or a promise of text. Older Electron hands
   * the text back at once; newer Electron hands back a promise. Both are read.
   */
  _read() {
    try {
      const value = this.clipboard.readText();
      if (value && typeof value.then === 'function') return value.then((t) => (typeof t === 'string' ? t : ''), () => '');
      return typeof value === 'string' ? value : '';
    } catch (_) {
      return '';
    }
  }

  start() {
    this.stop();
    // Whatever is already there is not news.
    const now = this._read();
    if (typeof now === 'string') this.last = now;
    else {
      this.waiting = true; // not known yet: nothing is reported until it is
      now.then((text) => {
        if (this.waiting) this.last = text;
        this.waiting = false;
      });
    }
    this.timer = setInterval(() => {
      try {
        const done = this.check();
        if (done && typeof done.then === 'function') done.catch((err) => this.emit('problem', err));
      } catch (err) {
        this.emit('problem', err); // one bad read must not stop the watching
      }
    }, this.intervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Forget what was last seen, so the next copy counts as new even if it is the same text. */
  forget() {
    this.last = '';
    this.waiting = false;
  }

  /** Text Rook has just put on the clipboard himself is not news either. */
  ignore(text) {
    this.last = String(text || '');
    this.waiting = false;
  }

  /**
   * Look now. With force, report the current text even if it has not changed.
   * @returns {boolean|Promise<boolean>} whether something was reported (a promise where the clipboard answers with one)
   */
  check(force = false) {
    const value = this._read();
    if (typeof value === 'string') return this._take(value, force);
    if (this.reading && !force) return false; // the last look has not come back yet
    this.reading = true;
    return value.then((text) => {
      this.reading = false;
      return this._take(text, force);
    });
  }

  _take(text, force) {
    if (this.waiting && !force) return false;
    this.waiting = false;
    if (!force && text === this.last) return false;
    this.last = text;
    const kind = clipboardKind(text);
    this.emit('seen', kind, text.length);
    if (kind === 'item') this.emit('item', text);
    else if (kind === 'item-foreign') this.emit('foreign');
    else if (kind === 'build-code') this.emit('build', text);
    else if (kind === 'build-link') this.emit('link', text.trim());
    else return false;
    return true;
  }
}

module.exports = { ClipboardWatcher };
