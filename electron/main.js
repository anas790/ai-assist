const {
  app,
  BrowserWindow,
  globalShortcut,
  Tray,
  Menu,
  nativeImage,
  ipcMain,
  screen,
} = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

let mainWindow;
let tray;
let djangoProcess;
let restarting = false;
const BACKEND_URL = 'http://127.0.0.1:8765';
const PING_ENDPOINT = `${BACKEND_URL}/api/ping/`;
const isDev = !app.isPackaged;
const WINDOW_WIDTH = 300;
const SKIP_DJANGO_SPAWN = process.env.SKIP_DJANGO_SPAWN === '1';

function getResourcesPath() {
  return isDev ? path.resolve(__dirname, '..') : process.resourcesPath;
}

function getPythonPath() {
  if (isDev) {
    return process.env.PYTHON_PATH || 'python3';
  }
  return path.join(getResourcesPath(), 'python', 'bin', 'python3');
}

function getBackendManagePy() {
  const backendDir = path.join(getResourcesPath(), 'backend');
  return path.join(backendDir, 'manage.py');
}

function waitForBackend(maxAttempts = 120, delay = 500) {
  let attempts = 0;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      attempts += 1;
      const request = http.get(PING_ENDPOINT, (res) => {
        if (res.statusCode === 200) {
          res.resume();
          resolve();
        } else {
          res.resume();
          retry();
        }
      });
      request.on('error', retry);
      function retry() {
        if (attempts >= maxAttempts) {
          reject(new Error('Backend did not respond in time.'));
          return;
        }
        setTimeout(attempt, delay);
      }
    };
    attempt();
  });
}

function isBackendAlive() {
  return new Promise((resolve) => {
    const request = http.get(PING_ENDPOINT, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    request.on('error', () => resolve(false));
  });
}

async function startDjangoBackend(force = false) {
  if (djangoProcess) {
    return;
  }
  if (SKIP_DJANGO_SPAWN && !force) {
    return;
  }
  if (!force) {
    const alreadyRunning = await isBackendAlive();
    if (alreadyRunning) {
      console.log('Django backend already running; skipping spawn.');
      return;
    }
  }
  const pythonPath = getPythonPath();
  const managePy = getBackendManagePy();

  // Use run_daphne.py for ASGI/WebSocket support
  const daphnePy = path.join(path.dirname(managePy), 'run_daphne.py');
  djangoProcess = spawn(pythonPath, [daphnePy], {
    cwd: path.dirname(managePy),
    env: {
      ...process.env,
      PYTHONUNBUFFERED: '1',
      DJANGO_SETTINGS_MODULE: 'server.settings',
    },
    stdio: 'inherit',
  });

  djangoProcess.on('exit', (code, signal) => {
    console.log(`Django process exited with code ${code} signal ${signal}`);
    djangoProcess = undefined;
    if (restarting) {
      setTimeout(() => {
        restarting = false;
        startDjangoBackend(true);
      }, 1000);
      return;
    }
    if (app.isReady()) {
      setTimeout(() => {
        startDjangoBackend();
      }, 1000);
    }
  });

  djangoProcess.on('error', (err) => {
    console.error('Failed to start Django backend:', err);
  });
}

async function createWindow() {
  if (mainWindow) {
    return;
  }

  await waitForBackend();
  const { height } = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    width: WINDOW_WIDTH,
    height,
    useContentSize: true,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    transparent: true,
    vibrancy: 'sidebar',
    visualEffectState: 'active',
    titleBarStyle: 'customButtonsOnHover',
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    await mainWindow.loadURL('http://127.0.0.1:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    await mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    showWindow();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function showWindow() {
  if (!mainWindow) return;
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const x = width - WINDOW_WIDTH;
  mainWindow.setBounds(
    {
      x: Math.max(0, x),
      y: 0,
      width: WINDOW_WIDTH,
      height,
    },
    false,
  );
  mainWindow.show();
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.focus();
}

function toggleWindow() {
  if (!mainWindow) return;
  if (mainWindow.isVisible()) {
    mainWindow.hide();
  } else {
    showWindow();
  }
}

function buildTray() {
  const iconPath = path.join(__dirname, 'assets', 'trayTemplate.png');
  tray = new Tray(nativeImage.createFromPath(iconPath));
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Open Chat', click: () => showWindow() },
    { label: 'Restart Assistant', click: restartAssistant },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]);
  tray.setToolTip('AI Assistant');
  tray.setContextMenu(contextMenu);
  tray.on('click', () => toggleWindow());
}

async function restartAssistant() {
  if (!djangoProcess) {
    await startDjangoBackend(true);
  } else {
    restarting = true;
    djangoProcess.kill();
  }
  if (mainWindow) {
    mainWindow.reload();
  }
}

function registerGlobalShortcuts() {
  const success = globalShortcut.register("CommandOrControl+'", () => {
    toggleWindow();
  });
  if (!success) {
    console.warn('Global shortcut registration failed');
  }
}

function setAutoLaunch() {
  if (process.platform === 'darwin') {
    app.setLoginItemSettings({
      openAtLogin: true,
      path: app.getPath('exe'),
    });
  }
}

function cleanupBackend() {
  if (djangoProcess && !djangoProcess.killed) {
    djangoProcess.kill();
  }
}

app.on('ready', async () => {
  await startDjangoBackend();
  try {
    await createWindow();
    registerGlobalShortcuts();
    buildTray();
    setAutoLaunch();
  } catch (err) {
    console.error('Failed to initialize window:', err);
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  cleanupBackend();
});

app.on('before-quit', () => {
  cleanupBackend();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('window:toggle', toggleWindow);
ipcMain.handle('assistant:restart', restartAssistant);
