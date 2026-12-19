import { useEffect, useRef, useState } from "react";
import { API, P, SESSION_EXPIRED, WS_API, errorText, refreshAccessToken } from "./api";
import AskAiPanel from "./components/AskAiPanel";
import AuthScreen from "./components/AuthScreen";
import ChannelFeed from "./components/ChannelFeed";
import { MenuIcon } from "./components/Icons";
import NotesEditor from "./components/NotesEditor";
import ProjectBoard from "./components/ProjectBoard";
import Sidebar from "./components/Sidebar";
import {
  MAX_UPLOAD,
  dayOf,
  list,
  resolveDisplayName,
  timeOf,
  userIdFromToken,
} from "./utils";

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
  const handlersRef = useRef({});

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const myId = userIdFromToken(token);
  const workspaceId = workspace?.id;
  const channelId = channel?.id;
  const channelName = channel?.name;
  const docId = doc?.id;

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

  async function removeWorkspaceMember(userId, name) {
    if (!window.confirm(`Remove ${name} from ${workspace.name}?`)) return;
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
  async function loadDocs(wid) {
    try {
      setDocs(list(await api(P.docs(wid))));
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

  useEffect(() => {
    if (!docId || !dirty || conflict || !autosave) return;
    const timer = setTimeout(() => handlersRef.current.saveDoc?.(), 1500);
    return () => clearTimeout(timer);
  }, [docId, docTitle, docContent, dirty, conflict, autosave, tick]);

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

  const nameOf = (uid) => resolveDisplayName(uid, members, workspaceMembers);
  const nameOfFromRef = (uid) =>
    resolveDisplayName(uid, membersRef.current, workspaceMembersRef.current);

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

  useEffect(() => {
    handlersRef.current = {
      api,
      saveDoc,
      loadPins,
      markRead,
      addMessage,
      showTyping,
      nameOfFromRef,
      loadDocs,
      applyDoc,
      loginWithToken,
      logout,
      channelName,
    };
  });

  // One socket per open channel; reconnect every 3 seconds if it drops
  useEffect(() => {
    if (!token || !workspaceId || !channelId) return;
    const myIdHere = userIdFromToken(token);
    let closed = false;
    let retry;

    function connect() {
      const ws = new WebSocket(
        `${WS_API}${P.socket(workspaceId, channelId)}?token=${encodeURIComponent(token)}`
      );
      socketRef.current = ws;
      ws.onopen = () => setLive(true);
      ws.onmessage = (e) => {
        const h = handlersRef.current;
        const data = JSON.parse(e.data);
        if (data.event === "user.typing") {
          if (data.user_id !== myIdHere) h.showTyping(data.user_id, data.typing);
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
          h.loadPins(workspaceId, channelId);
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
        h.addMessage(m);
        h.showTyping(m.user_id, false);
        if (m.user_id !== myIdHere && !document.hidden) h.markRead(workspaceId, channelId);
        if (document.hidden && m.user_id !== myIdHere) {
          unreadRef.current += 1;
          document.title = `(${unreadRef.current}) Nexus`;
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification(`#${h.channelName || "channel"}`, {
              body: `${h.nameOfFromRef(m.user_id) || m.user_name || "Someone"}: ${m.file ? "sent a file" : m.body}`,
            });
          }
        }
      };
      ws.onclose = (e) => {
        setLive(false);
        if (closed) return;
        const h = handlersRef.current;
        if (e.code === 4401) {
          refreshAccessToken().then((nextTk) => {
            if (nextTk) h.loginWithToken(nextTk);
            else h.logout(SESSION_EXPIRED);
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
  }, [token, workspaceId, channelId]);

  // One socket per open document; reconnect every 3 seconds if it drops
  useEffect(() => {
    if (!token || !workspaceId || !docId) return;
    const myIdHere = userIdFromToken(token);
    let closed = false;
    let retry;
    let current;

    function connect() {
      current = new WebSocket(
        `${WS_API}${P.docSocket(workspaceId, docId)}?token=${encodeURIComponent(token)}`
      );
      current.onopen = () => setDocLive(true);
      current.onmessage = (e) => {
        const h = handlersRef.current;
        const data = JSON.parse(e.data);
        if (data.event === "doc.deleted") {
          setNotice("This note was deleted.");
          setDoc(null);
          h.loadDocs(workspaceId);
          return;
        }
        if (data.event !== "doc.updated" || data.by === myIdHere) return;
        if (data.doc.version <= versionRef.current) return;
        if (dirtyRef.current) {
          setConflict(true);
          setNotice("Someone else saved a newer version. Load it, or keep typing and your save will be rejected.");
        } else {
          h.applyDoc(data.doc);
        }
      };
      current.onclose = (e) => {
        setDocLive(false);
        if (closed) return;
        const h = handlersRef.current;
        if (e.code === 4401) {
          refreshAccessToken().then((nextTk) => {
            if (nextTk) h.loginWithToken(nextTk);
            else h.logout(SESSION_EXPIRED);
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
  }, [token, workspaceId, docId]);

  // ---- Files ---------------------------------------------------------------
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
    e.target.value = "";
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
    let cancelled = false;
    handlersRef.current
      .api(P.workspaces)
      .then((d) => {
        if (!cancelled) setWorkspaces(list(d));
      })
      .catch((err) => {
        if (!cancelled) setNotice(err.message);
      });
    handlersRef.current
      .api(P.me)
      .then((u) => {
        if (!cancelled) setMe(u);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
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

  useEffect(() => {
    if (!token || !workspaceId) return;
    let cancelled = false;
    const fetchUnread = () => {
      handlersRef.current
        .api(P.unread(workspaceId))
        .then((d) => {
          if (!cancelled) {
            const rows = list(d);
            setUnread(Object.fromEntries(rows.map((r) => [r.channel_id, r.unread])));
          }
        })
        .catch(() => {});
    };
    fetchUnread();
    const id = setInterval(fetchUnread, 15000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [token, workspaceId]);

  useEffect(() => {
    if (!workspaceId || !channelId) return;
    const onVisible = () => {
      if (!document.hidden) handlersRef.current.markRead(workspaceId, channelId);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [workspaceId, channelId]);

  // ---- Screens -------------------------------------------------------------
  if (!token) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        view={view}
        onToggleView={() => {
          setView(view === "login" ? "register" : "login");
          setAuthError("");
        }}
        email={email}
        onEmailChange={setEmail}
        password={password}
        onPasswordChange={setPassword}
        displayName={displayName}
        onDisplayNameChange={setDisplayName}
        authError={authError}
        onSubmit={submitAuth}
        onGoogleSuccess={loginWithToken}
      />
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
          (m.user_name || resolveDisplayName(m.user_id, members, workspaceMembers) || "")
            .toLowerCase()
            .includes(mq)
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
        <Sidebar
          isMobile={isMobile}
          me={me}
          askOpen={askOpen}
          onOpenAsk={() => {
            setDoc(null);
            setProject(null);
            setChannel(null);
            setShowWorkspaceMembers(false);
            setAskOpen(true);
            closeIfMobile();
          }}
          onLogout={() => logout()}
          workspaces={workspaces}
          workspace={workspace}
          onOpenWorkspace={openWorkspace}
          showAddWs={showAddWs}
          onToggleAddWs={() => {
            setShowAddWs((v) => !v);
            setShowJoinWs(false);
          }}
          newWorkspace={newWorkspace}
          onNewWorkspaceChange={setNewWorkspace}
          onCreateWorkspace={(e) => {
            createWorkspace(e);
            setShowAddWs(false);
          }}
          showJoinWs={showJoinWs}
          onToggleJoinWs={() => {
            setShowJoinWs((v) => !v);
            setShowAddWs(false);
          }}
          joinToken={joinToken}
          onJoinTokenChange={setJoinToken}
          onJoinWorkspace={(e) => {
            joinWorkspace(e);
            setShowJoinWs(false);
          }}
          filter={filter}
          onFilterChange={setFilter}
          shownChannels={shownChannels}
          channel={channel}
          onOpenChannel={openChannel}
          unread={unread}
          showAddCh={showAddCh}
          onToggleAddCh={() => setShowAddCh((v) => !v)}
          newChannel={newChannel}
          onNewChannelChange={setNewChannel}
          newChannelPrivate={newChannelPrivate}
          onNewChannelPrivateChange={setNewChannelPrivate}
          onCreateChannel={(e) => {
            createChannel(e);
            setShowAddCh(false);
          }}
          shownProjects={shownProjects}
          project={project}
          onOpenProject={openProject}
          showAddProj={showAddProj}
          onToggleAddProj={() => setShowAddProj((v) => !v)}
          newProject={newProject}
          onNewProjectChange={setNewProject}
          onCreateProject={(e) => {
            createProject(e);
            setShowAddProj(false);
          }}
          shownDocs={shownDocs}
          doc={doc}
          onOpenDoc={openDoc}
          showAddNote={showAddNote}
          onToggleAddNote={() => setShowAddNote((v) => !v)}
          newDoc={newDoc}
          onNewDocChange={setNewDoc}
          onCreateDoc={(e) => {
            createDoc(e);
            setShowAddNote(false);
          }}
          showWorkspaceMembers={showWorkspaceMembers}
          workspaceMembersCount={workspaceMembers.length}
          onToggleWorkspaceMembers={() => {
            setAskOpen(false);
            setDoc(null);
            setProject(null);
            setShowWorkspaceMembers((v) => !v);
            closeIfMobile();
          }}
          onCreateInvite={createInvite}
          inviteToken={inviteToken}
          onCopyInvite={copyInvite}
          theme={theme}
          onToggleTheme={toggleTheme}
          notifPerm={notifPerm}
          onEnableNotifications={enableNotifications}
        />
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
          <NotesEditor
            hamburger={hamburger}
            docTitle={docTitle}
            docContent={docContent}
            docLive={docLive}
            words={words}
            saving={saving}
            dirty={dirty}
            autosave={autosave}
            conflict={conflict}
            notice={notice}
            onTitleChange={(val) => {
              setDocTitle(val);
              draftRef.current.title = val;
              dirtyRef.current = true;
              setDirty(true);
            }}
            onContentChange={(val) => {
              setDocContent(val);
              draftRef.current.content = val;
              dirtyRef.current = true;
              setDirty(true);
            }}
            onToggleAutosave={toggleAutosave}
            onLoadLatest={loadLatest}
            onSave={saveDoc}
            onDelete={deleteDoc}
            onClearNotice={() => setNotice("")}
          />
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
          <ChannelFeed
            hamburger={hamburger}
            token={token}
            myId={myId}
            workspace={workspace}
            channel={channel}
            live={live}
            members={members}
            workspaceMembers={workspaceMembers}
            pins={pins}
            pinnedIds={pinnedIds}
            isChannelAdmin={isChannelAdmin}
            nameOf={nameOf}
            showWorkspaceMembers={showWorkspaceMembers}
            onCloseWorkspaceMembers={() => setShowWorkspaceMembers(false)}
            onChangeWorkspaceRole={changeWorkspaceRole}
            onRemoveWorkspaceMember={removeWorkspaceMember}
            showChannelSettings={showChannelSettings}
            onToggleChannelSettings={() => setShowChannelSettings((v) => !v)}
            onUpdateChannelSettings={updateChannelSettings}
            onCloseChannelSettings={() => setShowChannelSettings(false)}
            showMembers={showMembers}
            onToggleMembers={() => setShowMembers((v) => !v)}
            onAddChannelMember={addChannelMember}
            onChangeChannelMemberRole={changeChannelMemberRole}
            onRemoveChannelMember={removeChannelMember}
            onLeaveChannel={leaveCurrentChannel}
            showPins={showPins}
            onTogglePins={() => setShowPins((v) => !v)}
            onUnpinById={unpinById}
            onClosePins={() => setShowPins(false)}
            msgSearch={msgSearch}
            onMsgSearchChange={setMsgSearch}
            notice={notice}
            onClearNotice={() => setNotice("")}
            messages={messages}
            shownMessages={shownMessages}
            mq={mq}
            hasMoreMessages={hasMoreMessages}
            loadingOlder={loadingOlder}
            onLoadOlder={loadOlderMessages}
            dragging={dragging}
            onDragEnter={onDragEnter}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            bottomRef={bottomRef}
            editingId={editingId}
            editText={editText}
            onEditTextChange={setEditText}
            onStartEdit={startEdit}
            onSaveEdit={saveEdit}
            onCancelEdit={() => setEditingId(null)}
            onRemoveMessage={removeMessage}
            reactionPickerId={reactionPickerId}
            onToggleReactionPicker={(id) =>
              setReactionPickerId((cur) => (cur === id ? null : id))
            }
            onToggleReaction={toggleReaction}
            onTogglePin={togglePin}
            onDownloadFile={downloadFile}
            typingIds={typingIds}
            progress={progress}
            draft={draft}
            onDraftChange={onDraftChange}
            onPaste={onPaste}
            onPickFiles={pickFiles}
            onSendMessage={sendMessage}
          />
        )}
      </main>
    </div>
  );
}
