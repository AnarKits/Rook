'use strict';

/**
 * The Gear checker's slimmer first view in Simple (one thing at a time): which slot is open, what the one
 * "More" link says, and which button is the gold one.
 *
 * Plain code with no page in it, so it is tested with the rest (test/gear-slim.test.js).
 */
(function (root, factory) {
  const made = factory();
  if (typeof module === 'object' && module.exports) module.exports = made;
  if (root && root.RookUI) root.RookUI.gearSlim = made;
})(typeof window !== 'undefined' ? window : null, function () {
  /**
   * The slot whose section is open. In Simple none is until one is opened (a tile, Rook's Next button, a link
   * from another window): `l.slot` is only ever set by those. Otherwise the first slot with something worn,
   * without writing it down, so that looking is not choosing.
   * @returns {string|null}
   */
  function openSlot(l, slots, simple) {
    if (l && slots.some((s) => s.key === l.slot)) return l.slot;
    if (simple || !slots.length) return null;
    return (slots.find((s) => s.item) || slots[0]).key;
  }

  /**
   * The words on the one fold under the Next box, naming only what is behind it for this character.
   * @param {{goals: number, checkup: boolean, vendor: boolean, killer?: boolean}} has
   * @returns {string|null} null when there is nothing to fold
   */
  function moreLabel(has) {
    const parts = [];
    if (has.goals > 0) parts.push(`${has.goals} other ${has.goals === 1 ? 'goal' : 'goals'}`);
    if (has.checkup) parts.push('the full check-up');
    if (has.vendor) parts.push('vendor search');
    if (!parts.length && has.killer) parts.push('what kills you');
    return parts.length ? `More: ${parts.join(', ')}` : null;
  }

  /** Whether the Next box's button is the gold one. In Simple only while nothing further down the page is. */
  function nextIsMain(at) {
    if (!at.simple) return true;
    return !at.open && !at.pending;
  }

  return { openSlot, moreLabel, nextIsMain };
});
