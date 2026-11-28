'use strict';

/**
 * Connects the page to the app.
 *
 * Inside Rook the preload script provides window.rook. Opened as a plain web
 * page (the preview), window.rookDemo stands in with sample data, so the same
 * interface can be looked at without the game or the app running.
 */
(function () {
  const UI = (window.RookUI = window.RookUI || {});
  const real = window.rook || null;
  const demo = window.rookDemo || null;
  const backend = real || demo;

  UI.isDemo = !real;
  UI.listeners = [];

  /** Run a command; resolves to its value or throws an Error with a readable message. */
  UI.call = async function call(command, payload) {
    if (!backend) throw new Error('Rook is not connected.');
    const result = await backend.invoke(command, payload);
    if (!result || !result.ok) throw new Error((result && result.error) || 'That did not work.');
    return result.value;
  };

  /** Run a command and show any failure as a notice instead of throwing. */
  UI.run = async function run(command, payload) {
    try {
      return await UI.call(command, payload);
    } catch (err) {
      UI.notice(err.message);
      return undefined;
    }
  };

  UI.setInteractive = function setInteractive(flag) {
    if (backend && backend.setInteractive) backend.setInteractive(flag);
  };

  /**
   * Typing mode. The overlay cannot normally take the keyboard, so that keys
   * (including Ctrl+C on an item) always reach the game. A text field asks
   * for the keyboard while it is in use and gives it back afterwards.
   */
  UI.setTyping = function setTyping(flag) {
    if (backend && backend.setTyping) backend.setTyping(Boolean(flag));
  };

  UI.releaseFocus = function releaseFocus() {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (backend && backend.releaseFocus) backend.releaseFocus();
  };

  UI.onEvent = function onEvent(fn) {
    UI.listeners.push(fn);
  };

  if (backend && backend.onEvent) {
    backend.onEvent((event) => {
      for (const fn of UI.listeners) {
        try {
          fn(event);
        } catch (err) {
          console.error(err);
        }
      }
    });
  }
})();
