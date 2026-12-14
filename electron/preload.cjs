const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("api", {
  publishComment: (videoUrl, comment, account, channelIndex) => ipcRenderer.invoke("publish-comment", videoUrl, comment, account, channelIndex),
  loadAccountSets: () => ipcRenderer.invoke("account-sets:load"),
  saveAccountSets: accountSets => ipcRenderer.invoke("account-sets:save", accountSets)
});
contextBridge.exposeInMainWorld("commentatorAccounts", {
  list: () => ipcRenderer.invoke("oauth:list"),
  connect: clientId => ipcRenderer.invoke("oauth:connect", clientId),
  disconnect: accountId => ipcRenderer.invoke("oauth:disconnect", accountId),
  publishComment: (accountId, channelId, videoId, commentText) => ipcRenderer.invoke("youtube:publish-comment", accountId, channelId, videoId, commentText)
});
contextBridge.exposeInMainWorld("commentatorKeys", {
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
