import { Fragment, useEffect, useRef, useState } from "react";
import GoogleButton from "./GoogleButton";
import { API, P, SESSION_EXPIRED, WS_API, errorText, refreshAccessToken } from "./api";
import {
  ChannelMembersBar,
  ChannelSettingsBar,
  PinnedMessagesBar,
} from "./components/ChannelBars";
import ProjectBoard from "./components/ProjectBoard";
import WorkspaceMembersPanel from "./components/WorkspaceMembersPanel";
import AskAiPanel from "./components/AskAiPanel";
import {
  ArrowRightIcon,
  BoardIcon,
  HashIcon,
  LockIcon,
  MenuIcon,
  NoteIcon,
  PaperclipIcon,
  PinIcon,
  PlusIcon,
  SettingsIcon,
  SparkleIcon,
  SunMoonIcon,
  UsersIcon,
} from "./components/Icons";

const MAX_UPLOAD = 5 * 1024 * 1024;
const MAX_CHANNEL_NAME = 24;
const QUICK_EMOJIS = ["👍", "❤️", "😂", "🎉", "👀", "🚀"];

const list = (d) => (Array.isArray(d) ? d : d?.items || []);
const isImage = (name = "") => /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
const initials = (name = "") =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "?";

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

  if (failed) {
    return (
      <button type="button" className="nx-link-btn" style={{ color: "inherit" }} onClick={onDownload}>
        <PaperclipIcon size={14} /> {filename}
      </button>
    );
  }
  if (!src) return <div style={{ color: muted, fontSize: 13 }}>Loading image…</div>;
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <img
        src={src}
        alt={filename}
        onClick={() => window.open(src, "_blank")}
        style={{ maxWidth: 320, maxHeight: 280, borderRadius: 12, cursor: "zoom-in", display: "block" }}
      />
      <button type="button" className="nx-link-btn" style={{ color: "inherit", fontSize: 12.5 }} onClick={onDownload}>
        <PaperclipIcon size={13} /> {filename}
      </button>
    </div>
  );
}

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
  const [showAddWs, setShowAddWs] = useState(false);
  const [showJoinWs, setShowJoinWs] = useState(false);
  const [showAddCh, setShowAddCh] = useState(false);
  const [showAddProj, setShowAddProj] = useState(false);
  const [showAddNote, setShowAddNote] = useState(false);

  const [workspaces, setWorkspaces] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [channels, setChannels] = useState([]);
  const [channel, setChannel] = useState(null);
  const [messages, setMessages] = useState([]);

  const [newWorkspace, setNewWorkspace] = useState("");
  const [newChannel, setNewChannel] = useState("");
  const [newChannelPrivate, setNewChannelPrivate] = useState(false);
  const [draft, setDraft] = useState("");
  const [joinToken, setJoinToken] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [notice, setNotice] = useState("");
  const [live, setLive] = useState(false);
  const [filter, setFilter] = useState("");
  const [msgSearch, setMsgSearch] = useState("");

  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [showWorkspaceMembers, setShowWorkspaceMembers] = useState(false);
  const [unread, setUnread] = useState({});
  const [members, setMembers] = useState([]);
  const [showMembers, setShowMembers] = useState(false);
  const [showChannelSettings, setShowChannelSettings] = useState(false);
  const [pins, setPins] = useState([]);
  const [showPins, setShowPins] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [reactionPickerId, setReactionPickerId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [typingIds, setTypingIds] = useState([]);

  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [newProject, setNewProject] = useState("");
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
  const [askOpen, setAskOpen] = useState(false);
  const [askScope, setAskScope] = useState("workspace"); // workspace | global
  const [askQuestion, setAskQuestion] = useState("");
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState("");
  const [askTurns, setAskTurns] = useState([]);
  const [reindexing, setReindexing] = useState(false);
  const [semanticQuery, setSemanticQuery] = useState("");
  const [semanticResults, setSemanticResults] = useState(null);
  const [semanticSearching, setSemanticSearching] = useState(false);
  const [semanticError, setSemanticError] = useState("");
  const versionRef = useRef(0);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const draftRef = useRef({ title: "", content: "" });

  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const skipScrollRef = useRef(false);
  const membersRef = useRef([]);
  const workspaceMembersRef = useRef([]);
  const tokenRef = useRef(token);
  const typingTimers = useRef({});
  const lastTypingSent = useRef(0);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const myId = userIdFromToken(token);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    localStorage.setItem("theme", next);
  }

  function closeIfMobile() {
    if (isMobile) setSidebarOpen(false);
  }

  function logout(reason = "") {
    const msg = typeof reason === "string" ? reason : "";
    if (!msg) {
      fetch(API + P.logout, { method: "POST", credentials: "include" }).catch(() => {});
    }
    localStorage.removeItem("token");
    tokenRef.current = "";
    setToken("");
    setMe(null);
    setWorkspace(null);
    setWorkspaceMembers([]);
    workspaceMembersRef.current = [];
    setShowWorkspaceMembers(false);
    setChannel(null);
    setMessages([]);
    setPins([]);
    setShowPins(false);
    setShowChannelSettings(false);
    setAskOpen(false);
    setAskQuestion("");
    setAskError("");
    setAskTurns([]);
    setSemanticQuery("");
    setSemanticResults(null);
    setSemanticError("");
    setDoc(null);
    setUnread({});
    setMembers([]);
    membersRef.current = [];
    setProjects([]);
    setProject(null);
    setTasks([]);
    setNotice("");
    setAuthError(msg);
  }

  function loginWithToken(tk) {
    localStorage.setItem("token", tk);
    tokenRef.current = tk;
    setToken(tk);
    setNotice("");
    setAuthError("");
  }

  async function api(path, options = {}, overrideToken) {
    const activeToken = overrideToken || tokenRef.current;
    const res = await fetch(API + path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${activeToken}`,
        ...(options.headers || {}),
      },
    });
    if (res.status === 401) {
      if (!overrideToken) {
        const nextToken = await refreshAccessToken();
        if (nextToken) {
          loginWithToken(nextToken);
          return api(path, options, nextToken);
        }
      }
      logout(SESSION_EXPIRED);
      throw new Error(SESSION_EXPIRED);
    }
    if (res.status === 204) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(errorText(data, `Request failed (${res.status})`));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ---- Auth ----------------------------------------------------------------
  async function submitAuth(e) {
    e.preventDefault();
    setAuthError("");
    try {
      const res = await fetch(API + (view === "login" ? P.login : P.register), {
        method: "POST",
        credentials: "include",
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
      loginWithToken(data.access_token);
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

  async function loadWorkspaceMembers(wid) {
    try {
      const rows = list(await api(P.workspaceMembers(wid)));
      workspaceMembersRef.current = rows;
      setWorkspaceMembers(rows);
    } catch {
      workspaceMembersRef.current = [];
      setWorkspaceMembers([]);
    }
  }

  async function changeWorkspaceRole(userId, role) {
    try {
      await api(P.workspaceMember(workspace.id, userId), {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      await loadWorkspaceMembers(workspace.id);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function removeWorkspaceMember(userId, displayName) {
    if (!window.confirm(`Remove ${displayName} from ${workspace.name}?`)) return;
    try {
      await api(P.workspaceMember(workspace.id, userId), { method: "DELETE" });
      await loadWorkspaceMembers(workspace.id);
      if (channel) loadMembers(workspace.id, channel.id);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function openWorkspace(w) {
    setWorkspace(w);
    setChannel(null);
    setMessages([]);
    setPins([]);
    setShowPins(false);
    setShowChannelSettings(false);
    setShowWorkspaceMembers(false);
    setAskOpen(false);
    setAskQuestion("");
    setAskError("");
    setAskTurns([]);
    setSemanticQuery("");
    setSemanticResults(null);
    setSemanticError("");
    setInviteToken("");
    setDoc(null);
    setProject(null);
    setProjects([]);
    setTasks([]);
    setFilter("");
    setUnread({});
    setShowMembers(false);
    loadWorkspaceMembers(w.id);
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
      await api(P.channels(workspace.id), {
        method: "POST",
        body: JSON.stringify({ name: newChannel, is_private: newChannelPrivate }),
      });
      setNewChannel("");
      setNewChannelPrivate(false);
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

  async function loadTasks(wid, pid, filters = {}) {
    try {
      const params = new URLSearchParams();
      if (filters.q) params.set("q", filters.q);
      if (filters.priority) params.set("priority", filters.priority);
      if (filters.assignee_id) params.set("assignee_id", filters.assignee_id);
      const qs = params.toString();
      const rows = list(await api(`${P.tasks(wid, pid)}${qs ? `?${qs}` : ""}`));
      setTasks([...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)));
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function openProject(p, widOverride) {
    const wid = widOverride || workspace.id;
    setAskOpen(false);
    setDoc(null);
    setChannel(null);
    setMessages([]);
    setProject(p);
    setTasks([]);
    setOpenTaskId(null);
    setComments([]);
    closeIfMobile();
    loadTasks(wid, p.id);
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

  async function createTask(payload) {
    try {
      const created = await api(P.tasks(workspace.id, project.id), {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setTasks((prev) => [...prev, created]);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function updateTask(taskId, changes) {
    try {
      const updated = await api(P.task(workspace.id, project.id, taskId), {
        method: "PATCH",
        body: JSON.stringify(changes),
      });
      setTasks((prev) => prev.map((x) => (x.id === taskId ? { ...x, ...updated } : x)));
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

  async function reindexWorkspaceNotes(force = false) {
    if (!workspace || reindexing) return;
    setReindexing(true);
    setAskError("");
    setSemanticError("");
    try {
      await api(`${P.aiReindex(workspace.id)}?force=${force ? "true" : "false"}`, {
        method: "POST",
      });
      setNotice("Workspace notes refreshed for search.");
    } catch (err) {
      const msg =
        err.status === 502 ? "AI is unavailable, try again later" : err.message;
      setAskError(msg);
      setSemanticError(msg);
    } finally {
      setReindexing(false);
    }
  }

  async function runSemanticSearch() {
    if (!workspace || semanticSearching) return;
    const q = semanticQuery.trim();
    if (q.length < 2) {
      setSemanticError("Search query must be at least 2 characters.");
      return;
    }
    setSemanticSearching(true);
    setSemanticError("");
    try {
      const data = await api(`${P.aiSearch(workspace.id)}?q=${encodeURIComponent(q)}&limit=8`);
      setSemanticResults(Array.isArray(data?.results) ? data.results : []);
    } catch (err) {
      if (err.status === 502) {
        setSemanticError("AI is unavailable, try again later");
      } else if (err.status === 403 || err.status === 404) {
        setSemanticError("You are not a member of this workspace.");
      } else {
        setSemanticError(err.message);
      }
    } finally {
      setSemanticSearching(false);
    }
  }

  async function askWorkspaceAI(overrideQuestion) {
    if (askLoading) return;
    const raw = typeof overrideQuestion === "string" ? overrideQuestion : askQuestion;
    const question = raw.trim();
    if (!question) {
      setAskError("Please enter a question.");
      return;
    }
    if (question.length > 1000) {
      setAskError("Question must be 1000 characters or fewer.");
      return;
    }
    const useWorkspaceScope = Boolean(workspace && askScope === "workspace");
    const history = askTurns.slice(-10).map((turn) => ({
      role: turn.role,
      text: String(turn.text || "").slice(0, 2000),
    }));
    setAskLoading(true);
    setAskError("");
    try {
      const endpoint = useWorkspaceScope ? P.askAll(workspace.id) : P.askGlobal;
      const data = await api(endpoint, {
        method: "POST",
        body: JSON.stringify({ question, history }),
      });
      const stamp = Date.now();
      setAskTurns((prev) => [
        ...prev,
        { id: `u-${stamp}`, role: "user", text: question, sources: [] },
        {
          id: `a-${stamp}`,
          role: "assistant",
          text: data?.answer ?? "",
          sources: Array.isArray(data?.sources) ? data.sources : [],
        },
      ]);
      if (typeof overrideQuestion !== "string") setAskQuestion("");
    } catch (err) {
      if (err.status === 502) {
        setAskError("AI is unavailable, try again later");
      } else if (err.status === 403 || err.status === 404) {
        setAskError("You are not a member of this workspace.");
      } else if (err.status === 422) {
        setAskError("Question must be between 1 and 1000 characters.");
      } else {
        setAskError(err.message);
      }
    } finally {
      setAskLoading(false);
    }
  }

  async function openAiSource(src) {
    const wid = src.workspace_id || workspace?.id;
    if (!wid) return;
    const targetWs = workspaces.find((w) => w.id === wid);
    if (targetWs && workspace?.id !== wid) {
      await openWorkspace(targetWs);
    }
    const itemId = src.id || src.document_id;
    if (src.kind === "workspace") {
      setAskOpen(false);
      return;
    }
    if (src.kind === "note") {
      await openDoc({ id: itemId, title: src.title }, wid);
      return;
    }
    if (src.kind === "project") {
      try {
        const projList = workspace?.id === wid ? projects : list(await api(P.projects(wid)));
        const targetProj = projList.find((p) => p.id === itemId);
        if (targetProj) await openProject(targetProj, wid);
      } catch (err) {
        setNotice(err.message);
      }
    }
  }

  async function openDoc(d, widOverride) {
    const wid = widOverride || workspace.id;
    setAskOpen(false);
    setChannel(null);
    setMessages([]);
    setProject(null);
    setShowWorkspaceMembers(false);
    try {
      const full = await api(P.doc(wid, d.id));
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

  async function loadPins(wid, cid) {
    try {
      setPins(list(await api(P.pins(wid, cid))));
    } catch {
      setPins([]);
    }
  }

  async function openChannel(c, widOverride) {
    const wid = widOverride || workspace.id;
    setAskOpen(false);
    setDoc(null);
    setProject(null);
    setMsgSearch("");
    setShowWorkspaceMembers(false);
    setShowMembers(false);
    setShowChannelSettings(false);
    setShowPins(false);
    setReactionPickerId(null);
    let activeChannel = c;
    if (!c.is_member) {
      try {
        activeChannel = await api(`/api/v1/workspaces/${wid}/channels/${c.id}/join`, { method: "POST" });
        setChannels((prev) => prev.map((x) => (x.id === c.id ? { ...x, ...activeChannel } : x)));
      } catch (err) {
        setNotice(err.message);
      }
    }
    setChannel(activeChannel);
    setMessages([]);
    setPins([]);
    setHasMoreMessages(false);
    closeIfMobile();
    setTypingIds([]);
    setEditingId(null);
    loadMembers(wid, c.id);
    loadPins(wid, c.id);
    markRead(wid, c.id);
    try {
      const data = list(await api(`${P.messages(wid, c.id)}?limit=50`));
      // Show oldest first, whichever order the server returns
      setMessages([...data].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)));
      setHasMoreMessages(data.length === 50);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function loadOlderMessages() {
    if (!workspace || !channel || !messages.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const oldest = messages[0];
      const older = list(
        await api(`${P.messages(workspace.id, channel.id)}?limit=50&before=${encodeURIComponent(oldest.id)}`)
      );
      const sortedOlder = [...older].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      skipScrollRef.current = true;
      setMessages((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...sortedOlder.filter((x) => !seen.has(x.id)), ...prev];
      });
      setHasMoreMessages(older.length === 50);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function addChannelMember(userId) {
    try {
      const rows = list(
        await api(P.members(workspace.id, channel.id), {
          method: "POST",
          body: JSON.stringify({ user_id: userId }),
        })
      );
      membersRef.current = rows;
      setMembers(rows);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function changeChannelMemberRole(userId, role) {
    try {
      const rows = list(
        await api(P.channelMember(workspace.id, channel.id, userId), {
          method: "PATCH",
          body: JSON.stringify({ role }),
        })
      );
      membersRef.current = rows;
      setMembers(rows);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function removeChannelMember(userId) {
    try {
      await api(P.channelMember(workspace.id, channel.id, userId), { method: "DELETE" });
      const next = members.filter((m) => m.id !== userId);
      membersRef.current = next;
      setMembers(next);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function leaveCurrentChannel() {
    if (!window.confirm(`Leave #${channel.name}?`)) return;
    try {
      await api(P.leaveChannel(workspace.id, channel.id), { method: "DELETE" });
      setChannel(null);
      setMessages([]);
      setPins([]);
      setMembers([]);
      membersRef.current = [];
      setShowMembers(false);
      setShowChannelSettings(false);
      setChannels(list(await api(P.channels(workspace.id))));
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function updateChannelSettings({ name, topic }) {
    try {
      const body = { topic: topic || null };
      if (name && name !== channel.name) body.name = name;
      const updated = await api(P.channel(workspace.id, channel.id), {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setChannel((prev) => (prev ? { ...prev, ...updated } : updated));
      setChannels((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
      setShowChannelSettings(false);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function togglePin(m) {
    const isPinned = pins.some((p) => p.id === m.id);
    try {
      await api(`${P.pins(workspace.id, channel.id)}/${m.id}`, {
        method: isPinned ? "DELETE" : "POST",
      });
      await loadPins(workspace.id, channel.id);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function unpinById(messageId) {
    try {
      await api(`${P.pins(workspace.id, channel.id)}/${messageId}`, { method: "DELETE" });
      await loadPins(workspace.id, channel.id);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function toggleReaction(m, emoji) {
    const existing = (m.reactions || []).find((r) => r.emoji === emoji);
    try {
      if (existing?.mine) {
        await api(`${P.reactions(workspace.id, channel.id, m.id)}/${encodeURIComponent(emoji)}`, {
          method: "DELETE",
        });
        setMessages((prev) =>
          prev.map((x) => {
            if (x.id !== m.id) return x;
            const next = (x.reactions || [])
              .map((r) => (r.emoji === emoji ? { ...r, count: r.count - 1, mine: false } : r))
              .filter((r) => r.count > 0);
            return { ...x, reactions: next };
          })
        );
      } else {
        const summary = list(
          await api(P.reactions(workspace.id, channel.id, m.id), {
            method: "POST",
            body: JSON.stringify({ emoji }),
          })
        );
        setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, reactions: summary } : x)));
      }
      setReactionPickerId(null);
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
  const nameOf = (uid) =>
    membersRef.current.find((x) => x.id === uid)?.display_name ||
    workspaceMembersRef.current.find((x) => x.user_id === uid)?.display_name;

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
        if (data.event === "reaction.added" && data.user_id !== myIdHere) {
          setMessages((prev) =>
            prev.map((x) => {
              if (x.id !== data.message_id) return x;
              const cur = x.reactions || [];
              const found = cur.some((r) => r.emoji === data.emoji);
              const next = found
                ? cur.map((r) => (r.emoji === data.emoji ? { ...r, count: r.count + 1 } : r))
                : [...cur, { emoji: data.emoji, count: 1, mine: false }];
              return { ...x, reactions: next };
            })
          );
          return;
        }
        if (data.event === "reaction.removed" && data.user_id !== myIdHere) {
          setMessages((prev) =>
            prev.map((x) => {
              if (x.id !== data.message_id) return x;
              const next = (x.reactions || [])
                .map((r) => (r.emoji === data.emoji ? { ...r, count: r.count - 1 } : r))
                .filter((r) => r.count > 0);
              return { ...x, reactions: next };
            })
          );
          return;
        }
        if (data.event === "message.pinned" || data.event === "message.unpinned") {
          loadPins(workspace.id, channel.id);
          return;
        }
        if (data.event === "channel.updated") {
          setChannel((prev) =>
            prev && prev.id === data.channel_id
              ? { ...prev, name: data.name, topic: data.topic }
              : prev
          );
          setChannels((prev) =>
            prev.map((c) =>
              c.id === data.channel_id ? { ...c, name: data.name, topic: data.topic } : c
            )
          );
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
        if (e.code === 4401) {
          refreshAccessToken().then((nextTk) => {
            if (nextTk) loginWithToken(nextTk);
            else logout(SESSION_EXPIRED);
          });
          return;
        }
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
          setNotice("This note was deleted.");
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
        if (e.code === 4401) {
          refreshAccessToken().then((nextTk) => {
            if (nextTk) loginWithToken(nextTk);
            else logout(SESSION_EXPIRED);
          });
          return;
        }
        if (e.code === 4403 || e.code === 4404) {
          setNotice("You do not have access to this note.");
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
  function xhrUpload(file, overrideToken) {
    return new Promise((resolve, reject) => {
      const form = new FormData();
      form.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API}${P.files(workspace.id, channel.id)}`);
      xhr.setRequestHeader("Authorization", `Bearer ${overrideToken || tokenRef.current}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setProgress({ name: file.name, pct: Math.round((e.loaded / e.total) * 100) });
      };
      xhr.onload = async () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
        if (xhr.status === 401) {
          if (!overrideToken) {
            const nextTk = await refreshAccessToken();
            if (nextTk) {
              loginWithToken(nextTk);
              return xhrUpload(file, nextTk).then(resolve, reject);
            }
          }
          logout(SESSION_EXPIRED);
          return reject(new Error(SESSION_EXPIRED));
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

  async function downloadFile(m, overrideToken) {
    try {
      const res = await fetch(`${API}${P.files(workspace.id, m.channel_id)}/${m.id}`, {
        headers: { Authorization: `Bearer ${overrideToken || tokenRef.current}` },
      });
      if (res.status === 401) {
        if (!overrideToken) {
          const nextTk = await refreshAccessToken();
          if (nextTk) {
            loginWithToken(nextTk);
            return downloadFile(m, nextTk);
          }
        }
        return logout(SESSION_EXPIRED);
      }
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
    if (skipScrollRef.current) {
      skipScrollRef.current = false;
      return;
    }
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
      <div className="nx-auth-wrap">
        <div className="nx-bezel-shell nx-animate-in">
          <form onSubmit={submitAuth} className="nx-auth-card">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span className="nx-brand-badge">
                <span className="nx-brand-mark">
                  <SparkleIcon size={16} />
                </span>
                Nexus
              </span>
              <button type="button" className="nx-pill-btn" onClick={toggleTheme}>
                <SunMoonIcon dark={theme === "dark"} size={14} />
                {theme === "light" ? "Dark" : "Light"}
              </button>
            </div>
            <div>
              <h2 style={{ margin: "4px 0 4px", fontSize: 22, letterSpacing: "-0.02em" }}>
                {view === "login" ? "Welcome back" : "Create your account"}
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted)" }}>
                {view === "login"
                  ? "Sign in to your workspaces, tasks, and notes."
                  : "Get started with your team in seconds."}
              </p>
            </div>
            {view === "register" && (
              <input
                className="nx-input"
                placeholder="Full name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            )}
            <input
              className="nx-input"
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              className="nx-input"
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {authError && (
              <div
                style={{
                  background: "var(--danger-soft)",
                  color: "var(--danger)",
                  padding: "8px 12px",
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 500,
                }}
              >
                {authError}
              </div>
            )}
            <button className="nx-btn" style={{ width: "100%", padding: "11px 18px" }}>
              {view === "login" ? "Log in" : "Create account"}
              <ArrowRightIcon size={15} />
            </button>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <GoogleButton api={API} onSuccess={loginWithToken} />
            </div>
            <div style={{ textAlign: "center", fontSize: 13, color: "var(--muted)" }}>
              <button
                type="button"
                className="nx-link-btn"
                onClick={() => {
                  setView(view === "login" ? "register" : "login");
                  setAuthError("");
                }}
              >
                {view === "login" ? "Need an account? Sign up" : "Already have an account? Log in"}
              </button>
            </div>
          </form>
        </div>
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
  const isChannelAdmin = members.some((m) => m.id === myId && m.role === "admin");
  const pinnedIds = new Set(pins.map((p) => p.id));
  const hamburger = isMobile && (
    <button type="button" className="nx-icon-btn" onClick={() => setSidebarOpen(true)} aria-label="Menu">
      <MenuIcon size={18} />
    </button>
  );

  return (
    <div className="nx-shell">
      {isMobile && sidebarOpen && <div className="nx-backdrop" onClick={() => setSidebarOpen(false)} />}

      {(!isMobile || sidebarOpen) && (
        <aside className={`nx-sidebar ${isMobile ? "nx-sidebar-mobile" : ""}`}>
          <div className="nx-side-top">
            <span className="nx-brand-badge" style={{ color: "var(--side-text)" }}>
              <span className="nx-brand-mark" style={{ width: 26, height: 26, borderRadius: 8 }}>
                <SparkleIcon size={14} />
              </span>
              Nexus
            </span>
            <button
              type="button"
              className="nx-link-btn"
              style={{ color: "var(--side-muted)", fontSize: 12.5 }}
              onClick={() => logout()}
            >
              Log out
            </button>
          </div>

          {me && (
            <div className="nx-user-pill">
              <span className="nx-avatar">{initials(me.display_name)}</span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {me.display_name}
              </span>
            </div>
          )}

          <button
            type="button"
            className={`nx-ai-cta ${askOpen ? "is-active" : ""}`}
            onClick={() => {
              setDoc(null);
              setProject(null);
              setChannel(null);
              setShowWorkspaceMembers(false);
              setAskOpen(true);
              closeIfMobile();
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <SparkleIcon size={15} /> Ask AI
            </span>
            <ArrowRightIcon size={13} />
          </button>

          <div className="nx-sec-head">
            <span>Workspaces</span>
            <div style={{ display: "inline-flex", gap: 2 }}>
              <button
                type="button"
                className="nx-icon-btn"
                title="Join with invite token"
                onClick={() => { setShowJoinWs((v) => !v); setShowAddWs(false); }}
                style={{ fontSize: 11, width: "auto", padding: "0 6px" }}
              >
                Join
              </button>
              <button
                type="button"
                className="nx-icon-btn"
                title="Create workspace"
                onClick={() => { setShowAddWs((v) => !v); setShowJoinWs(false); }}
              >
                <PlusIcon size={14} />
              </button>
            </div>
          </div>

          {showAddWs && (
            <form
              onSubmit={(e) => { createWorkspace(e); setShowAddWs(false); }}
              className="nx-side-form"
            >
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="nx-side-input"
                  placeholder="Workspace name"
                  value={newWorkspace}
                  onChange={(e) => setNewWorkspace(e.target.value)}
                  autoFocus
                />
                <button className="nx-btn-sm">Add</button>
              </div>
            </form>
          )}
          {showJoinWs && (
            <form
              onSubmit={(e) => { joinWorkspace(e); setShowJoinWs(false); }}
              className="nx-side-form"
            >
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="nx-side-input"
                  placeholder="Invite token"
                  value={joinToken}
                  onChange={(e) => setJoinToken(e.target.value)}
                  autoFocus
                />
                <button className="nx-btn-sm">Join</button>
              </div>
            </form>
          )}

          {workspaces.map((w) => (
            <button
              key={w.id}
              className={`nx-nav-item ${!askOpen && workspace?.id === w.id ? "is-active" : ""}`}
              onClick={() => openWorkspace(w)}
            >
              <span className="nx-nav-label">{w.name}</span>
            </button>
          ))}

          {workspace && (
            <>
              <input
                className="nx-side-input"
                style={{ marginTop: 8 }}
                placeholder="Filter channels, projects, notes…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />

              <div className="nx-sec-head">
                <span>Channels</span>
                <button
                  type="button"
                  className="nx-icon-btn"
                  title="New channel"
                  onClick={() => setShowAddCh((v) => !v)}
                >
                  <PlusIcon size={14} />
                </button>
              </div>
              {showAddCh && (
                <form
                  onSubmit={(e) => { createChannel(e); setShowAddCh(false); }}
                  className="nx-side-form"
                >
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="nx-side-input"
                      placeholder="channel-name (max 24)"
                      maxLength={MAX_CHANNEL_NAME}
                      value={newChannel}
                      onChange={(e) =>
                        setNewChannel(
                          e.target.value
                            .toLowerCase()
                            .replace(/\s+/g, "-")
                            .replace(/[^a-z0-9-]/g, "")
                            .slice(0, MAX_CHANNEL_NAME)
                        )
                      }
                      autoFocus
                    />
                    <button className="nx-btn-sm">Add</button>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: "var(--side-muted)" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                      <input type="checkbox" checked={newChannelPrivate} onChange={(e) => setNewChannelPrivate(e.target.checked)} />
                      Private channel
                    </label>
                    <span>{newChannel.length}/{MAX_CHANNEL_NAME}</span>
                  </div>
                </form>
              )}
              {shownChannels.map((c) => (
                <button
                  key={c.id}
                  className={`nx-nav-item ${channel?.id === c.id ? "is-active" : ""}`}
                  onClick={() => openChannel(c)}
                >
                  <span className="nx-nav-label">
                    {c.is_private ? <LockIcon size={14} /> : <HashIcon size={14} />}
                    {c.name}
                  </span>
                  {unread[c.id] > 0 && channel?.id !== c.id && (
                    <span className="nx-badge">{unread[c.id]}</span>
                  )}
                </button>
              ))}

              <div className="nx-sec-head">
                <span>Projects</span>
                <button
                  type="button"
                  className="nx-icon-btn"
                  title="New project"
                  onClick={() => setShowAddProj((v) => !v)}
                >
                  <PlusIcon size={14} />
                </button>
              </div>
              {showAddProj && (
                <form
                  onSubmit={(e) => { createProject(e); setShowAddProj(false); }}
                  className="nx-side-form"
                >
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="nx-side-input"
                      placeholder="Project name"
                      value={newProject}
                      onChange={(e) => setNewProject(e.target.value)}
                      autoFocus
                    />
                    <button className="nx-btn-sm">Add</button>
                  </div>
                </form>
              )}
              {shownProjects.map((p) => (
                <button
                  key={p.id}
                  className={`nx-nav-item ${project?.id === p.id ? "is-active" : ""}`}
                  onClick={() => openProject(p)}
                >
                  <span className="nx-nav-label">
                    <BoardIcon size={14} /> {p.name}
                  </span>
                </button>
              ))}

              <div className="nx-sec-head">
                <span>Notes</span>
                <button
                  type="button"
                  className="nx-icon-btn"
                  title="New note"
                  onClick={() => setShowAddNote((v) => !v)}
                >
                  <PlusIcon size={14} />
                </button>
              </div>
              {showAddNote && (
                <form
                  onSubmit={(e) => { createDoc(e); setShowAddNote(false); }}
                  className="nx-side-form"
                >
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="nx-side-input"
                      placeholder="Note title"
                      value={newDoc}
                      onChange={(e) => setNewDoc(e.target.value)}
                      autoFocus
                    />
                    <button className="nx-btn-sm">Add</button>
                  </div>
                </form>
              )}
              {shownDocs.map((d) => (
                <button
                  key={d.id}
                  className={`nx-nav-item ${doc?.id === d.id ? "is-active" : ""}`}
                  onClick={() => openDoc(d)}
                >
                  <span className="nx-nav-label">
                    <NoteIcon size={14} /> {d.title}
                  </span>
                </button>
              ))}

              <div className="nx-sec-head">
                <span>Team</span>
              </div>
              <button
                className={`nx-nav-item ${showWorkspaceMembers ? "is-active" : ""}`}
                onClick={() => {
                  setAskOpen(false);
                  setDoc(null);
                  setProject(null);
                  setShowWorkspaceMembers((v) => !v);
                  closeIfMobile();
                }}
              >
                <span className="nx-nav-label">
                  <UsersIcon size={14} /> Members ({workspaceMembers.length})
                </span>
              </button>
              <button className="nx-nav-item" onClick={createInvite}>
                <span className="nx-nav-label">
                  <PlusIcon size={14} /> Create invite
                </span>
              </button>
              {inviteToken && (
                <div className="nx-side-form">
                  <small style={{ color: "var(--side-muted)", fontSize: 11.5 }}>
                    Expires soon · shown once:
                  </small>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="nx-side-input"
                      style={{ fontFamily: "var(--font-mono)", fontSize: 11.5 }}
                      readOnly
                      value={inviteToken}
                      onFocus={(e) => e.target.select()}
                    />
                    <button type="button" className="nx-btn-sm" onClick={copyInvite}>Copy</button>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="nx-side-footer">
            <button className="nx-nav-item" onClick={toggleTheme}>
              <span className="nx-nav-label">
                <SunMoonIcon dark={theme === "dark"} size={14} />
                {theme === "light" ? "Dark mode" : "Light mode"}
              </span>
            </button>
            {notifPerm === "default" && (
              <button className="nx-nav-item" onClick={enableNotifications}>
                <span className="nx-nav-label">Enable notifications</span>
              </button>
            )}
          </div>
        </aside>
      )}

      <main className="nx-main">
        {askOpen ? (
          <AskAiPanel
            hamburger={hamburger}
            workspace={workspace}
            scope={askScope}
            onScopeChange={setAskScope}
            question={askQuestion}
            turns={askTurns}
            loading={askLoading}
            error={askError}
            reindexing={reindexing}
            semanticQuery={semanticQuery}
            semanticResults={semanticResults}
            semanticSearching={semanticSearching}
            semanticError={semanticError}
            notice={notice}
            onClearNotice={() => setNotice("")}
            onQuestionChange={setAskQuestion}
            onAsk={askWorkspaceAI}
            onClearTurns={() => {
              setAskTurns([]);
              setAskError("");
            }}
            onReindex={reindexWorkspaceNotes}
            onSemanticQueryChange={setSemanticQuery}
            onSemanticSearch={runSemanticSearch}
            onOpenSource={openAiSource}
          />
        ) : doc ? (
          <>
            <header className="nx-header">
              <span className="nx-head-left">
                {hamburger}
                <NoteIcon size={17} />
                <input
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: 0,
                    outline: "none",
                    background: "transparent",
                    color: "var(--text)",
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                  value={docTitle}
                  onChange={(e) => {
                    setDocTitle(e.target.value);
                    draftRef.current.title = e.target.value;
                    dirtyRef.current = true;
                    setDirty(true);
                  }}
                />
              </span>
              <span className="nx-head-right">
                <span className="nx-status-pill">
                  <span
                    className="nx-dot"
                    style={{ background: docLive ? "#1b8a5a" : "#e59a2e" }}
                  />
                  {docLive ? "Live" : "Connecting…"}
                </span>
                <span className="nx-status-pill">{words} words</span>
                <span className="nx-status-pill">
                  {saving ? "Saving…" : dirty ? "Unsaved" : "Saved"}
                </span>
                <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 12.5, color: "var(--muted)", cursor: "pointer" }}>
                  <input type="checkbox" checked={autosave} onChange={(e) => toggleAutosave(e.target.checked)} />
                  Autosave
                </label>
                {conflict && (
                  <button type="button" className="nx-pill-btn" onClick={loadLatest}>Load latest</button>
                )}
                <button type="button" className="nx-btn-sm" onClick={saveDoc}>Save</button>
                <button
                  type="button"
                  className="nx-pill-btn"
                  style={{ color: "var(--danger)" }}
                  onClick={deleteDoc}
                >
                  Delete
                </button>
              </span>
            </header>
            {notice && (
              <div className="nx-notice" onClick={() => setNotice("")}>
                <span>{notice}</span>
                <small>Dismiss</small>
              </div>
            )}
            <div className="nx-editor-wrap">
              <div className="nx-editor-page nx-animate-in">
                <textarea
                  className="nx-note-textarea"
                  value={docContent}
                  placeholder="Start writing your note…"
                  onChange={(e) => {
                    setDocContent(e.target.value);
                    draftRef.current.content = e.target.value;
                    dirtyRef.current = true;
                    setDirty(true);
                  }}
                />
              </div>
            </div>
          </>
        ) : project ? (
          <ProjectBoard
            project={project}
            tasks={tasks}
            workspaceMembers={workspaceMembers}
            myId={myId}
            nameOf={nameOf}
            dayOf={dayOf}
            timeOf={timeOf}
            notice={notice}
            onClearNotice={() => setNotice("")}
            hamburger={hamburger}
            openTaskId={openTaskId}
            comments={comments}
            commentDraft={commentDraft}
            onCommentDraftChange={setCommentDraft}
            onCreateTask={createTask}
            onUpdateTask={updateTask}
            onToggleComments={toggleComments}
            onAddComment={addComment}
            onFilterTasks={(filters) => loadTasks(workspace.id, project.id, filters)}
          />
        ) : (
          <>
            <header className="nx-header">
              <span className="nx-head-left">
                {hamburger}
                <span style={{ display: "grid", minWidth: 0 }}>
                  <span className="nx-head-title" title={channel ? channel.name : undefined}>
                    {channel ? (
                      <>
                        {channel.is_private ? <LockIcon size={16} /> : <HashIcon size={16} />}
                        <span className="nx-truncate">{channel.name}</span>
                      </>
                    ) : workspace ? (
                      <span className="nx-truncate">{workspace.name}</span>
                    ) : (
                      "Nexus"
                    )}
                  </span>
                  {channel?.topic && <small className="nx-head-sub">{channel.topic}</small>}
                </span>
              </span>
              <span className="nx-head-right">
                {channel && (
                  <>
                    <button
                      type="button"
                      className={`nx-pill-btn ${showPins ? "is-active" : ""}`}
                      onClick={() => setShowPins((v) => !v)}
                    >
                      <PinIcon size={13} /> {pins.length}
                    </button>
                    <button
                      type="button"
                      className={`nx-pill-btn ${showMembers ? "is-active" : ""}`}
                      onClick={() => setShowMembers((v) => !v)}
                    >
                      <UsersIcon size={13} /> {members.length}
                    </button>
                    <button
                      type="button"
                      className={`nx-pill-btn ${showChannelSettings ? "is-active" : ""}`}
                      onClick={() => setShowChannelSettings((v) => !v)}
                    >
                      <SettingsIcon size={13} />
                    </button>
                    <input
                      className="nx-input-sm"
                      style={{ width: 170 }}
                      placeholder="Filter loaded"
                      value={msgSearch}
                      onChange={(e) => setMsgSearch(e.target.value)}
                    />
                    <span className="nx-status-pill">
                      <span
                        className="nx-dot"
                        style={{ background: live ? "#1b8a5a" : "#e59a2e" }}
                      />
                      {live ? "Live" : "Connecting…"}
                    </span>
                  </>
                )}
              </span>
            </header>

            {workspace && showWorkspaceMembers && (
              <WorkspaceMembersPanel
                workspace={workspace}
                members={workspaceMembers}
                myId={myId}
                onChangeRole={changeWorkspaceRole}
                onRemoveMember={removeWorkspaceMember}
                onClose={() => setShowWorkspaceMembers(false)}
              />
            )}

            {channel && showChannelSettings && (
              <ChannelSettingsBar
                key={channel.id}
                channel={channel}
                isChannelAdmin={isChannelAdmin}
                onSave={updateChannelSettings}
                onClose={() => setShowChannelSettings(false)}
              />
            )}

            {channel && showMembers && (
              <ChannelMembersBar
                members={members}
                workspaceMembers={workspaceMembers}
                myId={myId}
                isChannelAdmin={isChannelAdmin}
                isPrivate={channel.is_private}
                onAddMember={addChannelMember}
                onChangeRole={changeChannelMemberRole}
                onRemoveMember={removeChannelMember}
                onLeaveChannel={leaveCurrentChannel}
              />
            )}

            {channel && showPins && (
              <PinnedMessagesBar
                pins={pins}
                isChannelAdmin={isChannelAdmin}
                nameOf={nameOf}
                timeOf={timeOf}
                onUnpin={unpinById}
                onClose={() => setShowPins(false)}
              />
            )}

            {notice && (
              <div className="nx-notice" onClick={() => setNotice("")}>
                <span>{notice}</span>
                <small>Dismiss</small>
              </div>
            )}

            <div
              className="nx-feed-wrap"
              onDragEnter={onDragEnter}
              onDragOver={(e) => channel && e.preventDefault()}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
            >
              <div className="nx-feed">
                {!channel && (
                  <div className="nx-empty-state nx-animate-in">
                    <div className="nx-brand-mark" style={{ width: 44, height: 44, borderRadius: 14 }}>
                      <HashIcon size={20} />
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)" }}>
                      {workspace ? `Welcome to ${workspace.name}` : "Select or create a workspace"}
                    </div>
                    <div style={{ fontSize: 13.5 }}>
                      Pick a channel, project board, or note from the sidebar—or open Ask AI to search across your work.
                    </div>
                  </div>
                )}

                {channel && hasMoreMessages && !mq && (
                  <button
                    type="button"
                    className="nx-pill-btn"
                    style={{ alignSelf: "center" }}
                    disabled={loadingOlder}
                    onClick={loadOlderMessages}
                  >
                    {loadingOlder ? "Loading older messages…" : "Load older messages"}
                  </button>
                )}

                {channel && messages.length > 0 && shownMessages.length === 0 && (
                  <div className="nx-empty-state">No messages match your filter.</div>
                )}

                {shownMessages.map((m, i) => {
                  const own = m.user_id === myId;
                  const showDay = i === 0 || dayOf(shownMessages[i - 1].created_at) !== dayOf(m.created_at);
                  const isPinned = pinnedIds.has(m.id);
                  const reactionsList = m.reactions || [];
                  const senderLabel = own
                    ? "You"
                    : m.user_name || nameOf(m.user_id) || m.user_email || String(m.user_id || "").slice(0, 6);
                  return (
                    <Fragment key={m.id}>
                      {showDay && dayOf(m.created_at) && <div className="nx-day-sep">{dayOf(m.created_at)}</div>}
                      <div className={`nx-msg-row ${own ? "is-own" : ""}`}>
                        <div className="nx-msg-meta">
                          <span>{senderLabel}</span>
                          {timeOf(m.created_at) && <span>· {timeOf(m.created_at)}</span>}
                          {isPinned && <span>· Pinned</span>}
                        </div>
                        {m.file ? (
                          isImage(m.file.filename) ? (
                            <ImageThumb
                              url={`${API}${P.files(workspace.id, m.channel_id)}/${m.id}`}
                              token={token}
                              filename={m.file.filename}
                              onDownload={() => downloadFile(m)}
                              muted={own ? "rgba(255,255,255,0.78)" : "var(--muted)"}
                            />
                          ) : (
                            <button
                              type="button"
                              className="nx-link-btn"
                              style={{ color: own ? "#ffffff" : "var(--accent)" }}
                              onClick={() => downloadFile(m)}
                            >
                              <PaperclipIcon size={14} /> {m.file.filename} ({Math.ceil(m.file.size / 1024)} KB)
                            </button>
                          )
                        ) : editingId === m.id ? (
                          <form
                            onSubmit={(e) => { e.preventDefault(); saveEdit(m); }}
                            style={{ display: "flex", gap: 6, alignItems: "center" }}
                          >
                            <input
                              className="nx-input-sm"
                              style={{ flex: 1 }}
                              value={editText}
                              autoFocus
                              onChange={(e) => setEditText(e.target.value)}
                            />
                            <button className="nx-btn-sm">Save</button>
                            <button
                              type="button"
                              className="nx-link-btn"
                              style={{ color: own ? "#ffffff" : "var(--accent)" }}
                              onClick={() => setEditingId(null)}
                            >
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <div>
                            {m.body}
                            {m.edited_at && (
                              <small style={{ opacity: 0.72, fontSize: 11.5 }}> (edited)</small>
                            )}
                          </div>
                        )}

                        {reactionsList.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 4 }}>
                            {reactionsList.map((r) => (
                              <button
                                key={r.emoji}
                                type="button"
                                className={`nx-reaction-pill ${r.mine ? "is-mine" : ""}`}
                                onClick={() => toggleReaction(m, r.emoji)}
                              >
                                {r.emoji} {r.count}
                              </button>
                            ))}
                          </div>
                        )}

                        {reactionPickerId === m.id && (
                          <div
                            style={{
                              display: "inline-flex",
                              gap: 4,
                              marginTop: 4,
                              background: "var(--surface)",
                              border: "1px solid var(--ring)",
                              borderRadius: 999,
                              padding: "3px 8px",
                              width: "fit-content",
                            }}
                          >
                            {QUICK_EMOJIS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                style={{ background: "transparent", border: 0, cursor: "pointer", fontSize: 16, padding: "2px 4px" }}
                                onClick={() => toggleReaction(m, em)}
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        )}

                        {editingId !== m.id && (
                          <div className="nx-msg-actions">
                            <button
                              type="button"
                              className="nx-act-btn"
                              onClick={() => setReactionPickerId((cur) => (cur === m.id ? null : m.id))}
                            >
                              React
                            </button>
                            {isChannelAdmin && (
                              <button type="button" className="nx-act-btn" onClick={() => togglePin(m)}>
                                {isPinned ? "Unpin" : "Pin"}
                              </button>
                            )}
                            {own && !m.file && (
                              <button type="button" className="nx-act-btn" onClick={() => startEdit(m)}>
                                Edit
                              </button>
                            )}
                            {own && (
                              <button type="button" className="nx-act-btn" onClick={() => removeMessage(m)}>
                                Delete
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </Fragment>
                  );
                })}
                <div ref={bottomRef} />
              </div>
              {dragging && <div className="nx-drop-overlay">Drop files to upload (5 MB max)</div>}
            </div>

            {channel && typingIds.length > 0 && (
              <div style={{ padding: "4px 24px", fontSize: 12.5, color: "var(--muted)" }}>
                {typingIds.map((id) => nameOf(id) || "Someone").join(", ")}{" "}
                {typingIds.length > 1 ? "are" : "is"} typing…
              </div>
            )}

            {progress && (
              <div style={{ padding: "6px 24px", fontSize: 12.5, color: "var(--muted)" }}>
                <div>Uploading {progress.name} · {progress.pct}%</div>
                <div style={{ height: 5, borderRadius: 999, background: "var(--ring)", marginTop: 4, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${progress.pct}%`, background: "var(--accent)", transition: "width 0.15s" }} />
                </div>
              </div>
            )}

            {channel && (
              <div className="nx-composer-shell">
                <div className="nx-composer-bezel">
                  <form onSubmit={sendMessage} className="nx-composer">
                    <label
                      className="nx-icon-btn"
                      title="Attach file"
                      style={{ color: "var(--muted)", cursor: "pointer" }}
                    >
                      <PaperclipIcon size={16} />
                      <input type="file" multiple hidden onChange={pickFiles} />
                    </label>
                    <input
                      className="nx-composer-input"
                      placeholder={`Message #${channel.name}`}
                      value={draft}
                      onChange={onDraftChange}
                      onPaste={onPaste}
                    />
                    <button className="nx-btn-sm">
                      Send <ArrowRightIcon size={13} />
                    </button>
                  </form>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}