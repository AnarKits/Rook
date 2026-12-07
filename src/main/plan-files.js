'use strict';

const fs = require('fs');
const path = require('path');
const { MAX_TEXT } = require('../core/build-plan');

/**
 * Finds the build files of the game's own Build Planner, and reads one.
 *
 * Path of Exile 2 loads `*.build` files (JSON) from
 *   Documents\My Games\Path of Exile 2\BuildPlanner
 * (pathofexile.com/developer/docs/game#buildplanner). Guide sites and Path of Building put them there.
 *
 * Reading only, and only when asked: the folder is listed when the player opens the list, and a file is read
 * once when they choose it. Nothing here watches the folder, and nothing ever writes to it.
 */

const PLANNER_FOLDER = ['My Games', 'Path of Exile 2', 'BuildPlanner'];
const MAX_FILES = 200;
const MAX_DEPTH = 2;

/**
 * Folders that may be the Build Planner's, likeliest first.
 * @param {string[]} documentsDirs the player's Documents folder(s), as the system names them
 */
function plannerDirs(documentsDirs) {
  const out = [];
  for (const docs of (documentsDirs || []).filter(Boolean)) {
    const dir = path.join(docs, ...PLANNER_FOLDER);
    if (!out.includes(dir)) out.push(dir);
  }
  return out;
}

/**
 * Build files under a folder (and its sub-folders), most recently written first.
 * @returns {Promise<Array<{path: string, name: string, folder: string, at: number}>>}
 */
async function listPlans(dir) {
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
      } else if (entry.isFile() && /\.build$/i.test(entry.name)) {
        try {
          const stat = await fs.promises.stat(full);
          found.push({ path: full, name: planName(full), folder: path.relative(dir, folder), at: stat.mtimeMs });
        } catch (_) {
          /* gone between listing and looking: skip it */
        }
      }
    }
  }
  await walk(dir, 0);
  return found.sort((a, b) => b.at - a.at);
}

/** The text of a build file. Throws an Error a person can read. */
async function readPlanFile(file) {
  if (!/\.build$/i.test(String(file || ''))) throw new Error('That is not a build file from the game (its name ends in .build).');
  let stat;
  try {
    stat = await fs.promises.stat(file);
  } catch (_) {
    throw new Error('That build file is not there any more. Was it renamed or removed?');
  }
  if (!stat.isFile()) throw new Error('That is a folder, not a build file.');
  if (stat.size > MAX_TEXT) throw new Error('That file is too large to be a build file from the game.');
  return fs.promises.readFile(file, 'utf8');
}

const planName = (file) => path.basename(String(file || '')).replace(/\.build$/i, '');

module.exports = { plannerDirs, listPlans, readPlanFile, planName, PLANNER_FOLDER };
