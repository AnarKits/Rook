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

  /** An on/off switch with its label. */
  UI.toggle = function toggle({ label, hint, checked, onChange }) {
    return h('button', { class: `switch${checked ? ' is-on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(Boolean(checked)), onclick: () => onChange(!checked) },
      h('span', { class: 'switch-track', 'aria-hidden': 'true' }, h('span', { class: 'switch-knob' })),
      h('span', { class: 'switch-text' }, h('span', { class: 'switch-label' }, label), hint ? h('span', { class: 'switch-hint' }, hint) : null),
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
      h('p', { class: 'small' }, 'Open your character sheet in game (press C) and type what it shows. A Resistance can be below zero: type -10 for that. If one shows a second figure in brackets, type the one in brackets.'),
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
        h('span', { class: 'muted small' }, 'Rook keeps these on this PC only.'),
        // Another character is a fresh start: what Rook was shown of the last one's gear does not carry over.
        b ? h('button', { class: 'link', type: 'button', onclick: async () => { UI.typedDraft = null; await UI.run('build.forget'); redraw(); } }, 'These are for another character') : null),
    );
  };

  /** A label on the left, a control on the right, and an optional line of help under the control. */
  UI.fieldRow = function fieldRow(label, control, hint) {
    return h('div', { class: 'field-row' },
      h('div', { class: 'field-row-label' }, label),
      h('div', { class: 'field-row-control' }, control, hint ? h('p', { class: 'field-row-hint' }, hint) : null),
    );
  };
})();
