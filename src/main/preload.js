'use strict';

/**
 * The only bridge between the overlay page and the rest of the app.
 * The page gets five functions and nothing else: no Node, no file access.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rook', {
  /** Run a command. Resolves to { ok: true, value } or { ok: false, error }. */
  invoke: (command, payload) => ipcRenderer.invoke('rook:invoke', String(command), payload),

  /** Tell the window whether the mouse is over something clickable. */
  setInteractive: (flag) => ipcRenderer.send('rook:interactive', Boolean(flag)),

  /**
   * Typing mode. The overlay normally cannot take the keyboard, so the game
   * keeps it. While the player types in one of Rook's fields the page turns
   * this on, and off again the moment they are done.
   */
  setTyping: (flag) => ipcRenderer.send('rook:typing', Boolean(flag)),

  /** Hand keyboard focus back to the game. */
  releaseFocus: () => ipcRenderer.send('rook:release-focus'),

  /** Subscribe to events from the app. Returns a function that unsubscribes. */
  onEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('rook:event', listener);
    return () => ipcRenderer.removeListener('rook:event', listener);
  },
});
