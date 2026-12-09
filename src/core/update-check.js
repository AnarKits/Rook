'use strict';

/**
 * Is there a newer Rook, and where is its setup file?
 *
 * Rook's releases are published on his GitHub page (github.com/AnarKits/Rook, Releases). GitHub's answer to
 * "what is the latest release" is read here: plain arithmetic on what came back, no network, so the tests run
 * this file as it is. Nothing from the answer is trusted further than it has to be: a setup file is only ever
 * taken from Rook's own releases, by its exact name.
 */

const REPO = 'AnarKits/Rook';
const LATEST_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;

/** "0.41.0" or "v0.41.0" as three numbers; null for anything else (an experiment's "0.40.0-pob.7" is not a release). */
function parse(version) {
  const m = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(String(version || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Whether version a is newer than version b. Unreadable versions are never newer. */
function newer(a, b) {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** A download address is only accepted from Rook's own releases, for the file named. */
function ownAsset(url, name) {
  // GitHub treats the folder's name the same in either case (AnarKits/Rook, AnarKits/rook), so Rook does too.
  return typeof url === 'string' && url.toLowerCase().startsWith(`https://github.com/${REPO}/releases/download/`.toLowerCase()) && url.endsWith(`/${name}`);
}

/** The first lines of a release's notes, as plain text short enough to show in the window. */
function notesOf(body) {
  const lines = String(body || '').replace(/\r/g, '').split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/\*\*/g, '').replace(/`/g, '').replace(/^\s*[-*]\s+/, '').trim())
    .filter(Boolean);
  return lines.slice(0, 6).map((l) => (l.length > 160 ? `${l.slice(0, 157).trimEnd()}…` : l));
}

/**
 * Read GitHub's "latest release" answer.
 * @param {object} release the parsed answer
 * @param {string} current the version running
 * @returns {null | {version: string, notes: string[], page: string, setup: null | {name: string, url: string, size: number, sumUrl: string|null}}}
 *   null when there is nothing newer (or the answer makes no sense); setup is null when the release has no setup file
 */
function readRelease(release, current) {
  if (!release || typeof release !== 'object' || release.draft || release.prerelease) return null;
  const v = parse(release.tag_name);
  if (!v || !newer(release.tag_name, current)) return null;
  const version = v.join('.');
  const name = `Rook-Setup-${version}.exe`;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const file = assets.find((a) => a && a.name === name && ownAsset(a.browser_download_url, name));
  const sum = assets.find((a) => a && a.name === `${name}.sha256` && ownAsset(a.browser_download_url, `${name}.sha256`));
  return {
    version,
    notes: notesOf(release.body),
    page: RELEASES_PAGE,
    setup: file && Number.isFinite(file.size) && file.size > 1e6 && file.size < 6e8
      ? { name, url: file.browser_download_url, size: file.size, sumUrl: sum ? sum.browser_download_url : null }
      : null,
  };
}

/** The checksum out of a ".sha256" file ("<64 hex>  name" or the hex alone). */
function readSum(text) {
  const m = /^([0-9a-f]{64})\b/i.exec(String(text || '').trim());
  return m ? m[1].toLowerCase() : null;
}

module.exports = { REPO, LATEST_URL, RELEASES_PAGE, parse, newer, readRelease, readSum, notesOf };
