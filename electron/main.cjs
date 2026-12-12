const { app, BrowserWindow, dialog, session, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { enableTileCache } = require('./tileCache.cjs');

const projectRoot = path.resolve(__dirname, '..');
let backendProcess;
let backendError;
let backendStderr = '';
let appUrl;
let mainWindow;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app
    .whenReady()
    .then(startDesktop)
    .catch((error) => {
      dialog.showErrorBox('No se pudo iniciar UOH Rutas', error.message);
      app.quit();
    });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && appUrl) createWindow();
  });

  app.on('before-quit', () => backendProcess?.kill());
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

function availablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function runtimePaths() {
  const resources = app.isPackaged ? process.resourcesPath : projectRoot;
  const backendDirectory = app.isPackaged
    ? path.join(resources, 'backend')
    : path.join(projectRoot, 'packaging', 'dist', 'uoh-rutas-backend');
  return {
    backend: path.join(
      backendDirectory,
      process.platform === 'win32' ? 'uoh-rutas-backend.exe' : 'uoh-rutas-backend',
    ),
    frontend: app.isPackaged ? path.join(resources, 'frontend') : path.join(projectRoot, 'frontend', 'dist'),
    sourceData: app.isPackaged ? path.join(resources, 'data') : path.join(projectRoot, 'backend', 'data'),
  };
}

function prepareDatabase(seedPath) {
  const directory = app.getPath('userData');
  const databasePath = path.join(directory, 'rutas.db');
  fs.mkdirSync(directory, { recursive: true });
  if (!fs.existsSync(databasePath)) fs.copyFileSync(seedPath, databasePath, fs.constants.COPYFILE_EXCL);
  return databasePath;
}

function healthCheck(url) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.setTimeout(1200, () => request.destroy(new Error('Timeout esperando al backend.')));
    request.once('error', reject);
  });
}

function withBackendOutput(message, outputLabel = '') {
  return new Error(backendStderr ? `${message}\n\n${outputLabel}${backendStderr}` : message);
}

async function waitForBackend(port) {
  const healthUrl = `http://127.0.0.1:${port}/api/health`;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (backendError) throw backendError;
    if (backendProcess.exitCode !== null) throw withBackendOutput('El backend se cerró durante el inicio.');
    try {
      if (await healthCheck(healthUrl)) return healthUrl.replace('/api/health', '');
    } catch {
      /* Wait for the local server to finish starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw withBackendOutput('El backend no respondió a tiempo.', 'Salida del backend:\n');
}

function backendEnvironment(paths, databasePath, port) {
  const env = {
    ...process.env,
    UOH_DB_PATH: databasePath,
    UOH_FRONTEND_DIST: paths.frontend,
    UOH_SOURCE_DATA_DIR: paths.sourceData,
    UOH_PORT: String(port),
  };
  if (process.platform === 'darwin') {
    // The bundled backend ships its native libraries next to the executable.
    env.DYLD_LIBRARY_PATH = [
      path.join(path.dirname(paths.backend), '_internal'),
      process.env.DYLD_LIBRARY_PATH,
    ]
      .filter(Boolean)
      .join(path.delimiter);
  }
  return env;
}

function launchBackend(paths, databasePath, port) {
  backendProcess = spawn(paths.backend, [], {
    cwd: path.dirname(paths.backend),
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
    env: backendEnvironment(paths, databasePath, port),
  });
  backendProcess.once('error', (error) => {
    backendError = error;
  });
  backendProcess.stderr.on('data', (chunk) => {
    backendStderr = (backendStderr + chunk.toString()).slice(-4000);
    console.error(chunk.toString());
  });
}

async function startDesktop() {
  const paths = runtimePaths();
  const seedDatabase = path.join(paths.sourceData, 'rutas.db');
  for (const requiredPath of [paths.backend, paths.frontend, seedDatabase]) {
    if (!fs.existsSync(requiredPath)) throw new Error(`Falta un archivo de la aplicación: ${requiredPath}`);
  }
  const databasePath = prepareDatabase(seedDatabase);
  const port = await availablePort();
  launchBackend(paths, databasePath, port);
  appUrl = await waitForBackend(port);
  enableTileCache(session.defaultSession, path.join(app.getPath('userData'), 'mapas'));
  createWindow();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== appUrl && !url.startsWith(`${appUrl}/`)) event.preventDefault();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  void mainWindow.loadURL(appUrl);
}
