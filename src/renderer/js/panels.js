'use strict';

/**
 * Rook's window: one at a time, docked in a strip at the edge of the screen
 * and never over the middle, where the game is played.
 *
 * The window shows one of several pages (Gear checker, Crafting coach and so
 * on). Its title is a switcher between them, and every page remembers where
 * the player was, so closing the window, or Rook putting it away when the
 * character walks out of town, loses nothing.
 *
 * A page the player is typing in is not redrawn under their fingers; it is
 * marked stale and redrawn when they leave the field.
 */
(function () {
  const UI = window.RookUI;
  const { h, clear } = UI;

  const defs = {};
  const kept = new Map(); // page id -> where the player was on it
  let current = null; // the page showing, if any
  let last = null; // the page that was showing before the window was closed or put away
  const WINDOW_WIDTH = 664; // what every window asks for; the strip it sits in decides what it gets

  UI.definePanel = function definePanel(id, def) {
    defs[id] = def;
  };

  function stage() {
    return document.getElementById('stage');
  }

  /** The edge strip the window belongs in right now. */
  function dock(wanted) {
    const s = stage();
    const settings = (UI.state && UI.state.settings) || {};
    const side = UI.layout.dockSide(settings.dock, settings.perch);
    const scale = UI.display && Number.isFinite(UI.display.zoom) ? UI.display.zoom : 1;
    // Every window is one width, so the head and its tabs stay where they are from one to the next.
    return UI.layout.dockRect({ w: s.clientWidth, h: s.clientHeight }, { side, away: settings.perch && settings.perch.x < 0.5 ? 'right' : 'left', room: { room: settings.room, frame: settings.frame, scale }, wanted: WINDOW_WIDTH });
  }

  const screenNow = () => ({ w: stage().clientWidth, h: stage().clientHeight });

  /** The place and size the player gave the window by dragging it, if they did: in pixels, on this screen. */
  function freeRect(panel) {
    if (panel.dragRect) return panel.dragRect; // under the pointer right now
    const box = UI.state && UI.state.settings && UI.state.settings.windowBox;
    return box ? UI.layout.boxRect(screenNow(), box) : null;
  }

  function place(panel) {
    const free = freeRect(panel);
    const rect = free || dock(panel.def.width);
    panel.free = Boolean(free);
    if (!free) panel.side = rect.side;
    panel.el.style.width = `${rect.w}px`;
    panel.el.style.left = `${rect.x}px`;
    panel.el.style.top = `${rect.y}px`;
    // A window the player sized keeps that size; a docked one is as tall as its page, up to the room it has.
    panel.el.style.height = free ? `${rect.h}px` : '';
    panel.el.classList.toggle('is-free', Boolean(free));
    panel.el.classList.toggle('on-right', !free && rect.side === 'right');
    panel.body.style.maxHeight = free ? '' : `${Math.max(120, rect.maxH - panel.head.offsetHeight)}px`;
    panel.el.classList.toggle('is-beside', !free && Boolean(rect.beside));
    panel.move.title = free
      ? 'Put this window back at the edge of the screen, at its usual size'
      : rect.side === 'left' ? 'Move this window to the right edge of the screen' : 'Move this window to the left edge of the screen';
    panel.move.setAttribute('aria-label', panel.move.title);
    placeNotices();
    if (UI.crow && UI.crow._placeAttached) UI.crow._placeAttached(); // what he is saying keeps clear of the window
  }

  /**
   * Whether the player is typing in this window right now. A field that merely
   * still holds the page's focus after typing ended does not count: that used
   * to leave the window unable to redraw or close.
   */
  function isTyping(panel) {
    // In the app the typing happens in a box of its own, so the field never holds the page's focus.
    // The window still must not be redrawn under it: what was typed would have no field to go back to.
    if (UI.askingIn && UI.askingIn(panel.el)) return true;
    const active = document.activeElement;
    if (!active || !panel.el.contains(active)) return false;
    if (active.tagName === 'SELECT') return true;
    return /^(INPUT|TEXTAREA)$/.test(active.tagName) && (!UI.typingNow || UI.typingNow());
  }

  function render(panel) {
    panel.stale = false;
    const scroll = panel.body.scrollTop;
    clear(panel.body);
    drawNav(panel); // the windows there are can change (Getting started leaves the list once done)
    // A page that is not one of the windows says what it is and how to get back.
    if (!UI.windows().some((w) => w.id === panel.id)) {
      const back = UI.windows().find((w) => w.id === panel.local.from) || UI.windows()[0];
      panel.body.appendChild(h('div', { class: 'page-head' },
        back ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.openPanel(back.id) }, `‹ Back to ${back.label}`) : null,
        h('h2', { class: 'page-title' }, panel.def.title)));
    }
    // Called up as an overlay, Rook's card is not the first thing seen: when the one next thing lives in another
    // window, this one says so at its top. (Where it lives here, the page already leads with it: not said twice.)
    const now = UI.state && UI.state.whatNow;
    if (UI.hudMode() && now && now.text && now.button && now.open && now.open.panel !== panel.id && (panel.id === 'gear' || panel.id === 'coach')) {
      panel.body.appendChild(h('div', { class: `card-now panel-now card-now-${now.kind}` },
        h('p', { class: 'card-now-text' }, h('strong', null, 'Next: '), now.text),
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.openPanel(now.open.panel, now.open.local || null) }, now.button)));
    }
    try {
      panel.def.render(panel.body, UI.state, panel);
    } catch (err) {
      console.error(err);
      panel.body.appendChild(h('p', { class: 'box box-warn' }, 'This window could not be drawn. Close it and open it again.'));
    }
    // Game words are explained on hover, the first time each shows in the window (data/glossary.json).
    try { if (UI.markTerms && UI.state) UI.markTerms(panel.body, UI.state.glossary); } catch (err) { console.error(err); }
    panel.body.scrollTop = scroll;
    markMore(panel);
    if (UI.checkTyping) UI.checkTyping();
  }

  /**
   * The head of the window is the way round his windows: one press each, the one showing lit. (It was
   * a list that dropped from the title; with three windows a row is quicker and nothing is hidden.)
   * A page that is not in the list (Path of Building, step by step) shows its own name at the end.
   */
  function drawNav(panel) {
    const windows = UI.windows();
    // A page that is not one of the windows (Path of Building, step by step) belongs to the window it was
    // opened from: that tab stays lit, and the page carries a way back at its top (see render).
    const lit = windows.some((w) => w.id === panel.id) ? panel.id : panel.local.from;
    clear(panel.title);
    // The same names, the same size and the same places whichever is showing: only the mark moves.
    UI.append(panel.title, windows.map((w) =>
      h('button', { class: `panel-tab${w.id === lit ? ' is-on' : ''}`, type: 'button', 'aria-current': w.id === panel.id ? 'page' : w.id === lit ? 'true' : null, title: `${w.label}: ${w.hint}`, onclick: () => { if (w.id !== panel.id) UI.openPanel(w.id); } }, w.short || w.label)));
  }

  /** At the largest sizes four names can be wider than the head: they are then set a little smaller, never cut. */
  function fitNav(panel) {
    const nav = panel.title;
    nav.classList.remove('is-tight');
    if (nav.scrollWidth > nav.clientWidth + 1) nav.classList.add('is-tight');
  }

  /** Whether there is more of the page below what shows: the window says so with a fade at its foot. */
  function markMore(panel) {
    const b = panel.body;
    fitNav(panel);
    panel.el.classList.toggle('has-more', b.scrollHeight - b.scrollTop - b.clientHeight > 12);
  }

  /**
   * Moving and sizing by hand (0.39.0): hold the left button on the window's head to move it, or on a corner
   * to make it larger or smaller. Where it is let go is kept (Settings, windowBox); the ⇄ button puts it back
   * at the edge. Nothing here reaches the game: these are presses on Rook's own window.
   */
  function grips(panel) {
    const rectNow = () => ({ x: panel.el.offsetLeft, y: panel.el.offsetTop, w: panel.el.offsetWidth, h: panel.el.offsetHeight });
    const track = (handle, kind, corner) => {
      let from = null;
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        // The head's own buttons (the tabs, ⇄, ×) keep their presses.
        if (kind === 'move' && e.target.closest && e.target.closest('button, a, .howto')) return;
        from = { x: e.clientX, y: e.clientY, rect: rectNow(), moved: false };
        try { handle.setPointerCapture(e.pointerId); } catch (_) { /* the pointer has already gone */ }
        e.preventDefault();
      });
      handle.addEventListener('pointermove', (e) => {
        if (!from) return;
        const by = { dx: e.clientX - from.x, dy: e.clientY - from.y };
        // A press that does not travel is a click, not a drag: a docked window stays docked.
        if (!from.moved && Math.abs(by.dx) + Math.abs(by.dy) < 4) return;
        from.moved = true;
        const screen = screenNow();
        const M = UI.layout.MARGIN;
        panel.dragRect = kind === 'move'
          ? { x: UI.clamp(from.rect.x + by.dx, M, Math.max(M, screen.w - from.rect.w - M)), y: UI.clamp(from.rect.y + by.dy, M, Math.max(M, screen.h - from.rect.h - M)), w: from.rect.w, h: from.rect.h }
          : UI.layout.resizeRect(from.rect, corner, by, screen);
        panel.el.classList.add(kind === 'move' ? 'is-moving' : 'is-sizing');
        place(panel);
        markMore(panel);
      });
      const end = () => {
        if (!from) return;
        const moved = from.moved;
        from = null;
        panel.el.classList.remove('is-moving', 'is-sizing');
        if (!moved || !panel.dragRect) return;
        const box = UI.layout.boxOf(screenNow(), panel.dragRect);
        // Kept under the pointer until the setting comes back, so the window does not jump to the edge and return.
        const done = () => { panel.dragRect = null; if (current === panel) place(panel); };
        Promise.resolve(UI.run('settings.set', { windowBox: box })).then(done, done);
      };
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
      handle.addEventListener('lostpointercapture', end);
    };
    track(panel.head, 'move');
    for (const corner of ['nw', 'ne', 'sw', 'se']) {
      const el = h('span', { class: `panel-corner panel-corner-${corner}`, 'aria-hidden': 'true', title: 'Drag to make this window larger or smaller' });
      panel.el.appendChild(el);
      track(el, 'size', corner);
    }
  }

  function remove(panel) {
    // The same object is kept, not a copy: a command still running finishes its bookkeeping on it.
    delete panel.local.capturing; // a hotkey being chosen does not outlive the window
    kept.set(panel.id, panel.local);
    if (panel.el.parentNode) panel.el.parentNode.removeChild(panel.el);
    if (current === panel) current = null;
  }

  /**
   * Show a page. Only one shows at a time: asking for another replaces the one showing.
   * @param {string} id
   * @param {object} [local] where on the page to go (a tab, a slot); the rest is as the player left it
   */
  UI.openPanel = function openPanel(id, local) {
    if (UI.hudMode && UI.hudMode()) UI.setHud(true); // a window asked for (by a key, a button of his, a new install) brings the overlay up
    if (current && current.id === id) {
      if (local) Object.assign(current.local, local);
      // A window asked for with a slot named has had its slot picked (the Gear checker's Simple page waits for that).
      if (local && typeof local.slot === 'string') current.local.slotPicked = true;
      render(current);
      place(current);
      return current;
    }
    const def = defs[id];
    if (!def || !UI.state) return null;
    const replacing = Boolean(current);
    // A page opened from a window remembers which, so it can light that tab and offer the way back.
    const from = current && UI.windows().some((w) => w.id === current.id) ? current.id : current ? current.local.from : null;
    if (current) remove(current);

    const body = h('div', { class: 'panel-body' });
    const title = h('nav', { class: 'panel-nav', 'aria-label': 'Rook’s windows' });
    const move = h('button', { class: 'panel-tool', type: 'button' }, '⇄');
    const head = h('header', { class: 'panel-head' },
      title,
      h('span', { class: 'panel-tools' },
        move,
        h('button', { class: 'panel-tool panel-close', type: 'button', 'aria-label': `Close ${def.title}`, title: 'Close (Esc)', onclick: () => UI.closePanel(id) }, '×'),
      ),
    );
    const el = h('section', { class: `panel panel-${id}${replacing ? ' no-enter' : ''}`, 'aria-label': def.title, data: { hit: '1' } }, head, body);
    const panel = { id, el, head, body, title, move, def, stale: false, local: Object.assign(kept.get(id) || {}, local || {}, local && typeof local.slot === 'string' ? { slotPicked: true } : {}), side: 'left', switchEl: null };
    current = panel;
    last = null;
    stage().appendChild(el);

    if (from && !UI.windows().some((w) => w.id === id)) panel.local.from = from;
    // Scrolling: one look per frame at whether there is more below, and nothing else. (It used to re-measure the
    // tabs in the head on every scroll event, which made each one lay the window out again: choppy on a fast wheel.)
    let scrollSeen = false;
    body.addEventListener('scroll', () => {
      if (scrollSeen) return;
      scrollSeen = true;
      requestAnimationFrame(() => {
        scrollSeen = false;
        panel.el.classList.toggle('has-more', body.scrollHeight - body.scrollTop - body.clientHeight > 12);
      });
    }, { passive: true });
    move.addEventListener('click', () => (panel.free ? UI.run('settings.set', { windowBox: null }) : UI.dockTo(panel.side === 'left' ? 'right' : 'left')));
    grips(panel);
    el.addEventListener('focusout', () => {
      setTimeout(() => {
        if (panel.stale && current === panel && !isTyping(panel)) render(panel);
      }, 0);
    });

    render(panel);
    place(panel);
    markMore(panel); // measured again now the window has its width: the names in the head, and whether there is more below
    if (def.onOpen) def.onOpen(panel);
    return panel;
  };

  /**
   * Choose the edge the window opens on. If Rook is perched on that edge he
   * swaps to the other one, so he never sits on top of his own window.
   */
  UI.dockTo = function dockTo(side) {
    const settings = (UI.state && UI.state.settings) || {};
    const change = { dock: side };
    const perch = settings.perch;
    if (perch && (side === 'left' || side === 'right') && (perch.x < 0.5 ? 'left' : 'right') === side) change.perch = { x: 1 - perch.x, y: perch.y };
    return UI.run('settings.set', change);
  };

  UI.closePanel = function closePanel(id) {
    if (!current || (id && current.id !== id)) return;
    if (UI.stopTyping) UI.stopTyping(); // a field in use, or a hotkey being chosen, ends with the window
    last = current.id;
    remove(current);
    if (UI.checkTyping) UI.checkTyping();
  };

  /** Close the window (or just its switcher list, if that is open). Returns false if nothing was open. */
  UI.closeTopPanel = function closeTopPanel() {
    if (!current) return false;
    UI.closePanel(current.id);
    return true;
  };

  /**
   * The character has walked out of town: put the window away so the view is
   * clear. The Leveling buddy stays, since it is about the area being entered.
   */
  UI.tidy = function tidy() {
    if (current && current.id !== 'leveling' && !isTyping(current)) UI.closePanel(current.id);
  };

  /** Whether one of his windows is showing: its head is then the way round, and his card need not repeat it. */
  UI.panelOpen = () => Boolean(current);

  /** The page to offer again on Rook's card: the one that was showing before the window went away. */
  UI.lastPanel = function lastPanel() {
    return current ? null : last;
  };

  /** Redraw the window from the current state, and put it where the settings now say. */
  UI.renderPanels = function renderPanels() {
    if (!current) {
      placeNotices();
      return;
    }
    if (isTyping(current)) current.stale = true;
    else render(current);
    place(current);
  };

  /** Redraw one page now (after a change that lives only in the window, like a tab). */
  UI.refreshPanel = function refreshPanel(id) {
    if (current && current.id === id) {
      render(current);
      place(current);
    }
  };

  UI.isPanelOpen = function isPanelOpen(id) {
    return Boolean(current && (!id || current.id === id));
  };

  /**
   * The summon key. With nothing of Rook's up: his card opens and the window
   * that was last showing comes back where it was left. With either up: both
   * are put away, and the window is remembered for next time.
   */
  /** Whether the overlay is up, when Rook is only on screen when called (settings.presence 'call'). */
  UI.hudMode = () => document.documentElement.classList.contains('hud-mode');
  UI.setHud = function setHud(open) {
    document.documentElement.classList.toggle('hud-open', Boolean(open));
    if (open && UI.crow && UI.crow._placeAttached) UI.crow._placeAttached();
  };
  UI.hudOpen = () => document.documentElement.classList.contains('hud-open');

  UI.summon = function summon() {
    // Called up and put away with one key: everything of Rook's shows, or nothing does. What was open comes
    // back as it was left (the same window, tab and slot), so the game can be looked at and Rook returned to.
    if (UI.hudMode()) {
      if (UI.hudOpen()) {
        if (UI.stopTyping) UI.stopTyping();
        UI.crow._settle();
        UI.crow._removeLine(); // put away means nothing left on screen, a line he was saying included
        if (current) UI.closePanel(current.id);
        UI.setHud(false);
        return;
      }
      UI.setHud(true);
      UI.openPanel(last || 'gear');
      return;
    }
    if (UI.crow.cardEl || current) {
      if (UI.stopTyping) UI.stopTyping(); // a text field in use never keeps the window up
      UI.crow._settle();
      if (current) UI.closePanel(current.id);
      return;
    }
    const back = last;
    UI.crow.openCard({ pinned: true });
    if (back) UI.openPanel(back);
  };

  window.addEventListener('resize', () => {
    if (current) place(current);
    else placeNotices();
  });

  // ---------------------------------------------------------------- notices

  /** Notices sit at the top of the window's edge strip and never take a click. */
  function placeNotices() {
    const tray = document.getElementById('notices');
    if (!tray) return;
    const rect = dock(420);
    tray.style.width = `${rect.w}px`;
    tray.style.left = `${rect.x}px`;
  }

  /** A short message above Rook's window. tone 'ok' for good news; anything else reads as a problem. */
  UI.notice = function notice(text, tone) {
    if (!text) return;
    let tray = document.getElementById('notices');
    if (!tray) {
      tray = h('div', { id: 'notices', role: 'alert' });
      stage().appendChild(tray);
    }
    placeNotices();
    const el = h('p', { class: `notice${tone === 'ok' ? ' notice-ok' : ''}` }, text);
    tray.appendChild(el);
    while (tray.children.length > 3) tray.removeChild(tray.firstChild);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
      // A problem stays long enough to be read: longer the more there is to read.
    }, tone === 'ok' ? 5000 : UI.clamp(4000 + String(text).length * 60, 8000, 20000));
  };

  // ------------------------------------------------- pieces windows share

  const KIND_LABEL = { prefix: 'Prefix', suffix: 'Suffix', implicit: 'Implicit', rune: 'Rune', enchant: 'Enchant' };

  /**
   * An item, set out like its description in game: the name on a plaque in
   * its rarity colour, its properties, then implicit and explicit Modifiers
   * with a rule between them. Modifiers the build wants carry an ember dot.
   */
  UI.itemCard = function itemCard(item, opts) {
    const o = opts || {};
    if (!item) return null;
    const named = Boolean(item.name && item.baseType && item.name !== item.baseType);
    const facts = [];
    // The same words the game puts on the item.
    if (item.itemLevel) facts.push(`Item Level: ${item.itemLevel}`);
    if (item.defences && item.defences.armour) facts.push(`Armour: ${item.defences.armour}`);
    if (item.defences && item.defences.evasion) facts.push(`Evasion Rating: ${item.defences.evasion}`);
    if (item.defences && item.defences.energyShield) facts.push(`Energy Shield: ${item.defences.energyShield}`);
    if (item.dps) facts.push(`Damage per Second: ${item.dps}`);
    if (item.requirements && item.requirements.level) facts.push(`Requires: Level ${item.requirements.level}`);
    const state = [];
    if (item.flags && item.flags.corrupted) state.push('Corrupted');
    if (item.flags && item.flags.mirrored) state.push('Mirrored');
    if (item.flags && item.flags.unidentified) state.push('Unidentified');

    const row = (g) => {
      const kind = KIND_LABEL[g.affix] || (g.kind === 'explicit' ? null : KIND_LABEL[g.kind] || g.kind);
      const tag = [kind, g.tier ? `Tier ${g.tier}` : null, g.fractured ? 'Fractured' : null, g.desecrated ? 'Desecrated' : null].filter(Boolean).join(', ');
      // Where each value sits in the range it could have rolled: "58 of 50 to 59, high".
      const rolls = (g.rolls || []).map((r) => {
        const share = (r.value - r.min) / (r.max - r.min);
        const word = share >= 0.8 ? 'high' : share <= 0.2 ? 'low' : 'middling';
        return h('span', { class: `mod-roll is-${word}` }, `${r.value} of ${r.min} to ${r.max}, ${word}`);
      });
      // The dot beside a Modifier the build wants is colour only: the words are there for a pointer resting on it.
      return h('li', { class: `mod${g.wanted ? ' is-wanted' : ''}${g.idle ? ' is-idle' : ''} kind-${g.kind}`, title: g.wanted ? 'Your build wants this Modifier' : null },
        h('span', { class: 'mod-text' }, g.wanted ? h('span', { class: 'sr-only' }, 'Your build wants this. ') : null, g.lines.map((line, i) => (i ? [h('br'), line] : line))),
        tag ? h('span', { class: 'mod-tag' }, tag) : null,
        rolls.length ? h('span', { class: 'mod-rolls' }, rolls) : null,
        g.idle ? h('span', { class: 'mod-idle' }, `For ${g.idle.only} only: does nothing for a build that uses ${g.idle.build}.`) : null,
      );
    };
    const before = item.mods.filter((g) => g.kind !== 'explicit');
    const explicit = item.mods.filter((g) => g.kind === 'explicit');
    const rule = () => h('div', { class: 'item-rule', 'aria-hidden': 'true' });
    // Where to read about it: the base, and everything its item class can roll.
    const lookups = o.lookup === false ? [] : item.lookups || [];

    return h('div', { class: `item ${UI.rarityClass(item.rarity)}${o.compact ? ' is-compact' : ''}` },
      h('div', { class: 'item-head' },
        h('p', { class: 'item-name' }, named ? item.name : item.baseType || item.name || 'Item'),
        named ? h('p', { class: 'item-base' }, item.baseType) : null,
      ),
      facts.length ? h('p', { class: 'item-facts' }, facts.map((f) => h('span', null, f))) : null,
      before.length ? [rule(), h('ul', { class: 'mods' }, before.map(row))] : null,
      explicit.length ? [rule(), h('ul', { class: 'mods' }, explicit.map(row))] : null,
      !before.length && !explicit.length ? [rule(), h('p', { class: 'item-none' }, 'No Modifiers.')] : null,
      state.length ? [rule(), h('p', { class: 'item-state' }, state.join(', '))] : null,
      lookups.length
        ? h('p', { class: 'item-lookups' }, 'On poe2db: ', lookups.map((l, i) => [
            i ? ', ' : null,
            h('button', { class: 'link', type: 'button', title: 'Opens poe2db.tw in your browser', onclick: () => UI.run('open.lookup', { kind: l.kind, name: l.name }) }, l.label),
          ]))
        : null,
    );
  };

  /** "Prefixes" with filled and empty pips. */
  UI.pips = function pips(label, used, max) {
    const dots = [];
    for (let i = 0; i < max; i++) dots.push(h('span', { class: `pip${i < used ? ' is-used' : ''}` }));
    return h('div', { class: 'pips', role: 'img', 'aria-label': `${label}: ${used} of ${max}` }, h('span', { class: 'pips-label' }, label), dots, h('span', { class: 'pips-count' }, `${used} of ${max}`));
  };

  UI.handleAction = function handleAction(action) {
    if (action === 'open-gear') UI.openPanel('gear');
    // An offer of Rook's taken up: the stage he named is put in force (it can be changed back in Settings).
    if (typeof action === 'string' && /^preset-[a-z0-9-]{1,30}$/.test(action)) UI.run('preset.apply', action.slice(7));
    // To where the question is asked: the checklist, unfolded, on the Upgrades tab.
    if (action === 'open-killer') UI.openPanel('gear', { tab: 'find', view: 'slot', checkFold: false, dollOpen: null, askKiller: true });
    else if (action === 'open-compare') UI.openPanel('gear', { tab: 'compare' });
    else if (action === 'open-leveling') UI.openPanel('leveling');
    else if (action === 'open-coach') UI.openPanel('coach');
    else if (action === 'open-guide') UI.openPanel('gear', { tab: 'guide' });
    else if (action === 'open-check') UI.openPanel('gear', { tab: 'find', view: 'slot' });
    else if (action === 'take-guide') {
      UI.openPanel('gear', { tab: 'guide' });
      UI.run('guide.importClipboard');
    }
    else if (action === 'guide-pending') {
      UI.openPanel('gear', { tab: 'guide' });
      UI.run('guide.importPending');
    } else if (action === 'import-build') {
      // Rook offered to import a build code he saw on the clipboard.
      UI.run('build.importPending').then((r) => {
        if (!r) return;
        UI.notice(`${r.update ? 'Build updated' : 'Build imported'}: ${UI.plural(r.slots, 'item')} read.`, 'ok');
        UI.openPanel('gear', { tab: 'find', view: 'slot', open: {} });
      });
    }
  };
})();
