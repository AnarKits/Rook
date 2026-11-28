'use strict';

/**
 * A stand-in for the `electron` module, so the shell (src/main/main.js) can
 * be loaded and driven by the tests without Electron installed.
 *
 * It checks our own wiring: which window options are asked for, which
 * commands exist, what is sent to the page. It cannot tell us how the real
 * Electron behaves on Windows; only running the app does that.
 */

const { EventEmitter } = require('events');

function makeFakeElectron(userDataDir) {
  const record = {
    sent: [],
    errors: [],
    opened: [],
    ipcHandlers: {},
    ipcListeners: {},
    windows: [],
    trays: [],
    partitions: {},
    // What the trade site's account page does when asked: 'in', 'out', or 'error'.
    probe: 'out',
    cookies: [],
    requests: [],
  };

  class FakeWebContents extends EventEmitter {
    send(channel, payload) {
      record.sent.push({ channel, payload });
    }

    setWindowOpenHandler(fn) {
      this.openHandler = fn;
    }

    openDevTools() {}

    setZoomFactor(f) {
      record.zoom = f;
    }

    getURL() {
      return this.url || '';
    }

    loadURL(url) {
      this.url = url;
      setImmediate(() => this.emit('did-navigate', {}, url));
      return Promise.resolve();
    }
  }

  class FakeBrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.webContents = new FakeWebContents();
      this.visible = false;
      this.focused = false;
      this.focusable = options.focusable !== false;
      this.destroyed = false;
      this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height };
      this.calls = [];
      record.windows.push(this);
    }

    // Like Windows: a window that stops being focusable also loses focus.
    setFocusable(flag) {
      this.calls.push(['setFocusable', flag]);
      this.focusable = Boolean(flag);
      if (!this.focusable && this.focused) {
        this.focused = false;
        this.emit('blur');
      }
    }

    setSkipTaskbar(flag) {
      this.calls.push(['setSkipTaskbar', flag]);
    }

    focus() {
      this.calls.push(['focus']);
      if (!this.focusable || this.focused) return;
      this.focused = true;
      this.emit('focus');
    }

    isFocused() {
      return this.focused;
    }

    show() {
      this.calls.push(['show']);
      this.visible = true;
      if (this.focusable && !this.focused) {
        this.focused = true;
        this.emit('focus');
      }
    }

    setTitle(title) {
      this.title = title;
    }

    setMenuBarVisibility() {}

    loadURL(url) {
      return this.webContents.loadURL(url);
    }

    destroy() {
      this.close();
    }

    close() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.emit('closed');
    }

    setAlwaysOnTop(...args) {
      this.calls.push(['setAlwaysOnTop', ...args]);
    }

    setIgnoreMouseEvents(...args) {
      this.calls.push(['setIgnoreMouseEvents', ...args]);
    }

    loadFile(file) {
      this.loadedFile = file;
      setImmediate(() => {
        this.emit('ready-to-show');
        this.webContents.emit('did-finish-load');
      });
      return Promise.resolve();
    }

    showInactive() {
      this.calls.push(['showInactive']);
      this.visible = true;
    }

    // Like Windows: hiding the focused window hands focus to whatever had it before.
    hide() {
      this.calls.push(['hide']);
      this.visible = false;
      if (this.focused) {
        this.focused = false;
        this.emit('blur');
      }
    }

    isVisible() {
      return this.visible;
    }

    isDestroyed() {
      return this.destroyed;
    }

    getBounds() {
      return this.bounds;
    }

    setBounds(bounds) {
      this.bounds = bounds;
    }

    blur() {
      this.calls.push(['blur']);
      if (!this.focused) return;
      this.focused = false;
      this.emit('blur');
    }

    reload() {}
  }

  class FakeTray extends EventEmitter {
    constructor(icon) {
      super();
      this.icon = icon;
      record.trays.push(this);
    }

    setToolTip(text) {
      this.toolTip = text;
    }

    setContextMenu(menu) {
      this.menu = menu;
    }
  }

  const app = Object.assign(new EventEmitter(), {
    isPackaged: true,
    getPath: () => userDataDir,
    getVersion: () => '0.1.0-test',
    requestSingleInstanceLock: () => true,
    setAppUserModelId() {},
    whenReady: () => Promise.resolve(),
    quit() {
      record.quit = true;
    },
    exit(code) {
      record.exitCode = code;
    },
  });

  const globalShortcut = {
    registered: {},
    register(accelerator, fn) {
      if (/bad/i.test(accelerator)) return false;
      this.registered[accelerator] = fn;
      return true;
    },
    unregister(accelerator) {
      delete this.registered[accelerator];
    },
    unregisterAll() {
      this.registered = {};
    },
  };

  const electron = {
    app,
    BrowserWindow: FakeBrowserWindow,
    Menu: { setApplicationMenu() {}, buildFromTemplate: (template) => template },
    Tray: FakeTray,
    clipboard: {
      text: '',
      readText() {
        return this.text;
      },
      writeText(text) {
        this.text = String(text);
      },
      clear() {
        this.text = '';
      },
    },
    dialog: {
      showErrorBox(title, message) {
        record.errors.push({ title, message });
      },
      showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
    },
    globalShortcut,
    ipcMain: {
      handle(channel, fn) {
        record.ipcHandlers[channel] = fn;
      },
      on(channel, fn) {
        record.ipcListeners[channel] = fn;
      },
    },
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from(`sealed:${t}`), decryptString: (b) => String(b).replace(/^sealed:/, '') },
    nativeImage: { createEmpty: () => ({ empty: true }), createFromPath: (file) => ({ file }) },
    net: {
      fetch: async () => {
        throw new Error('no network in tests');
      },
      // Only used to ask the account page whether the session is signed in.
      request(options) {
        const request = new EventEmitter();
        record.requests.push(options);
        request.abort = () => {};
        request.end = () => {
          setImmediate(() => {
            if (record.probe === 'in') request.emit('response', { statusCode: 200 });
            else if (record.probe === 'out') request.emit('redirect', 302, 'GET', 'https://www.pathofexile.com/login', {});
            else request.emit('error', new Error('no network in tests'));
          });
        };
        return request;
      },
    },
    session: {
      fromPartition(name) {
        if (!record.partitions[name]) {
          record.partitions[name] = {
            name,
            fetched: [],
            cleared: 0,
            respond: null, // set to a function (url, init) => response to answer trade requests
            fetch(url, init) {
              this.fetched.push({ url, init });
              if (this.respond) return Promise.resolve(this.respond(url, init));
              return Promise.reject(new Error('no network in tests'));
            },
            cookies: { get: async () => record.cookies },
            clearStorageData() {
              this.cleared += 1;
              record.cookies = [];
              return Promise.resolve();
            },
          };
        }
        return record.partitions[name];
      },
    },
    screen: Object.assign(new EventEmitter(), {
      getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, size: { width: 1920, height: 1080 } }),
      // A test can swap the screen: record.display = { width, height }.
      getDisplayMatching: () => {
        const d = record.display || { width: 1920, height: 1080 };
        return { bounds: { x: 0, y: 0, ...d }, size: d };
      },
      getCursorScreenPoint: () => ({ x: 640, y: 360 }),
    }),
    shell: {
      openExternal(url) {
        record.opened.push(url);
        return Promise.resolve();
      },
      openPath() {
        return Promise.resolve('');
      },
    },
  };

  return { electron, record };
}

module.exports = { makeFakeElectron };
