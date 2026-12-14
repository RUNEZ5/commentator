import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDownToLine, ArrowUpRight, Check, ChevronDown, CircleHelp, Clock3, FileText, Film, Gauge, Layers3, Link2, MessageSquareText, MoreHorizontal, Pause, Play, Plus, Search, Settings2, ShieldCheck, Trash2, Upload, Users } from "lucide-react";

type Video = { id: string; url: string; title: string; added: string };
type Account = { id: string; email: string; label: string; channels: string[] };
type ParsedAccount = { email: string; password: string };
type AccountSet = { name: string; accounts: ParsedAccount[] };
type OAuthAccount = { id: string; email: string; name: string; connectedAt: string; channels: { id: string; title: string; customUrl: string; thumbnail: string }[] };
type Tab = "videos" | "comments" | "accounts" | "timings" | "quota";
type KeyInfo = { label: string; last4: string };
declare global { interface Window { api?: { publishComment: (videoUrl: string, comment: string, account: ParsedAccount, channelIndex: number) => Promise<{ success: boolean; error?: string; channelName?: string }>; loadAccountSets: () => Promise<{ success: boolean; accountSets: AccountSet[]; error?: string }>; saveAccountSets: (accountSets: AccountSet[]) => Promise<{ success: boolean; error?: string }> }; commentatorAccounts?: { list: () => Promise<OAuthAccount[]>; connect: (clientId: string) => Promise<{ ok: boolean; message?: string; account?: OAuthAccount }>; disconnect: (accountId: string) => Promise<{ ok: boolean }>; publishComment: (accountId: string, channelId: string, videoId: string, commentText: string) => Promise<{ ok: boolean; message: string; commentId?: string }> }; commentatorKeys?: { get: () => Promise<KeyInfo | null>; save: (label: string, key: string) => Promise<{ ok: boolean; message?: string; info?: KeyInfo }>; clear: () => Promise<{ ok: boolean; message?: string }>; validate: () => Promise<{ ok: boolean; message: string; quotaExceeded?: boolean }>; getVideo: (videoId: string) => Promise<{ ok: boolean; title?: string; message?: string; quotaExceeded?: boolean }> }; commentatorUpdater?: { check: () => Promise<{ ok: boolean; message?: string }>; onStatus: (callback: (status: { state: string; message: string; percent?: number }) => void) => () => void } } }
const initialVideos: Video[] = [];
const initialAccounts: Account[] = [];

function read<T,>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; } catch { return fallback; }
}
function videoTitle(url: string) {
  try { const parsed = new URL(url); return parsed.hostname.replace("www.", "") + " · " + (parsed.searchParams.get("v") || parsed.pathname.split("/").filter(Boolean).pop() || "Видео"); }
  catch { return "Новое видео"; }
}

export default function App() {
  const [tab, setTab] = useState<Tab>("videos");
  const [videos, setVideos] = useState<Video[]>(() => read("commentator.videos", initialVideos));
  const [comments, setComments] = useState<Record<string, string[]>>(() => read("commentator.comments", {}));
  const [accounts, setAccounts] = useState<Account[]>(() => read("commentator.accounts", initialAccounts));
  const [accountSets, setAccountSets] = useState<AccountSet[]>(() => read("commentator.accountSets", []));
  const [selectedVideo, setSelectedVideo] = useState("");
  const [url, setUrl] = useState("");
  const [search, setSearch] = useState("");
  const [interval, setInterval] = useState(10);
  const [running, setRunning] = useState(false);
  const [accountSetName, setAccountSetName] = useState("");
  const [accountText, setAccountText] = useState("");
  const [selectedAccountSetIndex, setSelectedAccountSetIndex] = useState(0);
  const [accountSetsStorageReady, setAccountSetsStorageReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [updateState, setUpdateState] = useState<{state: string; message: string; percent?: number}>({ state: "idle", message: "" });
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [channelName, setChannelName] = useState("");
  const [oauthClientId, setOauthClientId] = useState(() => localStorage.getItem("commentator.oauthClientId") || "");
  const [connectedAccounts, setConnectedAccounts] = useState<OAuthAccount[]>([]);
  const [accountConnectBusy, setAccountConnectBusy] = useState(false);
  const [publishAccountId, setPublishAccountId] = useState("");
  const [publishChannelId, setPublishChannelId] = useState("");
  const [publishCommentIndex, setPublishCommentIndex] = useState(0);
  const [publishBusy, setPublishBusy] = useState(false);
  const [keyLabel, setKeyLabel] = useState("Основной проект");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [activeKey, setActiveKey] = useState<KeyInfo | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyTest, setKeyTest] = useState<{ state: "idle" | "checking" | "valid" | "error"; message: string }>({ state: "idle", message: "" });
  const [addingVideo, setAddingVideo] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const accountFileRef = useRef<HTMLInputElement>(null);
  const timingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timingRunIdRef = useRef(0);

  useEffect(() => { localStorage.setItem("commentator.videos", JSON.stringify(videos)); }, [videos]);
  useEffect(() => { localStorage.setItem("commentator.comments", JSON.stringify(comments)); }, [comments]);
  useEffect(() => { localStorage.setItem("commentator.accounts", JSON.stringify(accounts)); }, [accounts]);
  useEffect(() => {
    if (!window.api) {
      localStorage.removeItem("commentator.accountSets");
      return;
    }
    window.api.loadAccountSets().then(result => {
      if (!result.success) {
        setNotice(result.error || "Не удалось загрузить защищённые наборы аккаунтов.");
        localStorage.removeItem("commentator.accountSets");
        return;
      }
      if (result.accountSets.length) setAccountSets(result.accountSets);
      localStorage.removeItem("commentator.accountSets");
      setAccountSetsStorageReady(true);
    }).catch(error => {
      setNotice(error instanceof Error ? error.message : "Не удалось загрузить защищённые наборы аккаунтов.");
      localStorage.removeItem("commentator.accountSets");
    });
  }, []);
  useEffect(() => {
    if (!accountSetsStorageReady || !window.api) return;
    window.api.saveAccountSets(accountSets).then(result => {
      if (!result.success) setNotice(result.error || "Не удалось сохранить защищённые наборы аккаунтов.");
    }).catch(error => setNotice(error instanceof Error ? error.message : "Не удалось сохранить защищённые наборы аккаунтов."));
  }, [accountSets, accountSetsStorageReady]);
  useEffect(() => () => {
    timingRunIdRef.current += 1;
    if (timingTimeoutRef.current) clearTimeout(timingTimeoutRef.current);
  }, []);
  useEffect(() => { window.commentatorKeys?.get().then(info => { if (info) { setActiveKey(info); setKeyLabel(info.label); } }); }, []);
  useEffect(() => { window.commentatorAccounts?.list().then(setConnectedAccounts).catch(() => setNotice("Не удалось загрузить сохранённые Google-подключения.")); }, []);
  useEffect(() => window.commentatorUpdater?.onStatus(status => { setUpdateState(status); setCheckingUpdate(false); if (status.state === "not-available" || status.state === "error") setNotice(status.message); }), []);
  async function checkForUpdates() {
    if (!window.commentatorUpdater) { setNotice("Проверка обновлений доступна в установленной Windows-версии приложения."); return; }
    setCheckingUpdate(true); setUpdateState({ state: "checking", message: "Проверяем наличие обновлений…" });
    const result = await window.commentatorUpdater.check();
    if (!result.ok) { setCheckingUpdate(false); setNotice(result.message || "Не удалось проверить обновления."); }
  }

  async function connectGoogle() {
    if (!oauthClientId.trim()) { setNotice("Сначала укажите OAuth Client ID из Google Cloud Console."); return; }
    if (!window.commentatorAccounts) { setNotice("Google OAuth доступен в установленной Windows-версии приложения."); return; }
    localStorage.setItem("commentator.oauthClientId", oauthClientId.trim());
    setAccountConnectBusy(true);
    const result = await window.commentatorAccounts.connect(oauthClientId.trim());
    setAccountConnectBusy(false);
    if (result.ok && result.account) { setConnectedAccounts(old => [...old.filter(a => a.id !== result.account!.id), result.account!]); setNotice("Google подключён. Получено каналов: " + result.account.channels.length + "."); }
    else setNotice(result.message || "Не удалось подключить Google.");
  }
  async function disconnectGoogle(accountId: string) {
    if (!window.commentatorAccounts) return;
    const result = await window.commentatorAccounts.disconnect(accountId);
    if (result.ok) setConnectedAccounts(old => old.filter(a => a.id !== accountId));
  }

  async function publishSelectedComment() {
    const list = comments[selectedVideo] || [];
    const account = connectedAccounts.find(item => item.id === publishAccountId) || connectedAccounts[0];
    const channelId = publishChannelId || account?.channels[0]?.id || "";
    const text = list[publishCommentIndex];
    if (!selectedVideo || !account || !channelId || !text) { setNotice("Выберите видео, подключённый Google-аккаунт, канал и комментарий."); return; }
    if (!window.commentatorAccounts) { setNotice("Публикация доступна в установленной Windows-версии."); return; }
    setPublishBusy(true);
    const result = await window.commentatorAccounts.publishComment(account.id, channelId, selectedVideo, text);
    setPublishBusy(false);
    setNotice(result.message || (result.ok ? "Комментарий отправлен." : "Не удалось отправить комментарий."));
  }
  async function saveApiKey() {
    if (!apiKeyInput.trim()) { setNotice("Введите API-ключ Google Cloud."); return; }
    if (!window.commentatorKeys) { setNotice("Защищённое хранилище доступно в установленной Windows-версии."); return; }
    setKeyBusy(true);
    const result = await window.commentatorKeys.save(keyLabel.trim() || "Основной проект", apiKeyInput.trim());
    setKeyBusy(false);
    if (result.ok && result.info) { setActiveKey(result.info); setApiKeyInput(""); setNotice("Активный API-ключ сохранён в защищённом хранилище Windows."); }
    else setNotice(result.message || "Не удалось сохранить API-ключ.");
  }
  async function testApiKey() {
    if (!activeKey || !window.commentatorKeys) return;
    setKeyTest({ state: "checking", message: "Проверяем доступ к YouTube Data API…" });
    const result = await window.commentatorKeys.validate();
    setKeyTest({ state: result.ok ? "valid" : "error", message: result.message });
  }
  async function clearApiKey() {
    if (!window.commentatorKeys) return;
    setKeyBusy(true); const result = await window.commentatorKeys.clear(); setKeyBusy(false);
    if (result.ok) { setActiveKey(null); setApiKeyInput(""); setNotice("Активный ключ удалён."); }
    else setNotice(result.message || "Не удалось удалить ключ.");
  }

  const totalComments = Object.values(comments).reduce((sum, list) => sum + list.length, 0);
  const filteredVideos = useMemo(() => videos.filter(v => v.title.toLowerCase().includes(search.toLowerCase())), [videos, search]);
  const activeVideo = videos.find(v => v.id === selectedVideo);

  async function addVideo() {
    const cleanUrl = url.trim();
    if (!/^https?:\/\//i.test(cleanUrl)) { setNotice("Вставьте корректную ссылку, начинающуюся с https://"); return; }
    if (videos.length >= 10) { setNotice("Достигнут лимит в 10 видео."); return; }
    let parsed: URL;
    try { parsed = new URL(cleanUrl); } catch { setNotice("Некорректная ссылка на видео."); return; }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const videoId = host === "youtu.be" ? parsed.pathname.split("/").filter(Boolean)[0] : parsed.searchParams.get("v") || parsed.pathname.match(/\/(?:shorts|embed|live)\/([^/?]+)/)?.[1];
    if (!["youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host) || !videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) { setNotice("Не удалось распознать ID YouTube-видео в ссылке."); return; }
    setAddingVideo(true);
    let title = videoTitle(cleanUrl);
    let apiNotice = "";
    if (activeKey && window.commentatorKeys) {
      const details = await window.commentatorKeys.getVideo(videoId);
      if (details.ok && details.title) title = details.title;
      else apiNotice = details.message || "Не удалось получить название через YouTube API.";
    }
    const item = { id: crypto.randomUUID(), url: cleanUrl, title, added: new Date().toLocaleDateString("ru-RU") };
    setVideos(old => [item, ...old]); setSelectedVideo(item.id); setUrl(""); setAddingVideo(false);
    setNotice(apiNotice ? "Видео добавлено. YouTube API: " + apiNotice : "Видео добавлено в библиотеку.");
  }
  function importComments(file?: File) {
    if (!file || !selectedVideo) return;
    const reader = new FileReader();
    reader.onload = () => {
      const lines = String(reader.result || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      setComments(old => ({ ...old, [selectedVideo]: lines }));
      setNotice("Загружено комментариев: " + lines.length);
    };
    reader.readAsText(file, "UTF-8");
  }
  function saveAccountSet(text: string) {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const parsed: ParsedAccount[] = [];
    for (const line of lines) {
      const separatorIndex = line.indexOf("|");
      if (separatorIndex < 0) continue;
      const email = line.slice(0, separatorIndex).trim().toLowerCase();
      const password = line.slice(separatorIndex + 1).trim();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && password) parsed.push({ email, password });
    }
    if (!parsed.length) { setNotice("Не найдено строк в формате email|password."); return; }
    const setName = accountSetName.trim() || "Импортированный набор";
    setAccountSets(old => [...old, { name: setName, accounts: parsed }]);
    setSelectedAccountSetIndex(accountSets.length);
    setAccountText("");
    setAccountSetName("");
    setNotice(`Сохранено аккаунтов: ${parsed.length}.`);
  }
  function importAccounts(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => saveAccountSet(String(reader.result || ""));
    reader.onerror = () => setNotice("Не удалось прочитать файл аккаунтов.");
    reader.readAsText(file, "UTF-8");
  }
  async function publishQueueItem(runId: number, index: number, queue: string[], queueAccounts: ParsedAccount[], intervalMinutes: number, videoUrl: string) {
    if (timingRunIdRef.current !== runId) return;
    const account = queueAccounts[index % queueAccounts.length];
    try {
      const result = await window.api!.publishComment(videoUrl, queue[index], account, index);
      if (timingRunIdRef.current !== runId) return;
      if (!result.success) {
        timingRunIdRef.current += 1;
        setRunning(false);
        setNotice(result.error || `Не удалось отправить комментарий ${index + 1}. Очередь остановлена.`);
        return;
      }
      if (index + 1 >= queue.length) {
        setRunning(false);
        setNotice(`Очередь завершена. Отправлено комментариев: ${queue.length}.`);
        return;
      }
      setNotice(`Отправлен комментарий ${index + 1} из ${queue.length}${result.channelName ? ` от имени «${result.channelName}»` : ""}. Следующий через ${intervalMinutes} мин.`);
      timingTimeoutRef.current = setTimeout(() => {
        void publishQueueItem(runId, index + 1, queue, queueAccounts, intervalMinutes, videoUrl);
      }, intervalMinutes * 60 * 1000);
    } catch (error) {
      if (timingRunIdRef.current !== runId) return;
      timingRunIdRef.current += 1;
      setRunning(false);
      setNotice(error instanceof Error ? `Ошибка публикации: ${error.message}` : "Ошибка публикации. Очередь остановлена.");
    }
  }
  function startTimingQueue() {
    const queue = comments[selectedVideo] || [];
    const queueAccounts = accountSets[selectedAccountSetIndex]?.accounts || [];
    const videoUrl = videos.find(video => video.id === selectedVideo)?.url;
    if (!queue.length) { setNotice("Сначала выберите видео с комментариями."); return; }
    if (!videoUrl) { setNotice("Не удалось найти ссылку на выбранное видео."); return; }
    if (!queueAccounts.length) { setNotice("Сначала импортируйте набор аккаунтов."); return; }
    if (!window.api) { setNotice("Запуск очереди доступен в установленной версии приложения."); return; }
    if (timingTimeoutRef.current) clearTimeout(timingTimeoutRef.current);
    const runId = timingRunIdRef.current + 1;
    timingRunIdRef.current = runId;
    setRunning(true);
    setNotice("");
    void publishQueueItem(runId, 0, queue, queueAccounts, interval, videoUrl);
  }
  function pauseTimingQueue() {
    timingRunIdRef.current += 1;
    if (timingTimeoutRef.current) clearTimeout(timingTimeoutRef.current);
    timingTimeoutRef.current = null;
    setRunning(false);
    setNotice("Очередь приостановлена.");
  }
  function addAccount() {
    const email = accountName.trim();
    if (!email.includes("@")) { setNotice("Укажите корректный Google-адрес."); return; }
    const label = channelName.trim() || email.split("@")[0];
    setAccounts(old => [{ id: crypto.randomUUID(), email, label, channels: [label] }, ...old]);
    setAccountName(""); setChannelName(""); setNotice("Профиль добавлен. Для доступа к каналу используйте официальный Google OAuth.");
  }

  const nav = [
    { id: "videos" as Tab, label: "Видео", icon: Film, count: videos.length },
    { id: "comments" as Tab, label: "Комментарии", icon: MessageSquareText, count: totalComments },
    { id: "accounts" as Tab, label: "Аккаунты", icon: Users, count: accounts.length },
    { id: "timings" as Tab, label: "Тайминги", icon: Clock3 },
    { id: "quota" as Tab, label: "Квота", icon: Gauge },
  ];

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><MessageSquareText size={19}/></div><div><b>commentator</b><span>CREATOR WORKSPACE</span></div></div>
      <div className="workspace-label">РАБОЧЕЕ ПРОСТРАНСТВО</div>
      <nav>{nav.map(item => <button key={item.id} className={tab === item.id ? "nav-item active" : "nav-item"} onClick={() => { setTab(item.id); setNotice(""); }}><item.icon size={18}/><span>{item.label}</span>{item.count !== undefined && <small>{item.count}</small>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><b>Нужна помощь?</b><p>Коротко о работе с проектами и очередью публикаций.</p><a href="https://support.google.com/youtube/" target="_blank" rel="noreferrer">Центр справки <ArrowUpRight size={13}/></a></div><div className="profile-row"><div className="avatar">C</div><div><b>Мой workspace</b><span>Локальный профиль</span></div><MoreHorizontal size={18}/></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>{nav.find(x => x.id === tab)?.label}</b></div><div className="top-actions"><span className="local-status"><i/> Данные сохранены локально</span><button className="secondary-button update-button" onClick={checkForUpdates} disabled={checkingUpdate}><ArrowDownToLine size={15}/>{checkingUpdate ? "Проверяем…" : "Проверить обновления"}</button><button className="icon-button" title="Настройки"><Settings2 size={18}/></button><div className="avatar small">C</div></div></header>
      <div className="page">
        <div className="page-heading"><div><div className="eyebrow">COMMENTATOR / WORKSPACE</div><h1>{tab === "videos" ? "Видео" : tab === "comments" ? "Комментарии" : tab === "accounts" ? "Аккаунты" : tab === "quota" ? "Квота" : "Тайминги"}</h1><p>{tab === "videos" ? "Соберите видео в отдельные проекты и управляйте ими в одном месте." : tab === "comments" ? "Подготовьте тексты и привяжите их к нужному видео." : tab === "accounts" ? "Управляйте подключениями Google и каналами YouTube." : tab === "quota" ? "Храните один активный API-ключ и следите за состоянием лимитов." : "Настройте ритм работы с очередью комментариев."}</p></div><div className="heading-mark"><Layers3 size={22}/></div></div>
        {updateState.state === "downloading" && <div className="notice update-notice"><span>{updateState.message}</span><b>{Math.round(updateState.percent || 0)}%</b><div className="update-progress"><i style={{width: `${updateState.percent || 0}%`}}/></div></div>}{updateState.state === "installing" && <div className="notice update-notice">{updateState.message}</div>}{notice && <div className="notice"><Check size={16}/>{notice}<button onClick={() => setNotice("")}>×</button></div>}
        {tab === "videos" && <>
          <section className="stats-grid"><Stat icon={<Film/>} label="Видео в проектах" value={videos.length + " / 10"} hint="Лимит библиотеки"/><Stat icon={<MessageSquareText/>} label="Подготовлено комментариев" value={String(totalComments)} hint="Во всех проектах"/><Stat icon={<Users/>} label="Профили аккаунтов" value={String(accounts.length)} hint="Google-подключения"/></section>
          <section className="panel add-panel"><div className="panel-title"><div><h2>Добавить видео</h2><p>Вставьте ссылку на YouTube — для него будет создан отдельный профиль.</p></div><span className="soft-tag"><Link2 size={13}/> Новый проект</span></div><div className="url-row"><div className="url-input"><Film size={18}/><input value={url} onChange={e => setUrl(e.target.value)} onKeyDown={e => e.key === "Enter" && addVideo()} placeholder="https://www.youtube.com/watch?v=..."/></div><button className="primary-button" onClick={addVideo} disabled={addingVideo}><Plus size={16}/>{addingVideo ? "Получаем данные…" : "Добавить видео"}</button></div><div className="field-note">Поддерживаются ссылки на видео YouTube. Максимум — 10 проектов.</div></section>
          <div className="section-head"><div><h2>Ваши проекты</h2><p>{videos.length ? "Выберите видео, чтобы перейти к его материалам." : "Здесь появятся добавленные видео."}</p></div><div className="search-box"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Найти проект"/></div></div>
          {filteredVideos.length ? <div className="video-grid">{filteredVideos.map(v => <article className={"video-card " + (selectedVideo === v.id ? "selected" : "")} key={v.id} onClick={() => setSelectedVideo(v.id)}><div className="video-cover"><div className="cover-icon"><Film size={25}/></div><span>YOUTUBE PROJECT</span><button className="more" onClick={e => { e.stopPropagation(); setVideos(old => old.filter(x => x.id !== v.id)); if (selectedVideo === v.id) setSelectedVideo(""); }}><Trash2 size={15}/></button></div><div className="video-info"><b>{v.title}</b><span>{v.added} <i/> {(comments[v.id] || []).length} комментариев</span><a href={v.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>Открыть видео <ArrowUpRight size={13}/></a></div></article>)}</div> : <Empty icon={<Film/>} title="Пока нет видео" text="Добавьте ссылку выше, чтобы создать первый проект."/>}
        </>}
        {tab === "comments" && <><section className="panel"><div className="panel-title"><div><h2>Библиотека комментариев</h2><p>Каждая непустая строка текстового файла станет отдельным комментарием.</p></div><span className="soft-tag"><FileText size={13}/> TXT импорт</span></div><label className="field-label">Выберите видео</label><select className="select" value={selectedVideo} onChange={e => setSelectedVideo(e.target.value)}><option value="">Выберите проект…</option>{videos.map(v => <option key={v.id} value={v.id}>{v.title}</option>)}</select><div className="upload-zone" onClick={() => selectedVideo && fileRef.current?.click()}><input ref={fileRef} type="file" accept=".txt,text/plain" hidden onChange={e => importComments(e.target.files?.[0])}/><div className="upload-icon"><Upload size={20}/></div><b>Нажмите, чтобы загрузить TXT-файл</b><span>UTF-8 · один комментарий на строку</span></div></section><section className="panel">
            <div className="panel-title"><div><h2>Опубликовать один комментарий</h2><p>Опубликуйте отдельный комментарий вручную или настройте последовательную очередь во вкладке «Тайминги».</p></div><span className="soft-tag"><ShieldCheck size={13}/> Ручная публикация</span></div>
            <label className="field-label">Видео</label>
            <select className="select" value={selectedVideo} onChange={e => setSelectedVideo(e.target.value)}><option value="">Выберите проект…</option>{videos.map(v => <option key={v.id} value={v.id}>{v.title}</option>)}</select>
            <label className="field-label">Google-аккаунт</label>
            <select className="select" value={publishAccountId || connectedAccounts[0]?.id || ""} onChange={e => { setPublishAccountId(e.target.value); setPublishChannelId(""); }}><option value="">Выберите подключение…</option>{connectedAccounts.map(a => <option key={a.id} value={a.id}>{a.email}</option>)}</select>
            <label className="field-label">Канал YouTube</label>
            <select className="select" value={publishChannelId || (connectedAccounts.find(a => a.id === (publishAccountId || connectedAccounts[0]?.id))?.channels[0]?.id || "")} onChange={e => setPublishChannelId(e.target.value)}><option value="">Выберите канал…</option>{(connectedAccounts.find(a => a.id === (publishAccountId || connectedAccounts[0]?.id))?.channels || []).map(ch => <option key={ch.id} value={ch.id}>{ch.title}</option>)}</select>
            <label className="field-label">Комментарий из TXT</label>
            <select className="select" value={String(publishCommentIndex)} onChange={e => setPublishCommentIndex(Number(e.target.value))}><option value="">Выберите комментарий…</option>{(comments[selectedVideo] || []).map((text, i) => <option key={i} value={i}>{String(i + 1).padStart(2, "0")} · {text.slice(0, 90)}</option>)}</select>
            {(comments[selectedVideo] || [])[publishCommentIndex] && <div className="comment-row"><span>{String(publishCommentIndex + 1).padStart(2, "0")}</span><p>{comments[selectedVideo][publishCommentIndex]}</p></div>}
            <button className="primary-button" style={{marginTop:16}} onClick={publishSelectedComment} disabled={publishBusy || !connectedAccounts.length || !(comments[selectedVideo] || []).length || !selectedVideo}><Play size={16}/>{publishBusy ? "Отправляем…" : "Опубликовать выбранный комментарий"}</button>
            <p className="field-note">Важно: YouTube публикует от имени канала, связанного с текущей OAuth-сессией; выбор канала здесь проверяет доступ, но не переключает личность публикации. Перед отправкой убедитесь, что в Google авторизован нужный канал. YouTube может отклонить комментарий из-за настроек видео, ограничений аккаунта или квоты.</p>
          </section>{activeVideo && <section className="panel list-panel"><div className="panel-title"><div><h2>{activeVideo.title}</h2><p>Загруженные строки комментариев</p></div><span className="count-pill">{(comments[selectedVideo] || []).length} шт.</span></div>{(comments[selectedVideo] || []).length ? <div className="comment-list">{(comments[selectedVideo] || []).map((c, i) => <div className="comment-row" key={i}><span>{String(i + 1).padStart(2, "0")}</span><p>{c}</p></div>)}</div> : <Empty icon={<MessageSquareText/>} title="Комментариев пока нет" text="Загрузите текстовый файл, чтобы наполнить проект."/>}</section>}</>}
        {tab === "accounts" && <>
          <section className="panel">
            <div className="panel-title"><div><h2>Импорт аккаунтов</h2><p>Каждая строка в формате email|password станет аккаунтом в новом наборе.</p></div><span className="soft-tag"><Users size={13}/> TXT или текст</span></div>
            <label className="field-label">Название набора</label>
            <input className="text-input" value={accountSetName} onChange={e => setAccountSetName(e.target.value)} placeholder="Например, Основной набор"/>
            <label className="field-label">Строки аккаунтов</label>
            <textarea className="text-input" style={{minHeight:120,resize:"vertical"}} value={accountText} onChange={e => setAccountText(e.target.value)} placeholder={"user@example.com|password\nanother@example.com|password"}/>
            <button className="primary-button" style={{marginTop:14}} onClick={() => saveAccountSet(accountText)} disabled={!accountText.trim()}><Plus size={16}/> Сохранить набор</button>
            <input ref={accountFileRef} type="file" accept=".txt,text/plain" hidden onChange={e => { importAccounts(e.target.files?.[0]); e.currentTarget.value = ""; }}/>
            <button className="secondary-button" style={{marginTop:14,marginLeft:8}} onClick={() => accountFileRef.current?.click()}><Upload size={15}/> Загрузить TXT</button>
            {accountSets.length > 0 && <p className="field-note">Импортировано наборов: {accountSets.length}. В Electron пароли сохраняются в зашифрованном виде.</p>}
          </section>
          <section className="panel">
            <div className="panel-title"><div><h2>Подключение Google</h2><p>Войдите в Google через системный браузер. Пароль приложение не получает и не хранит.</p></div><span className="soft-tag"><ShieldCheck size={13}/> OAuth 2.0</span></div>
            <div className="oauth-note"><ShieldCheck size={19}/><div><b>Официальная авторизация Google</b><p>Нужен OAuth Client ID типа Desktop app из вашего проекта Google Cloud. Приложение запросит доступ к YouTube для публикации выбранного комментария. Пароль Google не передаётся приложению.</p></div></div>
            <label className="field-label">Google OAuth Client ID</label>
            <input className="text-input" value={oauthClientId} onChange={e => setOauthClientId(e.target.value)} placeholder="123456789-....apps.googleusercontent.com"/>
            <button className="primary-button" style={{marginTop:14}} onClick={connectGoogle} disabled={accountConnectBusy}><ShieldCheck size={16}/>{accountConnectBusy ? "Ожидаем вход в Google…" : "Войти через Google"}</button>
            <p className="field-note">В Google Cloud Console включите YouTube Data API v3, настройте OAuth consent screen и создайте OAuth Client ID типа Desktop app. Вход откроется в системном браузере.</p>
          </section>
          <div className="section-head"><div><h2>Подключённые Google-аккаунты</h2><p>Каналы, которые Google API вернул для авторизованного пользователя.</p></div></div>
          {connectedAccounts.length ? connectedAccounts.map(account => <section className="panel" key={account.id}>
            <div className="panel-title"><div><h2>{account.name}</h2><p>{account.email}</p></div><button className="secondary-button" onClick={() => disconnectGoogle(account.id)}><Trash2 size={14}/> Отключить</button></div>
            {account.channels.length ? <div className="account-list">{account.channels.map(channel => <div className="account-card" key={channel.id}>{channel.thumbnail ? <img src={channel.thumbnail} alt="" style={{width:36,height:36,borderRadius:10,objectFit:"cover"}}/> : <div className="account-avatar">{channel.title.slice(0,1).toUpperCase()}</div>}<div className="account-details"><b>{channel.title}</b><span>{channel.customUrl || channel.id}</span><small>ID канала: {channel.id}</small></div><span className="pending-tag">Доступен</span></div>)}</div> : <Empty icon={<Users/>} title="Каналы не найдены" text="Google не вернул YouTube-каналы для этого аккаунта."/>}
          </section>) : <Empty icon={<Users/>} title="Нет подключённых аккаунтов" text="Нажмите «Войти через Google», чтобы получить доступные каналы."/>}
          <section className="panel"><b style={{fontSize:12}}>Важно о брендовых каналах</b><p className="field-note">Приложение показывает каналы, которые возвращает YouTube Data API для текущего OAuth-пользователя. API не предоставляет универсального списка всех Brand Accounts и их владельцев; если брендовый канал не вернулся в channels.list(mine=true), приложение не будет придумывать его или считать отдельным аккаунтом.</p></section>
        </>}
        {tab === "quota" && <>
          <section className="panel quota-panel">
            <div className="panel-title"><div><h2>Активный API-ключ</h2><p>Ключ хранится локально; при необходимости замените его вручную.</p></div><span className="soft-tag"><ShieldCheck size={13}/> Защищённое хранение</span></div>
            {activeKey ? <div className="active-key-card"><div className="key-status"><i/> АКТИВЕН</div><b>{activeKey.label}</b><span>••••••••••••{activeKey.last4}</span><small>Ключ зашифрован средствами Windows и хранится локально на этом компьютере.</small><button className="secondary-button" onClick={testApiKey} disabled={keyBusy || keyTest.state === "checking"}><ShieldCheck size={15}/>{keyTest.state === "checking" ? "Проверяем…" : "Проверить ключ"}</button><button className="secondary-button" onClick={clearApiKey} disabled={keyBusy}><Trash2 size={15}/> Удалить ключ</button>{keyTest.message && <div className={"key-test-message " + keyTest.state}>{keyTest.message}</div>}</div> : <div className="empty-key"><ShieldCheck size={22}/><b>Активный ключ ещё не добавлен</b><span>Добавьте API-ключ Google Cloud ниже.</span></div>}
            <div className="form-grid quota-form"><div><label className="field-label">Название проекта</label><input className="text-input" value={keyLabel} onChange={e => setKeyLabel(e.target.value)} placeholder="Например, основной проект"/></div><div><label className="field-label">API-ключ Google Cloud</label><input className="text-input" type="password" value={apiKeyInput} onChange={e => setApiKeyInput(e.target.value)} placeholder={activeKey ? "Введите новый ключ для замены" : "Вставьте API-ключ"}/></div></div>
            <button className="primary-button" onClick={saveApiKey} disabled={keyBusy || !apiKeyInput.trim()}><ShieldCheck size={16}/>{keyBusy ? "Сохраняем…" : activeKey ? "Заменить активный ключ" : "Сохранить активный ключ"}</button>
          </section>
          <section className="panel"><div className="panel-title"><div><h2>Использование квоты</h2><p>Лимиты YouTube Data API задаются для проекта Google Cloud.</p></div><span className="soft-tag"><Gauge size={13}/> Контроль лимита</span></div><div className="quota-info"><b>Точный остаток квоты не предоставляется YouTube Data API по API-ключу</b><p>Проверка ключа расходует 1 единицу квоты. Активный ключ используется и для получения названия добавляемого видео. При превышении дневного лимита приложение покажет ошибку и не переключит ключ автоматически. Фактический расход и остаток смотрите в Google Cloud Console.</p><a href="https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas" target="_blank" rel="noreferrer">Открыть квоты YouTube Data API <ArrowUpRight size={13}/></a></div></section>
        </>}
        {tab === "timings" && <><section className="panel timing-panel"><div className="panel-title"><div><h2>Интервал очереди</h2><p>Комментарии публикуются по очереди с заданной паузой.</p></div><span className="soft-tag"><Clock3 size={13}/> Планировщик</span></div>
          <label className="field-label">Видео с комментариями</label>
          <select className="select" value={selectedVideo} onChange={e => setSelectedVideo(e.target.value)}><option value="">Выберите проект…</option>{videos.map(video => <option key={video.id} value={video.id}>{video.title} · {(comments[video.id] || []).length} комментариев</option>)}</select>
          <label className="field-label">Набор аккаунтов</label>
          <select className="select" value={String(selectedAccountSetIndex)} onChange={e => setSelectedAccountSetIndex(Number(e.target.value))}><option value="">Выберите набор…</option>{accountSets.map((set, index) => <option key={`${set.name}-${index}`} value={index}>{set.name} · {set.accounts.length} аккаунтов</option>)}</select>
          <div className="interval-display"><div><span>Интервал между публикациями</span><strong>{interval} <small>мин</small></strong></div><div className="interval-control"><button onClick={() => setInterval(v => Math.max(1, v - 1))}>−</button><input type="range" min="1" max="120" value={interval} onChange={e => setInterval(Number(e.target.value) || 1)}/><button onClick={() => setInterval(v => Math.min(120, v + 1))}>+</button></div></div><div className="quick-intervals">{[5,10,15,30,60].map(n => <button className={interval === n ? "chosen" : ""} key={n} onClick={() => setInterval(n)}>{n} мин</button>)}</div><div className="queue-summary"><div><Gauge size={18}/><span>В очереди</span><b>{(comments[selectedVideo] || []).length} комментариев</b></div><div><Activity size={18}/><span>Состояние планировщика</span><b>{running ? "Выполняется" : "На паузе"}</b></div></div>
          <button className={running ? "secondary-button" : "primary-button"} onClick={running ? pauseTimingQueue : startTimingQueue}>{running ? <><Pause size={16}/> Приостановить</> : <><Play size={16}/> Запустить</>}</button>
          <p className="field-note">Запуск отправляет первый комментарий сразу, затем ждёт выбранный интервал. Аккаунты набора используются по порядку и зацикливаются; очередь остановится после последнего комментария.</p>
        </section><section className="panel"><div className="panel-title"><div><h2>Как работает очередь</h2><p>Порядок публикации.</p></div></div><div className="steps"><div><span>01</span><div><b>Выберите видео и подготовьте тексты</b><p>Импортируйте комментарии и проверьте содержимое.</p></div></div><div><span>02</span><div><b>Импортируйте набор аккаунтов</b><p>Строки email|password сохраняются в выбранном наборе.</p></div></div><div><span>03</span><div><b>Запустите очередь</b><p>Комментарии публикуются последовательно с заданным интервалом.</p></div></div></div></section></>}
        <footer>COMMENTATOR <span>·</span> Рабочее пространство для авторов <span className="footer-right">v1.0.4</span></footer>
      </div>
    </main>
  </div>;
}

function Stat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint: string }) {
  return <div className="stat-card"><div className="stat-top"><span className="stat-icon">{icon}</span><span>{hint}</span></div><strong>{value}</strong><label>{label}</label></div>;
}
function Empty({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return <div className="empty-state"><div>{icon}</div><b>{title}</b><p>{text}</p></div>;
}
