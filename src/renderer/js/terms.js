'use strict';

/**
 * Game words explained on hover (data/glossary.json): the first time a word shows in a window it gets a dotted
 * underline, and resting the pointer on it says what it means in one plain sentence. Once in a window is
 * enough; the same word further down is left alone, so a page is not a field of dots.
 *
 * The matching is plain code with no page in it, so it is tested with the rest (test/terms.test.js).
 */
(function (root, factory) {
  const made = factory();
  if (typeof module === 'object' && module.exports) module.exports = made;
  if (root && root.RookUI) made.attach(root.RookUI, root.document);
})(typeof window !== 'undefined' ? window : null, function () {
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /**
   * @param {Array<{term: string, also?: string[], exact?: boolean, say: string}>} terms
   * @returns {Array<{id: string, say: string, find: RegExp}>} longest spellings first, so "Exalted Orb" wins over "Orb"
   */
  function compile(terms) {
    const out = [];
    for (const t of Array.isArray(terms) ? terms : []) {
      if (!t || typeof t.term !== 'string' || typeof t.say !== 'string' || !t.term.trim() || !t.say.trim()) continue;
      const words = [t.term, ...(Array.isArray(t.also) ? t.also.filter((a) => typeof a === 'string' && a.trim()) : [])];
      for (const word of words) {
        // Whole words only: "Life" is not found in "Lifetime", nor "Rare" in "Rarely".
        out.push({ id: t.term, say: t.say, len: word.length, find: new RegExp(`(^|[^A-Za-z0-9])(${escape(word)})(?![A-Za-z0-9])`, t.exact ? '' : 'i') });
      }
    }
    return out.sort((a, b) => b.len - a.len);
  }

  /**
   * The first word in `text` that has an explanation and has not been used yet in this window.
   * @returns {null|{at: number, length: number, id: string, say: string}} the earliest in the text; of two at one place, the longest
   */
  function find(text, compiled, used) {
    let best = null;
    for (const c of compiled) {
      if (used && used.has(c.id)) continue;
      const m = c.find.exec(text);
      if (!m) continue;
      const at = m.index + m[1].length;
      if (!best || at < best.at) best = { at, length: m[2].length, id: c.id, say: c.say };
    }
    return best;
  }

  /** Where a word is never marked: inside something pressed or typed in, or something that already explains itself on hover. */
  const SKIP = 'button, a, input, textarea, select, option, [title], .term, .item, .listing-name, .panel-head, h2, h3, summary, label';

  function attach(UI, document) {
    let compiled = [];
    let source = null;
    /** Mark each explained word once in a freshly drawn window body. */
    UI.markTerms = function markTerms(body, glossary) {
      if (!glossary || !glossary.length || !document.createTreeWalker) return;
      if (glossary !== source) { source = glossary; compiled = compile(glossary); }
      const used = new Set();
      const walker = document.createTreeWalker(body, 4 /* text */);
      const nodes = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
      for (const node of nodes) {
        if (used.size >= compiled.length) break;
        const parent = node.parentElement;
        if (!parent || parent.closest(SKIP)) continue;
        const text = node.nodeValue;
        if (!text || text.length < 4) continue;
        const hit = find(text, compiled, used);
        if (!hit) continue;
        used.add(hit.id);
        const after = node.splitText(hit.at);
        after.splitText(hit.length);
        const mark = document.createElement('abbr');
        mark.className = 'term';
        mark.title = hit.say;
        mark.tabIndex = 0; // reachable without a pointer; the sentence is its accessible description
        after.parentNode.replaceChild(mark, after);
        mark.appendChild(after);
      }
    };
  }

  return { compile, find, attach };
});
