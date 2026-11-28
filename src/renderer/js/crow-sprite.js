'use strict';

/**
 * Rook's pixel art.
 *
 * He is an original character, drawn here one pixel per letter and painted
 * onto small canvases at start-up. Every frame gets a one-pixel white outline
 * worked out from its own shape, so he stays readable over bright snow, dark
 * caves and everything between. He faces left; the page mirrors him to face
 * right.
 *
 *   .  nothing          K  feathers (near black)   B  wing, lighter
 *   H  sheen on wing    O  eye (ember)             P  pupil
 *   Y  beak             y  beak, underside         F  feet
 *   Z  a sleepy "z"     R  heart
 *
 * His plumage can change (he grows into new looks as he comes to trust the
 * player): a look is the same drawings painted from another palette.
 */
(function () {
  const UI = (window.RookUI = window.RookUI || {});

  const ART_W = 28;
  const ART_H = 24;
  const PAD = 1; // room for the outline
  const W = ART_W + PAD * 2;
  const H = ART_H + PAD * 2;

  const COLOURS = {
    K: '#14171f',
    B: '#323c5a',
    H: '#6676b0',
    O: '#f2b24c',
    P: '#14171f',
    Y: '#ddd5c0',
    y: '#a39b88',
    F: '#8d93a3',
    Z: '#ffffff',
    R: '#e8627c',
  };
  const OUTLINE = '#ffffff';
  // Marks that float beside him are not outlined.
  const NO_OUTLINE = new Set(['Z', 'R']);

  // Each look changes only the colours it names. A pale bird gets a dark outline.
  // The list comes from data/looks.json by way of the app's state (see setLooks); raven is always there.
  let LOOKS = { raven: {} };

  const IDLE = [
    '............................',
    '........KKKKK...............',
    '......KKKKKKKKK.............',
    '.....KKKKKKKKKKK............',
    '....KKKKKKKKKKKKK...........',
    '....KKKKKKKKKKKKK...........',
    '....KKOOKKKKKKKKK...........',
    '.YYYKKOPKKKKKKKKKK..........',
    'YYYYYKKKKKKKKKKKKKK.........',
    '.yyyKKKKKKKKKKKKKKKK........',
    '....KKKKKKKBBBBBKKKKK.......',
    '.....KKKKKBBBBBBBBKKKK......',
    '.....KKKKBBBBHHBBBBKKKK.....',
    '.....KKKKBBBHHBBBBBBKKKK....',
    '......KKKBBBBBBBBBBBKKKKK...',
    '......KKKKBBBBBBBBBKKKKKKK..',
    '.......KKKKBBBBBBKKKK.KKKKK.',
    '........KKKKKKKKKKKK....KKK.',
    '.........KKKKKKKKK..........',
    '..........FF...FF...........',
    '..........FF...FF...........',
    '.........FFFF.FFFF..........',
    '............................',
    '............................',
  ];

  /** A copy of a frame with some rows replaced: { rowNumber: 'new row' }. */
  function patch(base, rows) {
    const out = base.slice();
    for (const [y, row] of Object.entries(rows)) out[Number(y)] = row;
    return out;
  }

  const FRAMES = {
    idle: IDLE,

    blink: patch(IDLE, {
      6: '....KKKKKKKKKKKKK...........',
      7: '.YYYKKHHKKKKKKKKKK..........',
    }),

    // Eyes squeezed into a smile.
    happy: patch(IDLE, {
      6: '....KKKOKKKKKKKKK...........',
      7: '.YYYKKOKOKKKKKKKKK..........',
    }),

    // Beak open, for talking.
    talk: patch(IDLE, {
      9: '....KKKKKKKKKKKKKKKK........',
      10: '.yyyKKKKKKKBBBBBKKKKK.......',
      11: '..yy.KKKKKBBBBBBBBKKKK......',
    }),

    // Head tipped up, as if something caught his eye.
    lookUp: patch(IDLE, {
      5: '....KKOOKKKKKKKKK...........',
      6: '.YYYKKOPKKKKKKKKK...........',
      7: 'YYYYYKKKKKKKKKKKKK..........',
      8: '.yyyKKKKKKKKKKKKKKK.........',
      9: '....KKKKKKKKKKKKKKKK........',
    }),

    // Tail flicked up.
    tailUp: patch(IDLE, {
      13: '.....KKKKBBBHHBBBBBBKKKKKK..',
      14: '......KKKBBBBBBBBBBBKKKKKKK.',
      15: '......KKKKBBBBBBBBBKKKK.KKK.',
      16: '.......KKKKBBBBBBKKKK.......',
      17: '........KKKKKKKKKKKK........',
    }),

    // Head down to the ground.
    peck: [
      '............................',
      '............................',
      '............................',
      '............................',
      '........KKKKKKK.............',
      '......KKKKKKKKKKK...........',
      '.....KKKKKKKKKKKKK..........',
      '....KKKKKKKKKKKKKKK.........',
      '...KKKKKKKKKKKKKKKKK........',
      '...KKOOKKKKKKKKKKKKKK.......',
      '...KKOPKKKKKBBBBBKKKKK......',
      '..YYKKKKKKKBBBBBBBBKKKK.....',
      '.YYYYKKKKKBBBBHHBBBBKKKK....',
      '.YYyyKKKKKBBBHHBBBBBBKKKK...',
      'YYy..KKKKKBBBBBBBBBBBKKKKK..',
      'Yy....KKKKKBBBBBBBBBKKKKKKK.',
      '.......KKKKBBBBBBKKKK.KKKKK.',
      '........KKKKKKKKKKKK....KKK.',
      '.........KKKKKKKKK..........',
      '..........FF...FF...........',
      '..........FF...FF...........',
      '.........FFFF.FFFF..........',
      '............................',
      '............................',
    ],

    // One wing lifted off his back.
    flap: [
      '............................',
      '........KKKKK........KK.....',
      '......KKKKKKKKK.....KBBK....',
      '.....KKKKKKKKKKK...KBBBK....',
      '....KKKKKKKKKKKKK.KBBBBK....',
      '....KKKKKKKKKKKKKKBBBBK.....',
      '....KKOOKKKKKKKKKBBBBBK.....',
      '.YYYKKOPKKKKKKKKKBBBBK......',
      'YYYYYKKKKKKKKKKKBBBBKK......',
      '.yyyKKKKKKKKKKKKBBBKKKK.....',
      '....KKKKKKKKKKKKKKKKKKK.....',
      '.....KKKKKKKKKKKKKKKKKK.....',
      '.....KKKKKKKKKKKKKKKKKKK....',
      '.....KKKKKKKKKKKKKKKKKKK....',
      '......KKKKKKKKKKKKKKKKKKK...',
      '......KKKKKKKKKKKKKKKKKKKK..',
      '.......KKKKKKKKKKKKKK.KKKKK.',
      '........KKKKKKKKKKKK....KKK.',
      '.........KKKKKKKKK..........',
      '..........FF...FF...........',
      '..........FF...FF...........',
      '.........FFFF.FFFF..........',
      '............................',
      '............................',
    ],

    // Wing stretched out towards whatever he is pointing at.
    point: patch(IDLE, {
      10: '....KKKKKKKKKKKKKKKKK.......',
      11: '....BBKKKKKKKKKKKKKKKK......',
      12: '..BBBBBBBBBKKKKKKKKKKKK.....',
      13: 'BBBBBBBBBBBBBKKKKKKKKKKK....',
      14: 'BBBBHHHBBBBBBKKKKKKKKKKKK...',
      15: '.BBBB.KKKKKKKKKKKKKKKKKKKK..',
      16: '.......KKKKKKKKKKKKKK.KKKKK.',
    }),

    // Head tucked in, eyes shut.
    sleep: [
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '.......KKKKKKKK.............',
      '.....KKKKKKKKKKKK...........',
      '....KKKKKKKKKKKKKK..........',
      '....KKKKKKKKKKKKKKK.........',
      '....KKHHKKKKBBBBKKKK........',
      '....KKKKKKKBBBBBBBKKKK......',
      '...yyKKKKKBBBBHHBBBKKKK.....',
      '....KKKKKKBBBHHBBBBBKKKK....',
      '.....KKKKKBBBBBBBBBBKKKKK...',
      '......KKKKBBBBBBBBBKKKKKKK..',
      '.......KKKKBBBBBBKKKK.KKKKK.',
      '........KKKKKKKKKKKK....KKK.',
      '.........KKKKKKKKK..........',
      '.........KKKKKKKKK..........',
      '..........KKKKKKK...........',
      '.........FFFF.FFFF..........',
      '............................',
      '............................',
    ],

    // In flight: wings up, level, down.
    fly1: [
      '............................',
      '..............KK............',
      '.............KBBK...........',
      '............KBBBBK..........',
      '............KBBBBK..........',
      '...........KBBBBBK..........',
      '...........KBBBBBK..........',
      '....KKKKK..KBBBBBK..........',
      '...KKKKKKKKKBBBBBK..........',
      '...KOOKKKKKKKBBBKKKKK.......',
      'YYYKOPKKKKKKKKKKKKKKKKK.....',
      '.yyKKKKKKKKKKKKKKKKKKKKKKK..',
      '....KKKKKKKKKKKKKKKKKK.KKKK.',
      '......KKKKKKKKKKKKKK........',
      '........KKKKKKKKKK..........',
      '..........FF..FF............',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
    ],
    fly2: [
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '....KKKKK...................',
      '...KKKKKKKKKKKKKKK..........',
      '...KOOKKKKKBBBBBBBBBBKK.....',
      'YYYKOPKKKKBBBBHHBBBBBBBKK...',
      '.yyKKKKKKKKBBBBBBBBBKKKKKKK.',
      '....KKKKKKKKKKKKKKKKKK.KKKK.',
      '......KKKKKKKKKKKKKK........',
      '........KKKKKKKKKK..........',
      '..........FF..FF............',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
    ],
    fly3: [
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
      '....KKKKK...................',
      '...KKKKKKKKKKKKKKK..........',
      '...KOOKKKKKKKKKKKKKKK.......',
      'YYYKOPKKKKKKKKKKKKKKKKK.....',
      '.yyKKKKKKKKBBBBBKKKKKKKKKK..',
      '....KKKKKKKBBBBBBKKKKK.KKKK.',
      '......KKKKKBBBBBBKKK........',
      '........KKKBBBBBKK..........',
      '..........KBBBBK............',
      '...........KBBBK............',
      '............KBK.............',
      '.............K..............',
      '............................',
      '............................',
      '............................',
      '............................',
      '............................',
    ],
  };

  // Small marks that drift up beside him.
  const MARKS = {
    zed: ['ZZZZ', '..Z.', '.Z..', 'ZZZZ'],
    heart: ['.R.R.', 'RRRRR', 'RRRRR', '.RRR.', '..R..'],
    note: ['.OO.', '.OO.', '.OO.', '....', '.OO.'],
  };

  function paint(rows, pad, outlined, look) {
    const colours = { ...COLOURS, ...(look || {}) };
    const height = rows.length;
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const canvas = document.createElement('canvas');
    canvas.width = width + pad * 2;
    canvas.height = height + pad * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;
    const at = (x, y) => (y >= 0 && y < height && x >= 0 && x < rows[y].length ? rows[y][x] : '.');
    const solid = (x, y) => {
      const c = at(x, y);
      return c !== '.' && !NO_OUTLINE.has(c);
    };

    if (outlined) {
      ctx.fillStyle = colours.outline || OUTLINE;
      for (let y = -1; y <= height; y++) {
        for (let x = -1; x <= width; x++) {
          if (at(x, y) !== '.') continue;
          let touches = false;
          for (let dy = -1; dy <= 1 && !touches; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if ((dx || dy) && solid(x + dx, y + dy)) {
                touches = true;
                break;
              }
            }
          }
          if (touches) ctx.fillRect(x + pad, y + pad, 1, 1);
        }
      }
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < rows[y].length; x++) {
        const colour = colours[rows[y][x]];
        if (!colour) continue;
        ctx.fillStyle = colour;
        ctx.fillRect(x + pad, y + pad, 1, 1);
      }
    }
    return canvas;
  }

  let frames = {};
  const marks = {};
  const problems = [];
  let current = 'raven';
  for (const [name, rows] of Object.entries(FRAMES)) {
    if (rows.length !== ART_H) problems.push(`${name}: ${rows.length} rows, expected ${ART_H}`);
    rows.forEach((row, y) => {
      if (row.length !== ART_W) problems.push(`${name} row ${y}: ${row.length} wide, expected ${ART_W}`);
    });
  }
  const paintAll = (look) => {
    const out = {};
    for (const [name, rows] of Object.entries(FRAMES)) out[name] = paint(rows, PAD, true, LOOKS[look]);
    return out;
  };
  frames = paintAll(current);
  for (const [name, rows] of Object.entries(MARKS)) marks[name] = paint(rows, 0, false);

  UI.sprite = {
    W,
    H,
    names: Object.keys(FRAMES),
    get looks() {
      return Object.keys(LOOKS);
    },
    /** Take the list of looks from the app. Returns true when the current look's drawings changed. */
    setLooks(list) {
      const next = { raven: {} };
      for (const look of Array.isArray(list) ? list : []) {
        if (look && typeof look.id === 'string' && look.colours && typeof look.colours === 'object') next[look.id] = look.colours;
      }
      if (JSON.stringify(next) === JSON.stringify(LOOKS)) return false;
      LOOKS = next;
      if (!LOOKS[current]) current = 'raven';
      frames = paintAll(current);
      return true;
    },
    marks,
    problems,
    get look() {
      return current;
    },
    /** Change his plumage. Returns true when the drawings changed and should be shown again. */
    setLook(look) {
      const next = LOOKS[look] ? look : 'raven';
      if (next === current) return false;
      current = next;
      frames = paintAll(current);
      return true;
    },
    /** Paint one frame onto a canvas of size W x H. */
    draw(ctx, name) {
      const frame = frames[name] || frames.idle;
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(frame, 0, 0);
    },
    /** A fresh picture of him standing, in any look, `scale` screen pixels to each of his. */
    portrait(look, scale) {
      const k = Math.max(1, Math.round(scale || 2));
      const canvas = paint(FRAMES.idle, PAD, true, LOOKS[look] || LOOKS.raven);
      canvas.className = 'pix';
      canvas.style.width = `${W * k}px`;
      canvas.style.height = `${H * k}px`;
      canvas.setAttribute('aria-hidden', 'true');
      return canvas;
    },
  };
})();
