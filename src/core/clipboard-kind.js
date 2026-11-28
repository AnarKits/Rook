'use strict';

/**
 * Says what kind of thing is on the clipboard, so Rook can answer sensibly
 * whatever was copied: an item from the game, a Path of Building code, a link
 * to a build, or something that is none of his business.
 */

const { looksLikeItem } = require('./item-parser');

// A build code is compressed data in base64. Compressed data always starts
// with the same byte, which makes every code begin "eA", "eF", "eJ" or "eN".
const CODE_START = /^e[AFJN]/;
const CODE_BODY = /^[A-Za-z0-9+/_-]+=*$/;
const BUILD_LINK = /^https?:\/\/(?:www\.)?(?:pobb\.in|poe\.ninja\/(?:poe2\/)?pob|pastebin\.com|rentry\.co|maxroll\.gg\/poe2\/pob|poe2db\.tw\/pob)\b/i;

/**
 * Text laid out the way the game lays out a copied item (a labelled first
 * line, blocks parted by rows of dashes) but without the English labels: an
 * item copied from a game client set to another language.
 */
function looksLikeForeignItem(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4 || lines.length > 120) return false;
  const rules = lines.filter((l) => /^-{8,}$/.test(l)).length;
  return rules >= 2 && /^[^:]{2,40}: \S/.test(lines[0]) && /^[^:]{2,40}: \S/.test(lines[1]);
}

/** A build code with any line breaks or spaces a chat program or web page added taken out. */
function tidyCode(text) {
  return String(text || '').replace(/\s+/g, '').replace(/^["'`]+|["'`]+$/g, '');
}

/**
 * @param {string} text
 * @returns {'empty'|'item'|'item-foreign'|'build-code'|'build-link'|'other'}
 */
function clipboardKind(text) {
  const raw = String(text || '');
  if (!raw.trim()) return 'empty';
  if (looksLikeItem(raw)) return 'item';
  if (looksLikeForeignItem(raw)) return 'item-foreign';
  const trimmed = raw.trim();
  if (trimmed.length < 300 && BUILD_LINK.test(trimmed)) return 'build-link';
  const code = tidyCode(raw);
  if (code.length >= 120 && CODE_START.test(code) && CODE_BODY.test(code)) return 'build-code';
  return 'other';
}

module.exports = { clipboardKind, tidyCode, looksLikeForeignItem, BUILD_LINK };
