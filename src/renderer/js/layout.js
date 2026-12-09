'use strict';

/**
 * Where Rook may draw.
 *
 * The middle of the screen belongs to the game: the character stands there
 * and nearly every click lands there. Rook keeps to a strip down the left
 * edge and a strip down the right edge. His window docks in one strip, he
 * perches in either, and the things he shows beside himself stay inside the
 * strip he is in.
 *
 * On a screen too narrow to have strips (the preview on a phone) there is no
 * middle to protect, and his window takes the width it needs.
 *
 * Plain arithmetic, no page needed: the tests run this file as it is.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.RookUI = root.RookUI || {}).layout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // How much of the screen's width each edge strip takes.
  const ROOM = { slim: 0.2, regular: 0.26, roomy: 0.32 };
  const NARROW = 900; // below this width there are no strips
  const MARGIN = 8;
  const MIN_WINDOW = 300;

  // On a wide screen Rook can keep to an area of this shape in the middle, instead of the far edges.
  const FRAME = { '16:9': 16 / 9, '21:9': 21 / 9 };

  // The game opens its Inventory down the right edge and its stash down the left, each this share of the
  // screen's HEIGHT wide (663 px of 1080, measured on screenshots of the game; its windows scale with height).
  const INVENTORY = 663 / 1080;

  const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), Math.max(lo, hi));

  /** "regular", or { room: 'regular', frame: '16:9' }: both are accepted wherever a room is asked for. */
  const optsOf = (room) => (room && typeof room === 'object' ? room : { room });

  /** The part of the screen Rook uses: all of it, or a 16:9 or 21:9 area in the middle of a wider one. */
  function frameOf(screen, frame) {
    const ratio = FRAME[frame];
    if (!ratio || screen.w <= screen.h * ratio) return { x0: 0, w: screen.w };
    const w = Math.round(screen.h * ratio);
    return { x0: Math.round((screen.w - w) / 2), w };
  }

  /**
   * The two edge strips and the play area between them.
   * @param {{w: number, h: number}} screen
   * @param {string|{room?: string, frame?: string}} [room] slim | regular | roomy, and the area kept to (full | 21:9 | 16:9)
   */
  function strips(screen, room) {
    const o = optsOf(room);
    const narrow = screen.w < NARROW;
    const f = narrow ? { x0: 0, w: screen.w } : frameOf(screen, o.frame);
    // The page is drawn larger at a larger "Size on screen", so the same share of the screen holds less:
    // the strip takes a larger share to match, up to nearly half.
    const scale = Number.isFinite(o.scale) && o.scale > 1 ? o.scale : 1;
    const width = narrow ? screen.w : Math.round(f.w * Math.min(0.46, (ROOM[o.room] || ROOM.regular) * scale));
    return {
      narrow,
      width,
      frame: f,
      left: { x0: f.x0, x1: f.x0 + width },
      right: { x0: f.x0 + f.w - width, x1: f.x0 + f.w },
      // On a narrow screen nothing is reserved.
      play: narrow ? null : { x0: f.x0 + width, x1: f.x0 + f.w - width },
    };
  }

  /** Whether a point across the screen is in the part kept for the game. */
  function inPlay(x, screen, room) {
    const s = strips(screen, room);
    return Boolean(s.play) && x > s.play.x0 && x < s.play.x1;
  }

  /**
   * Which edge the window opens on: the one chosen, or else the edge away
   * from Rook, so he and his window never share a strip.
   * @param {string} setting auto | left | right | inventory (beside the game's Inventory: see dockRect)
   * @param {{x: number}} perch where Rook sits, as a fraction of the screen
   */
  function dockSide(setting, perch) {
    if (setting === 'left' || setting === 'right' || setting === 'inventory') return setting;
    return perch && perch.x < 0.5 ? 'right' : 'left';
  }

  /**
   * Where the window goes and how tall it may grow. It stops short of the
   * bottom of the screen, where the game keeps its globes, flasks and skills.
   * @param {{w: number, h: number}} screen
   * @param {{side: string, room?: string, wanted: number}} opts wanted: the window's own preferred width
   * @returns {{x: number, y: number, w: number, maxH: number, side: string}}
   */
  function dockRect(screen, opts) {
    const s = strips(screen, opts.room);
    const f = s.frame;
    // Beside the Inventory: in the room between the game's stash (left) and Inventory (right), against the
    // Inventory's edge, so that both stay in view while items are hovered and copied. Where a screen has no
    // such room (4:3, or a narrow preview) the window goes to the left edge as usual.
    const inv = Math.round(screen.h * INVENTORY);
    const between = screen.w - inv * 2 - MARGIN * 2;
    const scaled = Number.isFinite(optsOf(opts.room).scale) && optsOf(opts.room).scale > 1;
    if (opts.side === 'inventory' && !s.narrow) {
      // At the ordinary size the window fits between the two. Drawn larger it keeps its edge against the
      // Inventory (where items are hovered) and runs over the stash's side instead of shrinking to nothing.
      const w = Math.round(Math.max(MIN_WINDOW, Math.min(opts.wanted, scaled ? Infinity : between, s.width - MARGIN)));
      const x = screen.w - inv - w - MARGIN;
      if (x >= MARGIN && (between >= MIN_WINDOW || scaled)) {
        const y = Math.max(44, Math.round(screen.h * 0.06));
        return { x, y, w, maxH: Math.max(220, screen.h - y - Math.max(150, Math.round(screen.h * 0.21))), side: 'left', beside: true };
      }
    }
    // No such room: an edge, and the one away from Rook when the caller says which that is.
    const side = (opts.side === 'inventory' ? opts.away : opts.side) === 'right' ? 'right' : 'left';
    const widest = s.narrow ? screen.w - MARGIN * 2 : s.width - MARGIN;
    const w = Math.round(Math.max(Math.min(MIN_WINDOW, screen.w - MARGIN * 2), Math.min(opts.wanted, widest)));
    const y = s.narrow ? clamp(Math.round(screen.h * 0.06), 44, 72) : Math.max(44, Math.round(screen.h * 0.06));
    const foot = s.narrow ? 64 : Math.max(150, Math.round(screen.h * 0.21));
    return {
      x: side === 'right' ? f.x0 + f.w - w - MARGIN : f.x0 + MARGIN,
      y,
      w,
      maxH: Math.max(220, screen.h - y - foot),
      side,
    };
  }

  /**
   * The nearest place Rook may stand to where he was put: inside a strip, on
   * the side of the screen he was dropped on.
   * @param {{x: number, y: number}} point top-left corner of his drawing, in pixels
   * @param {{w: number, h: number}} size of his drawing
   */
  function snapPerch(point, size, screen, room) {
    const s = strips(screen, room);
    const f = s.frame;
    const y = clamp(point.y, MARGIN, screen.h - size.h - MARGIN);
    if (s.narrow) return { x: clamp(point.x, MARGIN, screen.w - size.w - MARGIN), y };
    const onLeft = point.x + size.w / 2 < screen.w / 2;
    const x = onLeft ? clamp(point.x, f.x0 + MARGIN, s.left.x1 - size.w) : clamp(point.x, s.right.x0, f.x0 + f.w - size.w - MARGIN);
    return { x, y };
  }

  /**
   * Where something Rook shows beside himself (his line of text, his card)
   * goes: above him, or below when there is no room above, and inside the
   * strip he stands in. Away from his perch (flying to an item) it just stays
   * on screen.
   * @param {{x: number, y: number, w: number, h: number}} crow his drawing
   * @param {{w: number, h: number}} box the thing to place
   * @returns {{x: number, y: number, below: boolean}}
   */
  function beside(crow, box, screen, room) {
    const s = strips(screen, room);
    const centre = crow.x + crow.w / 2;
    // Perched low at an edge (above the game's globes), a short thing he says goes beside him, towards the
    // middle, level with him: above him there is the game's stash or Inventory, and a line of text over its
    // bottom rows hides what is being picked up. A tall thing (his card) has no such room and opens upward.
    if (!s.narrow && crow.y > screen.h * 0.6 && box.h <= crow.h + 28) {
      const left = centre <= s.left.x1;
      const right = centre >= s.right.x0;
      const x = left ? crow.x + crow.w + 8 : right ? crow.x - box.w - 8 : null;
      if (x !== null && (left ? x + box.w <= s.left.x1 : x >= s.right.x0)) {
        return { x: Math.round(x), y: Math.round(clamp(crow.y + crow.h / 2 - box.h / 2, MARGIN, screen.h - box.h - MARGIN)), below: false, beside: true };
      }
    }
    let lo = s.frame.x0 + MARGIN;
    let hi = s.frame.x0 + s.frame.w - box.w - MARGIN;
    if (!s.narrow && centre <= s.left.x1) hi = Math.min(hi, s.left.x1 - box.w);
    else if (!s.narrow && centre >= s.right.x0) lo = Math.max(lo, s.right.x0);
    // A box wider than the strip hugs the screen edge on Rook's side.
    let x;
    if (hi < lo) x = centre < screen.w / 2 ? s.frame.x0 + MARGIN : s.frame.x0 + s.frame.w - box.w - MARGIN;
    else x = clamp(Math.round(centre - box.w / 2), lo, hi);
    let y = crow.y - box.h - 6;
    let below = false;
    if (y < MARGIN) {
      const under = crow.y + crow.h + 6;
      if (under + box.h <= screen.h - MARGIN) {
        y = under;
        below = true;
      } else {
        y = MARGIN; // too tall for either: start at the top of the screen
      }
    }
    return { x: Math.round(x), y: Math.round(y), below };
  }

  // ---- A window the player dragged or resized (0.39.0): kept as fractions of the screen, so it survives a
  // change of size on screen or of monitor. Anywhere on the screen is allowed: the player put it there.
  const MIN_BOX = { w: 300, h: 220 };

  /** Pixels for a kept box, held on the screen and no smaller than can be used. */
  function boxRect(screen, box) {
    const w = Math.round(clamp(box.w * screen.w, Math.min(MIN_BOX.w, screen.w - MARGIN * 2), screen.w - MARGIN * 2));
    const h = Math.round(clamp(box.h * screen.h, Math.min(MIN_BOX.h, screen.h - MARGIN * 2), screen.h - MARGIN * 2));
    return { x: Math.round(clamp(box.x * screen.w, MARGIN, screen.w - w - MARGIN)), y: Math.round(clamp(box.y * screen.h, MARGIN, screen.h - h - MARGIN)), w, h };
  }

  /** The box to keep for a window drawn at these pixels. */
  function boxOf(screen, rect) {
    const r = boxRect(screen, { x: rect.x / screen.w, y: rect.y / screen.h, w: rect.w / screen.w, h: rect.h / screen.h });
    const round = (n) => Math.round(n * 10000) / 10000;
    return { x: round(r.x / screen.w), y: round(r.y / screen.h), w: round(r.w / screen.w), h: round(r.h / screen.h) };
  }

  /**
   * A window's new place while a corner is dragged: that corner follows the pointer and the opposite one stays.
   * @param {{x: number, y: number, w: number, h: number}} start where the window was when the drag began
   * @param {string} corner nw | ne | sw | se
   * @param {{dx: number, dy: number}} by how far the pointer has moved
   */
  function resizeRect(start, corner, by, screen) {
    const minW = Math.min(MIN_BOX.w, screen.w - MARGIN * 2);
    const minH = Math.min(MIN_BOX.h, screen.h - MARGIN * 2);
    let x0 = start.x;
    let y0 = start.y;
    let x1 = start.x + start.w;
    let y1 = start.y + start.h;
    if (corner.includes('w')) x0 = clamp(x0 + by.dx, MARGIN, x1 - minW);
    else x1 = clamp(x1 + by.dx, x0 + minW, screen.w - MARGIN);
    if (corner.includes('n')) y0 = clamp(y0 + by.dy, MARGIN, y1 - minH);
    else y1 = clamp(y1 + by.dy, y0 + minH, screen.h - MARGIN);
    return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
  }

  return { ROOM, FRAME, NARROW, MARGIN, INVENTORY, MIN_BOX, strips, frameOf, inPlay, dockSide, dockRect, snapPerch, beside, boxRect, boxOf, resizeRect };
});
