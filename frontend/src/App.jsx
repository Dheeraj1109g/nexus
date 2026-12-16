import { Fragment, useEffect, useRef, useState } from "react";
import GoogleButton from "./GoogleButton";

// ---- Change these if your /docs paths differ -------------------------------
const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const WS_API = API.replace(/^http/, "ws"); // http -> ws, https -> wss
const P = {
  login: "/api/v1/auth/login",
  register: "/api/v1/auth/register",
  me: "/api/v1/auth/me",
  workspaces: "/api/v1/workspaces",
  join: "/api/v1/workspaces/join",
  docs: (w) => `/api/v1/workspaces/${w}/docs`,
  doc: (w, d) => `/api/v1/workspaces/${w}/docs/${d}`,
  docSocket: (w, d) => `/api/v1/workspaces/${w}/docs/${d}/ws`,
  channels: (w) => `/api/v1/workspaces/${w}/channels`,
  messages: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/messages`,
  files: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/files`,
  invites: (w) => `/api/v1/workspaces/${w}/invites`,
  socket: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/ws`,
  unread: (w) => `/api/v1/workspaces/${w}/channels/unread`,
  read: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/read`,
  members: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/members`,
  message: (w, c, m) => `/api/v1/workspaces/${w}/channels/${c}/messages/${m}`,
  projects: (w) => `/api/v1/workspaces/${w}/projects`,
  tasks: (w, p) => `/api/v1/workspaces/${w}/projects/${p}/tasks`,
  task: (w, p, t) => `/api/v1/workspaces/${w}/projects/${p}/tasks/${t}`,
  comments: (w, p, t) => `/api/v1/workspaces/${w}/projects/${p}/tasks/${t}/comments`,
};
// -----------------------------------------------------------------------------

const MAX_UPLOAD = 5 * 1024 * 1024;

const COLUMNS = [
  { key: "todo", label: "To do" },
  { key: "in_progress", label: "In progress" },
  { key: "done", label: "Done" },
];
const PRIORITY_COLOR = { low: "#1b8a5a", medium: "#b7791f", high: "#b42318" };

const list = (d) => (Array.isArray(d) ? d : d?.items || []);
const isImage = (name = "") => /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);

function errorText(data, fallback) {
  const d = data?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((e) => e.msg).join(", ");
  return fallback;
}

function userIdFromToken(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part)).sub;
  } catch {
    return null;
  }
}

function timeOf(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function dayOf(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}

// Loads an image with the login token and shows it inline
function ImageThumb({ url, token, filename, onDownload, muted }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let objectUrl = "";
    fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error("bad"))))
      .then((blob) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, token]);

  if (failed) return <button style={linkReset} onClick={onDownload}>📎 {filename}</button>;
  if (!src) return <div style={{ color: muted, fontSize: 18 }}>Loading image…</div>;
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <img
        src={src}
        alt={filename}
        onClick={() => window.open(src, "_blank")}
        style={{ maxWidth: 340, maxHeight: 300, borderRadius: 10, cursor: "zoom-in", display: "block" }}
      />
      <button style={{ ...linkReset, fontSize: 16 }} onClick={onDownload}>⬇ {filename}</button>
    </div>
  );
}
const linkReset = { background: "transparent", border: 0, color: "inherit", cursor: "pointer", fontWeight: 600, padding: 0, textAlign: "left" };

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [me, setMe] = useState(null);
  const [view, setView] = useState("login"); // login | register
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authError, setAuthError] = useState("");

  const [theme, setTheme] = useState(localStorage.getItem("theme") || "light");
  const [isMobile, setIsMobile] = useState(window.innerWidth < 800);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [workspaces, setWorkspaces] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [channels, setChannels] = useState([]);
  const [channel, setChannel] = useState(null);
  const [messages, setMessages] = useState([]);

  const [newWorkspace, setNewWorkspace] = useState("");
  const [newChannel, setNewChannel] = useState("");
  const [draft, setDraft] = useState("");
  const [joinToken, setJoinToken] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [notice, setNotice] = useState("");
  const [live, setLive] = useState(false);
  const [filter, setFilter] = useState("");
  const [msgSearch, setMsgSearch] = useState("");

  const [unread, setUnread] = useState({});
  const [members, setMembers] = useState([]);
  const [showMembers, setShowMembers] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [typingIds, setTypingIds] = useState([]);

  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [newProject, setNewProject] = useState("");
  const [newTask, setNewTask] = useState("");
  const [newPriority, setNewPriority] = useState("medium");
  const [openTaskId, setOpenTaskId] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentDraft, setCommentDraft] = useState("");

  const [progress, setProgress] = useState(null); // { name, pct }
  const [dragging, setDragging] = useState(false);
  const dragCount = useRef(0);
  const [notifPerm, setNotifPerm] = useState(
    "Notification" in window ? Notification.permission : "unsupported"
  );
  const unreadRef = useRef(0);

  const [docs, setDocs] = useState([]);
  const [doc, setDoc] = useState(null);
  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [newDoc, setNewDoc] = useState("");
  const [docLive, setDocLive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tick, setTick] = useState(0);
  const [autosave, setAutosave] = useState(localStorage.getItem("autosave") !== "off");
  const versionRef = useRef(0);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const draftRef = useRef({ title: "", content: "" });

  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const membersRef = useRef([]);
  const typingTimers = useRef({});
  const lastTypingSent = useRef(0);

  const t = themes[theme];
  const s = makeStyles(t, isMobile);
  const myId = userIdFromToken(token);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    localStorage.setItem("theme", next);
  }

  function closeIfMobile() {
    if (isMobile) setSidebarOpen(false);
  }

  function logout() {
    localStorage.removeItem("token");
    setToken("");
    setMe(null);
    setWorkspace(null);
    setChannel(null);
    setMessages([]);
    setDoc(null);
    setUnread({});
    setMembers([]);
    membersRef.current = [];
    setProjects([]);
    setProject(null);
    setTasks([]);
  }

  async function api(path, options = {}) {
    const res = await fetch(API + path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });
    if (res.status === 401) {
      logout();
      throw new Error("Session expired. Log in again.");
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(errorText(data, `Request failed (${res.status})`));
    return data;
  }

  // ---- Auth ----------------------------------------------------------------
  async function submitAuth(e) {
    e.preventDefault();
    setAuthError("");
    try {
      const res = await fetch(API + (view === "login" ? P.login : P.register), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          view === "login"
            ? { email, password }
            : { email, password, display_name: displayName.trim() }
        ),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(errorText(data, "Could not continue."));
      if (view === "register") {
        setView("login");
        setAuthError("Account created. Log in now.");
        return;
      }
      localStorage.setItem("token", data.access_token);
      setToken(data.access_token);
    } catch (err) {
      setAuthError(err.message === "Failed to fetch" ? "Cannot reach the server." : err.message);
    }
  }

  // ---- Workspaces and channels ---------------------------------------------
  async function loadWorkspaces() {
    try {
      setWorkspaces(list(await api(P.workspaces)));
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function createWorkspace(e) {
    e.preventDefault();
    if (!newWorkspace.trim()) return;
    try {
      await api(P.workspaces, { method: "POST", body: JSON.stringify({ name: newWorkspace.trim() }) });
      setNewWorkspace("");
      loadWorkspaces();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function joinWorkspace(e) {
    e.preventDefault();
    if (!joinToken.trim()) return;
    try {
      await api(P.join, { method: "POST", body: JSON.stringify({ token: joinToken.trim() }) });
      setJoinToken("");
      setNotice("Joined the workspace.");
      loadWorkspaces();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function openWorkspace(w) {
    setWorkspace(w);
    setChannel(null);
    setMessages([]);
    setInviteToken("");
    setDoc(null);
    setProject(null);
    setProjects([]);
    setTasks([]);
    setFilter("");
    setUnread({});
    setShowMembers(false);
    loadDocs(w.id);
    loadProjects(w.id);
    try {
      setChannels(list(await api(P.channels(w.id))));
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function createChannel(e) {
    e.preventDefault();
    if (!newChannel) return;
    try {
      await api(P.channels(workspace.id), { method: "POST", body: JSON.stringify({ name: newChannel }) });
      setNewChannel("");
      setChannels(list(await api(P.channels(workspace.id))));
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function createInvite() {
    setNotice("");
    setInviteToken("");
    try {
      const data = await api(P.invites(workspace.id), { method: "POST" });
      setInviteToken(data.token);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteToken);
      setNotice("Invite token copied.");
    } catch {
      setNotice("Could not copy. Select the token and press Ctrl+C.");
    }
  }

  // ---- Projects and tasks --------------------------------------------------
  async function loadProjects(wid) {
    try {
      setProjects(list(await api(P.projects(wid))));
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function loadTasks(wid, pid) {
    try {
      const rows = list(await api(P.tasks(wid, pid)));
      setTasks([...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)));
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function openProject(p) {
    setDoc(null);
    setChannel(null);
    setMessages([]);
    setProject(p);
    setTasks([]);
    setOpenTaskId(null);
    setComments([]);
    closeIfMobile();
    loadTasks(workspace.id, p.id);
  }

  async function createProject(e) {
    e.preventDefault();
    const name = newProject.trim();
    if (!name) return;
    try {
      const created = await api(P.projects(workspace.id), {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setNewProject("");
      await loadProjects(workspace.id);
      openProject(created);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function createTask(e) {
    e.preventDefault();
    const title = newTask.trim();
    if (!title) return;
    try {
      const created = await api(P.tasks(workspace.id, project.id), {
        method: "POST",
        body: JSON.stringify({ title, priority: newPriority }),
      });
      setTasks((prev) => [...prev, created]);
      setNewTask("");
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function moveTask(task, status) {
    try {
      const updated = await api(P.task(workspace.id, project.id, task.id), {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setTasks((prev) => prev.map((x) => (x.id === task.id ? { ...x, ...updated } : x)));
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function toggleComments(task) {
    if (openTaskId === task.id) {
      setOpenTaskId(null);
      return;
    }
    setOpenTaskId(task.id);
    setComments([]);
    setCommentDraft("");
    try {
      const rows = list(await api(P.comments(workspace.id, project.id, task.id)));
      setComments([...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)));
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function addComment(e, task) {
    e.preventDefault();
    const body = commentDraft.trim();
    if (!body) return;
    try {
      const created = await api(P.comments(workspace.id, project.id, task.id), {
        method: "POST",
        body: JSON.stringify({ body }),
      });
      setComments((prev) => [...prev, created]);
      setCommentDraft("");
    } catch (err) {
      setNotice(err.message);
    }
  }

  // ---- Docs ----------------------------------------------------------------
  async function loadDocs(workspaceId) {
    try {
      setDocs(list(await api(P.docs(workspaceId))));
    } catch (err) {
      setNotice(err.message);
    }
  }

  function applyDoc(d) {
    setDocTitle(d.title);
    setDocContent(d.content);
    draftRef.current = { title: d.title, content: d.content };
    versionRef.current = d.version;
    dirtyRef.current = false;
    setDirty(false);
    setConflict(false);
  }

  async function openDoc(d) {
    setChannel(null);
    setMessages([]);
    setProject(null);
    try {
      const full = await api(P.doc(workspace.id, d.id));
      setDoc(full);
      applyDoc(full);
      closeIfMobile();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function createDoc(e) {
    e.preventDefault();
    const title = newDoc.trim();
    if (!title) return;
    try {
      const created = await api(P.docs(workspace.id), {
        method: "POST",
        body: JSON.stringify({ title, content: "" }),
      });
      setNewDoc("");
      loadDocs(workspace.id);
      setChannel(null);
      setMessages([]);
      setProject(null);
      setDoc(created);
      applyDoc(created);
      closeIfMobile();
    } catch (err) {
      setNotice(err.message);
    }
  }

  // Saves what is in the editor right now. If you kept typing while the save
  // was in flight, your newer text is kept and saved again after.
  async function saveDoc() {
    if (!doc || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const sent = { title: draftRef.current.title, content: draftRef.current.content };
    try {
      const saved = await api(P.doc(workspace.id, doc.id), {
        method: "PATCH",
        body: JSON.stringify({
          title: sent.title.trim() || doc.title,
          content: sent.content,
          base_version: versionRef.current,
        }),
      });
      versionRef.current = saved.version;
      setDoc(saved);
      loadDocs(workspace.id);
      const unchanged =
        draftRef.current.title === sent.title && draftRef.current.content === sent.content;
      if (unchanged) {
        dirtyRef.current = false;
        setDirty(false);
        setConflict(false);
      } else {
        setTick((n) => n + 1);
      }
    } catch (err) {
      if (err.message.startsWith("Someone else")) setConflict(true);
      setNotice(err.message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function loadLatest() {
    try {
      const latest = await api(P.doc(workspace.id, doc.id));
      setDoc(latest);
      applyDoc(latest);
      setNotice("");
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function deleteDoc() {
    try {
      await api(P.doc(workspace.id, doc.id), { method: "DELETE" });
      setDoc(null);
      loadDocs(workspace.id);
    } catch (err) {
      setNotice(err.message);
    }
  }

  function toggleAutosave(on) {
    setAutosave(on);
    localStorage.setItem("autosave", on ? "on" : "off");
  }

  // Autosave 1.5 seconds after you stop typing
  useEffect(() => {
    if (!doc || !dirty || conflict || !autosave) return;
    const timer = setTimeout(saveDoc, 1500);
    return () => clearTimeout(timer);
  }, [docTitle, docContent, dirty, conflict, autosave, tick]);

  // ---- Messages ------------------------------------------------------------
  function addMessage(m) {
    setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  }

  async function openChannel(c) {
    setDoc(null);
    setProject(null);
    setMsgSearch("");
    try {
      await api(`/api/v1/workspaces/${workspace.id}/channels/${c.id}/join`, { method: "POST" });
    } catch (err) {
      setNotice(err.message);
    }
    setChannel(c);
    setMessages([]);
    closeIfMobile();
    setTypingIds([]);
    setEditingId(null);
    loadMembers(workspace.id, c.id);
    markRead(workspace.id, c.id);
    try {
      const data = list(await api(P.messages(workspace.id, c.id)));
      // Show oldest first, whichever order the server returns
      setMessages([...data].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)));
    } catch (err) {
      setNotice(err.message);
    }
  }

  // ---- Unread, members, typing, edit/delete ---------------------------------
  async function loadUnread(wid) {
    try {
      const rows = list(await api(P.unread(wid)));
      setUnread(Object.fromEntries(rows.map((r) => [r.channel_id, r.unread])));
    } catch {
      /* badges are optional */
    }
  }

  async function markRead(wid, cid) {
    try {
      await api(P.read(wid, cid), { method: "POST" });
    } catch {
      /* ignore */
    }
    setUnread((u) => ({ ...u, [cid]: 0 }));
  }

  async function loadMembers(wid, cid) {
    try {
      const rows = list(await api(P.members(wid, cid)));
      membersRef.current = rows;
      setMembers(rows);
    } catch {
      membersRef.current = [];
      setMembers([]);
    }
  }

  // Reads from a ref so socket handlers always see the latest members
  const nameOf = (uid) => membersRef.current.find((x) => x.id === uid)?.display_name;

  function showTyping(uid, on) {
    clearTimeout(typingTimers.current[uid]);
    setTypingIds((prev) => {
      const rest = prev.filter((x) => x !== uid);
      return on ? [...rest, uid] : rest;
    });
    if (on) {
      typingTimers.current[uid] = setTimeout(
        () => setTypingIds((prev) => prev.filter((x) => x !== uid)),
        4000
      );
    }
  }

  function onDraftChange(e) {
    setDraft(e.target.value);
    const ws = socketRef.current;
    const now = Date.now();
    if (ws && ws.readyState === WebSocket.OPEN && e.target.value && now - lastTypingSent.current > 2000) {
      lastTypingSent.current = now;
      ws.send(JSON.stringify({ typing: true }));
    }
  }

  function startEdit(m) {
    setEditingId(m.id);
    setEditText(m.body);
  }

  async function saveEdit(m) {
    const body = editText.trim();
    if (!body || body === m.body) return setEditingId(null);
    try {
      const updated = await api(P.message(workspace.id, channel.id, m.id), {
        method: "PATCH",
        body: JSON.stringify({ body }),
      });
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...updated } : x)));
      setEditingId(null);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function removeMessage(m) {
    if (!window.confirm("Delete this message?")) return;
    try {
      await api(P.message(workspace.id, channel.id, m.id), { method: "DELETE" });
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
    } catch (err) {
      setNotice(err.message);
    }
  }

  // One socket per open channel; reconnect every 3 seconds if it drops
  useEffect(() => {
    if (!token || !workspace || !channel) return;
    const myIdHere = userIdFromToken(token);
    let closed = false;
    let retry;

    function connect() {
      const ws = new WebSocket(
        `${WS_API}${P.socket(workspace.id, channel.id)}?token=${encodeURIComponent(token)}`
      );
      socketRef.current = ws;
      ws.onopen = () => setLive(true);
      ws.onmessage = (e) => {
        const data = JSON.parse(e.data);
        if (data.event === "user.typing") {
          if (data.user_id !== myIdHere) showTyping(data.user_id, data.typing);
          return;
        }
        if (data.event === "message.edited") {
          const m = data.message;
          if (m) setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...m } : x)));
          return;
        }
        if (data.event === "message.deleted") {
          const id = data.message_id || data.message?.id || data.id;
          if (id) setMessages((prev) => prev.filter((x) => x.id !== id));
          return;
        }
        if (data.event !== "message.created") return;
        const m = data.message;
        addMessage(m);
        showTyping(m.user_id, false);
        if (m.user_id !== myIdHere && !document.hidden) markRead(workspace.id, channel.id);
        // Tab in the background: count unread and show a notification
        if (document.hidden && m.user_id !== myIdHere) {
          unreadRef.current += 1;
          document.title = `(${unreadRef.current}) Nexus`;
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification(`#${channel.name}`, {
              body: `${nameOf(m.user_id) || m.user_name || "Someone"}: ${m.file ? "sent a file" : m.body}`,
            });
          }
        }
      };
      ws.onclose = (e) => {
        setLive(false);
        if (closed) return;
        if (e.code === 4401) return logout();
        if (e.code === 4403 || e.code === 4404) {
          setNotice("You do not have access to this channel.");
          return;
        }
        retry = setTimeout(connect, 3000);
      };
    }

    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      socketRef.current?.close();
      socketRef.current = null;
      setLive(false);
    };
  }, [token, workspace?.id, channel?.id]);

  // One socket per open document; reconnect every 3 seconds if it drops
  useEffect(() => {
    if (!token || !workspace || !doc) return;
    const myIdHere = userIdFromToken(token);
    let closed = false;
    let retry;
    let current;

    function connect() {
      current = new WebSocket(
        `${WS_API}${P.docSocket(workspace.id, doc.id)}?token=${encodeURIComponent(token)}`
      );
      current.onopen = () => setDocLive(true);
      current.onmessage = (e) => {
        const data = JSON.parse(e.data);
        if (data.event === "doc.deleted") {
          setNotice("This document was deleted.");
          setDoc(null);
          loadDocs(workspace.id);
          return;
        }
        if (data.event !== "doc.updated" || data.by === myIdHere) return;
        if (data.doc.version <= versionRef.current) return;
        if (dirtyRef.current) {
          setConflict(true);
          setNotice("Someone else saved a newer version. Load it, or keep typing and your save will be rejected.");
        } else {
          applyDoc(data.doc);
        }
      };
      current.onclose = (e) => {
        setDocLive(false);
        if (closed) return;
        if (e.code === 4401) return logout();
        if (e.code === 4403 || e.code === 4404) {
          setNotice("You do not have access to this document.");
          return;
        }
        retry = setTimeout(connect, 3000);
      };
    }

    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      current?.close();
      setDocLive(false);
    };
  }, [token, workspace?.id, doc?.id]);

  // ---- Files ---------------------------------------------------------------
  // XMLHttpRequest instead of fetch, because fetch cannot report upload progress
  function xhrUpload(file) {
    return new Promise((resolve, reject) => {
      const form = new FormData();
      form.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API}${P.files(workspace.id, channel.id)}`);
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setProgress({ name: file.name, pct: Math.round((e.loaded / e.total) * 100) });
      };
      xhr.onload = () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
        if (xhr.status === 401) {
          logout();
          return reject(new Error("Session expired. Log in again."));
        }
        if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
        reject(new Error(errorText(data, `Upload failed (${xhr.status})`)));
      };
      xhr.onerror = () => reject(new Error("Cannot reach the server."));
      xhr.send(form);
    });
  }

  async function sendFiles(files) {
    if (!channel) return;
    for (const file of files) {
      if (file.size > MAX_UPLOAD) {
        setNotice(`${file.name} is too large (limit 5 MB).`);
        continue;
      }
      setProgress({ name: file.name, pct: 0 });
      try {
        addMessage(await xhrUpload(file));
      } catch (err) {
        setNotice(err.message);
      }
    }
    setProgress(null);
  }

  function pickFiles(e) {
    const files = [...e.target.files];
    e.target.value = ""; // lets you pick the same file again
    sendFiles(files);
  }

  function onDragEnter(e) {
    if (!channel) return;
    e.preventDefault();
    dragCount.current += 1;
    setDragging(true);
  }
  function onDragLeave() {
    dragCount.current = Math.max(0, dragCount.current - 1);
    if (dragCount.current === 0) setDragging(false);
  }
  function onDrop(e) {
    if (!channel) return;
    e.preventDefault();
    dragCount.current = 0;
    setDragging(false);
    sendFiles([...e.dataTransfer.files]);
  }
  function onPaste(e) {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) {
      e.preventDefault();
      sendFiles(files);
    }
  }

  async function downloadFile(m) {
    try {
      const res = await fetch(`${API}${P.files(workspace.id, m.channel_id)}/${m.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) return logout();
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = m.file.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function sendMessage(e) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ body }));
      return;
    }
    // Socket is down: fall back to a normal POST
    try {
      const m = await api(P.messages(workspace.id, channel.id), {
        method: "POST",
        body: JSON.stringify({ body }),
      });
      addMessage(m);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function enableNotifications() {
    if (!("Notification" in window)) return setNotice("This browser does not support notifications.");
    const result = await Notification.requestPermission();
    setNotifPerm(result);
    setNotice(result === "granted" ? "Notifications are on." : "Notifications are blocked in your browser settings.");
  }

  // ---- Small effects -------------------------------------------------------
  useEffect(() => {
    if (!token) return;
    loadWorkspaces();
    api(P.me).then(setMe).catch(() => {});
  }, [token]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 800);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Clear the unread count in the tab title when you come back
  useEffect(() => {
    const reset = () => {
      if (!document.hidden) {
        unreadRef.current = 0;
        document.title = "Nexus";
      }
    };
    document.addEventListener("visibilitychange", reset);
    window.addEventListener("focus", reset);
    return () => {
      document.removeEventListener("visibilitychange", reset);
      window.removeEventListener("focus", reset);
    };
  }, []);

  // Unread badges for the other channels, refreshed every 15 seconds
  useEffect(() => {
    if (!token || !workspace) return;
    loadUnread(workspace.id);
    const id = setInterval(() => loadUnread(workspace.id), 15000);
    return () => clearInterval(id);
  }, [token, workspace?.id]);

  // Coming back to the tab marks the open channel as read
  useEffect(() => {
    if (!workspace || !channel) return;
    const onVisible = () => {
      if (!document.hidden) markRead(workspace.id, channel.id);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [workspace?.id, channel?.id]);

  // ---- Screens -------------------------------------------------------------
  if (!token) {
    return (
      <div style={s.center}>
        <form onSubmit={submitAuth} style={s.card}>
          <h2 style={{ margin: 0 }}>{view === "login" ? "Log in to Nexus" : "Create your account"}</h2>
          {view === "register" && (
            <input style={s.input} placeholder="Your name" value={displayName}
              onChange={(e) => setDisplayName(e.target.value)} required />
          )}
          <input style={s.input} type="email" placeholder="Email" value={email}
            onChange={(e) => setEmail(e.target.value)} required />
          <input style={s.input} type="password" placeholder="Password" value={password}
            onChange={(e) => setPassword(e.target.value)} required />
          {authError && <p style={s.error}>{authError}</p>}
          <button style={s.authBtn}>{view === "login" ? "Log in" : "Create account"}</button>
          <button type="button" style={s.link}
            onClick={() => { setView(view === "login" ? "register" : "login"); setAuthError(""); }}>
            {view === "login" ? "Create an account" : "I already have an account"}
          </button>
          <div style={s.googleWrap}>
            <GoogleButton
              api={API}
              onSuccess={(tk) => {
                localStorage.setItem("token", tk);
                setToken(tk);
              }}
            />
          </div>
          <button type="button" style={s.link} onClick={toggleTheme}>
            {theme === "light" ? "🌙 Dark mode" : "☀️ Light mode"}
          </button>
        </form>
      </div>
    );
  }

  const q = filter.trim().toLowerCase();
  const shownChannels = q ? channels.filter((c) => c.name.toLowerCase().includes(q)) : channels;
  const shownDocs = q ? docs.filter((d) => d.title.toLowerCase().includes(q)) : docs;
  const shownProjects = q ? projects.filter((p) => p.name.toLowerCase().includes(q)) : projects;

  const mq = msgSearch.trim().toLowerCase();
  const shownMessages = mq
    ? messages.filter(
        (m) =>
          (m.body || "").toLowerCase().includes(mq) ||
          (m.file?.filename || "").toLowerCase().includes(mq) ||
          (m.user_name || nameOf(m.user_id) || "").toLowerCase().includes(mq)
      )
    : messages;

  const words = docContent.trim() ? docContent.trim().split(/\s+/).length : 0;
  const hamburger = isMobile && (
    <button type="button" style={s.link} onClick={() => setSidebarOpen(true)}>☰</button>
  );

  return (
    <div style={s.app}>
      {isMobile && sidebarOpen && <div style={s.backdrop} onClick={() => setSidebarOpen(false)} />}

      {(!isMobile || sidebarOpen) && (
        <aside style={s.sidebar}>
          <div style={s.sideHead}>
            <strong>Nexus</strong>
            <button style={{ ...s.link, color: t.sideMuted }} onClick={logout}>Log out</button>
          </div>
          {me && <p style={s.me}>Signed in as {me.display_name}</p>}

          <p style={s.label}>Workspaces</p>
          {workspaces.map((w) => (
            <button key={w.id} style={{ ...s.item, ...(workspace?.id === w.id ? s.active : {}) }}
              onClick={() => openWorkspace(w)}>{w.name}</button>
          ))}
          <form onSubmit={createWorkspace} style={s.row}>
            <input style={s.small} placeholder="New workspace" value={newWorkspace}
              onChange={(e) => setNewWorkspace(e.target.value)} />
            <button style={s.smallBtn}>Add</button>
          </form>
          <form onSubmit={joinWorkspace} style={s.row}>
            <input style={s.small} placeholder="Invite token" value={joinToken}
              onChange={(e) => setJoinToken(e.target.value)} />
            <button style={s.smallBtn}>Join</button>
          </form>

          {workspace && (
            <>
              <input style={{ ...s.small, flex: "none", marginTop: 14 }} placeholder="Filter channels and docs"
                value={filter} onChange={(e) => setFilter(e.target.value)} />

              <p style={s.label}>Channels</p>
              {shownChannels.map((c) => (
                <button key={c.id} style={{ ...s.item, ...(channel?.id === c.id ? s.active : {}) }}
                  onClick={() => openChannel(c)}>
                  # {c.name}
                  {unread[c.id] > 0 && channel?.id !== c.id && <span style={s.badge}>{unread[c.id]}</span>}
                </button>
              ))}
              <form onSubmit={createChannel} style={s.row}>
                <input style={s.small} placeholder="new-channel" value={newChannel}
                  onChange={(e) =>
                    setNewChannel(e.target.value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 50))
                  } />
                <button style={s.smallBtn}>Add</button>
              </form>

              <p style={s.label}>Projects</p>
              {shownProjects.map((p) => (
                <button key={p.id} style={{ ...s.item, ...(project?.id === p.id ? s.active : {}) }}
                  onClick={() => openProject(p)}>▦ {p.name}</button>
              ))}
              <form onSubmit={createProject} style={s.row}>
                <input style={s.small} placeholder="New project" value={newProject}
                  onChange={(e) => setNewProject(e.target.value)} />
                <button style={s.smallBtn}>Add</button>
              </form>

              <p style={s.label}>Docs</p>
              {shownDocs.map((d) => (
                <button key={d.id} style={{ ...s.item, ...(doc?.id === d.id ? s.active : {}) }}
                  onClick={() => openDoc(d)}>{d.title}</button>
              ))}
              <form onSubmit={createDoc} style={s.row}>
                <input style={s.small} placeholder="New doc" value={newDoc}
                  onChange={(e) => setNewDoc(e.target.value)} />
                <button style={s.smallBtn}>Add</button>
              </form>

              <button style={s.item} onClick={createInvite}>Create invite</button>
              {inviteToken && (
                <div style={{ padding: "0 8px", display: "grid", gap: 6 }}>
                  <small style={{ color: t.sideMuted }}>Send this token. It expires soon and shows only once:</small>
                  <div style={s.row}>
                    <input style={s.small} readOnly value={inviteToken} onFocus={(e) => e.target.select()} />
                    <button type="button" style={s.smallBtn} onClick={copyInvite}>Copy</button>
                  </div>
                </div>
              )}
            </>
          )}

          <div style={{ marginTop: "auto", paddingTop: 20, display: "grid", gap: 4 }}>
            <button style={s.item} onClick={toggleTheme}>
              {theme === "light" ? "🌙 Dark mode" : "☀️ Light mode"}
            </button>
            {notifPerm === "default" && (
              <button style={s.item} onClick={enableNotifications}>🔔 Enable notifications</button>
            )}
          </div>
        </aside>
      )}

      <main style={s.main}>
        {doc ? (
          <>
            <header style={s.header}>
              <span style={s.headLeft}>
                {hamburger}
                <input style={s.docTitle} value={docTitle}
                  onChange={(e) => {
                    setDocTitle(e.target.value);
                    draftRef.current.title = e.target.value;
                    dirtyRef.current = true;
                    setDirty(true);
                  }} />
              </span>
              <span style={s.headRight}>
                <span style={{ color: docLive ? "#1b8a5a" : "#b7791f", fontWeight: 600, fontSize: 16 }}>
                  {docLive ? "● Live" : "Connecting…"}
                </span>
                <span style={{ color: t.muted, fontSize: 16 }}>{words} words</span>
                <span style={{ color: t.muted, fontSize: 16 }}>
                  {saving ? "Saving…" : dirty ? "Unsaved" : "Saved"}
                </span>
                <label style={{ ...s.link, display: "flex", gap: 6, alignItems: "center" }}>
                  <input type="checkbox" checked={autosave} onChange={(e) => toggleAutosave(e.target.checked)} />
                  Autosave
                </label>
                {conflict && <button style={s.link} onClick={loadLatest}>Load latest</button>}
                <button style={s.button} onClick={saveDoc}>Save</button>
                <button style={s.link} onClick={deleteDoc}>Delete</button>
              </span>
            </header>
            {notice && <div style={s.notice} onClick={() => setNotice("")}>{notice}</div>}
            <textarea style={s.editor} value={docContent} placeholder="Start writing…"
              onChange={(e) => {
                setDocContent(e.target.value);
                draftRef.current.content = e.target.value;
                dirtyRef.current = true;
                setDirty(true);
              }} />
          </>
        ) : project ? (
          <>
            <header style={s.header}>
              <span style={s.headLeft}>
                {hamburger}
                <strong>▦ {project.name}</strong>
              </span>
              <span style={s.headRight}>
                <span style={{ color: t.muted, fontSize: 16 }}>{tasks.length} tasks</span>
              </span>
            </header>

            {notice && <div style={s.notice} onClick={() => setNotice("")}>{notice}</div>}

            <form onSubmit={createTask} style={{ ...s.composer, borderTop: 0, borderBottom: `1px solid ${t.border}` }}>
              <input style={s.input} placeholder="New task title" value={newTask}
                onChange={(e) => setNewTask(e.target.value)} />
              <select style={s.select} value={newPriority} onChange={(e) => setNewPriority(e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
              <button style={s.button}>Add task</button>
            </form>

            <div style={s.board}>
              {COLUMNS.map((col) => {
                const colTasks = tasks.filter((x) => x.status === col.key);
                return (
                  <div key={col.key} style={s.column}>
                    <div style={s.colHead}>{col.label} · {colTasks.length}</div>
                    {colTasks.length === 0 && <div style={s.colEmpty}>Nothing here</div>}
                    {colTasks.map((task) => (
                      <div key={task.id} style={s.card}>
                        <div style={{ fontWeight: 600 }}>{task.title}</div>
                        <div style={s.cardMeta}>
                          <span style={{ ...s.chip, background: PRIORITY_COLOR[task.priority] || t.muted }}>
                            {task.priority}
                          </span>
                          {task.due_at && <span>Due {dayOf(task.due_at)}</span>}
                        </div>
                        <div style={s.cardActions}>
                          {COLUMNS.filter((c) => c.key !== task.status).map((c) => (
                            <button key={c.key} style={{ ...s.link, fontSize: 16 }}
                              onClick={() => moveTask(task, c.key)}>→ {c.label}</button>
                          ))}
                          <button style={{ ...s.link, fontSize: 16 }} onClick={() => toggleComments(task)}>
                            💬 Comments
                          </button>
                        </div>
                        {openTaskId === task.id && (
                          <div style={s.commentBox}>
                            {comments.length === 0 && <div style={s.colEmpty}>No comments yet</div>}
                            {comments.map((c) => (
                              <div key={c.id} style={s.comment}>
                                <small style={{ color: t.muted, fontWeight: 600 }}>
                                  {c.author_id === myId
                                    ? "You"
                                    : nameOf(c.author_id) || String(c.author_id || "").slice(0, 6)}
                                  {timeOf(c.created_at) && ` · ${timeOf(c.created_at)}`}
                                </small>
                                <div>{c.body}</div>
                              </div>
                            ))}
                            <form onSubmit={(e) => addComment(e, task)} style={s.row}>
                              <input style={s.small} placeholder="Write a comment" value={commentDraft}
                                onChange={(e) => setCommentDraft(e.target.value)} />
                              <button style={s.smallBtn}>Post</button>
                            </form>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <header style={s.header}>
              <span style={s.headLeft}>
                {hamburger}
                <strong>{channel ? `# ${channel.name}` : workspace ? workspace.name : "Nexus"}</strong>
              </span>
              {channel && (
                <span style={s.headRight}>
                  <button type="button" style={s.link} onClick={() => setShowMembers((v) => !v)}>
                    👥 {members.length}
                  </button>
                  <input style={s.search} placeholder="Search this channel" value={msgSearch}
                    onChange={(e) => setMsgSearch(e.target.value)} />
                  <span style={{ color: live ? "#1b8a5a" : "#b7791f", fontWeight: 600 }}>
                    {live ? "● Live" : "Connecting…"}
                  </span>
                </span>
              )}
            </header>

            {channel && showMembers && (
              <div style={s.membersBar}>
                {members.map((mb) => (
                  <span key={mb.id} style={s.memberChip}>
                    {mb.display_name}{mb.role === "admin" ? " · admin" : ""}
                  </span>
                ))}
              </div>
            )}

            {notice && (
              <div style={s.notice} onClick={() => setNotice("")}>{notice}</div>
            )}

            <div style={s.messagesWrap}
              onDragEnter={onDragEnter} onDragOver={(e) => channel && e.preventDefault()}
              onDragLeave={onDragLeave} onDrop={onDrop}>
              <div style={s.messages}>
                {!channel && <p style={s.empty}>Pick a workspace, then a channel or project.</p>}
                {channel && messages.length > 0 && shownMessages.length === 0 && (
                  <p style={s.empty}>No messages match your search.</p>
                )}
                {shownMessages.map((m, i) => {
                  const own = m.user_id === myId;
                  const showDay = i === 0 || dayOf(shownMessages[i - 1].created_at) !== dayOf(m.created_at);
                  return (
                    <Fragment key={m.id}>
                      {showDay && dayOf(m.created_at) && <div style={s.daySep}>{dayOf(m.created_at)}</div>}
                      <div style={{ ...s.message, ...(own ? s.ownMessage : {}) }}>
                        <small style={{ ...s.sender, ...(own ? { color: "#cfe7e1" } : {}) }}>
                          {own ? "You" : m.user_name || nameOf(m.user_id) || m.user_email || String(m.user_id || "").slice(0, 6)}
                          {timeOf(m.created_at) && ` · ${timeOf(m.created_at)}`}
                        </small>
                        {m.file ? (
                          isImage(m.file.filename) ? (
                            <ImageThumb
                              url={`${API}${P.files(workspace.id, m.channel_id)}/${m.id}`}
                              token={token}
                              filename={m.file.filename}
                              onDownload={() => downloadFile(m)}
                              muted={own ? "#cfe7e1" : t.muted}
                            />
                          ) : (
                            <button style={{ ...s.link, color: own ? t.ownText : t.link }} onClick={() => downloadFile(m)}>
                              📎 {m.file.filename} ({Math.ceil(m.file.size / 1024)} KB)
                            </button>
                          )
                        ) : editingId === m.id ? (
                          <form onSubmit={(e) => { e.preventDefault(); saveEdit(m); }} style={s.row}>
                            <input style={s.small} value={editText} autoFocus
                              onChange={(e) => setEditText(e.target.value)} />
                            <button style={s.smallBtn}>Save</button>
                            <button type="button" style={{ ...s.link, color: own ? t.ownText : t.link }}
                              onClick={() => setEditingId(null)}>Cancel</button>
                          </form>
                        ) : (
                          <div>
                            {m.body}
                            {m.edited_at && <small style={s.edited}> (edited)</small>}
                          </div>
                        )}
                        {own && editingId !== m.id && (
                          <div style={s.actions}>
                            {!m.file && <button style={s.act} onClick={() => startEdit(m)}>Edit</button>}
                            <button style={s.act} onClick={() => removeMessage(m)}>Delete</button>
                          </div>
                        )}
                      </div>
                    </Fragment>
                  );
                })}
                <div ref={bottomRef} />
              </div>
              {dragging && <div style={s.dropOverlay}>Drop files to upload (5 MB each)</div>}
            </div>

            {channel && typingIds.length > 0 && (
              <div style={s.typing}>
                {typingIds.map((id) => nameOf(id) || "Someone").join(", ")}{" "}
                {typingIds.length > 1 ? "are" : "is"} typing…
              </div>
            )}

            {progress && (
              <div style={s.progressWrap}>
                <small>Uploading {progress.name} · {progress.pct}%</small>
                <div style={s.progressTrack}>
                  <div style={{ ...s.progressBar, width: `${progress.pct}%` }} />
                </div>
              </div>
            )}

            {channel && (
              <form onSubmit={sendMessage} style={s.composer}>
                <label style={{ ...s.link, alignSelf: "center" }}>
                  📎 Attach
                  <input type="file" multiple hidden onChange={pickFiles} />
                </label>
                <input style={s.input} placeholder={`Message #${channel.name}`} value={draft}
                  onChange={onDraftChange} onPaste={onPaste} />
                <button style={s.button}>Send</button>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}

// One knob for the whole UI size. 1 = the exact screenshot size, 0.7 = about 30% smaller.
const Z = 0.7;

const themes = {
  light: {
    bg: "#ffffff", text: "#14302d", side: "#14302d", sideText: "#eaf3f0", sideMuted: "#9bc2b8",
    centerBg: "#14302d", card: "#ffffff", msg: "#f1f5f3", ownMsg: "#1b665c", ownText: "#ffffff",
    border: "#e3e9e7", inputBorder: "#d3dcd9", inputBg: "#ffffff", muted: "#6b8179", link: "#1b665c",
    noticeBg: "#fdecea", noticeText: "#8a1c12", error: "#b42318",
  },
  dark: {
    bg: "#101c1a", text: "#e6efec", side: "#0a1311", sideText: "#e6efec", sideMuted: "#7fa59c",
    centerBg: "#0a1311", card: "#15241f", msg: "#1a2b28", ownMsg: "#1b665c", ownText: "#ffffff",
    border: "#253a36", inputBorder: "#2f4a45", inputBg: "#142320", muted: "#8fa8a1", link: "#6fd0bf",
    noticeBg: "#3a1a17", noticeText: "#ffb4a8", error: "#ff8a7a",
  },
};

function makeStyles(t, mobile) {
  return {
    center: { minHeight: "100vh", display: "grid", placeItems: "center", background: t.centerBg, color: t.text },
    card: { zoom: Z, display: "grid", gap: 18, width: 488, maxWidth: "92%", boxSizing: "border-box", padding: "48px 44px", background: t.card, color: t.text, borderRadius: 18 },
    authBtn: { padding: "17px 26px", borderRadius: 12, border: 0, background: "#1b665c", color: "#ffffff", fontWeight: 700, fontSize: 21, cursor: "pointer" },
    googleWrap: { display: "grid", justifyItems: "center", minHeight: 44 },
    app: { zoom: Z, position: "relative", overflow: "hidden", display: "flex", height: `${100 / Z}vh`, color: t.text, background: t.bg },
    backdrop: { position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 19 },
    sidebar: {
      width: 398, maxWidth: "88%", flexShrink: 0, background: t.side, color: t.sideText, padding: 14,
      overflowY: "auto", display: "flex", flexDirection: "column", gap: 8,
      ...(mobile ? { position: "absolute", top: 0, bottom: 0, left: 0, zIndex: 20, boxShadow: "0 0 40px rgba(0,0,0,0.5)" } : {}),
    },
    sideHead: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 34, fontWeight: 700, lineHeight: 1.1, marginBottom: 4 },
    me: { margin: 0, fontSize: 17, color: t.sideMuted, wordBreak: "break-word" },
    label: { margin: "20px 0 0", fontSize: 18, fontWeight: 600, color: t.sideMuted },
    item: { textAlign: "left", background: "transparent", color: t.sideText, border: 0, padding: "11px 15px", borderRadius: 12, cursor: "pointer", fontSize: 23, lineHeight: 1.2 },
    active: { background: "#e8a33d", color: "#1b1608", fontWeight: 700 },
    row: { display: "flex", gap: 9, marginTop: 5 },
    small: { flex: 1, minWidth: 0, padding: "17px 18px", borderRadius: 12, border: `1px solid ${t.inputBorder}`, background: t.inputBg, color: t.text, fontSize: 21 },
    smallBtn: { padding: "0 22px", borderRadius: 12, border: 0, background: "#1b665c", color: "#ffffff", fontWeight: 700, fontSize: 21, cursor: "pointer" },
    main: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0, background: t.bg },
    header: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "20px 32px", borderBottom: `1px solid ${t.border}`, fontSize: 22 },
    headLeft: { display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 },
    headRight: { display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", justifyContent: "flex-end" },
    search: { padding: "10px 14px", borderRadius: 10, border: `1px solid ${t.inputBorder}`, background: t.inputBg, color: t.text, fontSize: 18, width: 240, maxWidth: "40vw" },
    empty: { margin: 0, color: t.muted, fontSize: 22 },
    messagesWrap: { flex: 1, position: "relative", display: "flex", flexDirection: "column", minHeight: 0 },
    messages: { flex: 1, overflowY: "auto", padding: "28px 32px", display: "flex", flexDirection: "column", gap: 14 },
    daySep: { alignSelf: "center", color: t.muted, fontSize: 16, fontWeight: 600, margin: "6px 0" },
    message: { alignSelf: "flex-start", maxWidth: mobile ? "88%" : 700, background: t.msg, color: t.text, padding: "12px 18px", borderRadius: 14, fontSize: 21, lineHeight: 1.45, wordBreak: "break-word" },
    ownMessage: { alignSelf: "flex-end", background: t.ownMsg, color: t.ownText },
    sender: { display: "block", color: t.muted, fontWeight: 600, fontSize: 16 },
    dropOverlay: { position: "absolute", inset: 12, display: "grid", placeItems: "center", background: "rgba(27,102,92,0.15)", border: "3px dashed #1b665c", borderRadius: 18, color: t.link, fontSize: 26, fontWeight: 700, pointerEvents: "none" },
    progressWrap: { padding: "10px 32px 0", color: t.muted, fontSize: 16 },
    progressTrack: { height: 8, borderRadius: 4, background: t.border, marginTop: 6, overflow: "hidden" },
    progressBar: { height: "100%", background: "#1b665c", transition: "width 0.15s" },
    composer: { display: "flex", gap: 10, padding: "16px 32px", borderTop: `1px solid ${t.border}` },
    input: { flex: 1, padding: "17px 20px", borderRadius: 12, border: `1px solid ${t.inputBorder}`, background: t.inputBg, color: t.text, fontSize: 21 },
    button: { padding: "0 26px", borderRadius: 12, border: 0, background: "#1b665c", color: "#ffffff", fontWeight: 700, fontSize: 21, cursor: "pointer" },
    link: { background: "transparent", border: 0, color: t.link, cursor: "pointer", fontWeight: 600, fontSize: 18 },
    error: { margin: 0, color: t.error, fontSize: 18 },
    notice: { padding: "12px 32px", background: t.noticeBg, color: t.noticeText, fontSize: 18, cursor: "pointer" },
    docTitle: { flex: 1, minWidth: 0, border: 0, boxShadow: "none", background: "transparent", color: t.text, fontSize: 22, fontWeight: 700 },
    editor: { flex: 1, resize: "none", border: 0, outline: "none", padding: "28px 32px", fontFamily: "inherit", fontSize: 21, lineHeight: 1.5, color: t.text, background: t.bg },
    badge: { marginLeft: 10, background: "#e8a33d", color: "#1b1608", borderRadius: 999, padding: "2px 10px", fontSize: 17, fontWeight: 700 },
    membersBar: { display: "flex", flexWrap: "wrap", gap: 10, padding: "12px 32px", borderBottom: `1px solid ${t.border}`, background: t.msg },
    memberChip: { fontSize: 18, color: t.text, background: t.bg, border: `1px solid ${t.border}`, padding: "6px 14px", borderRadius: 999 },
    actions: { display: "flex", gap: 14, marginTop: 4 },
    act: { background: "transparent", border: 0, color: "inherit", opacity: 0.75, cursor: "pointer", fontSize: 15, fontWeight: 600, padding: 0 },
    edited: { opacity: 0.7, fontSize: 15 },
    typing: { padding: "6px 32px", color: t.muted, fontSize: 16 },
    select: { padding: "0 14px", borderRadius: 12, border: `1px solid ${t.inputBorder}`, background: t.inputBg, color: t.text, fontSize: 21 },
    board: { flex: 1, minHeight: 0, overflow: "auto", padding: "24px 32px", display: "flex", flexDirection: mobile ? "column" : "row", gap: 16, alignItems: mobile ? "stretch" : "flex-start" },
    column: { flex: 1, minWidth: mobile ? 0 : 280, background: t.msg, borderRadius: 14, padding: 14, display: "grid", gap: 10, alignContent: "start" },
    colHead: { fontSize: 19, fontWeight: 700, color: t.muted },
    colEmpty: { fontSize: 17, color: t.muted },
    card: { background: t.bg, border: `1px solid ${t.border}`, borderRadius: 12, padding: "12px 14px", fontSize: 20, display: "grid", gap: 8, wordBreak: "break-word" },
    cardMeta: { display: "flex", alignItems: "center", gap: 12, fontSize: 16, color: t.muted },
    chip: { color: "#ffffff", fontSize: 14, fontWeight: 700, padding: "2px 10px", borderRadius: 999, textTransform: "capitalize" },
    cardActions: { display: "flex", flexWrap: "wrap", gap: 14 },
    commentBox: { display: "grid", gap: 8, borderTop: `1px solid ${t.border}`, paddingTop: 10 },
    comment: { display: "grid", gap: 2, fontSize: 18 },
  };
}