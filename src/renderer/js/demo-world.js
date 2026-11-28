'use strict';

/**
 * The backdrop for the preview page: a plain dark scene with two "items on
 * the ground" to tap and a row of buttons that act out game events. It is a
 * stand-in for the game so the overlay has something to sit on top of; it is
 * deliberately not a picture of the game.
 *
 * Two faint lines mark the middle of the screen that Rook leaves to the game.
 *
 * The real app never loads this file.
 */
(function () {
  const demo = window.rookDemo;
  const UI = window.RookUI;
  if (!demo || !UI) return;
  const { h } = UI;

  const pointOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
  };

  const loot = (label, rarity, name, hint) =>
    h('button', {
      class: `loot loot-${rarity}`,
      type: 'button',
      title: hint,
      onclick: (e) => demo.play(name, pointOf(e.currentTarget)),
    }, label);

  const act = (label, name) => h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => demo.play(name) }, label);

  const whereLine = h('span', { class: 'demo-where' });
  const leave = act('Walk out of town', 'zone');
  const back = act('Go back to town', 'town');
  const edges = [h('div', { class: 'demo-edge demo-edge-left' }), h('div', { class: 'demo-edge demo-edge-right' })];
  const middle = h('p', { class: 'demo-middle' }, 'The middle of the screen is the game’s. Rook and his window keep to the edges.');

  const world = h('div', { id: 'demo-world' },
    h('p', { class: 'demo-note' }, 'Preview with sample data. In the app this sits over the game; here it sits over a plain backdrop. Tap an item to “copy” it.'),
    h('div', { class: 'demo-ground' },
      loot('Storm Grasp', 'rare', 'upgrade', 'Pretend to hover this and press Ctrl+Alt+C'),
      loot('Suede Bracers of Light', 'magic', 'junk', 'Pretend to hover this and press Ctrl+Alt+C'),
      middle,
    ),
    h('div', { class: 'demo-bar' },
      h('span', { class: 'demo-bar-label' }, 'Act out:'),
      leave,
      back,
      act('Die', 'death'),
      act('Gain a level', 'flask'),
      act('Copy a build code', 'buildOffer'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => UI.summon() }, 'Press the summon key (Shift+Tab)'),
      whereLine,
    ),
    edges,
  );
  document.body.insertBefore(world, document.getElementById('stage'));

  /** Keep the backdrop in step: where the character is, and where the edge strips end. */
  function sync(state) {
    if (!state) return;
    const field = state.where === 'field';
    whereLine.textContent = field ? 'Out of town: Rook holds his news, and needs the pointer to rest on him.' : 'In town: Rook answers at once.';
    leave.disabled = false;
    back.disabled = !field;
    const stage = document.getElementById('stage');
    const strips = UI.layout.strips({ w: stage.clientWidth, h: stage.clientHeight }, { room: state.settings.room, frame: state.settings.frame });
    for (const edge of edges) {
      edge.hidden = strips.narrow;
      edge.style.width = `${strips.width}px`;
    }
    middle.hidden = strips.narrow;
  }
  UI.onEvent((event) => {
    if (event && event.type === 'state') sync(event.state);
  });
  window.addEventListener('resize', () => sync(UI.state));

  // Say hello once the page has settled, on the Getting started guide as a new install would, else the gear checker.
  setTimeout(() => {
    sync(UI.state);
    UI.openPanel(UI.state && UI.state.settings.setupDone === false ? 'start' : 'gear');
    demo.greet();
  }, 500);
})();
