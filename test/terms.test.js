'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compile, find } = require('../src/renderer/js/terms.js');
const glossary = require('../data/glossary.json');

test('terms: the first explained word in a text is found, whole words only, longest spelling first', () => {
  const c = compile(glossary.terms);
  const at = (text, used) => { const hit = find(text, c, used); return hit ? text.slice(hit.at, hit.at + hit.length) : null; };
  assert.equal(at('Costs 3 Exalted Orbs today.'), 'Exalted Orbs');
  assert.equal(at('Your Life is low and your Resistances are worse.'), 'Life');
  assert.equal(at('Your Life is low and your Resistances are worse.', new Set(['Life'])), 'Resistances');
  assert.equal(at('A Lifetime of rarely seen things.'), null, 'not inside longer words, and not in ordinary lower case');
  assert.equal(at('It is rare to see one.'), null, 'a word that is also plain English needs its capital');
  assert.equal(at('Makes it Rare and adds a Modifier.'), 'Rare');
  assert.equal(at('instant buyout listings'), 'instant buyout', 'names that are never plain English match in any case');
  assert.equal(find('One Suffix is free.', c).id, 'Prefix', 'Suffix is explained with Prefix, once for the pair');
  // More than one in a sentence: each is found in turn as the ones before it are used up.
  const used = new Set();
  const seen = [];
  for (let hit = find('Instant Buyout and In Person listings.', c, used); hit; hit = find('Instant Buyout and In Person listings.', c, used)) { used.add(hit.id); seen.push(hit.id); }
  assert.deepEqual(seen, ['Instant Buyout', 'In Person']);
});

test('terms: the glossary is sound', () => {
  assert.ok(glossary.terms.length >= 20);
  const seen = new Set();
  for (const t of glossary.terms) {
    assert.equal(typeof t.term, 'string');
    assert.ok(!seen.has(t.term.toLowerCase()), `${t.term} is listed once`);
    seen.add(t.term.toLowerCase());
    const words = t.say.split(/\s+/).length;
    assert.ok(words >= 3 && words <= 24, `${t.term}: one plain sentence or two (${words} words)`);
    assert.doesNotMatch(t.say, /%\s*chance|odds|probab/i, `${t.term}: never odds`);
  }
  // Broken entries are passed over, not thrown on.
  assert.equal(compile([null, { term: '', say: 'x' }, { term: 'Life' }, { term: 'Life', say: 'Your health.' }]).length, 1);
});
