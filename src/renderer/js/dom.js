'use strict';

/**
 * Small DOM helpers. Everything on screen is built with these, so text from
 * outside (item names, seller names, log text) only ever reaches the page as
 * text, never as markup.
 */
(function () {
  const UI = (window.RookUI = window.RookUI || {});

  /**
   * h('button', { class: 'btn', onclick: fn }, 'Label')
   * Attributes starting with "on" are listeners; "data" takes an object;
   * everything else is set as an attribute. Children may be nodes, strings,
   * numbers, arrays, or null (skipped).
   */
  UI.h = function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [name, value] of Object.entries(attrs)) {
        if (value === null || value === undefined || value === false) continue;
        if (name.startsWith('on') && typeof value === 'function') el.addEventListener(name.slice(2), value);
        else if (name === 'class') el.className = value;
        else if (name === 'data') for (const [k, v] of Object.entries(value)) el.dataset[k] = v;
        else if (name === 'value') el.value = value;
        else if (name === 'checked') el.checked = Boolean(value);
        else if (name === 'disabled') el.disabled = Boolean(value);
        else if (name === 'selected') el.selected = Boolean(value);
        else el.setAttribute(name, value === true ? '' : String(value));
      }
    }
    UI.append(el, children);
    return el;
  };

  UI.append = function append(el, children) {
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue;
      if (Array.isArray(child)) UI.append(el, child);
      else if (child instanceof Node) el.appendChild(child);
      else el.appendChild(document.createTextNode(String(child)));
    }
    return el;
  };

  UI.clear = function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
  };

  UI.signed = function signed(n, unit) {
    const v = Math.round(n * 10) / 10;
    return `${v > 0 ? '+' : ''}${v}${unit || ''}`;
  };

  UI.plural = function plural(n, one, many) {
    return `${n} ${n === 1 ? one : many || `${one}s`}`;
  };

  UI.clamp = function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  };

  /**
   * The keys that get an item to Rook: the game's own copy and, when he reads the clipboard only
   * on a press of his key, that key after it. `plain` is for the game's Ctrl+C (no Prefix and Suffix detail).
   */
  UI.copyKeys = function copyKeys(state, plain) {
    const copy = plain ? 'Ctrl+C' : 'Ctrl+Alt+C';
    const s = (state && state.settings) || {};
    const key = s.hotkeys && s.hotkeys.readClipboard;
    // The one-key way: his key does both, and always copies with the Prefix and Suffix detail.
    if (s.clipboardMode === 'one') return (s.hotkeys && s.hotkeys.copyRead) || 'Ctrl+C';
    return s.clipboardMode === 'key' && key ? `${copy}, then ${key}` : copy;
  };

  /** Whether the player is on the Simple stage: one thing at a time, the rest a press away. */
  UI.isSimple = function isSimple(state) {
    return Boolean(state && state.settings && state.settings.preset === 'simple');
  };

  UI.rarityClass = function rarityClass(rarity) {
    const r = String(rarity || '').toLowerCase();
    return ['normal', 'magic', 'rare', 'unique'].includes(r) ? `rarity-${r}` : 'rarity-normal';
  };

  /** "3 minutes ago" for a timestamp or ISO date. */
  UI.ago = function ago(when) {
    const t = typeof when === 'number' ? when : Date.parse(when);
    if (!Number.isFinite(t)) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 90) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} minutes ago`;
    if (s < 5400) return 'an hour ago';
    if (s < 86400 * 2) return `${Math.round(s / 3600)} hours ago`;
    return `${Math.round(s / 86400)} days ago`;
  };

  UI.reducedMotion = function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  };
})();
