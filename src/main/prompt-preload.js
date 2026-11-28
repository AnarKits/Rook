'use strict';

/**
 * The bridge for Rook's small typing box (see askText in main.js). The box
 * can say it is ready, report what has been typed, and say it is done.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rookPrompt', {
  ready: () => ipcRenderer.send('rook:prompt-ready'),
  value: (text) => ipcRenderer.send('rook:prompt-value', String(text)),
  /** Finished: the text to use, or null to leave things as they were. */
  done: (text) => ipcRenderer.send('rook:prompt-done', text === null ? null : String(text)),
  onInit: (callback) => ipcRenderer.once('rook:prompt-init', (_event, opts) => callback(opts)),
});
