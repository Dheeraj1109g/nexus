import { useEffect, useRef, useState } from "react";
import GoogleButton from "./GoogleButton";

// ---- Change these if your /docs paths differ -------------------------------
const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const WS_API = API.replace(/^http/, "ws"); // http -> ws, https -> wss
const P = {
  login: "/api/v1/auth/login",
  register: "/api/v1/auth/register",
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
};
// -----------------------------------------------------------------------------

const list = (d) => (Array.isArray(d) ? d : d?.items || []);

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

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [view, setView] = useState("login"); // login | register
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authError, setAuthError] = useState("");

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

  const [docs, setDocs] = useState([]);
  const [doc, setDoc] = useState(null);
  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [newDoc, setNewDoc] = useState("");
  const [docLive, setDocLive] = useState(false);
  const versionRef = useRef(0);
  const dirtyRef = useRef(false);

  const socketRef = useRef(null);
  const bottomRef = useRef(null);

  function logout() {
    localStorage.removeItem("token");
    setToken("");
    setWorkspace(null);
    setChannel(null);
    setMessages([]);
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
    loadDocs(w.id);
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
    versionRef.current = d.version;
    dirtyRef.current = false;
    setDirty(false);
    setConflict(false);
  }

  async function openDoc(d) {
    setChannel(null);
    setMessages([]);
    try {
      const full = await api(P.doc(workspace.id, d.id));
      setDoc(full);
      applyDoc(full);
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
      setDoc(created);
      applyDoc(created);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function saveDoc() {
    try {
      const saved = await api(P.doc(workspace.id, doc.id), {
        method: "PATCH",
        body: JSON.stringify({
          title: docTitle.trim() || doc.title,
          content: docContent,
          base_version: versionRef.current,
        }),
      });
      applyDoc(saved);
      setDoc(saved);
      loadDocs(workspace.id);
    } catch (err) {
      if (err.message.startsWith("Someone else")) setConflict(true);
      setNotice(err.message);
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

  // ---- Messages ------------------------------------------------------------
  function addMessage(m) {
    setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  }

  async function openChannel(c) {
    setDoc(null);
    try {
      await api(`/api/v1/workspaces/${workspace.id}/channels/${c.id}/join`, { method: "POST" });
    } catch (err) {
      setNotice(err.message);
    }
    setChannel(c);
    setMessages([]);
    try {
      const data = list(await api(P.messages(workspace.id, c.id)));
      // Show oldest first, whichever order the server returns
      setMessages([...data].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)));
    } catch (err) {
      setNotice(err.message);
    }
  }

  // One socket per open channel; reconnect every 3 seconds if it drops
  useEffect(() => {
    if (!token || !workspace || !channel) return;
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
        if (data.event === "message.created") addMessage(data.message);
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
    const myId = userIdFromToken(token);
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
        if (data.event !== "doc.updated" || data.by === myId) return;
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
  async function uploadFile(e) {
    const input = e.target;
    const file = input.files[0];
    if (!file) return;
    input.value = ""; // lets you pick the same file again
    if (file.size > 5 * 1024 * 1024) {
      setNotice("File is too large (limit 5 MB).");
      return;
    }
    const form = new FormData();
    form.append("file", file);
    try {
      // not api(): the browser must set the Content-Type for file uploads
      const res = await fetch(`${API}${P.files(workspace.id, channel.id)}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      if (res.status === 401) return logout();
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(errorText(data, `Upload failed (${res.status})`));
      addMessage(data);
    } catch (err) {
      setNotice(err.message);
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

  useEffect(() => {
    if (token) loadWorkspaces();
  }, [token]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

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
          <button style={s.button}>{view === "login" ? "Log in" : "Create account"}</button>
          <button type="button" style={s.link}
            onClick={() => { setView(view === "login" ? "register" : "login"); setAuthError(""); }}>
            {view === "login" ? "Create an account" : "I already have an account"}
          </button>
          {view === "login" && (
            <GoogleButton
              api={API}
              onSuccess={(t) => {
                localStorage.setItem("token", t);
                setToken(t);
              }}
            />
          )}
        </form>
      </div>
    );
  }

  return (
    <div style={s.app}>
      <aside style={s.sidebar}>
        <div style={s.sideHead}>
          <strong>Nexus</strong>
          <button style={{ ...s.link, color: "#9bc2b8" }} onClick={logout}>Log out</button>
        </div>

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
            <p style={s.label}>Channels</p>
            {channels.map((c) => (
              <button key={c.id} style={{ ...s.item, ...(channel?.id === c.id ? s.active : {}) }}
                onClick={() => openChannel(c)}># {c.name}</button>
            ))}
            <form onSubmit={createChannel} style={s.row}>
              <input style={s.small} placeholder="new-channel" value={newChannel}
                onChange={(e) =>
                  setNewChannel(e.target.value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 50))
                } />
              <button style={s.smallBtn}>Add</button>
            </form>

            <p style={s.label}>Docs</p>
            {docs.map((d) => (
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
                <small style={{ color: "#9bc2b8" }}>Send this token. It expires soon and shows only once:</small>
                <input style={s.small} readOnly value={inviteToken} onFocus={(e) => e.target.select()} />
              </div>
            )}
          </>
        )}
      </aside>

      <main style={s.main}>
        {doc ? (
          <>
            <header style={s.header}>
              <input style={s.docTitle} value={docTitle}
                onChange={(e) => { setDocTitle(e.target.value); dirtyRef.current = true; setDirty(true); }} />
              <span style={{ display: "flex", gap: 16, alignItems: "center" }}>
                <span style={{ color: docLive ? "#1b8a5a" : "#b7791f", fontWeight: 600, fontSize: 16 }}>
                  {docLive ? "● Live" : "Connecting…"}
                </span>
                {dirty && <span style={{ color: "#6b8179", fontSize: 16 }}>Unsaved</span>}
                {conflict && <button style={s.link} onClick={loadLatest}>Load latest</button>}
                <button style={s.button} onClick={saveDoc}>Save</button>
                <button style={s.link} onClick={deleteDoc}>Delete</button>
              </span>
            </header>
            {notice && <div style={s.notice} onClick={() => setNotice("")}>{notice}</div>}
            <textarea style={s.editor} value={docContent} placeholder="Start writing…"
              onChange={(e) => { setDocContent(e.target.value); dirtyRef.current = true; setDirty(true); }} />
          </>
        ) : (
          <>
            <header style={s.header}>
              <strong>{channel ? `# ${channel.name}` : workspace ? workspace.name : "Nexus"}</strong>
              {channel && (
                <span style={{ color: live ? "#1b8a5a" : "#b7791f", fontWeight: 600 }}>
                  {live ? "● Live" : "Connecting…"}
                </span>
              )}
            </header>

            {notice && (
              <div style={s.notice} onClick={() => setNotice("")}>{notice}</div>
            )}

            <div style={s.messages}>
              {!channel && <p style={s.empty}>Pick a workspace, then a channel.</p>}
              {messages.map((m) => (
                <div key={m.id} style={s.message}>
                  <small style={s.sender}>
                    {m.user_name || m.user_email || String(m.user_id || "").slice(0, 6)}
                  </small>
                  {m.file ? (
                    <button style={s.link} onClick={() => downloadFile(m)}>
                      📎 {m.file.filename} ({Math.ceil(m.file.size / 1024)} KB)
                    </button>
                  ) : (
                    <div>{m.body}</div>
                  )}
                </div>
              ))}
              <div ref={bottomRef} />
            </div>

            {channel && (
              <form onSubmit={sendMessage} style={s.composer}>
                <label style={{ ...s.link, alignSelf: "center" }}>
                  📎 Attach
                  <input type="file" hidden onChange={uploadFile} />
                </label>
                <input style={s.input} placeholder={`Message #${channel.name}`} value={draft}
                  onChange={(e) => setDraft(e.target.value)} />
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

const s = {
  center: { zoom: Z, minHeight: `${100 / Z}vh`, display: "grid", placeItems: "center", background: "#14302d", color: "#14302d" },
  card: { display: "grid", gap: 14, width: 420, padding: 34, background: "#ffffff", borderRadius: 18 },
  app: { zoom: Z, display: "flex", height: `${100 / Z}vh`, color: "#14302d", background: "#ffffff" },
  sidebar: { width: 398, flexShrink: 0, background: "#14302d", color: "#eaf3f0", padding: 14, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 },
  sideHead: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 34, fontWeight: 700, lineHeight: 1.1, marginBottom: 4 },
  label: { margin: "20px 0 0", fontSize: 18, fontWeight: 600, color: "#9bc2b8" },
  item: { textAlign: "left", background: "transparent", color: "#eaf3f0", border: 0, padding: "11px 15px", borderRadius: 12, cursor: "pointer", fontSize: 23, lineHeight: 1.2 },
  active: { background: "#e8a33d", color: "#1b1608", fontWeight: 700 },
  row: { display: "flex", gap: 9, marginTop: 5 },
  small: { flex: 1, minWidth: 0, padding: "17px 18px", borderRadius: 12, border: "1px solid #d3dcd9", background: "#ffffff", color: "#14302d", fontSize: 21 },
  smallBtn: { padding: "0 22px", borderRadius: 12, border: 0, background: "#1b665c", color: "#ffffff", fontWeight: 700, fontSize: 21, cursor: "pointer" },
  main: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0, background: "#ffffff" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px 32px", borderBottom: "1px solid #e3e9e7", fontSize: 22 },
  empty: { margin: 0, color: "#6b8179", fontSize: 22 },
  messages: { flex: 1, overflowY: "auto", padding: "28px 32px", display: "flex", flexDirection: "column", gap: 14 },
  message: { maxWidth: 700, background: "#f1f5f3", padding: "12px 18px", borderRadius: 14, fontSize: 21, lineHeight: 1.45, wordBreak: "break-word" },
  sender: { color: "#6b8179", fontWeight: 600, fontSize: 16 },
  composer: { display: "flex", gap: 10, padding: "16px 32px", borderTop: "1px solid #e3e9e7" },
  input: { flex: 1, padding: "17px 20px", borderRadius: 12, border: "1px solid #d3dcd9", background: "#ffffff", color: "#14302d", fontSize: 21 },
  button: { padding: "0 26px", borderRadius: 12, border: 0, background: "#1b665c", color: "#ffffff", fontWeight: 700, fontSize: 21, cursor: "pointer" },
  link: { background: "transparent", border: 0, color: "#1b665c", cursor: "pointer", fontWeight: 600, fontSize: 18 },
  error: { margin: 0, color: "#b42318", fontSize: 18 },
  notice: { padding: "12px 32px", background: "#fdecea", color: "#8a1c12", fontSize: 18, cursor: "pointer" },
  docTitle: { flex: 1, minWidth: 0, border: 0, boxShadow: "none", background: "transparent", color: "#14302d", fontSize: 22, fontWeight: 700 },
  editor: { flex: 1, resize: "none", border: 0, outline: "none", padding: "28px 32px", fontFamily: "inherit", fontSize: 21, lineHeight: 1.5, color: "#14302d", background: "#ffffff" },
};