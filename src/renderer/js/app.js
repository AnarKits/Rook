'use strict';

/**
 * Start-up for the overlay page: wire the crow and the windows to the app.
 */
(function () {
  const UI = window.RookUI;
  const { h } = UI;
  const stage = document.getElementById('stage');
  UI.state = null;
  UI.crow = new UI.Crow(stage);

  /**
   * How solid the window is and its colour scheme (Settings). Also called while the slider or the wheel is
   * being dragged, with the value under the pointer, so the change is seen before it is kept.
   */
  UI.applyLook = function applyLook(s) {
    const root = document.documentElement;
    const solid = Number.isFinite(s.opacity) ? Math.min(100, Math.max(40, s.opacity)) : 98;
    root.style.setProperty('--panel-alpha', String(solid / 100));
    root.classList.toggle('surface-glass', solid < 95);
    // One dress (dark stone, lit edges); the colour wheel turns its hue. No hue is Rook's own bronze.
    root.classList.add('skin-exile');
    const vars = UI.theme.vars(s.tint, { contrast: s.contrast });
    for (const name of UI.theme.NAMES) {
      if (name in vars) root.style.setProperty(name, vars[name]);
      else root.style.removeProperty(name);
    }
  };

  let firstState = true;
  function applyState(state) {
    UI.state = state;
    // A new install opens on the Getting started guide, until it is finished or put away.
    const opening = firstState && state.settings && state.settings.setupDone === false;
    firstState = false;
    const s = state.settings;
    UI.crow.setSize(s.crowSize);
    // The colours for better and worse: green and red, or blue and orange.
    document.documentElement.classList.toggle('signals-blueorange', s.signals === 'blueorange');
    // The window's background and the contrast: see-through for some, brighter edges and text for TVs.
    UI.applyLook(s);
    // Rook as an overlay that is called up and put away. While put away nothing of his is drawn
    // (the window itself is never hidden: see docs/field-notes.md), but for a moment when he has something to say.
    document.documentElement.classList.toggle('hud-mode', s.presence === 'call');
    document.documentElement.classList.toggle('contrast-high', s.contrast === 'high');
    UI.crow.setPet(s.pet);
    UI.crow.setManner({
      where: state.where,
      wake: s.wake,
      alerts: s.alerts,
      room: s.room,
      frame: s.frame,
    });
    UI.crow.setPerch(s.perch);
    UI.crow.setAsleep(s.chattiness === 'silent');
    const repainted = UI.sprite.setLooks(state.looks); // the list of looks changed: draw him afresh
    UI.crow.setLook(s.look || 'raven', repainted);
    UI.renderPanels();
    if (UI.crow.cardEl) UI.crow._renderCard(); // the card shows live things too (his notes, the list of windows)
    if (opening) UI.openPanel('start'); // (opening a window brings the overlay up: a new install starts with it showing)
  }

  UI.onEvent((event) => {
    if (!event) return;
    if (event.type === 'state') applyState(event.state);
    else if (event.type === 'crow' && UI.state) UI.crow.say(event.actions, event.cursor);
    else if (event.type === 'item') UI.crow.ack(event.ack, event.spoken);
    else if (event.type === 'mood') UI.crow.react(event.mood);
    else if (event.type === 'menu') UI.crow.toggleCard({ pinned: true });
    else if (event.type === 'summon') UI.summon();
    else if (event.type === 'cursor') pointerAt(event.x, event.y);
    else if (event.type === 'pointer-reset') pointerReset();
    else if (event.type === 'tidy') UI.tidy();
    else if (event.type === 'display') {
      // The screen, what Auto means on it, and the size in use: Settings shows them.
      UI.display = event;
      if (UI.crow) UI.crow.relayout();
      if (UI.state) UI.renderPanels();
    }
    else if (event.type === 'notice') UI.notice(event.text, event.tone);
    else if (event.type === 'typing') showTyping(event.on);
  });

  // ------------------------------------------------------------ click-through

  // The overlay window lets clicks fall through to the game. Clicks are only
  // caught while the pointer is over Rook's window or his card, or over Rook
  // himself once he has woken to it (see Crow.pointer): until then a click on
  // him belongs to the game. His line of text never catches anything.
  let interactive = false;
  let lastCursorCheck = 0;
  let hovered = null; // the thing of Rook's under the pointer, if any
  const setInteractive = (flag) => {
    if (flag === interactive) return;
    interactive = flag;
    UI.setInteractive(flag);
    // Fallback mode only (tray menu): the overlay took the keyboard when it
    // was clicked, so hand it back as the pointer leaves Rook's windows.
    if (!flag && UI.state && UI.state.settings.noFocus === false && !typingField && !capture) UI.releaseFocus();
  };
  const settle = () => {
    const onCrow = hovered === UI.crow.el;
    setInteractive(Boolean(hovered) && (!onCrow || UI.crow.awake));
  };
  // Rook woke or settled without the pointer moving: catch or release clicks to match.
  UI.pointerChanged = settle;

  // A button is held on something of Rook's (a drag). Trusted only while fresh:
  // if the game takes the mouse mid-press the release never arrives, and a
  // press remembered for ever would stop Rook looking at the pointer at all.
  let pressedAt = 0;
  const pressed = () => performance.now() - pressedAt < 600;
  document.addEventListener('pointerdown', () => { pressedAt = performance.now(); }, true);
  document.addEventListener('pointermove', (e) => { if (e.buttons !== 0 && pressedAt) pressedAt = performance.now(); }, true);
  const released = () => { pressedAt = 0; };
  document.addEventListener('pointerup', released, true);
  document.addEventListener('pointercancel', released, true);

  /**
   * The app says where the pointer is (see startPointerWatch in main.js). This
   * is what decides whether clicks are caught; mouse movement reaching the
   * page is only a faster second opinion.
   */
  let lastBeat = 0;
  function pointerAt(x, y) {
    if (pressed()) return;
    const now = performance.now();
    if (now - lastCursorCheck > 120) {
      lastCursorCheck = now;
      UI.crow.noticeCursor(x, y);
    }
    const under = document.elementFromPoint(x, y);
    hovered = under && under.closest ? under.closest('[data-hit]') : null;
    UI.crow.pointer(hovered === UI.crow.el);
    settle();
    // Once a second, say again what is wanted, in case the app and the page have drifted apart.
    if (now - lastBeat > 1000) {
      lastBeat = now;
      UI.setInteractive(interactive);
    }
  }

  /** The overlay was shown afresh and lets clicks through again: forget what was under the pointer. */
  function pointerReset() {
    interactive = false;
    hovered = null;
    pressedAt = 0;
    lastBeat = 0;
    UI.crow.pointer(false);
  }
  document.addEventListener('mousemove', (e) => {
    const now = performance.now();
    if (now - lastCursorCheck > 120) {
      lastCursorCheck = now;
      UI.crow.noticeCursor(e.clientX, e.clientY);
    }
    if (e.buttons !== 0 && interactive && pressed()) return; // mid-drag: stay interactive
    hovered = e.target && e.target.closest ? e.target.closest('[data-hit]') : null;
    // A button held down is the game's business (an attack, a drag): he does not wake under it.
    UI.crow.pointer(hovered === UI.crow.el && (e.buttons === 0 || UI.crow.awake));
    settle();
  });
  document.addEventListener('mouseleave', () => {
    hovered = null;
    UI.crow.pointer(false);
    setInteractive(false);
  });

  document.addEventListener('pointerdown', (e) => {
    const inside = e.target.closest && (e.target.closest('.card') || e.target.closest('.crow'));
    if (!inside && UI.crow.cardEl) UI.crow._settle();
  });

  // -------------------------------------------------------------- typing mode

  // Clicking Rook's buttons never takes the keyboard from the game. A text
  // field is the one thing that needs it: the keyboard comes over while the
  // field is in use and goes back when it is left, on Enter, or on Escape.
  //
  // In the app the typing happens in a small box of its own that opens over
  // the field (UI.call('ask.text')): the overlay never takes the keyboard at
  // all. The older way below, where the page's own field is typed in, is only
  // used by the preview page in a browser.
  const FIELD = 'input[type="text"], input[type="number"], input[type="search"], textarea, [data-typing]';
  let typingField = null;
  let banner = null;
  let asking = null; // the field whose typing box is open

  /** Open the typing box for a field, and put what comes back into the field as if it had been typed there. */
  async function askFor(field) {
    if (asking === field) return;
    asking = field;
    field.classList.add('is-asking');
    const r = field.getBoundingClientRect();
    let text = null;
    try {
      text = await UI.call('ask.text', {
        value: field.value,
        label: field.getAttribute('aria-label') || field.getAttribute('placeholder') || '',
        placeholder: field.getAttribute('placeholder') || '',
        kind: field.tagName === 'TEXTAREA' ? 'multiline' : field.type === 'number' ? 'number' : 'text',
        rect: { x: r.left, y: r.top, w: r.width, h: r.height },
      });
    } catch (err) {
      UI.notice(err.message);
    }
    field.classList.remove('is-asking');
    if (asking === field) asking = null;
    if (typeof text === 'string' && field.isConnected && text !== field.value) {
      field.value = text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
    UI.renderPanels(); // anything held back while the box was open is drawn now
  }

  function showTyping(on) {
    if (on) {
      if (typingField && document.activeElement !== typingField) typingField.focus();
      if (!banner) {
        banner = h('div', { class: 'typing-banner', role: 'status' }, 'Typing in Rook. Your keys are not reaching the game. Press Enter or Esc when done, or click anywhere outside the box.');
        stage.appendChild(banner);
      }
    } else {
      if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
      banner = null;
      typingField = null;
      if (capture) {
        // The keyboard went back to the game before a key was chosen.
        const done = capture;
        capture = null;
        done(null);
      }
      const active = document.activeElement;
      if (active && active !== document.body && active.blur) active.blur();
    }
  }

  function stopTyping() {
    if (!typingField) return;
    const field = typingField;
    typingField = null;
    if (field.isConnected && document.activeElement === field) field.blur();
    UI.setTyping(false);
    if (UI.isDemo) showTyping(false);
  }

  /**
   * Leave typing mode now, whatever state it is in. Closing the window,
   * putting Rook away and Escape all go through here, so a text field can
   * never hold the window open or keep it from redrawing.
   */
  UI.typingNow = () => Boolean(typingField || asking);
  /** Whether the typing box is open for a field inside this element. */
  UI.askingIn = (el) => Boolean(asking && el && el.contains(asking));

  UI.stopTyping = function leaveTyping() {
    if (asking && !UI.isDemo) {
      asking = null;
      UI.call('ask.cancel').catch(() => {});
    }
    if (capture) endCapture(null);
    stopTyping();
    const active = document.activeElement;
    if (active && active !== document.body && active.blur) active.blur();
  };

  // If the field in use has lost the keyboard without saying so (the window was
  // hidden and shown, a redraw replaced it), typing mode ends by itself.
  setInterval(() => {
    if (typingField && (!typingField.isConnected || document.activeElement !== typingField)) stopTyping();
  }, 700);

  /**
   * A window redrawn while one of its fields was in use takes the field with
   * it, and a field that has left the page cannot report that it lost focus.
   * Called after every redraw so the keyboard is never left with Rook.
   */
  UI.checkTyping = function checkTyping() {
    if (typingField && !typingField.isConnected) stopTyping();
  };

  document.addEventListener('pointerdown', (e) => {
    const field = e.target.closest ? e.target.closest(FIELD) : null;
    if (field && !UI.isDemo) {
      // In the app: the field never takes the keyboard. Its typing box opens instead.
      e.preventDefault();
      if (!field.disabled && !field.readOnly) askFor(field);
      return;
    }
    if (field) {
      typingField = field;
      UI.setTyping(true);
      if (UI.isDemo) showTyping(true);
    } else if (typingField) {
      // Giving the keyboard back hides and shows the overlay for an instant. Wait
      // until this click has landed on whatever was pressed (a button, the close
      // cross), or the click would be lost and the window would seem stuck.
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        document.removeEventListener('click', later, true);
        stopTyping();
      };
      const later = () => setTimeout(finish, 0);
      document.addEventListener('click', later, true);
      setTimeout(finish, 500);
    }
  }, true);

  // Belt and braces: should a field of the overlay's ever get the page's focus in the app, it gives it up.
  document.addEventListener('focusin', (e) => {
    if (!UI.isDemo && e.target && e.target.matches && e.target.matches(FIELD)) e.target.blur();
  });

  document.addEventListener('focusout', (e) => {
    if (!typingField || e.target !== typingField) return;
    // Focus moving to another field keeps typing mode on.
    setTimeout(() => {
      const next = document.activeElement;
      if (next && next.matches && next.matches(FIELD)) typingField = next;
      else stopTyping();
    }, 0);
  });

  // Choosing a hotkey: borrow the keyboard for one key press.
  let capture = null;
  const KEY_NAMES = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', '+': 'Plus' };

  /** Wait for the next key combination and hand it over as "Alt+Shift+R"; null if cancelled. */
  UI.captureKeys = function captureKeys(callback, near) {
    if (!UI.isDemo) {
      // In the app the key press is taken by the typing box, not by the overlay.
      const r = near && near.getBoundingClientRect ? near.getBoundingClientRect() : { left: 40, top: 80, width: 260, height: 30 };
      UI.call('ask.text', { kind: 'keys', label: 'Press the new key combination', rect: { x: r.left, y: r.top, w: 260, h: r.height } })
        .then((keys) => callback(keys || null), () => callback(null));
      return;
    }
    capture = callback;
    UI.setTyping(true);
    if (UI.isDemo) showTyping(true);
  };

  function endCapture(result) {
    const done = capture;
    capture = null;
    UI.setTyping(false);
    if (UI.isDemo) showTyping(false);
    if (done) done(result);
  }

  document.addEventListener('keydown', (e) => {
    if (!capture) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      endCapture(null);
      return;
    }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return; // wait for the real key
    let key = KEY_NAMES[e.key] || e.key;
    if (key.length === 1) key = key.toUpperCase();
    const isFunctionKey = /^F\d{1,2}$/.test(key);
    const mods = [e.ctrlKey ? 'Ctrl' : null, e.altKey ? 'Alt' : null, e.shiftKey ? 'Shift' : null].filter(Boolean);
    if (!/^([A-Z0-9]|F\d{1,2}|Space|Tab|Up|Down|Left|Right|Home|End|PageUp|PageDown|Insert|Delete|Plus)$/.test(key)) return;
    if (!mods.length && !isFunctionKey) {
      UI.notice('Hold Ctrl, Alt or Shift with the key, or use a function key, so the hotkey does not collide with typing.');
      return;
    }
    endCapture([...mods, key].join('+'));
  }, true);

  /** The key combination of a key press, written the way hotkeys are stored ("Shift+Tab"). */
  function comboOf(e) {
    let key = KEY_NAMES[e.key] || e.key;
    if (key.length === 1) key = key.toUpperCase();
    return [e.ctrlKey ? 'Ctrl' : null, e.altKey ? 'Alt' : null, e.shiftKey ? 'Shift' : null, key].filter(Boolean).join('+');
  }

  document.addEventListener('keydown', (e) => {
    // While Rook has the keyboard his hotkeys are switched off in Windows (so
    // one can be chosen, and so Tab works in a field); the summon key is
    // answered here instead, and always puts everything away.
    const hotkeys = UI.state && UI.state.settings.hotkeys;
    if (!capture && hotkeys && hotkeys.summon && comboOf(e) === hotkeys.summon) {
      e.preventDefault();
      UI.stopTyping();
      UI.summon();
      return;
    }
    if (e.key === 'Escape') {
      if (typingField) {
        stopTyping();
        return;
      }
      if (UI.crow.cardEl) UI.crow._settle();
      else UI.closeTopPanel();
      UI.releaseFocus();
    } else if (e.key === 'Enter' && typingField && typingField.tagName !== 'TEXTAREA' && !typingField.dataset.typing) {
      typingField.blur(); // commits the value
      stopTyping();
    }
  });

  UI.call('state')
    .then(applyState)
    .catch((err) => UI.notice(`Rook could not start: ${err.message}`));
})();
