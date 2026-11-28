'use strict';

/**
 * Small pixel-art pictures for the gear slots, in the same hand as Rook
 * himself: one letter per pixel, painted onto a canvas and scaled up in whole
 * pixels. They are original drawings, not the game's art.
 *
 *   S steel   s steel in shade   d dark iron   L leather   l leather in shade
 *   G gold    g gold in shade    T gem         W wood      w bone, string
 */
(function () {
  const UI = (window.RookUI = window.RookUI || {});

  const COLOURS = {
    S: '#c5ced6',
    s: '#8894a0',
    d: '#3c4852',
    L: '#b08a5e',
    l: '#7a5c3c',
    G: '#f2b24c',
    g: '#b9822e',
    T: '#4fb3b9',
    W: '#9a7448',
    w: '#ece5d3',
  };

  const ART = {
    weapon: [
      '..............',
      '...........SS.',
      '..........SSs.',
      '.........SSs..',
      '........SSs...',
      '.......SSs....',
      '......SSs.....',
      '..g..SSs......',
      '..GgSSs.......',
      '...GGs........',
      '..WWGg........',
      '.WW..G........',
      '.W............',
      '..............',
    ],
    bow: [
      '..............',
      '.......WWw....',
      '.....WW..w....',
      '....WW...w....',
      '...WW....w....',
      '...W.....w....',
      '...G.....w....',
      '...G.....w....',
      '...W.....w....',
      '...WW....w....',
      '....WW...w....',
      '.....WW..w....',
      '.......WWw....',
      '..............',
    ],
    staff: [
      '..............',
      '..........GG..',
      '.........GTTG.',
      '.........GTTG.',
      '........WWGG..',
      '.......WW.....',
      '......WW......',
      '.....WW.......',
      '....WW........',
      '...WW.........',
      '..WW..........',
      '.gW...........',
      '.gg...........',
      '..............',
    ],
    shield: [
      '..............',
      '..SSSSSSSSSS..',
      '..SssssssssS..',
      '..SsSSSSSSsS..',
      '..SsSSGGSSsS..',
      '..SsSGGGGSsS..',
      '..SsSSGGSSsS..',
      '..SsSSSSSSsS..',
      '...SsSSSSsS...',
      '...SssSSssS...',
      '....SssssS....',
      '.....SssS.....',
      '......SS......',
      '..............',
    ],
    quiver: [
      '..............',
      '....w..w..w...',
      '....W..W..W...',
      '....W..W..W...',
      '...LLLLLLLLL..',
      '...LlLLLLLlL..',
      '...LLLLLLLLL..',
      '...LLGGGGGLL..',
      '...LLLLLLLLL..',
      '....LLLLLLL...',
      '....LlLLLlL...',
      '.....LLLLL....',
      '......LLL.....',
      '..............',
    ],
    focus: [
      '..............',
      '.....TTTT.....',
      '...TTTTTTTT...',
      '..TTwwTTTTTT..',
      '..TwwTTTTTTT..',
      '.TTwTTTTTTTTT.',
      '.TTTTTTTTTTTT.',
      '.TTTTTTTTTTTT.',
      '..TTTTTTTTTT..',
      '..TTTTTTTTTT..',
      '...TTTTTTTT...',
      '....gTTTTg....',
      '...gGGGGGGg...',
      '..............',
    ],
    helmet: [
      '..............',
      '.....SSSS.....',
      '...SSSSSSSS...',
      '..SSSSSSSSSS..',
      '..SSSSSSSSSS..',
      '..SSSSSSSSSS..',
      '..SddddddddS..',
      '..SSSSddSSSS..',
      '..SSSSddSSSS..',
      '..sSSSddSSSs..',
      '..sSSS..SSSs..',
      '...sS....Ss...',
      '..............',
      '..............',
    ],
    body: [
      '..............',
      '..SS......SS..',
      '.SSSS....SSSS.',
      '.SSSSSSSSSSSS.',
      '.sSSSSssSSSSs.',
      '..SSSSssSSSS..',
      '..SSSsSSsSSS..',
      '..SSSSssSSSS..',
      '..SSSSssSSSS..',
      '...SSSSSSSS...',
      '...sSSSSSSs...',
      '...ssssssss...',
      '..............',
      '..............',
    ],
    gloves: [
      '..............',
      '....L.L.L.....',
      '....L.L.L.L...',
      '....L.L.L.L...',
      '..L.LLLLLLL...',
      '..L.LLLLLLL...',
      '..LLLLLLLLL...',
      '..lLLLLLLLL...',
      '...lLLLLLL....',
      '...GGGGGGG....',
      '...LLLLLLL....',
      '...lLLLLLL....',
      '...lllllll....',
      '..............',
    ],
    boots: [
      '..............',
      '...LLLLL......',
      '...GGGGG......',
      '...LLLLL......',
      '...lLLLL......',
      '...lLLLL......',
      '...lLLLL......',
      '...lLLLLL.....',
      '...lLLLLLLL...',
      '...lLLLLLLLL..',
      '...lLLLLLLLLL.',
      '...ddddddddddd',
      '..............',
      '..............',
    ],
    belt: [
      '..............',
      '..............',
      '..............',
      '..............',
      'LLLLLgGGGgLLLL',
      'LLLLLG..GGLLLL',
      'llllLG.wGGllll',
      'LLLLLG..GGLLLL',
      'LLLLLgGGGgLLLL',
      '..............',
      '..............',
      '..............',
      '..............',
      '..............',
    ],
    ring: [
      '..............',
      '......TT......',
      '.....TwTT.....',
      '.....TTTT.....',
      '....GGTTGG....',
      '...GG....GG...',
      '..GG......GG..',
      '..GG......GG..',
      '..GG......gG..',
      '...GG....gG...',
      '....GGggGG....',
      '.....gggg.....',
      '..............',
      '..............',
    ],
    amulet: [
      '..............',
      '..G........G..',
      '..G........G..',
      '...G......G...',
      '...G......G...',
      '....G....G....',
      '.....G..G.....',
      '......GG......',
      '.....GTTG.....',
      '....GTwTTG....',
      '....GTTTTG....',
      '.....GTTG.....',
      '......gg......',
      '..............',
    ],
  };

  const SIZE = 14;
  const painted = {};
  const problems = [];

  for (const [name, rows] of Object.entries(ART)) {
    if (rows.length !== SIZE) problems.push(`${name}: ${rows.length} rows, expected ${SIZE}`);
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    rows.forEach((row, y) => {
      if (row.length !== SIZE) problems.push(`${name} row ${y}: ${row.length} wide, expected ${SIZE}`);
      if (!ctx) return;
      for (let x = 0; x < row.length; x++) {
        const colour = COLOURS[row[x]];
        if (!colour) continue;
        ctx.fillStyle = colour;
        ctx.fillRect(x, y, 1, 1);
      }
    });
    painted[name] = canvas;
  }

  const OFF_HAND = { 'armour.shield': 'shield', 'armour.buckler': 'shield', 'armour.quiver': 'quiver', 'armour.focus': 'focus' };
  const BY_SLOT = { helmet: 'helmet', body: 'body', gloves: 'gloves', boots: 'boots', belt: 'belt', amulet: 'amulet', ring1: 'ring', ring2: 'ring' };

  function weaponKind(category) {
    if (category === 'weapon.bow' || category === 'weapon.crossbow') return 'bow';
    if (category === 'weapon.warstaff' || category === 'weapon.staff' || category === 'weapon.wand' || category === 'weapon.sceptre') return 'staff';
    return 'weapon';
  }

  UI.icons = {
    names: Object.keys(ART),
    problems,
    SIZE,
    /** Which picture stands for a gear slot, given the item type looked for in it. */
    forSlot(slot) {
      if (!slot) return 'weapon';
      if (BY_SLOT[slot.key]) return BY_SLOT[slot.key];
      const category = slot.category || '';
      if (slot.key === 'weapon2') return OFF_HAND[category] || (category.startsWith('weapon.') ? weaponKind(category) : 'shield');
      return weaponKind(category);
    },
    /** A fresh canvas showing one picture, `scale` screen pixels to each of its pixels. */
    draw(name, scale) {
      const k = Math.max(1, Math.round(scale || 2));
      const canvas = document.createElement('canvas');
      canvas.className = 'pix';
      canvas.width = SIZE;
      canvas.height = SIZE;
      canvas.style.width = `${SIZE * k}px`;
      canvas.style.height = `${SIZE * k}px`;
      canvas.setAttribute('aria-hidden', 'true');
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(painted[name] || painted.weapon, 0, 0);
      return canvas;
    },
  };
})();
