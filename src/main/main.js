// Electron main process entry point.
//
// Owns: the native admin window (renderer, talks to this process over IPC
// only — never over a network socket) and the embedded Express server that
// serves the LAN-facing Form Page + submission API.

const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const { startServer } = require('../server');
const { registerIpcHandlers } = require('./ipcHandlers');
const { ensureDefaultWhitelistEntry } = require('./firstRun');

const PORT = 8080;
const MIN_SPLASH_MS = 900; // avoid a jarring flash on fast startups

let httpServer = null;
let splashWindow = null;

function createSplashWindow() {
  const win = new BrowserWindow({
    width: 420,
    height: 280,
    frame: false,
    resizable: false,
    center: true,
    show: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'splash.html'));
  return win;
}

function createAdminWindow() {
  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    title: 'RTR Admin',
    show: false, // shown once ready, after the splash screen closes
    webPreferences: {
      // Renderer stays isolated from Node; all privileged work (DB access,
      // starting/stopping the LAN server) happens in the main process and
      // is exposed to the renderer only via a preload-defined IPC bridge.
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // Relay renderer-side console output (including uncaught errors) into the
  // main process's own console — there's no dev-tools-attached terminal for
  // an installed build, so this is the only place these would otherwise
  // surface.
  win.webContents.on('console-message', (event) => {
    console.log(`[renderer] ${event.message} (${event.sourceId}:${event.lineNumber})`);
  });

  return win;
}

app.whenReady().then(async () => {
  const splashStartedAt = Date.now();
  splashWindow = createSplashWindow();

  registerIpcHandlers();
  const win = createAdminWindow();

  win.once('ready-to-show', () => {
    const elapsed = Date.now() - splashStartedAt;
    const remaining = Math.max(0, MIN_SPLASH_MS - elapsed);
    setTimeout(() => {
      if (splashWindow) {
        splashWindow.close();
        splashWindow = null;
      }
      win.show();
    }, remaining);
  });

  try {
    ensureDefaultWhitelistEntry();
  } catch (err) {
    console.error('First-run setup failed:', err.message);
  }

  try {
    httpServer = await startServer({ port: PORT });
  } catch (err) {
    // Phase 4: surface this in the admin UI (e.g. "server failed to start:
    // <reason>") instead of only logging it.
    console.error('Failed to start the LAN server:', err.message);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createAdminWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (httpServer) {
    httpServer.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
