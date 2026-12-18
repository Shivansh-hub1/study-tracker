const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  net,
  screen,
  session,
  shell,
} = require("electron");
const {
  COMPACT_BOUNDS,
  DEFAULT_BOUNDS,
  DEFAULT_RELEASES_URL,
  QUICK_ROUTES,
  buildAppUrl,
  classifyNavigationUrl,
  isTrustedSender,
  resolveAppOrigin,
  sanitizeWindowState,
} = require("./app-logic");

const APP_ID = "in.devshivansh.focusflow.desktop";
const APP_ORIGIN = resolveAppOrigin(process.env.FOCUSFLOW_URL);
const PARTITION = "persist:focusflow";
const ALLOWED_PERMISSIONS = new Set(["notifications", "media", "fullscreen", "clipboard-sanitized-write"]);

let mainWin = null;
let tray = null;
let isQuitting = false;
let shownTrayHint = false;
let stateSaveTimer = null;
let reconnectTimer = null;
let winState = sanitizeWindowState({}, []);

function statePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function loadWinState() {
  let raw = null;
  try {
    raw = JSON.parse(fs.readFileSync(statePath(), "utf8"));
  } catch {}
  const areas = screen.getAllDisplays().map((d) => d.workArea);
  return sanitizeWindowState(raw, areas);
}

function saveWinState() {
  if (!mainWin || mainWin.isDestroyed()) return;
  try {
    const maximized = mainWin.isMaximized();
    if (!maximized) {
      const b = mainWin.getBounds();
      winState.width = b.width;
      winState.height = b.height;
      winState.x = b.x;
      winState.y = b.y;
    }
    winState.isMaximized = maximized;
    fs.mkdirSync(path.dirname(statePath()), { recursive: true });
    fs.writeFileSync(statePath(), JSON.stringify(winState, null, 2));
  } catch {}
}

function scheduleSaveState() {
  if (stateSaveTimer) clearTimeout(stateSaveTimer);
  stateSaveTimer = setTimeout(saveWinState, 250);
}

function showWindow(routePath) {
  if (!mainWin || mainWin.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
  if (routePath) mainWin.loadURL(buildAppUrl(APP_ORIGIN, routePath));
}

function toggleWindowVisibility() {
  if (!mainWin || mainWin.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWin.isVisible() && mainWin.isFocused()) {
    mainWin.hide();
  } else {
    showWindow();
  }
}

function setAlwaysOnTop(next) {
  winState.alwaysOnTop = Boolean(next);
  if (mainWin && !mainWin.isDestroyed()) mainWin.setAlwaysOnTop(winState.alwaysOnTop);
  saveWinState();
  rebuildMenus();
  return winState.alwaysOnTop;
}

function toggleCompactMode() {
  winState.compact = !winState.compact;
  if (mainWin && !mainWin.isDestroyed()) {
    if (mainWin.isMaximized()) mainWin.unmaximize();
    const target = winState.compact ? COMPACT_BOUNDS : DEFAULT_BOUNDS;
    mainWin.setSize(target.width, target.height, true);
    mainWin.center();
  }
  saveWinState();
  rebuildMenus();
  return winState.compact;
}

function buildNavItems() {
  return QUICK_ROUTES.map((r) => ({
    label: r.label,
    accelerator: r.accelerator,
    click: () => showWindow(r.path),
  }));
}

function buildAppMenu() {
  const isMac = process.platform === "darwin";
  return Menu.buildFromTemplate([
    ...(isMac ? [{ role: "appMenu" }] : []),
    {
      label: "FocusFlow",
      submenu: [
        { label: "Dashboard", accelerator: "CmdOrCtrl+1", click: () => showWindow("/dashboard") },
        { label: "Hide to Tray", accelerator: "CmdOrCtrl+W", click: () => mainWin?.hide() },
        { type: "separator" },
        { label: "Quit FocusFlow", accelerator: "CmdOrCtrl+Q", click: () => { isQuitting = true; app.quit(); } },
      ],
    },
    { label: "Navigate", submenu: buildNavItems() },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { label: "Always on Top", type: "checkbox", checked: winState.alwaysOnTop, accelerator: "CmdOrCtrl+Shift+T", click: (item) => setAlwaysOnTop(item.checked) },
        { label: "Compact Timer Size", type: "checkbox", checked: winState.compact, accelerator: "CmdOrCtrl+Shift+M", click: () => toggleCompactMode() },
        { type: "separator" },
        { label: "Back", accelerator: "Alt+Left", click: () => { if (mainWin?.webContents.navigationHistory.canGoBack()) mainWin.webContents.navigationHistory.goBack(); } },
        { label: "Forward", accelerator: "Alt+Right", click: () => { if (mainWin?.webContents.navigationHistory.canGoForward()) mainWin.webContents.navigationHistory.goForward(); } },
        { role: "reload" },
        { role: "forceReload" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Help",
      submenu: [
        { label: `FocusFlow Desktop v${app.getVersion()}`, enabled: false },
        { type: "separator" },
        { label: "Check for Desktop Updates", click: () => shell.openExternal(DEFAULT_RELEASES_URL) },
        { label: "Open Study Tracker in Browser", click: () => shell.openExternal(buildAppUrl(APP_ORIGIN, "/dashboard")) },
      ],
    },
  ]);
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: "Open FocusFlow", click: () => showWindow() },
    { type: "separator" },
    { label: "Quick Jump", submenu: buildNavItems() },
    { type: "separator" },
    { label: "Always on Top", type: "checkbox", checked: winState.alwaysOnTop, click: (item) => setAlwaysOnTop(item.checked) },
    { label: "Compact Timer Mode", type: "checkbox", checked: winState.compact, click: () => toggleCompactMode() },
    {
      label: "Hide to Tray on Close",
      type: "checkbox",
      checked: winState.closeToTray,
      click: (item) => {
        winState.closeToTray = Boolean(item.checked);
        saveWinState();
        rebuildMenus();
      },
    },
    { type: "separator" },
    { label: "Reload Latest Web App", click: () => { showWindow(); mainWin?.webContents.reloadIgnoringCache(); } },
    { label: "Check for Updates", click: () => shell.openExternal(DEFAULT_RELEASES_URL) },
    { label: "Quit FocusFlow", click: () => { isQuitting = true; app.quit(); } },
  ]);
}

function rebuildMenus() {
  Menu.setApplicationMenu(buildAppMenu());
  if (tray) tray.setContextMenu(buildTrayMenu());
}

function setupTray() {
  if (tray) return;
  const trayIcon = nativeImage.createFromPath(path.join(__dirname, "assets", "tray.png"));
  tray = new Tray(trayIcon.isEmpty() ? nativeImage.createFromPath(path.join(__dirname, "assets", "icon.png")) : trayIcon);
  tray.setToolTip(`FocusFlow v${app.getVersion()} — Study Tracker`);
  tray.on("click", () => toggleWindowVisibility());
  tray.on("double-click", () => showWindow());
  tray.setContextMenu(buildTrayMenu());
}

function setupPermissions() {
  const partSession = session.fromPartition(PARTITION);
  partSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const trusted = isTrustedSender(webContents.getURL(), APP_ORIGIN);
    callback(trusted && ALLOWED_PERMISSIONS.has(permission));
  });
}

function createWindow() {
  winState = loadWinState();
  const offlineUrl = pathToFileURL(path.join(__dirname, "offline.html")).href;
  const iconFile = process.platform === "win32" ? "icon.ico" : "icon.png";

  mainWin = new BrowserWindow({
    width: winState.width,
    height: winState.height,
    x: winState.x,
    y: winState.y,
    minWidth: 380,
    minHeight: 540,
    title: "FocusFlow — Study Tracker",
    backgroundColor: "#0e0f14",
    icon: path.join(__dirname, "assets", iconFile),
    autoHideMenuBar: true,
    show: false,
    alwaysOnTop: winState.alwaysOnTop,
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  if (winState.isMaximized && !winState.compact) mainWin.maximize();

  mainWin.once("ready-to-show", () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    mainWin.show();
  });

  mainWin.on("resize", scheduleSaveState);
  mainWin.on("move", scheduleSaveState);
  mainWin.on("maximize", scheduleSaveState);
  mainWin.on("unmaximize", scheduleSaveState);

  mainWin.on("close", (e) => {
    saveWinState();
    if (!isQuitting && tray && winState.closeToTray) {
      e.preventDefault();
      mainWin.hide();
      if (!shownTrayHint && Notification.isSupported()) {
        shownTrayHint = true;
        new Notification({
          title: "FocusFlow is still running",
          body: "Your study timer and reminders stay active in the system tray.",
          silent: true,
        }).show();
      }
    }
  });

  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    const mode = classifyNavigationUrl(url, APP_ORIGIN);
    if (mode === "in-app") {
      mainWin.loadURL(url);
    } else if (mode === "external") {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWin.webContents.on("will-navigate", (e, url) => {
    if (url.startsWith(offlineUrl)) return;
    const mode = classifyNavigationUrl(url, APP_ORIGIN);
    if (mode === "in-app") return;
    e.preventDefault();
    if (mode === "external") shell.openExternal(url);
  });

  const stopReconnectPoll = () => {
    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const startReconnectPoll = () => {
    if (reconnectTimer || process.env.FOCUSFLOW_SMOKE === "1") return;
    reconnectTimer = setInterval(() => {
      if (!mainWin || mainWin.isDestroyed()) {
        stopReconnectPoll();
        return;
      }
      if (!mainWin.webContents.getURL().startsWith(offlineUrl)) {
        stopReconnectPoll();
        return;
      }
      if (!net.isOnline()) return;
      try {
        const req = net.request({ method: "GET", url: buildAppUrl(APP_ORIGIN, "/api/features") });
        req.on("response", (res) => {
          if (res.statusCode < 500 && mainWin && !mainWin.isDestroyed()) {
            stopReconnectPoll();
            mainWin.loadURL(buildAppUrl(APP_ORIGIN, "/dashboard"));
          }
        });
        req.on("error", () => {});
        req.end();
      } catch {}
    }, 5000);
  };

  mainWin.webContents.on("did-finish-load", () => {
    if (mainWin && !mainWin.isDestroyed() && !mainWin.webContents.getURL().startsWith(offlineUrl)) {
      stopReconnectPoll();
    }
  });

  mainWin.webContents.on("did-fail-load", (_e, errorCode, _desc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || validatedURL.startsWith(offlineUrl)) return;
    mainWin.loadFile(path.join(__dirname, "offline.html")).catch(() => {});
    startReconnectPoll();
  });

  mainWin.loadURL(buildAppUrl(APP_ORIGIN, "/dashboard"));
  if (process.env.FOCUSFLOW_SMOKE === "1") {
    mainWin.webContents.once("did-finish-load", async () => {
      try {
        const title = mainWin.getTitle();
        const url = mainWin.webContents.getURL();
        const hasBridge = await mainWin.webContents.executeJavaScript("Boolean(window.focusflowDesktop && window.focusflowDesktop.isDesktop)");
        console.log(JSON.stringify({ ok: true, version: app.getVersion(), title, url, hasBridge, tray: Boolean(tray) }));
      } catch (e) {
        console.error("SMOKE_ERR", e);
        process.exitCode = 1;
      } finally {
        isQuitting = true;
        app.quit();
      }
    });
    setTimeout(() => { console.error("SMOKE_TIMEOUT"); process.exit(1); }, 25000);
  }
}

function registerIpc() {
  const offlineOriginUrl = pathToFileURL(path.join(__dirname, "offline.html")).href;
  const allowSender = (event) => {
    const url = event.senderFrame?.url || "";
    return isTrustedSender(url, APP_ORIGIN) || url.startsWith(offlineOriginUrl);
  };

  ipcMain.handle("focusflow:set-always-on-top", (event, on) => {
    if (!allowSender(event)) throw new Error("Untrusted origin");
    return setAlwaysOnTop(on);
  });
  ipcMain.handle("focusflow:toggle-compact", (event) => {
    if (!allowSender(event)) throw new Error("Untrusted origin");
    return toggleCompactMode();
  });
  ipcMain.handle("focusflow:retry-main", (event, route) => {
    if (!allowSender(event)) throw new Error("Untrusted origin");
    showWindow(route);
  });
  ipcMain.handle("focusflow:open-releases", (event) => {
    if (!allowSender(event)) throw new Error("Untrusted origin");
    return shell.openExternal(DEFAULT_RELEASES_URL);
  });
}

if (process.env.FOCUSFLOW_SMOKE === "1") {
  app.setPath("userData", path.join(app.getPath("temp"), `focusflow-smoke-${process.pid}`));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(APP_ID);

  app.on("second-instance", () => {
    showWindow();
  });

  app.whenReady().then(() => {
    setupPermissions();
    registerIpc();
    setupTray();
    createWindow();
    rebuildMenus();
    try {
      globalShortcut.register("CommandOrControl+Shift+Space", toggleWindowVisibility);
    } catch {}
  });

  app.on("before-quit", () => {
    isQuitting = true;
    saveWinState();
  });

  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showWindow();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin" && !tray) app.quit();
  });
}
