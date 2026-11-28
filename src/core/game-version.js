'use strict';

/**
 * Releases of the game that leave every saved build out of date (data/game-version.json).
 *
 * A build file made before such a release describes a passive tree and skills that no longer
 * exist. Rook cannot repair it; he can only say so, and say it once the release has happened.
 */

const resetsOf = (data) => (data && typeof data === 'object' && Array.isArray(data.resets) ? data.resets : []);

/** Problems with data/game-version.json, in words; an empty list when it is sound. */
function validateGameVersion(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.resets)) return ['game-version.json needs a "resets" list.'];
  const problems = [];
  data.resets.forEach((reset, index) => {
    const n = index + 1;
    if (!reset || typeof reset !== 'object') {
      problems.push(`Reset ${n} must be an entry with a name and a time.`);
      return;
    }
    if (typeof reset.name !== 'string' || !reset.name.trim()) problems.push(`Reset ${n} needs a name.`);
    if (!Number.isFinite(Date.parse(reset.at))) problems.push(`Reset ${n} needs a time ("at") written like 2026-12-11T20:00:00Z.`);
  });
  return problems;
}

/**
 * The latest reset that happened between when something was saved and now, or null.
 * @param {object|null} data data/game-version.json
 * @param {number|null} savedAt when the build was saved or taken; unknown counts as before everything
 * @param {number} now
 */
function outdatedBy(data, savedAt, now) {
  const saved = Number.isFinite(savedAt) ? savedAt : 0;
  let found = null;
  for (const reset of resetsOf(data)) {
    if (!reset || typeof reset !== 'object' || typeof reset.name !== 'string') continue;
    const at = Date.parse(reset.at);
    if (!Number.isFinite(at) || !(saved < at && at <= now)) continue;
    if (!found || at > found.at) found = { name: reset.name, at, day: typeof reset.day === 'string' ? reset.day : null, why: typeof reset.why === 'string' ? reset.why : null };
  }
  return found;
}

/** "This build was saved before 1.0 (11 December 2026). ... Save it again ..." */
function outdatedText(reset, what, verb) {
  if (!reset) return null;
  const day = reset.day ? ` (${reset.day})` : '';
  const why = reset.why ? ` ${reset.why}` : '';
  return `This ${what} was ${verb} before ${reset.name}${day}.${why} Save it again from a Path of Building made for ${reset.name} and give it to Rook again.`;
}

module.exports = { outdatedBy, outdatedText, validateGameVersion };
