const { app, BrowserWindow } = require("electron");
const path = require("path");

const SERVER_URL = process.env.PS_CAFE_SERVER_URL || "http://localhost:3030";
let serverInstance;

function startBundledServer() {
  if (process.env.PS_CAFE_EXTERNAL_SERVER === "1") return;
  process.env.PS_CAFE_DATA_DIR = process.env.PS_CAFE_DATA_DIR || app.getPath("userData");
  process.env.PS_CAFE_STATIC_DIR = process.env.PS_CAFE_STATIC_DIR || path.join(app.getAppPath(), "frontend", "src");
  serverInstance = require(path.join(__dirname, "..", "backend", "src", "server.js"));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: "PlayStation Cafe POS",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.loadURL(SERVER_URL);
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
  setTimeout(createWindow, 600);
});

app.on("second-instance", () => {
  const win = BrowserWindow.getAllWindows()[0];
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
