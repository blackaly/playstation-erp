const { app, BrowserWindow } = require("electron");
const path = require("path");

const SERVER_URL = process.env.PS_CAFE_SERVER_URL || "http://localhost:3030";
let serverInstance;
const windows = new Map();

function getLaunchMode(argv = process.argv) {
  if (process.env.PS_CAFE_APP_MODE === "admin") return "admin";
  if (process.env.PS_CAFE_APP_MODE === "pos") return "pos";
  if (argv.includes("--admin")) return "admin";
  return "pos";
}

function startBundledServer() {
  if (process.env.PS_CAFE_EXTERNAL_SERVER === "1") return;
  process.env.PS_CAFE_DATA_DIR = process.env.PS_CAFE_DATA_DIR || app.getPath("userData");
  process.env.PS_CAFE_STATIC_DIR = process.env.PS_CAFE_STATIC_DIR || path.join(app.getAppPath(), "frontend", "src");
  serverInstance = require(path.join(__dirname, "..", "backend", "src", "server.js"));
}

function createWindow(mode = "pos") {
  const existing = windows.get(mode);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.focus();
    return existing;
  }

  const isAdmin = mode === "admin";
  const win = new BrowserWindow({
    width: isAdmin ? 1360 : 1280,
    height: isAdmin ? 860 : 820,
    minWidth: 960,
    minHeight: 640,
    title: isAdmin ? "PlayStation Cafe Admin" : "PlayStation Cafe POS",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const targetUrl = new URL(SERVER_URL);
  targetUrl.searchParams.set("app", mode);
  win.loadURL(targetUrl.toString());
  windows.set(mode, win);
  win.on("closed", () => windows.delete(mode));
  return win;
}

const enforceSingleInstance = process.env.PS_CAFE_EXTERNAL_SERVER !== "1";
const hasSingleInstanceLock = !enforceSingleInstance || app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  console.log("Another PlayStation Cafe POS instance is already running.");
  app.quit();
}

app.setAppUserModelId("com.raqmna.playstationcafe");

app.whenReady().then(() => {
  startBundledServer();
  setTimeout(() => createWindow(getLaunchMode()), 600);
});

app.on("second-instance", (_event, argv) => {
  const mode = getLaunchMode(argv);
  const win = windows.get(mode) || BrowserWindow.getAllWindows()[0];
  if (mode && (!windows.get(mode) || windows.get(mode)?.isDestroyed())) {
    createWindow(mode);
    return;
  }
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  serverInstance?.close();
});
