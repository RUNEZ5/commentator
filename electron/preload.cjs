const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("api", {
  publishComment: (videoUrl, comment, account, channelIndex) => ipcRenderer.invoke("publish-comment", videoUrl, comment, account, channelIndex),
  loadAccountSets: () => ipcRenderer.invoke("account-sets:load"),
  saveAccountSets: accountSets => ipcRenderer.invoke("account-sets:save", accountSets)
});
contextBridge.exposeInMainWorld("commentatorUpdater", {
  check: () => ipcRenderer.invoke("updater:check"),
  onStatus: callback => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("updater:status", listener);
    return () => ipcRenderer.removeListener("updater:status", listener);
  }
});
