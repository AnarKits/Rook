'use strict';

/**
 * Rook: the Electron shell.
 *
 * This file owns the things only a desktop app can do: the transparent
 * always-on-top window, the tray icon, global hotkeys, the clipboard, the
 * log file, Path of Building's saved builds, and the windows that show the
 * official trade site. All decisions are made in src/core (see session.js).
 *
 * What it deliberately does NOT do: send key presses or mouse clicks to the
 * game, read the game's memory, change game files, or press anything on the
 * trade site for the player.
 *
 * Keyboard focus: the overlay window cannot take focus. Clicking Rook or one
 * of his windows leaves the keyboard with the game, so Ctrl+C and Ctrl+Alt+C
 * keep reaching the game. The one exception is "typing mode", which lasts
 * only while the player is typing in one of Rook's text fields.
 */

const { app, BrowserWindow, Menu, Tray, clipboard, dialog, globalShortcut, ipcMain, nativeImage, net, screen, session: electronSession, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Session } = require('../core/session');
const { JsonStore } = require('./store');
const { LogWatcher, findLog } = require('./log-watcher');
const { PobEngine, askAfterCopy, keepBuildXml, restoreBuildXml } = require('./pob-engine');
const { ClipboardWatcher } = require('./clipboard-watcher');
const { CopyKey } = require('./copy-key');
const { Updater } = require('./updater');
const priceFeed = require('../core/price-feed');
const { BuildWatcher, candidateBuildDirs, listBuilds, readBuildFile, buildName } = require('./build-watcher');
const { plannerDirs, listPlans, readPlanFile, planName } = require('./plan-files');
const { clipboardKind } = require('../core/clipboard-kind');
const { lookupUrl, LOOKUP_ROOT } = require('../core/lookup');

const ROOT = path.join(__dirname, '..', '..');
const TRADE_ORIGIN = 'https://www.pathofexile.com';
// The sign-in window and the trade requests share one cookie jar, kept apart
// from everything else and stored only in this app's own data folder.
const POE_PARTITION = 'persist:poe';

let win = null;
let loginWin = null;
let tradeWin = null;
let tradeUrl = null; // the page the trade window was last asked to show
let travelAt = 0; // when a listing was last opened in order to travel to the seller
let buildWatcher = null;
const offeredBuilds = new Set(); // build files this app itself listed or the player picked
const offeredPlans = new Set(); // the game's own build files (.build) this app listed or the player picked
let typing = false;
let tray = null;
let session = null;
// Path of Building's calculator, as a helper program beside Rook (EXPERIMENT 0.35.0-pob.1; src/main/pob-engine.js).
let pobEngine = null;
let pobBuildFile = null;
const pobBuildState = { key: null };
let stateStore = null;
let statsStore = null;
let logWatcher = null;
let clipboardWatcher = null;
let copyKey = null;

/** The clipboard's text. Electron hands it back at once or as a promise, depending on its version; this reads either. */
async function readClipboard() {
  try {
    const value = await clipboard.readText();
    return typeof value === 'string' ? value : '';
  } catch (_) {
    return '';
  }
}
let logFile = null;
let pageReady = false;
const queued = [];
let registeredHotkeys = [];

// ------------------------------------------------------------------ logging

function logLine(message) {
  const line = `${new Date().toISOString()} ${message}\n`;
  if (logFile) {
    fs.appendFile(logFile, line, () => {});
  }
  if (!app.isPackaged) process.stdout.write(line);
}

/** Orb prices are a file players are invited to edit by hand: a slip in it costs the crafting sums, not the whole app. */
function readOrbPrices() {
  try {
    return { orbPrices: readData('orb-prices.json'), orbPricesError: null };
  } catch (err) {
    logLine(`orb-prices.json: ${err.message}`);
    return { orbPrices: null, orbPricesError: err.message };
  }
}

/** What can roll on which base (from Path of Building's data). Without it the Crafting coach says so; nothing else stops. */
function readCrafting() {
  try {
    return readData('crafting.json');
  } catch (err) {
    logLine(`crafting.json: ${err.message}`);
    return null;
  }
}

/** Which releases leave saved builds out of date. Without the file Rook simply makes no such claim. */
function readGameVersion() {
  try {
    return readData('game-version.json');
  } catch (err) {
    logLine(`game-version.json: ${err.message}`);
    return null;
  }
}

/** How much what the character is short of counts (data/needs.json). Without the file the usual figures are used. */
function readNeeds() {
  try {
    return readData('needs.json');
  } catch (err) {
    logLine(`needs.json: ${err.message}`);
    return null;
  }
}

/** Which stats count as utility and tech on a listing (data/fit.json). Without the file no such reasons are named. */
function readFit() {
  try {
    return readData('fit.json');
  } catch (err) {
    logLine(`fit.json: ${err.message}`);
    return null;
  }
}

/** The skill gems and their tags (data/gems.json, from Path of Building). Without the file, weights are fitted by weapon only. */
function readGems() {
  try {
    return readData('gems.json');
  } catch (err) {
    logLine(`gems.json: ${err.message}`);
    return null;
  }
}

/** When a file was last written, or null. */
function savedAt(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch (_) {
    return null;
  }
}

function readData(name) {
  const file = path.join(ROOT, 'data', name);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`The data file ${name} could not be read: ${err.message}. Installing Rook again puts the file back.`);
  }
}

// ------------------------------------------------------------------- window

function overlayBounds() {
  const { x, y, width, height } = screen.getPrimaryDisplay().bounds;
  // One pixel short of the full height: Windows treats a window that exactly
  // covers the screen as "fullscreen" and can hide it behind the game.
  return { x, y, width, height: Math.max(1, height - 1) };
}

function createWindow() {
  win = new BrowserWindow({
    ...overlayBounds(),
    title: 'Rook',
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    // Never take the keyboard away from the game (see takeKeyboard below).
    focusable: !neverFocus(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  // Clicks fall through to the game; mouse movement is still reported so the
  // page can tell when the pointer is over one of its own controls.
  win.setIgnoreMouseEvents(true, { forward: true });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('did-finish-load', () => {
    pageReady = true;
    for (const event of queued.splice(0)) win.webContents.send('rook:event', event);
    applyLook();
    session.start();
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    pageReady = false;
    logLine(`The overlay page stopped (${details.reason}); reloading.`);
    if (win && !win.isDestroyed()) win.reload();
  });
  win.once('ready-to-show', () => win.showInactive());
  // Every time the overlay is shown again (after typing, after being hidden,
  // after Windows handed it the keyboard), say afresh that clicks pass through
  // and that it stays on top, and have the page work out again what is under
  // the pointer. Without this the overlay could come back unable to be clicked.
  win.on('show', () => reassert());
  startPointerWatch();
  // If the overlay ever ends up with the keyboard outside typing mode, hand
  // it straight back; if the player clicks away while typing, stop typing.
  win.on('focus', () => {
    if (!typing && neverFocus()) releaseKeyboard();
  });
  win.on('blur', () => {
    if (typing) releaseKeyboard();
  });
  win.on('closed', () => {
    win = null;
  });

  win.loadFile(path.join(ROOT, 'src', 'renderer', 'overlay.html')).catch((err) => logLine(`Could not load the overlay page: ${err.message}`));
}

/** Put the overlay back in its resting state: on top, clicks passing through, the page told to look again. */
function reassert() {
  if (!win || win.isDestroyed()) return;
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  lastPointer = null;
  send({ type: 'pointer-reset' });
}

/**
 * Tell the page where the pointer is, a dozen times a second, so that knowing
 * whether it is over one of Rook's controls never depends on Windows passing
 * mouse movement to a window that lets clicks through. That passing-on is
 * known to stop now and then (after the game reloads, for one), and when it
 * did, Rook's window could no longer be clicked or closed.
 */
let lastPointer = null;
let pointerWatch = null;
function startPointerWatch() {
  if (pointerWatch) clearInterval(pointerWatch);
  let beat = 0;
  pointerWatch = setInterval(() => {
    if (!win || win.isDestroyed() || !pageReady || !win.isVisible()) return;
    const at = cursorInWindow();
    if (!at) return;
    beat += 1;
    // Sent when it moves, and once a second regardless so a missed message heals.
    if (lastPointer && lastPointer.x === at.x && lastPointer.y === at.y && beat % 12 !== 0) return;
    lastPointer = at;
    win.webContents.send('rook:event', { type: 'cursor', x: at.x, y: at.y });
  }, 80);
  if (pointerWatch.unref) pointerWatch.unref();
}

function send(event) {
  if (!win || win.isDestroyed()) return;
  if (!pageReady) {
    if (queued.length < 50) queued.push(event);
    return;
  }
  win.webContents.send('rook:event', event);
}

function cursorInWindow() {
  if (!win || win.isDestroyed()) return null;
  const point = screen.getCursorScreenPoint();
  const bounds = win.getBounds();
  // The page is drawn at the player's chosen size: its pixels are screen pixels divided by that.
  return { x: (point.x - bounds.x) / zoom, y: (point.y - bounds.y) / zoom };
}

// ------------------------------------------------------------------ size on screen
//
// Everything Rook draws is scaled together, by Chromium's own zoom, so a 4K monitor or a TV
// across the room gets the same layout at a size that can be read. "Auto" goes by the screen.

let zoom = 1;

/** The size "Auto" picks for a screen: by its height in Windows' own (scaled) pixels. */
function autoScale(display) {
  const h = display && display.size ? display.size.height : 1080;
  if (h >= 2000) return 1.5; // 4K at 100% scaling
  if (h >= 1400) return 1.15; // 1440p, and ultra-wides 1440 tall
  return 1;
}

/** Apply the size setting, and tell the page what Auto means here and how wide the screen is. */
function applyLook() {
  if (!win || win.isDestroyed()) return;
  const display = screen.getDisplayMatching(win.getBounds());
  const auto = autoScale(display);
  const chosen = session.settings.uiScale;
  zoom = chosen === 'auto' || !Number.isFinite(chosen) ? auto : chosen;
  win.webContents.setZoomFactor(zoom);
  send({ type: 'display', autoScale: auto, zoom, width: display.size.width, height: display.size.height });
}

// -------------------------------------------------------------- typing box
//
// Text is typed in a small ordinary window of its own, opened over the field
// that was clicked. The overlay itself is never hidden, re-shown or given the
// keyboard for it. (It used to be, and on some PCs it came back unable to be
// clicked.) Enter keeps the text, Esc drops it, clicking away keeps it.

let promptWin = null;
let promptState = null; // { resolve, latest, kind, done }

function finishPrompt(value) {
  const state = promptState;
  const box = promptWin;
  promptState = null;
  promptWin = null;
  if (box && !box.isDestroyed()) box.destroy();
  if (!state || state.done) return;
  state.done = true;
  if (session) registerHotkeys();
  reassert();
  logLine(`Typing box closed (${typeof value === 'string' ? 'kept' : 'cancelled'}).`);
  state.resolve(typeof value === 'string' ? value.slice(0, 200000) : null);
}

/**
 * @param {{value?: string, label?: string, placeholder?: string, kind?: string, rect?: {x: number, y: number, w: number, h: number}}} p
 * @returns {Promise<string|null>} what was typed (or the key combination chosen); null if cancelled
 */
function askText(p) {
  const o = p || {};
  if (!win || win.isDestroyed()) return Promise.resolve(null);
  finishPrompt(null); // one box at a time
  const kind = ['text', 'number', 'multiline', 'keys'].includes(o.kind) ? o.kind : 'text';
  const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  // The page's positions are in its own (zoomed) pixels; the box opens in screen pixels.
  const raw = o.rect || {};
  const rect = { x: num(raw.x, 40) * zoom, y: num(raw.y, 40) * zoom, w: num(raw.w, 260) * zoom, h: num(raw.h, 30) * zoom };
  const base = win.getBounds();
  const area = screen.getPrimaryDisplay().bounds;
  const width = Math.round(Math.max(kind === 'multiline' ? 360 : 260, Math.min(520, num(rect.w, 260) + 24)));
  const height = kind === 'multiline' ? 190 : kind === 'keys' ? 104 : 86;
  const x = Math.round(Math.max(area.x + 4, Math.min(area.x + area.width - width - 4, base.x + num(rect.x, 40) - 12)));
  const y = Math.round(Math.max(area.y + 4, Math.min(area.y + area.height - height - 4, base.y + num(rect.y, 40) - 26)));

  return new Promise((resolve) => {
    // While the box is up Rook's hotkeys are let go, so one can be chosen and Tab works.
    for (const accelerator of registeredHotkeys) globalShortcut.unregister(accelerator);
    registeredHotkeys = [];
    const box = new BrowserWindow({
      x,
      y,
      width,
      height,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      backgroundColor: '#0e171c',
      title: 'Rook: type here',
      webPreferences: { preload: path.join(__dirname, 'prompt-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
    });
    promptWin = box;
    promptState = { resolve, latest: String(o.value || ''), kind, done: false, init: { kind, value: String(o.value || '').slice(0, 200000), label: String(o.label || '').slice(0, 120), placeholder: String(o.placeholder || '').slice(0, 120) } };
    logLine(`Typing box opened (${kind}).`);
    box.setAlwaysOnTop(true, 'screen-saver');
    box.setMenuBarVisibility(false);
    box.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    box.webContents.on('will-navigate', (event) => event.preventDefault());
    box.once('ready-to-show', () => {
      if (promptWin !== box) return;
      box.show();
      box.focus();
    });
    // Clicking away keeps what was typed; for a hotkey it cancels.
    box.on('blur', () => {
      if (promptWin === box) finishPrompt(kind === 'keys' ? null : promptState.latest);
    });
    box.on('closed', () => {
      if (promptWin === box) finishPrompt(null);
    });
    box.loadFile(path.join(__dirname, '..', 'renderer', 'prompt.html')).catch((err) => {
      logLine(`Typing box could not open: ${err.message}`);
      if (promptWin === box) finishPrompt(null);
    });
  });
}

// ----------------------------------------------------------------- keyboard
//
// The overlay is created unable to take focus, so clicking it never takes
// the keyboard from the game. Typing mode is the exception, and both ways in
// and out of it go through hide-then-show: while the window is hidden,
// changing whether it can take focus disturbs nothing, and when a focused
// window is hidden Windows itself gives the keyboard back to whatever had it
// before, which is the game.

/** Whether the overlay is in its normal mode, where clicking it can never take the keyboard. */
function neverFocus() {
  return !session || session.settings.noFocus !== false;
}

/** Typing mode on: let the overlay take the keyboard so a text field works. */
function takeKeyboard() {
  if (!win || win.isDestroyed() || typing) return;
  typing = true;
  if (neverFocus()) {
    if (win.isVisible()) win.hide();
    win.setFocusable(true);
    win.setSkipTaskbar(true); // a focusable window would otherwise appear on the taskbar
    win.show();
    win.setAlwaysOnTop(true, 'screen-saver');
  }
  win.focus();
  // While Rook has the keyboard his hotkeys are not held in Windows: a new one
  // can be chosen (even the one in use), and Tab works in a text field. The
  // page answers the summon key itself meanwhile.
  for (const accelerator of registeredHotkeys) globalShortcut.unregister(accelerator);
  registeredHotkeys = [];
  send({ type: 'typing', on: true });
}

/** Give the keyboard back to the game. In the normal mode the overlay then cannot take it again. */
function releaseKeyboard() {
  if (!win || win.isDestroyed()) return;
  const was = typing;
  typing = false;
  if (!was && !win.isFocused()) return; // nothing to give back
  const visible = win.isVisible();
  if (visible) win.hide();
  if (neverFocus()) win.setFocusable(false);
  if (visible) {
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
  }
  if (was) {
    send({ type: 'typing', on: false });
    if (session) registerHotkeys();
  }
}

/**
 * The fallback, switched from the tray menu, in case a window that cannot
 * take focus misbehaves on some PC: let the overlay take the keyboard when
 * it is clicked, as 0.1.0 did, and give it back as soon as the pointer
 * leaves Rook's windows.
 */
function setNeverFocus(flag) {
  session.setSettings({ noFocus: Boolean(flag) });
  if (!win || win.isDestroyed()) return;
  typing = false;
  const visible = win.isVisible();
  if (visible) win.hide();
  win.setFocusable(!flag);
  win.setSkipTaskbar(true);
  if (visible) {
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
  }
  logLine(flag ? 'The overlay can no longer take the keyboard.' : 'Fallback: the overlay takes the keyboard when clicked and returns it when the pointer leaves.');
}

function toggleOverlay() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible()) win.hide();
  else win.showInactive();
}

function openMenu() {
  if (!win || win.isDestroyed()) return;
  if (!win.isVisible()) win.showInactive();
  send({ type: 'menu' });
}

/**
 * The summon key: Rook's card and the window that was last open come up
 * together; pressed again, both are put away. The page decides which.
 */
function summon() {
  if (!win || win.isDestroyed()) return;
  if (typing) releaseKeyboard(); // never leave the keyboard with Rook when he is being put away
  if (!win.isVisible()) win.showInactive();
  send({ type: 'summon' });
}

// ------------------------------------------------------------------ hotkeys

/** One look at the clipboard, because the player pressed Rook's key (or his "read again" button). */
function readClipboardNow() {
  if (!clipboardWatcher) return;
  try {
    const done = clipboardWatcher.check(true);
    if (done && typeof done.catch === 'function') done.catch((err) => logLine(`Clipboard read failed: ${err.stack || err}`));
  } catch (err) {
    logLine(`Clipboard read failed: ${err.stack || err}`);
  }
}


let updater = null;

async function readPublishedPrices() {
  const response = await net.fetch(priceFeed.PRICES_URL, { credentials: 'omit', headers: { Accept: 'application/json', 'User-Agent': `rook-overlay/${app.getVersion()}` }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const text = await response.text();
  if (text.length > priceFeed.MAX_FILE) throw new Error('the file is larger than a price file should be');
  const published = JSON.parse(text);
  session.setPublishedPrices(published);
  logLine(`Prices: read the file made ${published && published.made}.`);
}

/** "Start Rook when Windows starts": the installed app only (the source folder has no program of its own to start). */
function applyStartWithWindows() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  try {
    app.setLoginItemSettings({ openAtLogin: session.settings.startWithWindows === true });
  } catch (err) {
    logLine(`Start with Windows could not be set: ${err && err.message}`);
  }
}

/** The key that copies and reads, when the one-key way is on and can work here. */
function copyAccelerator() {
  const hotkeys = session.settings.hotkeys || {};
  if (!(session.settings.clipboardMode === 'one' && copyKey && copyKey.available())) return null;
  return CopyKey.safeKey(hotkeys.copyRead) ? hotkeys.copyRead : 'Ctrl+C';
}

const isPlainCopy = (accelerator) => /^(ctrl|control|commandorcontrol|cmdorctrl)\+c$/i.test(String(accelerator || '').replace(/\s/g, ''));

/**
 * Rook's copy key was pressed with another program in front. A key he registers is his everywhere, so when it
 * is Ctrl+C the press is handed back: he lets go of the key, the helper presses plain Ctrl+C once, and he takes
 * the key again. If the helper cannot do it, the key stays let go (copying elsewhere must not break) and the
 * player is told.
 */
let handingBack = null;
function handBackCopy() {
  const accelerator = copyAccelerator();
  if (!isPlainCopy(accelerator) || handingBack) return;
  const taken = registeredHotkeys.indexOf(accelerator);
  if (taken < 0) return;
  globalShortcut.unregister(accelerator);
  registeredHotkeys.splice(taken, 1);
  const again = () => {
    if (!handingBack) return;
    clearTimeout(handingBack);
    handingBack = null;
    if (copyAccelerator() !== accelerator || registeredHotkeys.includes(accelerator)) return;
    let ok = false;
    try { ok = globalShortcut.register(accelerator, () => { copyKey.press(); }); } catch (_) { ok = false; }
    if (ok) registeredHotkeys.push(accelerator);
    else logLine(`Copy key ${accelerator} could not be taken again after handing a press back.`);
  };
  handBackCopy.done = again;
  if (copyKey.pass()) {
    // (Not a timer that touches anything: only a limit on waiting for the helper's answer to this one press.)
    handingBack = setTimeout(again, 1500);
  } else {
    logLine(`Copy key ${accelerator}: the press could not be handed back, so Rook has let go of the key.`);
    send({ type: 'notice', text: `Rook could not hand ${accelerator} back to another program, so he has let go of it until he is started again. Pick another copy key in Settings (Advanced, Hotkeys) if this keeps happening.` });
  }
}

function registerHotkeys() {
  for (const accelerator of registeredHotkeys) globalShortcut.unregister(accelerator);
  registeredHotkeys = [];
  const hotkeys = session.settings.hotkeys || {};
  const wanted = [
    [hotkeys.summon, summon],
    // Reading the clipboard on a key press: one read for one press, as the game's makers ask of tools.
    // (Also the way when the one key cannot work here: its helper is Windows' own.)
    [session.settings.clipboardMode === 'key' || !(copyKey && copyKey.available()) ? hotkeys.readClipboard : null, readClipboardNow],
    // One key for both: Rook sends the game's own copy key, once, and reads the clipboard when it has gone.
    [copyAccelerator(), () => { copyKey.press(); }],
  ];
  // Ctrl+C is every program's copy: the helper is started now, so the first one pressed elsewhere is not kept waiting.
  if (isPlainCopy(copyAccelerator())) copyKey.warm();
  const failed = [];
  const shared = [];
  for (const [accelerator, action] of wanted) {
    if (!accelerator) continue;
    // One key cannot do two of Rook's things: the first keeps it, and the player is told.
    if (registeredHotkeys.includes(accelerator)) {
      if (!shared.includes(accelerator)) shared.push(accelerator);
      continue;
    }
    let ok = false;
    try {
      ok = globalShortcut.register(accelerator, action);
    } catch (_) {
      ok = false;
    }
    if (ok) registeredHotkeys.push(accelerator);
    else failed.push(accelerator);
  }
  if (failed.length) {
    logLine(`Hotkeys not registered: ${failed.join(', ')}`);
    send({ type: 'notice', text: `Could not register the hotkey ${failed.join(' or ')}. Another program may be using it; change it in Settings.` });
  }
  if (shared.length) {
    logLine(`Hotkeys set to the same keys: ${shared.join(', ')}`);
    send({ type: 'notice', text: `Two of Rook’s hotkeys are both set to ${shared.join(' and ')}, so only one of them works. Give one another key in Settings.` });
  }
}

// --------------------------------------------------------------------- tray

function createTray() {
  let icon = nativeImage.createEmpty();
  try {
    icon = nativeImage.createFromPath(path.join(ROOT, 'assets', 'tray.png'));
  } catch (_) {
    /* run without an icon rather than not at all */
  }
  try {
    tray = new Tray(icon);
  } catch (err) {
    logLine(`No tray icon: ${err.message}`);
    return;
  }
  tray.setToolTip('Rook');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show or hide Rook', click: toggleOverlay },
      { label: 'Open Rook’s card', click: openMenu },
      { label: 'Give the keyboard back to the game', click: releaseKeyboard },
      { label: 'Never take the keyboard from the game', type: 'checkbox', checked: neverFocus(), click: (item) => setNeverFocus(item.checked) },
      { type: 'separator' },
      { label: 'Sign in to pathofexile.com', click: openSignIn },
      { label: 'Sign out of pathofexile.com', click: () => signOut().catch((err) => logLine(`Sign out: ${err.message}`)) },
      { type: 'separator' },
      { label: `Check for a newer Rook (this is ${app.getVersion()})`, click: () => { if (updater) updater.check(true).then((v) => { if (!v) return; if (v.status === 'current') send({ type: 'notice', kind: 'ok', text: `Rook ${app.getVersion()} is the newest.` }); else if (v.status === 'available') send({ type: 'notice', kind: 'ok', text: `Rook ${v.version} is out. Open Settings to read what changed${v.canInstall ? ' and install it' : ''}.` }); else if (v.status === 'failed') send({ type: 'notice', text: v.problem }); }).catch(() => {}); } },
      { label: 'Open the data folder', click: () => shell.openPath(app.getPath('userData')) },
      { label: 'Developer tools', click: () => win && win.webContents.openDevTools({ mode: 'detach' }) },
      { type: 'separator' },
      { label: 'Quit Rook', click: () => app.quit() },
    ]),
  );
  tray.on('click', openMenu);
}

/**
 * A file dialog is an ordinary window, and the overlay sits above ordinary
 * windows. Step aside while one is open so nothing of Rook's covers it.
 */
async function withDialog(open) {
  const visible = Boolean(win && !win.isDestroyed() && win.isVisible());
  if (visible) win.hide();
  try {
    return await open();
  } finally {
    if (visible && win && !win.isDestroyed()) {
      win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');
    }
  }
}

// ---------------------------------------------------------------------- log

async function startLogWatcher() {
  const chosen = session.settings.logPath;
  const file = chosen || findLog();
  await logWatcher.start(file);
  logLine(file ? `Following ${file}` : 'Client.txt not found; set its location in Settings.');
}

// --------------------------------------------------------------------- trade

function poeSession() {
  return electronSession.fromPartition(POE_PARTITION);
}

/**
 * Fetch for the trade client. Only the official site is ever contacted, and
 * the request carries the cookies from the sign-in window (if the player has
 * signed in), exactly as their browser would send them.
 */
function tradeFetch(url, init) {
  if (typeof url !== 'string' || !url.startsWith(`${TRADE_ORIGIN}/`)) {
    return Promise.reject(new Error('Blocked: not the official trade site.'));
  }
  return poeSession().fetch(url, { ...(init || {}), credentials: 'include' });
}

// A shared build is fetched from the two sites Rook reads build links from,
// and only when the player asks for one as a guide. Nothing is sent with the
// request: no cookies, no account, just the address of the build.
//
// Only pobb.in's two published addresses for other tools (/<id>/raw and /u/<user>/<id>/raw). pobb.in asks
// that each request names the application and how to reach its author, so the request carries both, and
// without a contact in data/support.json no request is made at all. poe.ninja keeps its build pages for
// its own use: Rook fetches nothing from it.
const GUIDE_RAW = [/^https:\/\/pobb\.in\/[A-Za-z0-9_-]+\/raw$/, /^https:\/\/pobb\.in\/u\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/raw$/];
function guideUserAgent() {
  const contact = session ? session._contact() : '';
  return contact ? `rook-overlay/${app.getVersion()} (Path of Exile 2 overlay; contact: ${contact})` : null;
}
async function guideFetch(url) {
  if (typeof url !== 'string' || !GUIDE_RAW.some((re) => re.test(url))) throw new Error('Blocked: not a build link Rook reads.');
  const userAgent = guideUserAgent();
  if (!userAgent) throw new Error('Blocked: Rook has no contact to send with the request.');
  // Fifteen seconds is long for a page of text; a site that hangs is given up on.
  const response = await net.fetch(url, { credentials: 'omit', redirect: 'error', headers: { Accept: 'text/plain', 'User-Agent': userAgent }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`The site answered ${response.status}.`);
  const declared = Number(response.headers && response.headers.get && response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > 2000000) throw new Error('That is too large to be a build.');
  const text = await response.text();
  if (text.length > 2000000) throw new Error('That is too large to be a build.');
  return text;
}

// ------------------------------------------------------- trade site pages
//
// A listing or a search is shown on the official site itself. By default
// that happens in a window of Rook's own, which shares his sign-in, so the
// site's own buttons (travelling to a seller's hideout, whispering) work
// there for the signed-in account. (Travel to Hideout no longer needs the
// window: see TradeClient.travel.) The player presses those buttons; Rook
// never does. The window shows pathofexile.com and nothing else.

function isTradePage(url) {
  return typeof url === 'string' && url.startsWith(`${TRADE_ORIGIN}/trade2/`);
}

function openOutside(url) {
  if (/^https:\/\//.test(String(url || ''))) shell.openExternal(url).catch(() => {});
}

/**
 * @param {string} url a page on the official trade site
 * @param {{travel?: boolean}} [opts] travel: opened in order to go to the seller's hideout
 * @returns {{where: 'rook'|'browser'}}
 */
function openTradePage(url, opts = {}) {
  if (!isTradePage(url)) throw userError('That link is not a page on the official trade site.');
  // Noted in rook.log, so a link that opens the wrong page can be looked at afterwards.
  logLine(`Trade site page (${session.settings.tradeIn === 'browser' ? 'browser' : 'Rook’s window'}${opts.travel ? ', to travel' : ''}): ${url}`);
  if (session.settings.tradeIn === 'browser') {
    shell.openExternal(url).catch((err) => logLine(`Could not open the browser: ${err.message}`));
    return { where: 'browser' };
  }
  if (!tradeWin || tradeWin.isDestroyed()) {
    const area = screen.getPrimaryDisplay().bounds;
    tradeWin = new BrowserWindow({
      width: Math.max(640, Math.min(1180, area.width - 80)),
      height: Math.max(480, Math.min(860, area.height - 80)),
      title: 'Trade site: www.pathofexile.com',
      autoHideMenuBar: true,
      alwaysOnTop: true,
      show: false,
      webPreferences: {
        partition: POE_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    });
    tradeWin.setMenuBarVisibility(false);
    // Above the overlay, so Rook's own windows never sit on top of the listing.
    tradeWin.setAlwaysOnTop(true, 'screen-saver');
    const contents = tradeWin.webContents;
    const showSite = () => {
      if (!tradeWin || tradeWin.isDestroyed()) return;
      let host = 'www.pathofexile.com';
      try {
        host = new URL(contents.getURL()).host || host;
      } catch (_) {
        /* keep the default */
      }
      tradeWin.setTitle(`Trade site: ${host}`);
    };
    contents.on('page-title-updated', (event) => {
      event.preventDefault();
      showSite();
    });
    // Anything that is not the official site opens in the player's browser instead.
    contents.on('will-navigate', (event, target) => {
      if (isOfficial(target)) return;
      event.preventDefault();
      openOutside(target);
    });
    contents.setWindowOpenHandler(({ url: target }) => {
      if (isOfficial(target)) contents.loadURL(target);
      else openOutside(target);
      return { action: 'deny' };
    });
    contents.on('did-navigate', (_event, target) => {
      showSite();
      // The site asked for a sign-in: that happens in Rook's sign-in window,
      // and this window comes back to the listing afterwards.
      try {
        if (isOfficial(target) && new URL(target).pathname.startsWith('/login')) openSignIn();
      } catch (_) {
        /* not a URL we can read: nothing to do */
      }
    });
    tradeWin.on('closed', () => {
      tradeWin = null;
      travelAt = 0;
    });
  }
  tradeUrl = url;
  travelAt = opts.travel ? Date.now() : 0;
  tradeWin.loadURL(url).catch((err) => logLine(`Could not open the trade site: ${err.message}`));
  tradeWin.show();
  return { where: 'rook' };
}

/**
 * The character has arrived somewhere new. If a listing was opened a moment
 * ago to travel to its seller, the trade window has done its job: put it
 * away so the game is in front again. (It comes back with the next listing.)
 */
function arrivedSomewhere() {
  const area = session.tracker.area;
  reassert(); // the game has just reloaded: make sure Rook is still on top and can be clicked
  // Walking out of town with the trade window still up: it is put away with Rook's own window.
  if (area && !area.town && session.settings.tidy !== false && tradeWin && !tradeWin.isDestroyed() && tradeWin.isVisible()) tradeWin.hide();
  if (!travelAt || Date.now() - travelAt > 3 * 60 * 1000) return;
  travelAt = 0;
  if (tradeWin && !tradeWin.isDestroyed() && tradeWin.isVisible()) tradeWin.hide();
}

// ------------------------------------------------------- Path of Building

function documentsDirs() {
  const dirs = [];
  try {
    dirs.push(app.getPath('documents'));
  } catch (_) {
    /* no Documents folder known: try the usual places */
  }
  dirs.push(path.join(os.homedir(), 'Documents'));
  if (process.env.OneDrive) dirs.push(path.join(process.env.OneDrive, 'Documents'));
  return [...new Set(dirs.filter(Boolean))];
}

/** Saved builds in Path of Building's folder, newest first. */
async function savedBuilds() {
  const dirs = candidateBuildDirs(documentsDirs());
  for (const dir of dirs) {
    const files = await listBuilds(dir);
    if (!files.length) continue;
    for (const f of files) offeredBuilds.add(f.path);
    return { dir, files: files.slice(0, 40).map((f) => ({ path: f.path, name: f.name, folder: f.folder, at: f.at })) };
  }
  return { dir: dirs[0] || null, files: [] };
}

/**
 * The game's own build files (Documents, My Games, Path of Exile 2, BuildPlanner), newest first. Looked for only
 * when the page asks (the player opened the list): nothing here runs on a timer, and nothing is ever written there.
 */
async function plannerFiles() {
  const dirs = plannerDirs(documentsDirs());
  for (const dir of dirs) {
    const files = await listPlans(dir);
    if (!files.length) continue;
    for (const f of files) offeredPlans.add(f.path);
    return { dir, files: files.slice(0, 40).map((f) => ({ path: f.path, name: f.name, folder: f.folder, at: f.at })) };
  }
  return { dir: dirs[0] || null, files: [] };
}

/** Read one of the game's build files, once, as the build the player follows. */
async function usePlan(file) {
  let text;
  try {
    text = await readPlanFile(file);
  } catch (err) {
    throw userError(err.message);
  }
  const result = session.importPlan(text, { name: planName(file) });
  logLine(`Read the game's build file ${file}`);
  return result;
}

/** Read a saved build now, and keep reading it whenever Path of Building saves it. */
async function followBuild(file) {
  let xml;
  try {
    xml = await readBuildFile(file);
  } catch (err) {
    throw userError(err.message);
  }
  const result = session.importBuildFile(xml, { path: file, name: buildName(file), savedAt: savedAt(file) });
  await buildWatcher.start(file);
  logLine(`Following the saved build ${file}`);
  return result;
}

function copyText(text) {
  const value = String(text || '');
  const done = clipboard.writeText(value);
  if (done && typeof done.catch === 'function') done.catch((err) => logLine(`Copy failed: ${err.message}`));
  if (clipboardWatcher) clipboardWatcher.ignore(value);
}

// ------------------------------------------------------------------ sign-in
//
// The player signs in on the official site, in a window that shows nothing
// but that site. Rook never sees the password: it only keeps the session
// cookie the site sets, in its own data folder, and sends it back to
// pathofexile.com and nowhere else. Signing out deletes it.

function isOfficial(url) {
  try {
    return new URL(url).origin === TRADE_ORIGIN;
  } catch (_) {
    return false;
  }
}

/**
 * Ask the site whether the saved session is signed in, without loading any
 * page content: the account page redirects to the login page when it is not.
 * @returns {Promise<'in'|'out'|'unknown'>}
 */
async function probeAccount() {
  let cookies = [];
  try {
    cookies = await poeSession().cookies.get({ url: TRADE_ORIGIN, name: 'POESESSID' });
  } catch (_) {
    return 'unknown';
  }
  if (!cookies.length) return 'out';
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const done = (value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };
    let request;
    try {
      request = net.request({ method: 'GET', url: `${TRADE_ORIGIN}/my-account`, session: poeSession(), useSessionCookies: true, redirect: 'manual' });
    } catch (_) {
      done('unknown');
      return;
    }
    request.on('redirect', (_status, _method, redirectUrl) => {
      done(/\/login/.test(String(redirectUrl || '')) ? 'out' : 'unknown');
      request.abort();
    });
    request.on('response', (response) => {
      done(response.statusCode === 200 ? 'in' : 'unknown');
      request.abort();
    });
    request.on('error', () => done('unknown'));
    request.on('abort', () => done('unknown'));
    timer = setTimeout(() => done('unknown'), 15000);
    request.end();
  });
}

async function refreshAuth() {
  const state = await probeAccount();
  const signedIn = state === 'in' ? true : state === 'out' ? false : null;
  session.setAuth({ signedIn });
  logLine(`Trade site sign-in: ${state === 'in' ? 'signed in' : state === 'out' ? 'not signed in' : 'could not tell'}.`);
  return signedIn;
}

function openSignIn() {
  if (loginWin && !loginWin.isDestroyed()) {
    loginWin.show();
    loginWin.focus();
    return true;
  }
  loginWin = new BrowserWindow({
    width: 560,
    height: 780,
    title: 'Sign in: www.pathofexile.com',
    autoHideMenuBar: true,
    alwaysOnTop: true,
    webPreferences: {
      partition: POE_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  loginWin.setMenuBarVisibility(false);
  // Above the overlay, so Rook's own windows never sit on top of the login page.
  loginWin.setAlwaysOnTop(true, 'screen-saver');
  const contents = loginWin.webContents;
  // The title always shows which site the window is on, since it has no address bar.
  const showSite = () => {
    if (!loginWin || loginWin.isDestroyed()) return;
    try {
      loginWin.setTitle(`Sign in: ${new URL(contents.getURL()).host}`);
    } catch (_) {
      loginWin.setTitle('Sign in');
    }
  };
  contents.on('page-title-updated', (event) => {
    event.preventDefault();
    showSite();
  });
  contents.setWindowOpenHandler(({ url }) => {
    // Sign-in with Steam, Epic and so on opens a new page: keep it in this window.
    if (/^https:\/\//.test(url)) contents.loadURL(url);
    return { action: 'deny' };
  });
  let sawLogin = false;
  let finished = false;
  contents.on('did-navigate', async (_event, url) => {
    showSite();
    if (finished || !isOfficial(url)) return;
    if (new URL(url).pathname.startsWith('/login')) {
      sawLogin = true;
      return;
    }
    // The site has moved on from its login page. Ask it whether that means
    // signed in; if it cannot be asked, having come through the login page
    // is taken as a yes.
    const state = await probeAccount();
    if (finished || !(state === 'in' || (state === 'unknown' && sawLogin))) return;
    finished = true;
    session.setAuth({ signedIn: true });
    logLine('Signed in on the trade site.');
    send({ type: 'notice', tone: 'ok', text: 'Signed in. The trade site will now rank searches by your stat weights.' });
    // A listing that was waiting for the sign-in can be shown now.
    if (tradeWin && !tradeWin.isDestroyed() && tradeUrl) tradeWin.loadURL(tradeUrl).catch(() => {});
    setTimeout(() => {
      if (loginWin && !loginWin.isDestroyed()) loginWin.close();
    }, 600);
  });
  loginWin.on('closed', () => {
    loginWin = null;
    // Closed by the player before the site said yes: ask where things stand.
    // (After a confirmed sign-in the answer is already known, and a check
    // that cannot reach the site must not undo it.)
    if (!finished) refreshAuth().catch(() => {});
  });
  contents.loadURL(`${TRADE_ORIGIN}/login`).catch((err) => logLine(`Could not open the sign-in page: ${err.message}`));
  return true;
}

async function signOut() {
  if (loginWin && !loginWin.isDestroyed()) loginWin.close();
  if (tradeWin && !tradeWin.isDestroyed()) tradeWin.close();
  await poeSession().clearStorageData();
  session.setAuth({ signedIn: false });
  logLine('Signed out: the saved trade site session was deleted.');
  return true;
}

// ----------------------------------------------------------------- commands

const commands = {
  'state': () => session.getState(),
  'settings.set': async (patch) => {
    const before = session.settings;
    const cleaned = sanitiseSettings(patch);
    const after = session.setSettings(cleaned);
    if (JSON.stringify(before.hotkeys) !== JSON.stringify(after.hotkeys) || before.clipboardMode !== after.clipboardMode) registerHotkeys();
    if (copyKey && (before.clipboardMode !== after.clipboardMode || JSON.stringify(before.hotkeys) !== JSON.stringify(after.hotkeys))) copyKey.reset();
    if (before.logPath !== after.logPath) await startLogWatcher();
    if (before.uiScale !== after.uiScale) applyLook();
    if (before.startWithWindows !== after.startWithWindows) applyStartWithWindows();
    return after;
  },
  // Typing: a small box of its own opens over the field. See askText.
  'ask.text': (p) => askText(p),
  'ask.cancel': () => {
    finishPrompt(null);
    return true;
  },
  'hush': () => session.hush(),
  'pet': () => session.petted(),
  // One of data/overlay-presets.json, put in force; and a question of Rook's waved away.
  'preset.apply': (id) => session.applyPreset(String(id || '')),
  'notice.dismiss': (subject) => session.dismissNotice(String(subject || '').slice(0, 300)),
  'build.import': (code) => {
    const result = session.importBuild(String(code || ''));
    buildWatcher.stop(); // a pasted code replaces a followed file
    return result;
  },
  'build.importClipboard': async () => {
    // Says what is on the clipboard, in plain words, whenever it is not a build code.
    const text = await readClipboard();
    const kind = clipboardKind(text);
    session.noteClipboardCheck(kind);
    const how = 'In Path of Building, open Import/Export Build, press Generate, then Copy.';
    if (kind === 'empty') throw userError(`The clipboard is empty. ${how}`);
    if (kind === 'item') throw userError(`The clipboard holds an item from the game, not a build. ${how}`);
    if (kind === 'build-link') {
      throw userError('The clipboard holds a link to a build, not the build itself (the Share button copies a link). For your own build, press Generate, then Copy. To gear towards someone else’s build, open the Guide tab and take it from there.');
    }
    try {
      const result = session.importBuild(text);
      buildWatcher.stop();
      return result;
    } catch (err) {
      logLine(`Build import from the clipboard failed (${text.length} characters, ${kind}): ${err.message}`);
      if (kind === 'other' && err.userFacing) throw userError(`The clipboard holds ${text.trim().length} characters of other text, not a Path of Building code. ${how}`);
      throw err;
    }
  },
  'guide.importClipboard': async () => {
    const text = await readClipboard();
    const kind = clipboardKind(text);
    // A pobb.in link is only read once this copy of Rook has a contact to send with the request.
    const what = session._contact() ? 'a Path of Building code (or a pobb.in link)' : 'a Path of Building code';
    if (kind === 'empty') throw userError(`The clipboard is empty. Copy ${what} first.`);
    if (kind === 'item' || kind === 'item-foreign') throw userError(`The clipboard holds an item from the game, not a build. Copy ${what} first.`);
    try {
      const result = await session.importGuide(text);
      logLine(`Guide taken: ${result.pieces} pieces, ${result.keys} unique.`);
      return result;
    } catch (err) {
      logLine(`Guide import failed (${text.length} characters, ${kind}): ${err.message}`);
      throw err;
    }
  },
  'guide.forget': () => session.forgetGuide(),
  // Staged guides: the build to switch to later is taken from the clipboard like the guide itself.
  'guide.importNext': async () => {
    const text = await readClipboard();
    const kind = clipboardKind(text);
    if (kind === 'empty') throw userError(`The clipboard is empty. Copy a Path of Building code${session._contact() ? ' (or a pobb.in link)' : ''} first.`);
    if (kind === 'item' || kind === 'item-foreign') throw userError('The clipboard holds an item from the game, not a build. Copy a Path of Building code first.');
    try {
      const result = await session.importGuide(text, { as: 'next' });
      logLine(`Next build taken: ${result.pieces} pieces, ${result.keys} unique.`);
      return result;
    } catch (err) {
      logLine(`Next build import failed (${text.length} characters, ${kind}): ${err.message}`);
      throw err;
    }
  },
  'guide.setFrom': (level) => session.setGuideFrom(typeof level === 'number' ? level : NaN),
  'guide.dropNext': () => session.dropNextGuide(),
  'guide.switch': (direction) => session.switchGuide(direction), // 1 or -1; anything else is refused there
  'guide.price': async (slot) => session.priceSwitchPiece(String(slot)),
  'guide.useWeights': () => session.useGuideWeights(),
  'slot.use': (p) => session.setSlotUse(String((p && p.slot) || ''), p && (p.use === true || p.use === false) ? p.use : null),
  'slot.keep': (p) => session.setKeep(String((p && p.slot) || ''), p && (p.keep === true || p.keep === false) ? p.keep : null),
  // A few numbers read off the character sheet in game: a build without Path of Building.
  'build.type': (p) => {
    const result = session.typeBuild({ level: p && p.level, life: p && p.life, fire: p && p.fire, cold: p && p.cold, lightning: p && p.lightning, style: p && typeof p.style === 'string' ? p.style.slice(0, 20) : null });
    buildWatcher.stop(); // typed numbers replace a followed file
    return result;
  },
  'build.sample': () => {
    const result = session.importSample();
    buildWatcher.stop();
    return result;
  },
  'build.importPending': () => {
    const result = session.importPendingBuild();
    buildWatcher.stop();
    return result;
  },
  'build.dismissPending': () => session.dismissPendingBuild(),
  'guide.importPending': () => session.importPendingGuide(),
  'build.files': () => savedBuilds(),
  'build.follow': (file) => {
    const chosen = String(file || '');
    // Only files this app listed itself (or the player picked in a file dialog) can be followed.
    if (!offeredBuilds.has(chosen)) throw userError('Choose the build from the list, or use “Choose a file”.');
    return followBuild(chosen);
  },
  'build.pick': async () => {
    const dirs = candidateBuildDirs(documentsDirs()).filter((dir) => fs.existsSync(dir));
    const result = await withDialog(() => dialog.showOpenDialog({
      title: 'Choose a build saved by Path of Building',
      defaultPath: dirs[0],
      properties: ['openFile'],
      filters: [{ name: 'Path of Building builds', extensions: ['xml'] }],
    }));
    if (result.canceled || !result.filePaths.length) return null;
    offeredBuilds.add(result.filePaths[0]);
    return followBuild(result.filePaths[0]);
  },
  // The build followed in the game's own Build Planner: listed when asked, read once when chosen, never changed.
  'plan.files': () => plannerFiles(),
  'plan.use': (file) => {
    const chosen = String(file || '');
    // Only a file this app listed itself, or one the player picked in a file dialog, is read.
    if (!offeredPlans.has(chosen)) throw userError('Choose the build from the list, or use “Choose a file”.');
    return usePlan(chosen);
  },
  'plan.pick': async () => {
    const dirs = plannerDirs(documentsDirs()).filter((dir) => fs.existsSync(dir));
    const result = await withDialog(() => dialog.showOpenDialog({
      title: 'Choose a build file from the game’s Build Planner',
      defaultPath: dirs[0],
      properties: ['openFile'],
      filters: [{ name: 'Path of Exile 2 build files', extensions: ['build'] }],
    }));
    if (result.canceled || !result.filePaths.length) return null;
    offeredPlans.add(result.filePaths[0]);
    return usePlan(result.filePaths[0]);
  },
  'plan.forget': () => session.forgetPlan(),
  'build.resync': () => {
    const source = session.buildSource;
    if (!source || source.kind !== 'file') throw userError('Rook is not following a saved build.');
    return followBuild(source.path);
  },
  'build.unfollow': () => {
    buildWatcher.stop();
    session.unfollowBuild();
    return true;
  },
  'build.forget': () => {
    buildWatcher.stop();
    return session.forgetBuild();
  },
  'weights.set': (p) => session.setWeight(String((p && p.key) || ''), p && p.value),
  'weights.undo': () => session.undoWeights(),
  // Weights as text on the clipboard: a backup, or a way to hand them to another PC.
  'weights.copy': () => {
    copyText(session.exportWeights());
    return true;
  },
  'weights.paste': async () => session.importWeights(await readClipboard()),
  'rates.useSnapshot': () => session.useRateSnapshot(),
  'trade.refreshStats': () => session.refreshStats(),
  // A page of the game database, in the player's own browser. Only ever poe2db.tw.
  // Path of Building's own download page, in the player's browser: the PoE2 version, from its makers.
  // Craft of Exile, in the player's browser: for the odds, which Rook does not have.
  'open.craftOfExile': () => {
    openOutside('https://beta.craftofexile.com/?game=poe2');
    return true;
  },
  'open.pob': () => {
    openOutside('https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases');
    return true;
  },
  // The voluntary donation page, in the player's own browser. Only the address in data/support.json.
  'open.donate': () => {
    const url = session.getState().support.donateUrl;
    if (!url) throw userError('No donation page has been set.');
    logLine(`Donation page opened in the browser: ${url}`);
    openOutside(url);
    return true;
  },
  'open.lookup': (p) => {
    const url = lookupUrl(p && p.kind === 'class' ? 'class' : 'base', String((p && p.name) || ''));
    if (!url || !url.startsWith(LOOKUP_ROOT)) throw userError('There is no database page for that.');
    logLine(`Database page opened in the browser: ${url}`);
    shell.openExternal(url).catch((err) => logLine(`Could not open the browser: ${err.message}`));
    return true;
  },
  'weights.reset': (p) => session.resetWeights(p && p.style ? String(p.style) : null),
  'weights.link': (p) => session.setLink(String((p && p.group) || ''), Boolean(p && p.linked)),
  'equip.fromLast': (slot) => session.setEquippedFromLastItem(String(slot)),
  'equip.clear': (slot) => session.clearEquipped(String(slot)),
  // "Read what I'm wearing": Rook sends nothing to the game for it; each piece is still one copy the player presses.
  'sweep.start': () => session.sweepStart(),
  'sweep.stop': () => session.sweepStop(),
  'slot.category': (p) => session.setCategory(String(p && p.slot), p && p.category ? String(p.category) : null),
  'craft.reset': () => session.craftReset(),
  'craft.wanted': (p) => session.craftWanted(p && Array.isArray(p.picks) ? p.picks.map(String) : []),
  'trade.leagues': () => session.loadLeagues(),
  'trade.scout': async (p) => {
    await session.scout(String(p && p.slot));
    return true;
  },
  'trade.browse': async (slot) => openTradePage(await session.browseUrl(String(slot))),
  // "Price it": the trade site, in the player's browser or Rook's window, with a search for items like the one copied.
  'item.price': async () => openTradePage(await session.itemSearchUrl()),
  // One listing, on the official trade site, where the site's own buttons are.
  // One press, one request: the same one the trade site's Travel to Hideout button sends.
  'listing.travel': async (p) => {
    await session.travel(String(p && p.slot), String(p && p.id));
    travelAt = Date.now();
    logLine('Travel to Hideout asked of the trade site for one listing.');
    return { where: 'game' };
  },
  'listing.show': async (p) => openTradePage(await session.listingUrl(String(p && p.slot), String(p && p.id))),
  // The vendor search string: put on the clipboard for the player to paste at a vendor. Rook never types it.
  // What keeps killing the player (one of data/killers.json, or nothing).
  'killer.set': (kind) => session.setKiller(typeof kind === 'string' ? kind.slice(0, 20) : null),
  'vendor.copy': (p) => {
    copyText(session.vendorText(p && Number.isInteger(p.which) ? p.which : null));
    return true;
  },
  'vendor.save': (p) => session.saveVendorSearch(String((p && p.text) || '').slice(0, 400), p && Number.isInteger(p.which) ? p.which : null),
  'vendor.forget': (p) => session.forgetVendorSearch(p && Number.isInteger(p.which) ? p.which : -1),
  'listing.whisper': (p) => {
    copyText(session.listingWhisper(String(p && p.slot), String(p && p.id)));
    return true;
  },
  'listing.copyItem': (p) => {
    copyText(session.listingItemText(String(p && p.slot), String(p && p.id)));
    return true;
  },
  'auth.signIn': () => openSignIn(),
  'auth.signOut': () => signOut(),
  'auth.check': () => refreshAuth(),
  'trade.scoutAll': async () => {
    await session.scoutAll();
    return true;
  },
  'trade.stop': () => session.stopScout(),
  'clipboard.recheck': () => clipboardWatcher.check(true),
  'clipboard.test': async () => {
    // "Did my copy arrive?": says what is on the clipboard right now, without showing its text.
    const text = await readClipboard();
    const kind = clipboardKind(text);
    session.noteClipboardCheck(kind);
    if (kind === 'item') await clipboardWatcher.check(true);
    else if (kind === 'build-code') session.offerBuild(text, { again: true });
    return { kind };
  },
  'log.pick': async () => {
    const result = await withDialog(() => dialog.showOpenDialog({
      title: 'Find Path of Exile 2’s Client.txt',
      properties: ['openFile'],
      filters: [{ name: 'Client.txt', extensions: ['txt'] }],
    }));
    if (result.canceled || !result.filePaths.length) return null;
    session.setSettings({ logPath: result.filePaths[0] });
    await startLogWatcher();
    return result.filePaths[0];
  },
  'log.auto': async () => {
    session.setSettings({ logPath: '' });
    await startLogWatcher();
    return logWatcher.file;
  },
  // Only ever a page on the official trade site.
  'open.trade': (url) => openTradePage(url),
  'app.quit': () => app.quit(),
  // A newer Rook: look when asked, install only on this press (src/main/updater.js).
  'update.check': () => (updater ? updater.check(true) : null),
  'update.install': () => (updater ? updater.install() : null),
  'update.page': () => { shell.openExternal(require('../core/update-check').RELEASES_PAGE).catch((err) => logLine(`Could not open the browser: ${err.message}`)); return true; },
};

function userError(message) {
  const err = new Error(message);
  err.userFacing = true;
  return err;
}

/** Only known settings, with the right types, get through. */
function sanitiseSettings(patch) {
  const p = patch && typeof patch === 'object' ? patch : {};
  const out = {};
  if (['silent', 'quiet', 'normal', 'chatty'].includes(p.chattiness)) out.chattiness = p.chattiness;
  if (['grim', 'gentle'].includes(p.tone)) out.tone = p.tone;
  if (typeof p.league === 'string' && p.league.trim() && p.league.length <= 80) out.league = p.league.trim();
  if (['available', 'securable', 'online', 'any'].includes(p.tradeStatus)) out.tradeStatus = p.tradeStatus;
  if (['lively', 'calm', 'still'].includes(p.pet)) out.pet = p.pet;
  if (['small', 'medium', 'large'].includes(p.crowSize)) out.crowSize = p.crowSize;
  if (typeof p.clearClipboard === 'boolean') out.clearClipboard = p.clearClipboard;
  if (['rook', 'browser'].includes(p.tradeIn)) out.tradeIn = p.tradeIn;
  if (['answers', 'line', 'mark'].includes(p.alerts)) out.alerts = p.alerts;
  if (typeof p.look === 'string' && p.look.length <= 40) out.look = p.look;
  if (typeof p.wearableOnly === 'boolean') out.wearableOnly = p.wearableOnly;
  if (typeof p.includeUniques === 'boolean') out.includeUniques = p.includeUniques;
  // The session keeps only prices for orbs it knows, as numbers above zero; null puts a price back to the shipped one.
  if (p.orbPrices && typeof p.orbPrices === 'object' && !Array.isArray(p.orbPrices)) {
    out.orbPrices = {};
    for (const [name, value] of Object.entries(p.orbPrices).slice(0, 40)) {
      if (typeof name === 'string' && name.length <= 60 && (value === null || (typeof value === 'number' && Number.isFinite(value)))) out.orbPrices[name] = value;
    }
  }
  if (['greenred', 'blueorange'].includes(p.signals)) out.signals = p.signals;
  if (p.clipboardMode === 'key') out.clipboardMode = 'key';
  // The one-key way needs the helper that sends the game's copy key: Windows only.
  if (p.clipboardMode === 'one' && copyKey && copyKey.available()) out.clipboardMode = 'one';
  if (p.tradeIntro === false) out.tradeIntro = false;
  if (typeof p.setupDone === 'boolean') out.setupDone = p.setupDone;
  if (p.uiScale === 'auto' || (typeof p.uiScale === 'number' && p.uiScale >= 0.5 && p.uiScale <= 3)) out.uiScale = p.uiScale;
  for (const key of ['frame', 'contrast', 'presence']) if (typeof p[key] === 'string' && p[key].length <= 10) out[key] = p[key];
  if (Array.isArray(p.setupMarks)) out.setupMarks = p.setupMarks.filter((m) => typeof m === 'string' && m.length <= 20).slice(0, 10);
  if (p.show && typeof p.show === 'object') {
    out.show = {};
    for (const [key, value] of Object.entries(p.show)) if (typeof value === 'boolean' && /^[a-zA-Z]{1,20}$/.test(key)) out.show[key] = value;
  }
  if (['perch', 'fly'].includes(p.pointAt)) out.pointAt = p.pointAt;
  if (['auto', 'rest', 'touch'].includes(p.wake)) out.wake = p.wake;
  if (['auto', 'left', 'right', 'inventory'].includes(p.dock)) out.dock = p.dock;
  if (['slim', 'regular', 'roomy'].includes(p.room)) out.room = p.room;
  if (typeof p.tidy === 'boolean') out.tidy = p.tidy;
  if (typeof p.updates === 'boolean') out.updates = p.updates;
  if (typeof p.startWithWindows === 'boolean') out.startWithWindows = p.startWithWindows;
  if (p.skipVersion === null || (typeof p.skipVersion === 'string' && p.skipVersion.length <= 16)) out.skipVersion = p.skipVersion;
  if (typeof p.capResists === 'boolean') out.capResists = p.capResists;
  if (typeof p.needsFirst === 'boolean') out.needsFirst = p.needsFirst;
  if (p.planBudget && typeof p.planBudget === 'object') {
    out.planBudget = {};
    if (p.planBudget.amount === null) out.planBudget.amount = null;
    else if (Number.isFinite(Number(p.planBudget.amount)) && Number(p.planBudget.amount) > 0) out.planBudget.amount = Number(p.planBudget.amount);
    if (['exalted', 'divine', 'chaos'].includes(p.planBudget.currency)) out.planBudget.currency = p.planBudget.currency;
  }
  // noFocus is deliberately not settable from the page: only the tray menu changes it.
  if (p.budget && typeof p.budget === 'object') {
    out.budget = {};
    if (p.budget.amount === null) out.budget.amount = null;
    else if (Number.isFinite(Number(p.budget.amount)) && Number(p.budget.amount) > 0) out.budget.amount = Number(p.budget.amount);
    if (['exalted', 'divine', 'chaos'].includes(p.budget.currency)) out.budget.currency = p.budget.currency;
  }
  if (p.rates && typeof p.rates === 'object') {
    out.rates = {};
    for (const currency of ['divine', 'chaos']) if (currency in p.rates) out.rates[currency] = p.rates[currency];
  }
  if (p.hotkeys && typeof p.hotkeys === 'object') {
    out.hotkeys = {};
    for (const name of ['summon', 'readClipboard', 'copyRead']) {
      if (typeof p.hotkeys[name] === 'string' && p.hotkeys[name].length <= 40) out.hotkeys[name] = p.hotkeys[name].trim();
      // The copy key is held while the game's Ctrl+Alt+C is sent: one with Shift, or the game's own, is refused.
      if (name === 'copyRead' && out.hotkeys[name] && !CopyKey.safeKey(out.hotkeys[name])) delete out.hotkeys[name];
    }
  }
  if (typeof p.opacity === 'number' && Number.isFinite(p.opacity)) out.opacity = p.opacity;
  if (p.tint === null || (typeof p.tint === 'number' && Number.isFinite(p.tint))) out.tint = p.tint;
  if (p.windowBox === null) out.windowBox = null;
  else if (p.windowBox && typeof p.windowBox === 'object' && ['x', 'y', 'w', 'h'].every((k) => typeof p.windowBox[k] === 'number' && Number.isFinite(p.windowBox[k]))) {
    out.windowBox = { x: p.windowBox.x, y: p.windowBox.y, w: p.windowBox.w, h: p.windowBox.h };
  }
  if (p.perch && Number.isFinite(p.perch.x) && Number.isFinite(p.perch.y)) {
    out.perch = { x: Math.min(0.98, Math.max(0.02, p.perch.x)), y: Math.min(0.98, Math.max(0.05, p.perch.y)) };
  }
  return out;
}

function registerIpc() {
  ipcMain.handle('rook:invoke', async (event, command, payload) => {
    if (!win || event.sender !== win.webContents) return { ok: false, error: 'Not allowed.' };
    const handler = Object.prototype.hasOwnProperty.call(commands, command) ? commands[command] : null;
    if (!handler) return { ok: false, error: `Unknown command: ${command}` };
    try {
      const value = await handler(payload);
      // (A build code just imported, or a build forgotten: keep or drop its XML for the calculator.)
      if (pobBuildFile) keepBuildXml({ session, file: pobBuildFile, state: pobBuildState, log: logLine });
      return { ok: true, value: value === undefined ? null : value };
    } catch (err) {
      if (err && (err.userFacing || err.name === 'TradeError')) return { ok: false, error: err.message };
      logLine(`Command ${command} failed: ${err && err.stack ? err.stack : err}`);
      return { ok: false, error: 'Something went wrong. Details are in rook.log (tray icon, Open the data folder).' };
    }
  });

  ipcMain.on('rook:interactive', (event, flag) => {
    if (!win || event.sender !== win.webContents) return;
    win.setIgnoreMouseEvents(!flag, { forward: true });
  });

  // The typing box talks back on three channels; only the box itself is listened to.
  const fromPrompt = (event) => Boolean(promptWin && !promptWin.isDestroyed() && event.sender === promptWin.webContents && promptState);
  ipcMain.on('rook:prompt-ready', (event) => {
    if (fromPrompt(event)) promptWin.webContents.send('rook:prompt-init', promptState.init);
  });
  ipcMain.on('rook:prompt-value', (event, text) => {
    if (fromPrompt(event)) promptState.latest = String(text).slice(0, 200000);
  });
  ipcMain.on('rook:prompt-done', (event, text) => {
    if (fromPrompt(event)) finishPrompt(text === null ? null : String(text));
  });

  ipcMain.on('rook:typing', (event, flag) => {
    if (!win || event.sender !== win.webContents) return;
    if (flag) takeKeyboard();
    else releaseKeyboard();
  });

  ipcMain.on('rook:release-focus', (event) => {
    if (!win || event.sender !== win.webContents) return;
    releaseKeyboard();
  });
}

// --------------------------------------------------------------------- boot

function boot() {
  const userData = app.getPath('userData');
  fs.mkdirSync(userData, { recursive: true });
  logFile = path.join(userData, 'rook.log');
  logLine(`Rook ${app.getVersion()} starting (Electron ${process.versions.electron}).`);

  let data;
  try {
    data = {
      recipes: readData('recipes.json'),
      leveling: readData('leveling.json'),
      lines: readData('crow-lines.json'),
      presets: readData('weight-presets.json'),
      seed: readData('trade-stats-seed.json'),
      rates: readData('rates-snapshot.json'),
      support: readData('support.json'),
      looks: readData('looks.json'),
      glossary: readData('glossary.json'),
      orbs: readData('orbs.json'),
      killers: readData('killers.json'),
      keepSell: readData('keep-sell.json'),
      book: readData('book.json'),
      signals: readData('signals.json'),
      checklist: readData('checklist.json'),
      vendorSearch: readData('vendor-search.json'),
      ...readOrbPrices(),
      gameVersion: readGameVersion(),
      needs: readNeeds(),
      fit: readFit(),
      gems: readGems(),
      crafting: readCrafting(),
      overlayPresets: readData('overlay-presets.json'),
      sampleBuild: fs.readFileSync(path.join(ROOT, 'data', 'sample-build.xml'), 'utf8'),
    };
  } catch (err) {
    dialog.showErrorBox('Rook cannot start', err.message);
    app.exit(1);
    return;
  }

  stateStore = new JsonStore(path.join(userData, 'state.json'), { log: logLine });
  statsStore = new JsonStore(path.join(userData, 'trade-stats.json'), { log: logLine });

  session = new Session({
    data,
    store: stateStore,
    statsStore,
    fetch: tradeFetch,
    fetchText: guideFetch,
    emit: send,
    version: app.getVersion(),
  });
  for (const problem of session.recipeProblems) logLine(`recipes.json: ${problem}`);
  // Not started here: only when the first item is copied against a build from Path of Building.
  let engineSettings = null;
  try { engineSettings = readData('engine.json'); } catch (err) { logLine(`engine.json: ${err.message}`); }
  pobEngine = new PobEngine({ root: ROOT, spawn: require('child_process').spawn, log: logLine, settings: engineSettings });
  pobBuildFile = path.join(userData, 'pob-build.xml');
  restoreBuildXml({ session, file: pobBuildFile, state: pobBuildState, log: logLine });
  forgetSpotifySignIn(userData);

  // A newer Rook. He looks once, a little after starting (so the first screen is not kept waiting), and says so
  // once; nothing is fetched or installed until the player presses the button.
  let toldOf = null;
  updater = new Updater({
    version: app.getVersion(),
    packaged: app.isPackaged,
    platform: process.platform,
    fetch: (url, init) => net.fetch(url, init),
    fs,
    path,
    tempDir: path.join(app.getPath('temp'), 'rook-update'),
    spawn: require('child_process').spawn,
    quit: () => app.quit(),
    log: logLine,
    onChange: (view) => {
      session.setUpdate(view);
      if (view.status === 'available' && toldOf !== view.version && session.settings.skipVersion !== view.version) {
        toldOf = view.version;
        send({ type: 'notice', kind: 'ok', text: view.canInstall
          ? `Rook ${view.version} is out. Open Settings to read what changed and install it.`
          : `Rook ${view.version} is out. Close Rook and double-click update.bat in his folder to get it.` });
      }
    },
  });
  // Prices: Rook's own published file (made on his page from poe.ninja's figures, league by league), read
  // once when he starts. Nothing about the player is sent, and nothing repeats.
  setTimeout(() => { readPublishedPrices().catch((err) => logLine(`Prices: not read (${err && err.message}).`)); }, 6000);
  session.setUpdate(updater.view());
  updater.tidy();
  if (session.settings.updates !== false) setTimeout(() => { updater.check(false).catch((err) => logLine(`Update check failed: ${err && err.message}`)); }, 8000);
  applyStartWithWindows();

  Menu.setApplicationMenu(null);
  registerIpc();
  createWindow();
  createTray();
  // The one key that copies and reads. The helper that sends the game's copy key starts on the first press.
  copyKey = new CopyKey({
    spawn: require('child_process').spawn,
    platform: process.platform,
    log: logLine,
    // The game has been sent its copy key: give it a moment to fill the clipboard, then read it once.
    // Read as a copy the player made would be: only what is new counts, so if the game copied nothing (the
    // pointer was on no item) the item from before is not judged again.
    onSent: () => { setTimeout(() => { if (clipboardWatcher) { try { const done = clipboardWatcher.check(false); if (done && typeof done.catch === 'function') done.catch(() => {}); } catch (err) { logLine(`Clipboard read failed: ${err.stack || err}`); } } }, 150); },
    onNotGame: (title) => {
      if (isPlainCopy(copyAccelerator())) handBackCopy();
      else logLine(`Copy key pressed with another window in front (“${String(title || '').slice(0, 80)}”): nothing sent.`);
    },
    onPassed: () => { if (handBackCopy.done) handBackCopy.done(); },
    onProblem: (text) => send({ type: 'notice', text: `${text} Use “Two keys” in Settings for now (Advanced, Game and build).` }),
  });
  // Where the one key cannot work (not Windows), the two-key way is the way.
  if (session.settings.clipboardMode === 'one' && !copyKey.available()) session.setSettings({ clipboardMode: 'key' });
  registerHotkeys();

  clipboardWatcher = new ClipboardWatcher(clipboard);
  clipboardWatcher.on('item', (text) => {
    try {
      session.onClipboardText(text, cursorInWindow());
      logLine(`Item read from the clipboard: ${session.clip.name || 'unnamed'}.`);
      // Path of Building's own numbers for it, a moment later, when the build came from Path of Building.
      askAfterCopy({ session, engine: pobEngine, log: logLine });
    } catch (err) {
      logLine(`Item could not be read: ${err.stack || err}`);
    }
    if (session.settings.clearClipboard) {
      // Optional: with the clipboard emptied, copying the same item again is noticed.
      try {
        const cleared = clipboard.clear();
        if (cleared && typeof cleared.catch === 'function') cleared.catch(() => {});
        clipboardWatcher.forget();
      } catch (_) {
        /* the clipboard was busy; the next copy is still read */
      }
    }
  });
  // A build code copied in Path of Building: Rook offers to import it. Nothing
  // is imported until the player says yes.
  clipboardWatcher.on('build', (code) => {
    try {
      if (session.offerBuild(code)) logLine('A Path of Building code was copied; offered to import it.');
    } catch (err) {
      logLine(`Build offer failed: ${err.stack || err}`);
    }
  });
  // Every change is noted in the log by kind and size, never by content, so "did Rook see my copy?" has an answer.
  clipboardWatcher.on('seen', (kind, length) => logLine(`Clipboard changed: ${kind}, ${length} characters.`));
  clipboardWatcher.on('problem', (err) => logLine(`Clipboard check failed: ${err.stack || err}`));
  clipboardWatcher.on('foreign', () => {
    send({
      type: 'item',
      spoken: false,
      ack: { title: 'An item, but not in English', sub: '', text: 'Rook reads items only as the English game writes them. Set the game’s language to English and copy it again.', tone: 'warn' },
      cursor: null,
    });
  });
  clipboardWatcher.on('link', (link) => {
    // A link Rook can fetch is offered as a guide. He fetches nothing until the player says yes.
    if (session.offerGuideLink(link)) return;
    // Any other link is only worth a word while Rook is still waiting for a build.
    if (session.build) return;
    send({
      type: 'item',
      spoken: false,
      ack: { title: 'That is a link to a build', sub: '', text: 'Rook reads the build itself. In Path of Building press Generate, then Copy, or follow your saved build in the Gear checker.', tone: 'warn' },
      cursor: null,
    });
  });
  refreshAuth().catch((err) => logLine(`Sign-in check: ${err.message}`));

  buildWatcher = new BuildWatcher();
  buildWatcher.on('build', (xml, info) => {
    try {
      session.importBuildFile(xml, { ...info, savedAt: savedAt(info.path) }, { announce: true });
      logLine(`Build read again from ${info.path}`);
    } catch (err) {
      session.setBuildProblem(err && err.userFacing ? err.message : 'The build file could not be read.');
      logLine(`Build file could not be read: ${err.stack || err}`);
    }
  });
  buildWatcher.on('problem', (message) => session.setBuildProblem(message));
  if (session.buildSource && session.buildSource.kind === 'file') {
    // Pick up whatever was saved in Path of Building while Rook was closed.
    const file = session.buildSource.path;
    offeredBuilds.add(file);
    followBuild(file).catch((err) => {
      session.setBuildProblem(err.message);
      logLine(`Saved build not read at start-up: ${err.message}`);
      buildWatcher.start(file, { stale: true }).catch(() => {});
    });
  }

  logWatcher = new LogWatcher();
  logWatcher.on('status', (status) => session.setLogStatus(status.path, status.found));
  logWatcher.on('lines', (lines, info) => {
    try {
      // Every arrival makes a new area record, so this also notices going from
      // one hideout to another of the same name.
      const before = session.tracker.area;
      session.onLogLines(lines, info);
      if (!(info && info.silent) && session.tracker.area !== before) arrivedSomewhere();
    } catch (err) {
      logLine(`Log lines could not be read: ${err.stack || err}`);
    }
  });
  startLogWatcher().catch((err) => logLine(`Log watcher: ${err.message}`));

  screen.on('display-metrics-changed', () => {
    if (win && !win.isDestroyed()) win.setBounds(overlayBounds());
    applyLook();
  });
}

/**
 * Music was removed in 0.27.0. An install from before it may still hold the Spotify sign-in Rook kept
 * (spotify.json, and the copies the store makes beside it): a credential with no use left, so it goes.
 */
function forgetSpotifySignIn(userData) {
  for (const name of ['spotify.json', 'spotify.json.tmp', 'spotify.json.damaged']) {
    const file = path.join(userData, name);
    try {
      fs.unlinkSync(file);
      logLine(`Music was removed from Rook: the saved Spotify sign-in (${name}) was deleted.`);
    } catch (err) {
      if (err.code !== 'ENOENT') logLine(`The old Spotify sign-in (${file}) could not be deleted: ${err.message}`);
    }
  }
}

function flushStores() {
  if (stateStore) stateStore.flush();
  if (statsStore) statsStore.flush();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('rook.overlay');
  app.on('second-instance', openMenu);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', flushStores);
  app.on('will-quit', () => {
    if (copyKey) copyKey.stop();
    globalShortcut.unregisterAll();
    if (logWatcher) logWatcher.stop();
    if (clipboardWatcher) clipboardWatcher.stop();
    if (buildWatcher) buildWatcher.stop();
    if (pobEngine) pobEngine.stop();
    flushStores();
  });
  app.whenReady().then(boot).catch((err) => {
    dialog.showErrorBox('Rook cannot start', `Something went wrong while Rook was starting. Installing Rook again usually puts it right.\n\nThe detail, for anyone helping you:\n${err && err.stack ? err.stack : err}`);
    app.exit(1);
  });
}
