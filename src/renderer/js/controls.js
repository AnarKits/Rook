'use strict';

/**
 * The controls Rook's windows are built from.
 *
 * Everything here works with the mouse alone. The overlay never takes the
 * keyboard away from the game, so there are no drop-down lists that need
 * focus and nothing has to be typed: numbers have − and + buttons (hold one
 * to keep going), and choices are rows of buttons. Where typing is still
 * handy (an exact number, a filter word), clicking the field switches on
 * typing mode for as long as the field is in use (see app.js).
 */
(function () {
  const UI = window.RookUI;
  const { h } = UI;

  /** A row of buttons where exactly one is chosen. */
  UI.segmented = function segmented({ label, options, value, onPick, small }) {
    return h('div', { class: `seg${small ? ' seg-small' : ''}`, role: 'radiogroup', 'aria-label': label },
      options.map((o) =>
        h('button', {
          class: `seg-btn${o.id === value ? ' is-on' : ''}`,
          type: 'button',
          role: 'radio',
          'aria-checked': String(o.id === value),
          title: o.hint || null,
          onclick: () => {
            if (o.id !== value) onPick(o.id);
          },
        }, o.label),
      ),
    );
  };

  /** An on/off switch with its label; what it does is behind a "?" beside the label. */
  UI.toggle = function toggle({ label, hint, checked, onChange }) {
    return h('button', { class: `switch${checked ? ' is-on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(Boolean(checked)), onclick: () => onChange(!checked) },
      h('span', { class: 'switch-track', 'aria-hidden': 'true' }, h('span', { class: 'switch-knob' })),
      h('span', { class: 'switch-text' }, h('span', { class: 'switch-label' }, label, UI.help(hint, label))),
    );
  };

  /** A small on/off chip, for filters. */
  UI.chipToggle = function chipToggle(label, on, onClick) {
    return h('button', { class: `chip-toggle${on ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(Boolean(on)), onclick: onClick }, label);
  };

  function tidy(n) {
    return Math.round(n * 100) / 100;
  }

  /**
   * A number with − and + buttons. Hold a button to keep stepping; the new
   * value is sent once, when the button is let go. The number itself can be
   * clicked and typed over.
   *
   * @param {object} o
   * @param {string} o.label what the number is, for screen readers
   * @param {number} o.value
   * @param {number} [o.min]
   * @param {number} [o.max]
   * @param {(value: number) => number} [o.stepFor] step size for a given value (default 1)
   * @param {(value: number) => void} o.onChange
   * @param {string} [o.unit] text shown after the number
   */
  UI.stepper = function stepper(o) {
    const min = Number.isFinite(o.min) ? o.min : -Infinity;
    const max = Number.isFinite(o.max) ? o.max : Infinity;
    const stepFor = o.stepFor || (() => 1);
    let value = Number.isFinite(o.value) ? o.value : 0;
    let sent = value;
    let hold = null;

    const input = h('input', {
      class: 'stepper-value',
      type: 'text',
      inputmode: 'decimal',
      spellcheck: 'false',
      'aria-label': o.label,
      value: String(tidy(value)),
    });
    const commit = () => {
      if (value !== sent) {
        sent = value;
        o.onChange(value);
      }
    };
    const set = (next) => {
      value = tidy(Math.min(max, Math.max(min, next)));
      input.value = String(value);
    };
    const nudge = (direction) => {
      const step = stepFor(direction > 0 ? value : value - 1e-9);
      set(value + direction * step);
    };
    const stop = () => {
      if (!hold) return;
      clearTimeout(hold.wait);
      clearInterval(hold.repeat);
      hold = null;
      commit();
    };
    const button = (direction, text, name) => {
      const el = h('button', { class: 'stepper-btn', type: 'button', 'aria-label': `${name} ${o.label}` }, text);
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        nudge(direction);
        hold = { wait: setTimeout(() => { hold.repeat = setInterval(() => nudge(direction), 70); }, 380), repeat: null };
        el.setPointerCapture(e.pointerId);
      });
      el.addEventListener('pointerup', stop);
      el.addEventListener('pointercancel', stop);
      el.addEventListener('lostpointercapture', stop);
      // Keyboard (in typing mode): Enter or Space steps once.
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          nudge(direction);
          commit();
        }
      });
      return el;
    };
    input.addEventListener('change', () => {
      const typed = Number(String(input.value).replace(',', '.'));
      if (Number.isFinite(typed)) set(typed);
      else input.value = String(value);
      commit();
    });

    return h('span', { class: `stepper${o.wide ? ' stepper-wide' : ''}` },
      button(-1, '−', 'Lower'),
      input,
      button(1, '+', 'Raise'),
      o.unit ? h('span', { class: 'stepper-unit' }, o.unit) : null,
    );
  };

  /**
   * A choice from a longer list, shown as a button that opens the list in
   * place (no pop-up window, nothing that needs the keyboard).
   */
  UI.picker = function picker({ label, value, options, onPick, placeholder, open, onToggle }) {
    const current = options.find((o) => o.id === value);
    const list = open
      ? h('div', { class: 'picker-list', role: 'listbox', 'aria-label': label },
          options.map((o) =>
            h('button', {
              class: `picker-option${o.id === value ? ' is-on' : ''}`,
              type: 'button',
              role: 'option',
              'aria-selected': String(o.id === value),
              onclick: () => onPick(o.id),
            }, o.label),
          ),
        )
      : null;
    return h('div', { class: `picker${open ? ' is-open' : ''}` },
      h('button', { class: 'picker-button', type: 'button', 'aria-expanded': String(Boolean(open)), 'aria-label': `${label}: ${current ? current.label : placeholder || 'not chosen'}`, onclick: () => onToggle(!open) },
        h('span', { class: 'picker-value' }, current ? current.label : placeholder || 'Choose'),
        h('span', { class: 'picker-caret', 'aria-hidden': 'true' }, open ? '▴' : '▾'),
      ),
      list,
    );
  };

  /**
   * The start without Path of Building: a few numbers read off the character sheet in game. What is typed is
   * kept beside the page (not in a window's own memory), so it survives a redraw and moving between windows.
   * @param {object} state
   * @param {() => void} redraw
   */
  UI.typedForm = function typedForm(state, redraw) {
    const b = state.build && state.build.typed ? state.build : null;
    const d = (UI.typedDraft = UI.typedDraft || {
      level: b ? b.character.level : state.level || '',
      life: b ? b.stats.Life : '',
      fire: b ? b.stats.FireResist : '',
      cold: b ? b.stats.ColdResist : '',
      lightning: b ? b.stats.LightningResist : '',
      style: state.style || null,
    });
    const field = (key, label, placeholder) =>
      h('label', { class: 'typed-field' },
        h('span', { class: 'typed-label' }, label),
        h('input', { class: 'typed-input', type: 'text', inputmode: 'numeric', spellcheck: 'false', autocomplete: 'off', placeholder, value: String(d[key] === null || d[key] === undefined ? '' : d[key]), oninput: (e) => { d[key] = e.target.value; } }));
    const send = async () => {
      d.error = null;
      d.busy = true;
      redraw();
      try {
        await UI.call('build.type', { level: d.level, life: d.life, fire: d.fire, cold: d.cold, lightning: d.lightning, style: d.style });
        UI.typedDraft = null;
      } catch (err) {
        d.error = (err && err.message) || 'That did not work. Check the numbers and try again.';
      }
      d.busy = false;
      redraw();
    };
    return h('div', { class: 'typed' },
      h('p', { class: 'small' }, 'Type what your character sheet shows (press C in game). Below zero is fine: type -10. If a Resistance shows a figure in brackets, type that one.'),
      h('div', { class: 'typed-grid' },
        field('level', 'Level', '22'),
        field('life', 'Life', '600'),
        field('fire', 'Fire Resistance', '10'),
        field('cold', 'Cold Resistance', '-5'),
        field('lightning', 'Lightning Resistance', '30'),
      ),
      UI.fieldRow('You fight with', UI.segmented({
        label: 'How you deal damage',
        options: [{ id: 'attack', label: 'A weapon' }, { id: 'spell', label: 'Spells' }, { id: 'minion', label: 'Minions' }],
        value: d.style,
        onPick: (id) => { d.style = id; redraw(); },
      })),
      d.error ? h('p', { class: 'box box-warn', role: 'alert' }, d.error) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-primary', type: 'button', disabled: Boolean(d.busy), onclick: send }, b ? 'Update my numbers' : 'That is my character'),
        h('span', { class: 'muted small' }, 'Kept on this PC only.'),
        // Another character is a fresh start: what Rook was shown of the last one's gear does not carry over.
        b ? h('button', { class: 'link', type: 'button', onclick: async () => { UI.typedDraft = null; await UI.run('build.forget'); redraw(); } }, 'These are for another character') : null),
    );
  };

  /**
   * "Use the build I follow in game": the build files of the game's own Build Planner, found when the button is
   * pressed (never before, never on a timer), and one read when it is chosen. Kept beside the page, like the typed
   * numbers, so it is the same in Getting started and in the Gear checker.
   * @param {object} state
   * @param {() => void} redraw
   */
  UI.planPicker = function planPicker(state, redraw) {
    const d = (UI.planDraft = UI.planDraft || { open: false, files: null, error: null, busy: false });
    const plan = state.plan;
    const look = async () => {
      d.open = true;
      d.busy = true;
      d.error = null;
      redraw();
      try {
        const found = await UI.call('plan.files');
        d.files = (found && found.files) || [];
      } catch (err) {
        d.files = [];
        d.error = (err && err.message) || 'Rook could not look in the folder.';
      }
      d.busy = false;
      redraw();
    };
    const use = async (command, path) => {
      d.busy = true;
      d.error = null;
      redraw();
      try {
        const r = await UI.call(command, path);
        if (r) { d.open = false; d.files = null; }
      } catch (err) {
        d.error = (err && err.message) || 'That file could not be read.';
      }
      d.busy = false;
      redraw();
    };
    const files = d.files || [];
    return h('div', { class: 'followed-pick' },
      plan
        ? h('p', { class: 'box box-ok' }, `${plan.title}.`, plan.leads && plan.mainSkill ? ` Rook takes ${plan.mainSkill} for its main skill.` : '', plan.leads ? '' : ' Path of Building says what your character has; this adds the author’s notes on each slot.')
        : null,
      plan && plan.stale ? h('p', { class: 'muted small' }, plan.stale) : null,
      d.open
        ? [
            h('p', { class: 'small' }, 'A build file from a guide site, the kind the game’s own Build Planner shows. Rook reads it once and never changes it. It is the plan, not your character.'),
            d.busy && !d.files
              ? h('p', { class: 'muted small' }, 'Looking in the Build Planner’s folder.')
              : files.length
                ? h('ul', { class: 'files' }, files.slice(0, 5).map((f) =>
                    h('li', null, h('button', { class: 'file', type: 'button', disabled: Boolean(d.busy), onclick: () => use('plan.use', f.path) },
                      h('span', { class: 'file-name' }, f.name),
                      h('span', { class: 'file-when' }, [f.folder || null, `saved ${UI.ago(f.at)}`].filter(Boolean).join(', ')),
                    ))))
                : h('p', { class: 'muted small' }, 'No build files in Documents, My Games, Path of Exile 2, BuildPlanner. Most guide sites can export one (look for “Export to game” or a .build download); put it in that folder.'),
            d.error ? h('p', { class: 'box box-warn', role: 'alert' }, d.error) : null,
            h('div', { class: 'row' },
              h('button', { class: 'link', type: 'button', disabled: Boolean(d.busy), onclick: () => use('plan.pick') }, 'Choose a file'),
              h('button', { class: 'link', type: 'button', disabled: Boolean(d.busy), onclick: look }, 'Look again'),
              h('button', { class: 'link', type: 'button', onclick: () => { d.open = false; redraw(); } }, 'Close'),
            ),
          ]
        : h('div', { class: 'row' },
            h('button', { class: plan ? 'link' : 'btn btn-small', type: 'button', onclick: look }, plan ? 'Follow another build file' : 'Use the build I follow in game'),
            plan ? h('button', { class: 'link', type: 'button', onclick: async () => { await UI.run('plan.forget'); redraw(); } }, 'Stop following it') : null,
          ),
    );
  };

  /**
   * A slider: press anywhere on the track or drag along it (mouse alone, nothing typed). `onInput` is told the
   * value under the pointer as it moves, to show the change; `onChange` is told once, when the button is let go.
   * @param {{label: string, value: number, min: number, max: number, step?: number, unit?: string, onInput?: (v: number) => void, onChange: (v: number) => void}} o
   */
  UI.slider = function slider(o) {
    const step = o.step || 1;
    let value = UI.clamp(Number.isFinite(o.value) ? o.value : o.min, o.min, o.max);
    const knob = h('span', { class: 'slider-knob' });
    const said = h('span', { class: 'slider-value' });
    const track = h('div', { class: 'slider-track', role: 'slider', tabindex: '0', 'aria-label': o.label, 'aria-valuemin': String(o.min), 'aria-valuemax': String(o.max) }, knob);
    const show = () => {
      knob.style.left = `${((value - o.min) / (o.max - o.min)) * 100}%`;
      said.textContent = `${value}${o.unit || ''}`;
      track.setAttribute('aria-valuenow', String(value));
    };
    const at = (e) => {
      const box = track.getBoundingClientRect();
      const share = UI.clamp((e.clientX - box.left) / Math.max(1, box.width), 0, 1);
      value = UI.clamp(Math.round((o.min + share * (o.max - o.min)) / step) * step, o.min, o.max);
      show();
      if (o.onInput) o.onInput(value);
    };
    let held = false;
    track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      held = true;
      try { track.setPointerCapture(e.pointerId); } catch (_) { /* the pointer has already gone */ }
      at(e);
    });
    track.addEventListener('pointermove', (e) => { if (held) at(e); });
    const end = () => { if (!held) return; held = false; o.onChange(value); };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    track.addEventListener('lostpointercapture', end);
    // Keyboard (in typing mode): the arrow keys step once.
    track.addEventListener('keydown', (e) => {
      const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
      if (!by) return;
      e.preventDefault();
      value = UI.clamp(value + by, o.min, o.max);
      show();
      if (o.onInput) o.onInput(value);
      o.onChange(value);
    });
    show();
    return h('div', { class: 'slider' }, track, said);
  };

  /**
   * A colour wheel: press or drag on the ring to pick a hue. The middle shows the scheme as it would be.
   * @param {{label: string, value: number|null, onInput?: (hue: number) => void, onChange: (hue: number) => void}} o
   */
  UI.colourWheel = function colourWheel(o) {
    const dot = h('span', { class: 'wheel-dot' });
    const middle = h('span', { class: 'wheel-middle' }, 'Rook');
    const wheel = h('div', { class: 'wheel', role: 'slider', tabindex: '0', 'aria-label': o.label, 'aria-valuemin': '0', 'aria-valuemax': '359' }, middle, dot);
    let hue = Number.isFinite(o.value) ? o.value : UI.theme.OWN_HUE;
    const show = () => {
      const a = ((hue - 90) * Math.PI) / 180;
      // On the ring, halfway between its outer edge and the middle.
      dot.style.left = `${50 + Math.cos(a) * 41}%`;
      dot.style.top = `${50 + Math.sin(a) * 41}%`;
      dot.style.background = `hsl(${hue}, 45%, 58%)`;
      wheel.setAttribute('aria-valuenow', String(hue));
    };
    const at = (e) => {
      const box = wheel.getBoundingClientRect();
      hue = UI.theme.hueAt(e.clientX, e.clientY, box.left + box.width / 2, box.top + box.height / 2);
      show();
      if (o.onInput) o.onInput(hue);
    };
    let held = false;
    wheel.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      held = true;
      try { wheel.setPointerCapture(e.pointerId); } catch (_) { /* the pointer has already gone */ }
      at(e);
    });
    wheel.addEventListener('pointermove', (e) => { if (held) at(e); });
    const end = () => { if (!held) return; held = false; o.onChange(hue); };
    wheel.addEventListener('pointerup', end);
    wheel.addEventListener('pointercancel', end);
    wheel.addEventListener('lostpointercapture', end);
    wheel.addEventListener('keydown', (e) => {
      const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : 0;
      if (!by) return;
      e.preventDefault();
      hue = (hue + by + 360) % 360;
      show();
      if (o.onInput) o.onInput(hue);
      o.onChange(hue);
    });
    show();
    return wheel;
  };

  // ---- The "?" mark: how to use a thing, said only when asked for.
  // One bubble for the whole page, shown beside whichever mark the pointer rests on. A click pins it (for a
  // touch screen, or to read it without holding still); a click anywhere else, a scroll or Escape puts it away.
  let bubble = null;
  let helpAt = null;
  let helpPinned = false;

  function hideHelp() {
    if (helpAt) helpAt.classList.remove('is-open');
    helpAt = null;
    helpPinned = false;
    if (bubble) bubble.hidden = true;
  }

  function showHelp(mark, text) {
    if (!bubble) {
      bubble = h('div', { class: 'howto-bubble', role: 'tooltip', hidden: true });
      document.body.appendChild(bubble);
      document.addEventListener('pointerdown', (e) => { if (helpAt && !helpAt.contains(e.target)) hideHelp(); }, true);
      document.addEventListener('scroll', hideHelp, true);
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideHelp(); });
      // A window drawn again takes the mark away under the pointer: the bubble goes with it.
      new MutationObserver(() => { if (helpAt && !helpAt.isConnected) hideHelp(); }).observe(document.body, { childList: true, subtree: true });
    }
    if (helpAt && helpAt !== mark) helpAt.classList.remove('is-open');
    helpAt = mark;
    mark.classList.add('is-open');
    bubble.textContent = text;
    bubble.hidden = false;
    // Under the mark where there is room, over it where there is not; never off the screen.
    const at = mark.getBoundingClientRect();
    const size = bubble.getBoundingClientRect();
    const edge = 8;
    const left = Math.min(Math.max(edge, at.left + at.width / 2 - size.width / 2), window.innerWidth - size.width - edge);
    const under = at.bottom + 6;
    const top = under + size.height + edge <= window.innerHeight ? under : Math.max(edge, at.top - 6 - size.height);
    bubble.style.left = `${Math.round(left)}px`;
    bubble.style.top = `${Math.round(top)}px`;
  }

  /**
   * A small "?" that says how to use the thing beside it.
   * @param {string} text the how-to, a sentence or two
   * @param {string} [about] what it is about, for screen readers ("Price it")
   */
  UI.help = function help(text, about) {
    if (!text) return null;
    const mark = h('span', { class: 'howto', role: 'button', tabindex: '0', 'aria-label': `${about ? `How to use ${about}` : 'How this works'}: ${text}` }, '?');
    mark.addEventListener('pointerenter', () => { if (!helpPinned) showHelp(mark, text); });
    mark.addEventListener('pointerleave', () => { if (!helpPinned) hideHelp(); });
    mark.addEventListener('focus', () => { if (!helpPinned) showHelp(mark, text); });
    mark.addEventListener('blur', () => { if (!helpPinned) hideHelp(); });
    // Inside a switch or a heading that takes a press, the press is the mark's own.
    mark.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (helpPinned && helpAt === mark) { hideHelp(); return; }
      showHelp(mark, text);
      helpPinned = true;
    });
    mark.addEventListener('pointerdown', (e) => e.stopPropagation());
    mark.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mark.click(); } });
    return mark;
  };

  /** A section's heading, with a "?" beside it when there is something to say about using it. */
  UI.heading = function heading(text, help, cls) {
    return h('h3', { class: cls || 'section-title', data: { title: text } }, text, UI.help(help, text));
  };

  /** A label on the left with its "?" when there is a how-to, and a control on the right. */
  UI.fieldRow = function fieldRow(label, control, hint) {
    return h('div', { class: 'field-row' },
      h('div', { class: 'field-row-label' }, label, UI.help(hint, label)),
      h('div', { class: 'field-row-control' }, control),
    );
  };
})();
