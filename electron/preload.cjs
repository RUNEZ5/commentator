const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("commentatorKeys", {
  get: () => ipcRenderer.invoke("keys:get"),
  save: (label, key) => ipcRenderer.invoke("keys:save", label, key),
  clear: () => ipcRenderer.invoke("keys:clear"),\n  validate: () => ipcRenderer.invoke("keys:validate"),\n  getVideo: videoId => ipcRenderer.invoke("youtube:get-video", videoId)
});
contextBridge.exposeInMainWorld("commentatorUpdater", {
  check: () => ipcRenderer.invoke("updater:check"),
  onStatus: callback => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("updater:status", listener);
    return () => ipcRenderer.removeListener("updater:status", listener);
  }
});
