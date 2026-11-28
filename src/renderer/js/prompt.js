'use strict';

/**
 * Rook's typing box. One field (or, for a hotkey, one key press), then done:
 * Enter keeps what was typed, Esc leaves things as they were, and clicking
 * away keeps it too (the app sees to that from what was last reported).
 */
(function () {
  const api = window.rookPrompt;
  const KEY_NAMES = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', '+': 'Plus' };
  const MODIFIERS = ['Control', 'Alt', 'Shift', 'Meta'];

  api.onInit((opts) => {
    const o = opts || {};
    const slot = document.getElementById('slot');
    document.getElementById('label').textContent = o.label || 'Type here';
    const hint = document.getElementById('hint');

    if (o.kind === 'keys') {
      const box = document.createElement('div');
      box.className = 'keys';
      box.textContent = 'Press the keys now';
      slot.appendChild(box);
      hint.textContent = 'Use Ctrl, Alt or Shift with another key. Esc cancels.';
      window.addEventListener('keydown', (e) => {
        e.preventDefault();
        if (e.key === 'Escape') return api.done(null);
        if (MODIFIERS.includes(e.key)) return undefined;
        if (!e.ctrlKey && !e.altKey && !e.shiftKey) {
          box.textContent = 'Hold Ctrl, Alt or Shift as well';
          return undefined;
        }
        let key = KEY_NAMES[e.key] || e.key;
        if (key.length === 1) key = key.toUpperCase();
        return api.done([e.ctrlKey ? 'Ctrl' : null, e.altKey ? 'Alt' : null, e.shiftKey ? 'Shift' : null, key].filter(Boolean).join('+'));
      });
      window.focus();
      return;
    }

    const many = o.kind === 'multiline';
    const field = document.createElement(many ? 'textarea' : 'input');
    field.id = 'field';
    if (!many) field.type = 'text';
    if (o.kind === 'number') field.inputMode = 'decimal';
    field.spellcheck = false;
    field.value = o.value || '';
    if (o.placeholder) field.placeholder = o.placeholder;
    slot.appendChild(field);
    hint.textContent = many ? 'Ctrl+V to paste. Ctrl+Enter when done, Esc to cancel.' : 'Enter when done, Esc to cancel.';
    field.addEventListener('input', () => api.value(field.value));
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        api.done(null);
      } else if (e.key === 'Enter' && (!many || e.ctrlKey)) {
        e.preventDefault();
        api.done(field.value);
      }
    });
    field.focus();
    field.select();
  });
  api.ready();
})();
