const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("focusflowDesktop", {
  isDesktop: true,
  platform: process.platform,
  setAlwaysOnTop: (enabled) => ipcRenderer.invoke("focusflow:set-always-on-top", Boolean(enabled)),
  toggleCompact: () => ipcRenderer.invoke("focusflow:toggle-compact"),
  retryMain: (route) => ipcRenderer.invoke("focusflow:retry-main", typeof route === "string" ? route : "/dashboard"),
  openReleases: () => ipcRenderer.invoke("focusflow:open-releases"),
});
