const { app, BrowserWindow, shell, ipcMain, safeStorage } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { autoUpdater } = require("electron-updater");

let mainWindow;
let updateWindow;
let updateInProgress = false;
const keyStorePath = () => path.join(app.getPath("userData"), "active-api-key.enc");
const keyMetaPath = () => path.join(app.getPath("userData"), "active-api-key-meta.json");

function sendUpdateStatus(state, message, percent) {
  const payload = { state, message, ...(percent === undefined ? {} : { percent }) };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("updater:status", payload);
  if (updateWindow && !updateWindow.isDestroyed()) updateWindow.webContents.send("updater:status", payload);
}

function createUpdateWindow() {
  if (updateWindow && !updateWindow.isDestroyed()) { updateWindow.focus(); return; }
  updateWindow = new BrowserWindow({
    width: 520, height: 360, resizable: false, minimizable: false,
    maximizable: false, title: "Обновление Commentator",
    backgroundColor: "#f5f4f0", autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  updateWindow.loadFile(path.join(__dirname, "updater.html"));
  updateWindow.on("closed", () => { updateWindow = null; });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440, height: 940, minWidth: 900, minHeight: 650,
    backgroundColor: "#f5f4f0", title: "Commentator", autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) shell.openExternal(url);
    return { action: "deny" };
  });
  if (app.isPackaged) mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  else mainWindow.loadURL("http://127.0.0.1:5173");
  mainWindow.on("closed", () => { mainWindow = null; });
}



async function readActiveApiKey() {
  const encrypted = await fs.readFile(keyStorePath());
  return safeStorage.decryptString(encrypted);
}
function youtubeErrorMessage(status, reason, message) {
  if (reason === "quotaExceeded" || reason === "dailyLimitExceeded" || reason === "dailyLimitExceededUnreg") {
    return { message: "Дневная квота YouTube Data API исчерпана. Замените ключ вручную или дождитесь сброса.", quotaExceeded: true };
  }
  if (reason === "keyInvalid" || status === 400) return { message: "API-ключ недействителен. Проверьте его в Google Cloud Console." };
  if (reason === "accessNotConfigured") return { message: "YouTube Data API v3 не включён в этом проекте Google Cloud." };
  if (reason === "ipRefererBlocked" || reason === "refererBlocked" || reason === "ipAddressBlocked") return { message: "Ключ заблокирован ограничениями. Проверьте ограничения API-ключа в Google Cloud Console." };
  if (reason === "forbidden") return { message: "Доступ запрещён. Проверьте разрешения и ограничения API-ключа." };
  return { message: message || "Ошибка YouTube API (" + status + ")." };
}
async function youtubeApiRequest(resource, params) {
  const key = await readActiveApiKey();
  const query = new URLSearchParams({ ...params, key });
  const response = await fetch("https://youtube.googleapis.com/youtube/v3/" + resource + "?" + query.toString());
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = data && data.error;
    const detail = error && error.errors && error.errors[0];
    return { ok: false, ...youtubeErrorMessage(response.status, detail && detail.reason, error && error.message) };
  }
  return { ok: true, data };
}
\nipcMain.handle("keys:get", async () => {
  try { const meta = JSON.parse(await fs.readFile(keyMetaPath(), "utf8")); return meta; }
  catch { return null; }
});
ipcMain.handle("keys:save", async (_event, label, key) => {
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: "Шифрование Windows недоступно. Ключ не сохранён." };
  if (typeof key !== "string" || key.trim().length < 10) return { ok: false, message: "Проверьте API-ключ." };
  try {
    const info = { label: String(label || "Основной проект").slice(0, 80), last4: key.trim().slice(-4) };
    await fs.writeFile(keyStorePath(), safeStorage.encryptString(key.trim()));
    await fs.writeFile(keyMetaPath(), JSON.stringify(info), { mode: 0o600 });
    return { ok: true, info };
  } catch { return { ok: false, message: "Не удалось записать ключ в защищённое хранилище." }; }
});
ipcMain.handle("keys:validate", async () => {\n  try {\n    const result = await youtubeApiRequest("videos", { part: "id", id: "dQw4w9WgXcQ" });\n    return result.ok ? { ok: true, message: "Ключ работает: YouTube Data API v3 доступен." } : { ok: false, message: result.message, quotaExceeded: result.quotaExceeded };\n  } catch { return { ok: false, message: "Не удалось проверить ключ. Проверьте подключение к интернету и наличие сохранённого ключа." }; }\n});\nipcMain.handle("youtube:get-video", async (_event, videoId) => {\n  if (typeof videoId !== "string" || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return { ok: false, message: "Некорректный ID видео." };\n  try {\n    const result = await youtubeApiRequest("videos", { part: "snippet", id: videoId });\n    if (!result.ok) return result;\n    const video = result.data.items && result.data.items[0];\n    if (!video) return { ok: false, message: "Видео не найдено или недоступно для просмотра." };\n    return { ok: true, title: video.snippet.title };\n  } catch { return { ok: false, message: "Не удалось связаться с YouTube API. Проверьте интернет-соединение." }; }\n});\nipcMain.handle("keys:clear", async () => {
  try { await fs.rm(keyStorePath(), { force: true }); await fs.rm(keyMetaPath(), { force: true }); return { ok: true }; }
  catch { return { ok: false, message: "Не удалось удалить ключ." }; }
});

ipcMain.handle("updater:check", async () => {
  if (!app.isPackaged) return { ok: false, message: "Обновления доступны только в установленной версии приложения." };
  if (updateInProgress) return { ok: true, message: "Проверка уже выполняется." };
  updateInProgress = true;
  sendUpdateStatus("checking", "Проверяем наличие обновлений…");
  try {
    await autoUpdater.checkForUpdates();
    return { ok: true };
  } catch (error) {
    updateInProgress = false;
    const message = error && error.message ? error.message : "Не удалось проверить обновления.";
    sendUpdateStatus("error", message);
    return { ok: false, message };
  }
});

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;
autoUpdater.on("update-available", async info => {
  createUpdateWindow();
  sendUpdateStatus("downloading", `Найдена версия ${info.version}. Подготавливаем загрузку…`, 0);
  try { await autoUpdater.downloadUpdate(); }
  catch (error) {
    updateInProgress = false;
    sendUpdateStatus("error", error && error.message ? error.message : "Ошибка загрузки обновления.");
  }
});
autoUpdater.on("download-progress", progress => {
  sendUpdateStatus("downloading", "Загружаем обновление…", progress.percent);
});
autoUpdater.on("update-not-available", () => {
  updateInProgress = false;
  sendUpdateStatus("not-available", "У вас установлена последняя версия Commentator.");
});
autoUpdater.on("update-downloaded", info => {
  sendUpdateStatus("installing", `Версия ${info.version} загружена. Закрываем приложение и устанавливаем обновление…`, 100);
  setTimeout(() => autoUpdater.quitAndInstall(false, true), 1200);
});
autoUpdater.on("error", error => {
  updateInProgress = false;
  sendUpdateStatus("error", error && error.message ? error.message : "Ошибка автообновления.");
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
