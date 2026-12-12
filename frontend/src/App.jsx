import { useEffect, useRef, useState } from "react";

// ---- Change these if your /docs paths differ -------------------------------
const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const WS_API = API.replace(/^http/, "ws"); // http -> ws, https -> wss
const P = {
  login: "/api/v1/auth/login",
  register: "/api/v1/auth/register",
  workspaces: "/api/v1/workspaces",
  join: "/api/v1/workspaces/join",
  channels: (w) => `/api/v1/workspaces/${w}/channels`,
  messages: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/messages`,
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

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [view, setView] = useState("login"); // login | register
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
        body: JSON.stringify({ email, password }),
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

  // ---- Messages ------------------------------------------------------------
  function addMessage(m) {
    setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  }

  async function openChannel(c) {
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
        </form>
      </div>
    );
  }

  return (
    <div style={s.app}>
      <aside style={s.sidebar}>
        <div style={s.sideHead}>
          <strong>Nexus</strong>
          <button style={s.link} onClick={logout}>Log out</button>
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
            <p style={s.label}>Channels in {workspace.name}</p>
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

            <button style={s.item} onClick={createInvite}>Create invite</button>
            {inviteToken && (
              <div style={{ padding: "0 8px" }}>
                <small>Send this token. It expires soon and shows only once:</small>
                <input style={s.small} readOnly value={inviteToken} onFocus={(e) => e.target.select()} />
              </div>
            )}
          </>
        )}
      </aside>

      <main style={s.main}>
        <header style={s.header}>
          <strong>{channel ? `# ${channel.name}` : "Pick a channel"}</strong>
          {channel && <span style={{ color: live ? "#4ade80" : "#fbbf24" }}>{live ? "● Live" : "Connecting…"}</span>}
        </header>

        {notice && (
          <div style={s.notice} onClick={() => setNotice("")}>{notice}</div>
        )}

        <div style={s.messages}>
          {messages.map((m) => (
            <div key={m.id} style={s.message}>
              <small style={{ color: "#94a3b8" }}>
                {m.user_name || m.user_email || String(m.user_id || "").slice(0, 6)}
              </small>
              <div>{m.body}</div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {channel && (
          <form onSubmit={sendMessage} style={s.composer}>
            <input style={s.input} placeholder={`Message #${channel.name}`} value={draft}
              onChange={(e) => setDraft(e.target.value)} />
            <button style={s.button}>Send</button>
          </form>
        )}
      </main>
    </div>
  );
}

const s = {
  center: { minHeight: "100vh", display: "grid", placeItems: "center", background: "radial-gradient(circle at 30% 20%, #1e2a5a, #0b1020 60%)", color: "#e5e9f5" },
  card: { display: "grid", gap: 14, width: 340, padding: 28, background: "#141a2e", border: "1px solid #232c4a", borderRadius: 14, boxShadow: "0 20px 50px rgba(0,0,0,.45)" },
  app: { display: "flex", height: "100vh", color: "#e5e9f5", background: "#0b1020" },
  sidebar: { width: 280, background: "#0f1428", borderRight: "1px solid #1c2340", padding: 14, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 },
  sideHead: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, fontSize: 18 },
  label: { margin: "16px 8px 6px", fontSize: 12, fontWeight: 600, color: "#7c87ad", letterSpacing: ".04em" },
  item: { textAlign: "left", background: "transparent", color: "#c9d1ea", border: 0, padding: "8px 10px", borderRadius: 8, cursor: "pointer" },
  active: { background: "#312e81", color: "#fff" },
  row: { display: "flex", gap: 6, padding: "4px 4px" },
  small: { flex: 1, minWidth: 0, padding: "8px 10px", borderRadius: 8, border: "1px solid #232c4a", background: "#0b1020", color: "inherit" },
  smallBtn: { padding: "0 12px", borderRadius: 8, border: 0, background: "#232c4a", color: "inherit", cursor: "pointer" },
  main: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0, background: "#0d1226" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 22px", borderBottom: "1px solid #1c2340", fontSize: 16 },
  messages: { flex: 1, overflowY: "auto", padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 },
  message: { maxWidth: 620, background: "#161d36", padding: "10px 14px", borderRadius: 12, lineHeight: 1.45, wordBreak: "break-word" },
  composer: { display: "flex", gap: 10, padding: "14px 22px", borderTop: "1px solid #1c2340" },
  input: { flex: 1, padding: "11px 14px", borderRadius: 10, border: "1px solid #232c4a", background: "#0b1020", color: "inherit" },
  button: { padding: "11px 18px", borderRadius: 10, border: 0, background: "#6366f1", color: "white", fontWeight: 600, cursor: "pointer" },
  link: { background: "transparent", border: 0, color: "#a5b4fc", cursor: "pointer" },
  error: { margin: 0, color: "#fca5a5" },
  notice: { padding: "10px 22px", background: "#4c1d1d", color: "#fecaca", cursor: "pointer" },
};
