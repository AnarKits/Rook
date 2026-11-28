'use strict';

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { decodeEntities } = require('../core/xml-lite');

/**
 * Finds the builds Path of Building has saved, and follows one of them.
 *
 * Path of Building (the PoE 2 version) saves each build as an XML file in
 *   Documents\Path of Building (PoE2)\Builds
 * unless the player chose another folder in its options, in which case the
 * choice is recorded in Settings.xml next to it. That file holds the same XML
 * as a build code, so following it means nothing has to be copied across by
 * hand: press Ctrl+S in Path of Building and Rook reads the build again.
 *
 * Reading only. Nothing here ever writes to Path of Building's files.
 */

const POB_FOLDER = 'Path of Building (PoE2)';
const MAX_FILES = 400;
const MAX_DEPTH = 4;
const MAX_BYTES = 16 * 1024 * 1024;

/**
 * Folders that may hold saved builds, likeliest first.
 * @param {string[]} documentsDirs the player's Documents folder(s)
 */
function candidateBuildDirs(documentsDirs) {
  const out = [];
  const add = (dir) => {
    if (dir && !out.includes(dir)) out.push(dir);
  };
  for (const docs of (documentsDirs || []).filter(Boolean)) {
    const user = path.join(docs, POB_FOLDER);
    try {
      const settings = fs.readFileSync(path.join(user, 'Settings.xml'), 'utf8');
      const m = settings.match(/<Misc\b[^>]*\bbuildPath="([^"]+)"/);
      if (m) add(path.normalize(decodeEntities(m[1])));
    } catch (_) {
      /* no settings file: the default folder is the one */
    }
    add(path.join(user, 'Builds'));
  }
  return out;
}

/**
 * Saved builds under a folder (and its sub-folders), most recently saved first.
 * @returns {Promise<Array<{path: string, name: string, folder: string, at: number}>>}
 */
async function listBuilds(dir) {
  const found = [];
  async function walk(folder, depth) {
    let entries;
    try {
      entries = await fs.promises.readdir(folder, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const entry of entries) {
      if (found.length >= MAX_FILES) return;
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH) await walk(full, depth + 1);
      } else if (entry.isFile() && /\.xml$/i.test(entry.name)) {
        try {
          const stat = await fs.promises.stat(full);
          found.push({
            path: full,
            name: entry.name.replace(/\.xml$/i, ''),
            folder: path.relative(dir, folder),
            at: stat.mtimeMs,
          });
        } catch (_) {
          /* gone between listing and looking: skip it */
        }
      }
    }
  }
  await walk(dir, 0);
  return found.sort((a, b) => b.at - a.at);
}

/** The text of a saved build. Throws an Error a person can read. */
async function readBuildFile(file) {
  let stat;
  try {
    stat = await fs.promises.stat(file);
  } catch (_) {
    throw new Error('That build file is not there any more. Was it renamed or moved in Path of Building?');
  }
  if (!stat.isFile()) throw new Error('That is a folder, not a saved build.');
  if (stat.size > MAX_BYTES) throw new Error('That file is too large to be a saved build.');
  return fs.promises.readFile(file, 'utf8');
}

const buildName = (file) => path.basename(String(file || '')).replace(/\.xml$/i, '');

/**
 * Notices when the followed build file is saved again.
 *
 * The file is checked on a timer rather than with file-system change events,
 * for the same reason as the game's log: Windows does not reliably report
 * changes to a file another program is writing.
 *
 * Events:
 *   'build'   (xml: string, info: { path, name })   the file was saved and reads as a whole build
 *   'problem' (message: string | null)              it cannot be read (null: readable again)
 */
class BuildWatcher extends EventEmitter {
  constructor(opts = {}) {
    super();
    this.intervalMs = opts.intervalMs || 2000;
    this.file = null;
    this.signature = null;
    this.timer = null;
    this.busy = false;
    this.problem = null;
  }

  static async _signature(file) {
    try {
      const stat = await fs.promises.stat(file);
      return `${stat.mtimeMs}:${stat.size}`;
    } catch (_) {
      return null;
    }
  }

  /**
   * Follow a file from now on. What it holds at this moment is taken as
   * already read (the caller has just imported it), unless `stale` is set.
   */
  async start(file, opts = {}) {
    this.stop();
    this.file = file || null;
    this.problem = null;
    if (!this.file) return;
    this.signature = opts.stale ? null : await BuildWatcher._signature(this.file);
    this.timer = setInterval(() => {
      this._poll().catch(() => {});
    }, this.intervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.file = null;
    this.signature = null;
  }

  _setProblem(message) {
    if (this.problem === message) return;
    this.problem = message;
    this.emit('problem', message);
  }

  async _poll() {
    if (!this.file || this.busy) return;
    this.busy = true;
    const file = this.file;
    try {
      const signature = await BuildWatcher._signature(file);
      if (file !== this.file) return;
      if (signature === null) {
        this._setProblem('The build file is not there any more. Rook keeps the build he last read.');
        this.signature = null;
        return;
      }
      if (signature === this.signature) return;
      let xml;
      try {
        xml = await readBuildFile(file);
      } catch (err) {
        this._setProblem(err.message);
        return;
      }
      // Path of Building writes the file in place. Caught half-written, it has
      // no closing tag yet: leave it and look again on the next round.
      if (!/<\/PathOfBuilding2?>\s*$/.test(xml)) return;
      this.signature = signature;
      this._setProblem(null);
      this.emit('build', xml, { path: file, name: buildName(file) });
    } finally {
      this.busy = false;
    }
  }
}

module.exports = { BuildWatcher, candidateBuildDirs, listBuilds, readBuildFile, buildName, POB_FOLDER };
