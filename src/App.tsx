import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDownToLine, ArrowUpRight, Check, CircleHelp, Clock3, FileText, Film, Layers3, Link2, MessageSquareText, MoreHorizontal, Pause, Play, Plus, Search, Settings2, ShieldCheck, Trash2, Upload, Users } from "lucide-react";

type Video = { id: string; url: string; title: string; added: string };
type ParsedAccount = { email: string; password: string };
type AccountSet = { name: string; accounts: ParsedAccount[] };
type Tab = "videos" | "comments" | "accounts" | "timings";
declare global { interface Window { api?: { publishComment: (videoUrl: string, comment: string, account: ParsedAccount, channelIndex: number) => Promise<{ success: boolean; error?: string; channelName?: string }>; loadAccountSets: () => Promise<{ success: boolean; accountSets: AccountSet[]; error?: string }>; saveAccountSets: (accountSets: AccountSet[]) => Promise<{ success: boolean; error?: string }> }; commentatorUpdater?: { check: () => Promise<{ ok: boolean; message?: string }>; onStatus: (callback: (status: { state: string; message: string; percent?: number }) => void) => () => void } } }
const initialVideos: Video[] = [];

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
  const [accountSets, setAccountSets] = useState<AccountSet[]>(() => read("commentator.accountSets", []));
  const [selectedVideo, setSelectedVideo] = useState("");
  const [url, setUrl] = useState("");
  const [search, setSearch] = useState("");
  const [running, setRunning] = useState(false);
  const [manualIndex, setManualIndex] = useState(0);
  const [manualPublishBusy, setManualPublishBusy] = useState(false);
  const [accountSetName, setAccountSetName] = useState("");
  const [accountText, setAccountText] = useState("");
  const [selectedAccountSetIndex, setSelectedAccountSetIndex] = useState(0);
  const [accountSetsStorageReady, setAccountSetsStorageReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [updateState, setUpdateState] = useState<{state: string; message: string; percent?: number}>({ state: "idle", message: "" });
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [addingVideo, setAddingVideo] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const accountFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { localStorage.setItem("commentator.videos", JSON.stringify(videos)); }, [videos]);
  useEffect(() => { localStorage.setItem("commentator.comments", JSON.stringify(comments)); }, [comments]);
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
  useEffect(() => window.commentatorUpdater?.onStatus(status => { setUpdateState(status); setCheckingUpdate(false); if (status.state === "not-available" || status.state === "error") setNotice(status.message); }), []);
  async function checkForUpdates() {
    if (!window.commentatorUpdater) { setNotice("Проверка обновлений доступна в установленной Windows-версии приложения."); return; }
    setCheckingUpdate(true); setUpdateState({ state: "checking", message: "Проверяем наличие обновлений…" });
    const result = await window.commentatorUpdater.check();
    if (!result.ok) { setCheckingUpdate(false); setNotice(result.message || "Не удалось проверить обновления."); }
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
    const item = { id: crypto.randomUUID(), url: cleanUrl, title, added: new Date().toLocaleDateString("ru-RU") };
    setVideos(old => [item, ...old]); setSelectedVideo(item.id); setUrl(""); setAddingVideo(false);
    setNotice("Видео добавлено в библиотеку.");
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
  function startTimingQueue() {
    const queue = comments[selectedVideo] || [];
    const queueAccounts = accountSets[selectedAccountSetIndex]?.accounts || [];
    const videoUrl = videos.find(video => video.id === selectedVideo)?.url;
    if (!queue.length) { setNotice("Сначала выберите видео с комментариями."); return; }
    if (!videoUrl) { setNotice("Не удалось найти ссылку на выбранное видео."); return; }
    if (!queueAccounts.length) { setNotice("Сначала импортируйте набор аккаунтов."); return; }
    if (!window.api) { setNotice("Запуск очереди доступен в установленной версии приложения."); return; }
    setManualIndex(0);
    setRunning(true);
    setNotice("Очередь готова к ручной публикации.");
  }
  function pauseTimingQueue() {
    setRunning(false);
    setNotice("Очередь приостановлена.");
  }
  async function publishNextComment() {
    const queue = comments[selectedVideo] || [];
    const queueAccounts = accountSets[selectedAccountSetIndex]?.accounts || [];
    const videoUrl = videos.find(video => video.id === selectedVideo)?.url;
    if (!running) { setNotice("Сначала нажмите «Начать очередь»."); return; }
    if (!queue.length || manualIndex >= queue.length) { setNotice("Очередь уже завершена."); return; }
    if (!queueAccounts.length || !videoUrl || !window.api) { setNotice("Выберите видео и набор аккаунтов."); return; }
    const account = queueAccounts[manualIndex % queueAccounts.length];
    setManualPublishBusy(true);
    try {
      const result = await window.api.publishComment(videoUrl, queue[manualIndex], account, manualIndex);
      if (!result.success) {
        setNotice(result.error || `Не удалось отправить комментарий ${manualIndex + 1}.`);
        return;
      }
      const nextIndex = manualIndex + 1;
      setManualIndex(nextIndex);
      if (nextIndex >= queue.length) {
        setRunning(false);
        setNotice(`Очередь завершена. Отправлено комментариев: ${queue.length}.`);
      } else {
        setNotice(`Отправлен комментарий ${nextIndex} из ${queue.length}${result.channelName ? ` от имени «${result.channelName}»` : ""}.`);
      }
    } catch (error) {
      setNotice(error instanceof Error ? `Ошибка публикации: ${error.message}` : "Ошибка публикации.");
    } finally {
      setManualPublishBusy(false);
    }
  }

  const nav = [
    { id: "videos" as Tab, label: "Видео", icon: Film, count: videos.length },
    { id: "comments" as Tab, label: "Комментарии", icon: MessageSquareText, count: totalComments },
    { id: "accounts" as Tab, label: "Аккаунты", icon: Users, count: accountSets.reduce((sum, set) => sum + set.accounts.length, 0) },
    { id: "timings" as Tab, label: "Тайминги", icon: Clock3 },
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
        <div className="page-heading"><div><div className="eyebrow">COMMENTATOR / WORKSPACE</div><h1>{tab === "videos" ? "Видео" : tab === "comments" ? "Комментарии" : tab === "accounts" ? "Аккаунты" : "Тайминги"}</h1><p>{tab === "videos" ? "Соберите видео в отдельные проекты и управляйте ими в одном месте." : tab === "comments" ? "Подготовьте тексты и привяжите их к нужному видео." : tab === "accounts" ? "Импортируйте наборы логинов Google и паролей." : "Запускайте комментарии по очереди с ручным подтверждением."}</p></div><div className="heading-mark"><Layers3 size={22}/></div></div>
        {updateState.state === "downloading" && <div className="notice update-notice"><span>{updateState.message}</span><b>{Math.round(updateState.percent || 0)}%</b><div className="update-progress"><i style={{width: `${updateState.percent || 0}%`}}/></div></div>}{updateState.state === "installing" && <div className="notice update-notice">{updateState.message}</div>}{notice && <div className="notice"><Check size={16}/>{notice}<button onClick={() => setNotice("")}>×</button></div>}
        {tab === "videos" && <>
          <section className="stats-grid"><Stat icon={<Film/>} label="Видео в проектах" value={videos.length + " / 10"} hint="Лимит библиотеки"/><Stat icon={<MessageSquareText/>} label="Подготовлено комментариев" value={String(totalComments)} hint="Во всех проектах"/><Stat icon={<Users/>} label="Импортировано аккаунтов" value={String(accountSets.reduce((sum, set) => sum + set.accounts.length, 0))} hint="Во всех наборах"/></section>
          <section className="panel add-panel"><div className="panel-title"><div><h2>Добавить видео</h2><p>Вставьте ссылку на YouTube — для него будет создан отдельный профиль.</p></div><span className="soft-tag"><Link2 size={13}/> Новый проект</span></div><div className="url-row"><div className="url-input"><Film size={18}/><input value={url} onChange={e => setUrl(e.target.value)} onKeyDown={e => e.key === "Enter" && addVideo()} placeholder="https://www.youtube.com/watch?v=..."/></div><button className="primary-button" onClick={addVideo} disabled={addingVideo}><Plus size={16}/>{addingVideo ? "Получаем данные…" : "Добавить видео"}</button></div><div className="field-note">Поддерживаются ссылки на видео YouTube. Максимум — 10 проектов.</div></section>
          <div className="section-head"><div><h2>Ваши проекты</h2><p>{videos.length ? "Выберите видео, чтобы перейти к его материалам." : "Здесь появятся добавленные видео."}</p></div><div className="search-box"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Найти проект"/></div></div>
          {filteredVideos.length ? <div className="video-grid">{filteredVideos.map(v => <article className={"video-card " + (selectedVideo === v.id ? "selected" : "")} key={v.id} onClick={() => setSelectedVideo(v.id)}><div className="video-cover"><div className="cover-icon"><Film size={25}/></div><span>YOUTUBE PROJECT</span><button className="more" onClick={e => { e.stopPropagation(); setVideos(old => old.filter(x => x.id !== v.id)); if (selectedVideo === v.id) setSelectedVideo(""); }}><Trash2 size={15}/></button></div><div className="video-info"><b>{v.title}</b><span>{v.added} <i/> {(comments[v.id] || []).length} комментариев</span><a href={v.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>Открыть видео <ArrowUpRight size={13}/></a></div></article>)}</div> : <Empty icon={<Film/>} title="Пока нет видео" text="Добавьте ссылку выше, чтобы создать первый проект."/>}
        </>}
        {tab === "comments" && <><section className="panel"><div className="panel-title"><div><h2>Библиотека комментариев</h2><p>Каждая непустая строка текстового файла станет отдельным комментарием.</p></div><span className="soft-tag"><FileText size={13}/> TXT импорт</span></div><label className="field-label">Выберите видео</label><select className="select" value={selectedVideo} onChange={e => { setSelectedVideo(e.target.value); setManualIndex(0); setRunning(false); }}><option value="">Выберите проект…</option>{videos.map(v => <option key={v.id} value={v.id}>{v.title}</option>)}</select><div className="upload-zone" onClick={() => selectedVideo && fileRef.current?.click()}><input ref={fileRef} type="file" accept=".txt,text/plain" hidden onChange={e => importComments(e.target.files?.[0])}/><div className="upload-icon"><Upload size={20}/></div><b>Нажмите, чтобы загрузить TXT-файл</b><span>UTF-8 · один комментарий на строку</span></div></section>{activeVideo && <section className="panel list-panel"><div className="panel-title"><div><h2>{activeVideo.title}</h2><p>Загруженные строки комментариев</p></div><span className="count-pill">{(comments[selectedVideo] || []).length} шт.</span></div>{(comments[selectedVideo] || []).length ? <div className="comment-list">{(comments[selectedVideo] || []).map((c, i) => <div className="comment-row" key={i}><span>{String(i + 1).padStart(2, "0")}</span><p>{c}</p></div>)}</div> : <Empty icon={<MessageSquareText/>} title="Комментариев пока нет" text="Загрузите текстовый файл, чтобы наполнить проект."/>}</section>}</>}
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
          {accountSets.length > 0 && <section className="panel"><div className="panel-title"><div><h2>Сохранённые наборы</h2><p>Пароли хранятся в зашифрованном хранилище Windows.</p></div></div><div className="account-list">{accountSets.map((set, index) => <div className="account-card" key={`${set.name}-${index}`}><div className="account-avatar"><Users size={16}/></div><div className="account-details"><b>{set.name}</b><span>{set.accounts.length} аккаунтов</span><small>{set.accounts.map(a => a.email).slice(0,3).join(", ")}{set.accounts.length > 3 ? "…" : ""}</small></div><button className="secondary-button" onClick={() => setAccountSets(old => old.filter((_, i) => i !== index))}><Trash2 size={14}/> Удалить</button></div>)}</div></section>}
        </>}
        {tab === "timings" && <><section className="panel timing-panel"><div className="panel-title"><div><h2>Ручная очередь публикации</h2><p>Каждый комментарий отправляется только после отдельного подтверждения.</p></div><span className="soft-tag"><Clock3 size={13}/> Без таймера</span></div>
          <label className="field-label">Видео с комментариями</label>
          <select className="select" value={selectedVideo} onChange={e => { setSelectedVideo(e.target.value); setManualIndex(0); setRunning(false); }}><option value="">Выберите проект…</option>{videos.map(video => <option key={video.id} value={video.id}>{video.title} · {(comments[video.id] || []).length} комментариев</option>)}</select>
          <label className="field-label">Набор аккаунтов</label>
          <select className="select" value={String(selectedAccountSetIndex)} onChange={e => { setSelectedAccountSetIndex(Number(e.target.value)); setManualIndex(0); setRunning(false); }}><option value="">Выберите набор…</option>{accountSets.map((set, index) => <option key={`${set.name}-${index}`} value={index}>{set.name} · {set.accounts.length} аккаунтов</option>)}</select>
          <div className="queue-summary"><div><Activity size={18}/><span>В очереди</span><b>{(comments[selectedVideo] || []).length} комментариев</b></div><div><ShieldCheck size={18}/><span>Состояние</span><b>{running ? `Шаг ${manualIndex + 1} из ${(comments[selectedVideo] || []).length}` : "Остановлена"}</b></div></div>
          {running && manualIndex < (comments[selectedVideo] || []).length && <div className="comment-row"><span>{String(manualIndex + 1).padStart(2, "0")}</span><p>{comments[selectedVideo]?.[manualIndex]}</p></div>}
          <div style={{display:"flex",gap:8,marginTop:16}}>
            <button className={running ? "secondary-button" : "primary-button"} onClick={running ? pauseTimingQueue : startTimingQueue}>{running ? <><Pause size={16}/> Остановить очередь</> : <><Play size={16}/> Начать очередь</>}</button>
            {running && <button className="primary-button" onClick={publishNextComment} disabled={manualPublishBusy || manualIndex >= (comments[selectedVideo] || []).length}><Play size={16}/>{manualPublishBusy ? "Отправляем…" : `Опубликовать комментарий ${manualIndex + 1}`}</button>}
          </div>
          <p className="field-note">Аккаунты используются по порядку и повторяются, если комментариев больше, чем аккаунтов. Каждый следующий комментарий отправляется только после подтверждения кнопкой.</p>
        </section></>}
        <footer>COMMENTATOR <span>·</span> Рабочее пространство для авторов <span className="footer-right">v1.0.5</span></footer>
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
