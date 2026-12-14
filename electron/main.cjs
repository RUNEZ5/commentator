const { app, BrowserWindow, shell, ipcMain, safeStorage } = require("electron");
const crypto = require("node:crypto");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { autoUpdater } = require("electron-updater");

let mainWindow;
let updateWindow;
let updateInProgress = false;
const keyStorePath = () => path.join(app.getPath("userData"), "active-api-key.enc");
const keyMetaPath = () => path.join(app.getPath("userData"), "active-api-key-meta.json");
const oauthStorePath = () => path.join(app.getPath("userData"), "google-accounts.enc");
async function readOAuthAccounts() {
  try { const encrypted = await fs.readFile(oauthStorePath()); return JSON.parse(safeStorage.decryptString(encrypted)); }
  catch { return []; }
}
async function writeOAuthAccounts(accounts) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("Защищённое хранилище Windows недоступно.");
  await fs.writeFile(oauthStorePath(), safeStorage.encryptString(JSON.stringify(accounts)));
}
async function fetchYoutubeChannels(accessToken) {
  const channels = []; let pageToken = "";
  do {
    const params = new URLSearchParams({ part: "snippet,contentDetails", mine: "true", maxResults: "50" });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await fetch("https://youtube.googleapis.com/youtube/v3/channels?" + params, { headers: { Authorization: "Bearer " + accessToken } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error?.message || "Не удалось получить список YouTube-каналов.");
    for (const channel of data.items || []) channels.push({ id: channel.id, title: channel.snippet?.title || "YouTube-канал", customUrl: channel.snippet?.customUrl || "", thumbnail: channel.snippet?.thumbnails?.default?.url || "" });
    pageToken = data.nextPageToken || "";
  } while (pageToken && channels.length < 200);
  return channels;
}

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

ipcMain.handle("oauth:list", async () => {
  const accounts = await readOAuthAccounts();
  return accounts.map(({ id, email, name, channels, connectedAt }) => ({ id, email, name, channels, connectedAt }));
});
ipcMain.handle("oauth:connect", async (_event, clientId) => {
  if (typeof clientId !== "string" || !clientId.trim().endsWith(".apps.googleusercontent.com")) return { ok: false, message: "Введите OAuth Client ID типа Desktop app из Google Cloud Console." };
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: "Защищённое хранилище Windows недоступно; подключение отменено." };
  const state = crypto.randomBytes(24).toString("hex");
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return await new Promise(resolve => {
    let finished = false;
    const finish = result => { if (finished) return; finished = true; clearTimeout(timer); server.close(); resolve(result); };
    const server = http.createServer(async (req, res) => {
      const callback = new URL(req.url, "http://127.0.0.1");
      if (callback.pathname !== "/oauth2callback") { res.writeHead(404).end(); return; }
      if (callback.searchParams.get("state") !== state) { res.writeHead(400).end("OAuth state mismatch. You can close this window."); finish({ ok: false, message: "Проверка OAuth state не пройдена." }); return; }
      const code = callback.searchParams.get("code");
      if (!code) { res.writeHead(400).end("Google authorization failed. You can close this window."); finish({ ok: false, message: callback.searchParams.get("error_description") || callback.searchParams.get("error") || "Google не вернул код авторизации." }); return; }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<h2>Google подключён</h2><p>Можно вернуться в Commentator.</p>");
      try {
        const redirectUri = "http://127.0.0.1:" + server.address().port + "/oauth2callback";
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId.trim(), code, code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirectUri }) });
        const token = await tokenResponse.json();
        if (!tokenResponse.ok || !token.access_token) throw new Error(token.error_description || token.error || "Не удалось получить OAuth-токен.");
        const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + token.access_token } });
        const profile = await profileResponse.json();
        if (!profileResponse.ok || !profile.email) throw new Error("Google не вернул адрес аккаунта.");
        const channels = await fetchYoutubeChannels(token.access_token);
        const accounts = await readOAuthAccounts();
        const id = profile.sub;
        const existing = accounts.findIndex(a => a.id === id);
        const record = { id, email: profile.email, name: profile.name || profile.email, channels, clientId: clientId.trim(), refreshToken: token.refresh_token || accounts[existing]?.refreshToken || "", connectedAt: new Date().toISOString() };
        if (!record.refreshToken) throw new Error("Google не выдал refresh token. Удалите доступ Commentator в настройках Google-аккаунта и подключите снова.");
        if (existing >= 0) accounts[existing] = record; else accounts.push(record);
        await writeOAuthAccounts(accounts);
        finish({ ok: true, account: { id, email: record.email, name: record.name, channels, connectedAt: record.connectedAt } });
      } catch (error) { finish({ ok: false, message: error.message || "Ошибка авторизации Google." }); }
    });
    const timer = setTimeout(() => finish({ ok: false, message: "Время ожидания входа Google истекло." }), 180000);
    server.on("error", error => finish({ ok: false, message: "Не удалось запустить локальный OAuth callback: " + error.message }));
    server.listen(0, "127.0.0.1", async () => {
      const redirectUri = "http://127.0.0.1:" + server.address().port + "/oauth2callback";
      const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      auth.search = new URLSearchParams({ client_id: clientId.trim(), redirect_uri: redirectUri, response_type: "code", scope: "openid email https://www.googleapis.com/auth/youtube.force-ssl", state, code_challenge: challenge, code_challenge_method: "S256", access_type: "offline", prompt: "consent" }).toString();
      try { await shell.openExternal(auth.toString()); } catch (error) { finish({ ok: false, message: "Не удалось открыть браузер: " + error.message }); }
    });
  });
});

ipcMain.handle("youtube:publish-comment", async (_event, accountId, channelId, videoId, commentText) => {
  try {
    if (typeof accountId !== "string" || typeof channelId !== "string" || !/^[a-zA-Z0-9_-]{11}$/.test(videoId || "") || typeof commentText !== "string" || !commentText.trim()) {
      return { ok: false, message: "Выберите канал и видео и укажите непустой текст комментария." };
    }
    const accounts = await readOAuthAccounts();
    const account = accounts.find(item => item.id === accountId);
    if (!account || !account.refreshToken || !account.clientId) return { ok: false, message: "Google-аккаунт не найден или требует повторного подключения." };
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: account.clientId, refresh_token: account.refreshToken, grant_type: "refresh_token" })
    });
    const token = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !token.access_token) return { ok: false, message: token.error_description || "Не удалось обновить Google OAuth-токен. Переподключите аккаунт." };
    const currentChannels = await fetchYoutubeChannels(token.access_token);
    if (!currentChannels.some(channel => channel.id === channelId)) {
      return { ok: false, message: "Выбранный канал не подтверждён текущей OAuth-сессией. Переподключите Google и выберите доступный канал." };
    }
    const response = await fetch("https://youtube.googleapis.com/youtube/v3/commentThreads?part=snippet", {
      method: "POST",
      headers: { Authorization: "Bearer " + token.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ snippet: { videoId, topLevelComment: { snippet: { textOriginal: commentText.trim() } } } })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = data?.error;
      const reason = error?.errors?.[0]?.reason || "";
      const messages = {
        commentsDisabled: "На этом видео комментарии отключены.",
        forbidden: "YouTube запретил публикацию: проверьте права выбранного канала и доступ OAuth.",
        quotaExceeded: "Квота YouTube Data API исчерпана. Повторите после её сброса.",
        processingFailure: "YouTube не смог обработать комментарий. Проверьте текст и повторите вручную."
      };
      return { ok: false, message: messages[reason] || error?.message || "YouTube не принял комментарий (HTTP " + response.status + ")." };
    }
    return { ok: true, commentId: data?.snippet?.topLevelComment?.id || data?.id || "", message: "Комментарий отправлен в YouTube." };
  } catch (error) {
    return { ok: false, message: error.message || "Не удалось опубликовать комментарий." };
  }
});

ipcMain.handle("oauth:disconnect", async (_event, accountId) => {
  const accounts = await readOAuthAccounts();
  await writeOAuthAccounts(accounts.filter(a => a.id !== accountId));
  return { ok: true };
});

ipcMain.handle("keys:get", async () => {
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
ipcMain.handle("keys:validate", async () => {
  try {
    const result = await youtubeApiRequest("videos", { part: "id", id: "dQw4w9WgXcQ" });
    return result.ok ? { ok: true, message: "Ключ работает: YouTube Data API v3 доступен." } : { ok: false, message: result.message, quotaExceeded: result.quotaExceeded };
  } catch { return { ok: false, message: "Не удалось проверить ключ. Проверьте подключение к интернету и наличие сохранённого ключа." }; }
});
ipcMain.handle("youtube:get-video", async (_event, videoId) => {
  if (typeof videoId !== "string" || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return { ok: false, message: "Некорректный ID видео." };
  try {
    const result = await youtubeApiRequest("videos", { part: "snippet", id: videoId });
    if (!result.ok) return result;
    const video = result.data.items && result.data.items[0];
    if (!video) return { ok: false, message: "Видео не найдено или недоступно для просмотра." };
    return { ok: true, title: video.snippet.title };
  } catch { return { ok: false, message: "Не удалось связаться с YouTube API. Проверьте интернет-соединение." }; }
});
ipcMain.handle("keys:clear", async () => {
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
