const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("commentatorAccounts", {\n  list: () => ipcRenderer.invoke("oauth:list"),\n  connect: clientId => ipcRenderer.invoke("oauth:connect", clientId),\n  disconnect: accountId => ipcRenderer.invoke("oauth:disconnect", accountId)\n});\ncontextBridge.exposeInMainWorld("commentatorKeys", {
  get: () => ipcRenderer.invoke("keys:get"),
  save: (label, key) => ipcRenderer.invoke("keys:save", label, key),
  clear: () => ipcRenderer.invoke("keys:clear"),
  validate: () => ipcRenderer.invoke("keys:validate"),
  getVideo: videoId => ipcRenderer.invoke("youtube:get-video", videoId)
});
contextBridge.exposeInMainWorld("commentatorUpdater", {
  check: () => ipcRenderer.invoke("updater:check"),
  onStatus: callback => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("updater:status", listener);
    return () => ipcRenderer.removeListener("updater:status", listener);
  }
});
