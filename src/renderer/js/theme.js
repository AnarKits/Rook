'use strict';

/**
 * The colour scheme, from one hue on the colour wheel.
 *
 * Rook's own dress is dark stone with bronze edges (hue 37). Picking another hue turns the stone's tint, the
 * edges, the marks and the links to that colour, and keeps what colour is used FOR: the ember button is still
 * the one to press next, and better and worse keep their own two colours (Settings has those apart).
 *
 * Each value below is the bronze dress's own colour with only its hue turned, so hue 37 gives back the look
 * Rook ships with, near enough. Plain arithmetic, no page needed: the tests run this file as it is.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.RookUI = root.RookUI || {}).theme = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const OWN_HUE = 37;

  /** h in degrees, s and l in percent: [r, g, b] in 0..255. */
  function rgb(h, s, l) {
    const sat = s / 100;
    const light = l / 100;
    const k = (n) => (n + h / 30) % 12;
    const a = sat * Math.min(light, 1 - light);
    const f = (n) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
  }

  const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  const turn = (hue) => ((Math.round(hue) % 360) + 360) % 360;

  /**
   * The custom properties for a hue. Null (Rook's own) gives none: the style sheet's own values stand.
   * @param {number|null} hue 0 to 359
   * @param {{contrast?: string}} [opts] 'high' brightens grey text and edges, as the style sheet does for Rook's own
   * @returns {Record<string, string>}
   */
  function vars(hue, opts) {
    if (!Number.isFinite(hue)) return {};
    const high = Boolean(opts && opts.contrast === 'high');
    const h = turn(hue);
    const ink = rgb(h, 9, 7);
    const edge = rgb(h, 45, 58);
    const gold = rgb(h, 60, 72);
    return {
      '--ink': hex(ink),
      '--ink-rgb': ink.join(', '),
      '--ink-raised': hex(rgb(h, 15, high ? 12 : 10)),
      '--ink-hover': hex(rgb(h, 19, 15)),
      '--well': hex(rgb(h, 10, 4)),
      '--edge-rgb': edge.join(', '),
      '--gold-rgb': gold.join(', '),
      '--line': high ? `rgba(${rgb(h, 50, 66).join(', ')}, 0.62)` : `rgba(${edge.join(', ')}, 0.3)`,
      '--line-strong': `rgba(${edge.join(', ')}, 0.55)`,
      '--bronze-edge': `rgba(${edge.join(', ')}, 0.5)`,
      '--teal': hex(rgb(h, 39, 53)),
      '--bone': hex(rgb(h, 44, 86)),
      '--lichen': hex(rgb(h, 20, high ? 80 : 63)),
      '--spine-a': hex(rgb(h, 48, 59)),
      '--spine-b': hex(rgb(turn(h - 27), 49, 29)),
      '--violet': hex(rgb(turn(h - 27), 48, 33)),
      '--scroll': hex(rgb(h, 27, 39)),
      '--mark': hex(rgb(h, 48, 59)),
      '--link': hex(rgb(h, 54, 70)),
      '--gold': hex(gold),
      '--head': hex(rgb(h, 19, 12)),
    };
  }

  /** Every property vars() can set, so a hue put back to Rook's own can clear them. */
  const NAMES = Object.keys(vars(0));

  /** The hue under a point on a wheel centred at (cx, cy): red at the top, turning clockwise. */
  function hueAt(x, y, cx, cy) {
    return turn((Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90);
  }

  return { OWN_HUE, rgb, hex, vars, NAMES, hueAt };
});
