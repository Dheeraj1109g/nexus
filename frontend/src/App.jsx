import { useState, useEffect, useRef } from "react";

const API = import.meta.env.VITE_API_URL;
const WS_API = API.replace(/^http/, "ws"); // http -> ws, https -> wss

// Check these against /docs and change if they differ
const PATH_WORKSPACES = "/workspaces";
const PATH_JOIN = "/workspaces/join";
const pathChannels = (wid) => `/workspaces/${wid}/channels`;
const pathMessages = (wid, cid) => `/workspaces/${wid}/channels/${cid}/messages`;

// Turns FastAPI's error JSON into a readable sentence
function readError(data, status) {
  if (typeof data?.detail === "string") return data.detail;
  if (Array.isArray(data?.detail))
    return data.detail.map((d) => `${d.loc?.at(-1)}: ${d.msg}`).join(", ");
  return `Request failed (${status})`;
}

async function api(path, { method = "GET", body, token, onUnauthorized } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API}/api/v1${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && onUnauthorized) onUnauthorized();

  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(readError(data, res.status));
  return data;
}

const toList = (data) => (Array.isArray(data) ? data : data?.items || []);

// Channel names allow only a-z, 0-9 and hyphens, max 50
const toChannelName = (v) =>
  v.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+/, "").slice(0, 50);

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [isNewUser, setIsNewUser] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");

  const [workspaces, setWorkspaces] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [channels, setChannels] = useState([]);
  const [channel, setChannel] = useState(null);
  const [messages, setMessages] = useState([]);

  const [newWorkspace, setNewWorkspace] = useState("");
  const [joinToken, setJoinToken] = useState("");
  const [newChannel, setNewChannel] = useState("");
  const [text, setText] = useState("");

  const [live, setLive] = useState(false);
  const [retry, setRetry] = useState(0);
  const socketRef = useRef(null);
  const feedRef = useRef(null);

  function logout() {
    localStorage.removeItem("token");
    setToken("");
    setWorkspaces([]);
    setWorkspace(null);
    setChannels([]);
    setChannel(null);
    setMessages([]);
  }

  const call = (path, options = {}) =>
    api(path, { ...options, token, onUnauthorized: logout });

  // Runs an action and shows its error, if any
  async function run(action) {
    setMessage("");
    try {
      await action();
    } catch (err) {
      setMessage(err.message);
    }
  }

  function submit(action) {
    return (e) => {
      e.preventDefault();
      run(action);
    };
  }

  const auth = submit(async () => {
    if (isNewUser) {
      await api("/auth/register", {
        method: "POST",
        body: { email, password, display_name: displayName },
      });
    }
    const data = await api("/auth/login", {
      method: "POST",
      body: { email, password },
    });
    localStorage.setItem("token", data.access_token);
    setToken(data.access_token);
    setPassword("");
  });

  const loadWorkspaces = async () =>
    setWorkspaces(toList(await call(PATH_WORKSPACES)));

  const loadChannels = async (w) =>
    setChannels(toList(await call(pathChannels(w.id))));

  async function loadMessages(w, c) {
    const list = toList(await call(pathMessages(w.id, c.id)));
    // Oldest first, so the newest sits next to the input
    setMessages(
      [...list].sort((a, b) =>
        String(a.created_at).localeCompare(String(b.created_at))
      )
    );
  }

  function openWorkspace(w) {
    setWorkspace(w);
    setChannels([]);
    setChannel(null);
    setMessages([]);
    run(() => loadChannels(w));
  }

  function openChannel(c) {
    setChannel(c);
    setMessages([]);
    run(() => loadMessages(workspace, c));
  }

  const createWorkspace = submit(async () => {
    await call(PATH_WORKSPACES, { method: "POST", body: { name: newWorkspace.trim() } });
    setNewWorkspace("");
    await loadWorkspaces();
  });

  const joinWorkspace = submit(async () => {
    await call(PATH_JOIN, { method: "POST", body: { token: joinToken.trim() } });
    setJoinToken("");
    await loadWorkspaces();
  });

  const createChannel = submit(async () => {
    await call(pathChannels(workspace.id), {
      method: "POST",
      body: { name: newChannel, is_private: false },
    });
    setNewChannel("");
    await loadChannels(workspace);
  });

  const sendMessage = submit(async () => {
    if (!text.trim()) return;
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      // The server saves it and broadcasts it back to everyone, including us
      socketRef.current.send(JSON.stringify({ body: text }));
      setText("");
      return;
    }
    // Socket is down: fall back to a normal request
    await call(pathMessages(workspace.id, channel.id), {
      method: "POST",
      body: { body: text },
    });
    setText("");
    await loadMessages(workspace, channel);
  });

  useEffect(() => {
    if (token) run(loadWorkspaces);
  }, [token]);

  // One live connection for the open channel
  useEffect(() => {
    if (!token || !channel) return;
    const path = pathMessages(workspace.id, channel.id);
    const socket = new WebSocket(
      `${WS_API}/api/v1${path.replace(/messages$/, "ws")}?token=${encodeURIComponent(token)}`
    );
    socketRef.current = socket;
    let timer;

    socket.onopen = () => {
      setLive(true);
      run(() => loadMessages(workspace, channel)); // catch up on anything missed
    };
    socket.onmessage = (e) => {
      const data = JSON.parse(e.data);
      if (data.event === "message.created") {
        const m = data.message;
        setMessages((old) => (old.some((x) => x.id === m.id) ? old : [...old, m]));
      }
      if (data.error) setMessage(data.error);
    };
    socket.onclose = () => {
      setLive(false);
      timer = setTimeout(() => {
        // An expired token gets a 401 here, which logs you out
        run(() => loadMessages(workspace, channel));
        setRetry((n) => n + 1);
      }, 3000);
    };

    // Cleanup: runs when you switch channel or log out
    return () => {
      clearTimeout(timer);
      socket.onclose = null;
      socket.onmessage = null;
      socket.close();
      setLive(false);
    };
  }, [token, channel?.id, retry]);

  // Keep the newest message in view
  useEffect(() => {
    const feed = feedRef.current;
    if (feed) feed.scrollTop = feed.scrollHeight;
  }, [messages]);

  if (!token) {
    return (
      <main className="auth">
        <style>{css}</style>
        <form className="card" onSubmit={auth}>
          <h1>Nexus</h1>
          <p>{isNewUser ? "Create your account." : "Log in to your workspaces."}</p>
          {isNewUser && (
            <input required placeholder="Display name" value={displayName}
              onChange={(e) => setDisplayName(e.target.value)} />
          )}
          <input required type="email" placeholder="Email" value={email}
            onChange={(e) => setEmail(e.target.value)} />
          <input required type="password" minLength={8} placeholder="Password"
            value={password} onChange={(e) => setPassword(e.target.value)} />
          <button>{isNewUser ? "Create account" : "Log in"}</button>
          {message && <p className="error">{message}</p>}
          <button type="button" className="link"
            onClick={() => { setIsNewUser(!isNewUser); setMessage(""); }}>
            {isNewUser ? "I already have an account" : "Create an account"}
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="shell">
      <style>{css}</style>
      <aside>
        <h1>Nexus</h1>

        <h2>Workspaces</h2>
        {workspaces.map((w) => (
          <button key={w.id} className={workspace?.id === w.id ? "item on" : "item"}
            onClick={() => openWorkspace(w)}>{w.name}</button>
        ))}
        <form onSubmit={createWorkspace}>
          <input required placeholder="New workspace" value={newWorkspace}
            onChange={(e) => setNewWorkspace(e.target.value)} />
          <button>Add</button>
        </form>
        <form onSubmit={joinWorkspace}>
          <input required placeholder="Invite token" value={joinToken}
            onChange={(e) => setJoinToken(e.target.value)} />
          <button>Join</button>
        </form>

        {workspace && (
          <>
            <h2>Channels</h2>
            {channels.map((c) => (
              <button key={c.id} className={channel?.id === c.id ? "item on" : "item"}
                onClick={() => openChannel(c)}># {c.name}</button>
            ))}
            <form onSubmit={createChannel}>
              <input required placeholder="new-channel" value={newChannel}
                onChange={(e) => setNewChannel(toChannelName(e.target.value))} />
              <button>Add</button>
            </form>
          </>
        )}

        <button className="link out" onClick={logout}>Log out</button>
      </aside>

      <section>
        <header>
          <strong>{channel ? `# ${channel.name}` : workspace?.name || "Welcome"}</strong>
          {channel && <small>{live ? "● Live" : "Connecting…"}</small>}
        </header>
        {message && <p className="error">{message}</p>}

        <div className="feed" ref={feedRef}>
          {!channel && <p className="empty">Pick a workspace, then a channel.</p>}
          {channel && messages.length === 0 && (
            <p className="empty">No messages yet. Write the first one.</p>
          )}
          {messages.map((m) => (
            <div className="msg" key={m.id}>
              <span>{m.body}</span>
              {m.created_at && (
                <time>
                  {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </time>
              )}
            </div>
          ))}
        </div>

        {channel && (
          <form className="composer" onSubmit={sendMessage}>
            <input placeholder={`Message #${channel.name}`} value={text}
              onChange={(e) => setText(e.target.value)} />
            <button>Send</button>
          </form>
        )}
      </section>
    </div>
  );
}

const css = `
@import url("https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700&display=swap");
* { box-sizing: border-box; }
body { margin: 0; display: block; background: #f4f7f6; color: #172321; }
#root { width: 100%; max-width: none; margin: 0; padding: 0; border: 0; text-align: left; }
body, input, button { font: 15px/1.5 Figtree, system-ui, sans-serif; }
h1 { font-size: 24px; margin: 0; color: inherit; letter-spacing: normal; }
h2 { font-size: 13px; font-weight: 600; margin: 20px 0 4px; color: #9dbbb5; letter-spacing: normal; }
input { width: 100%; min-width: 0; padding: 9px 12px; border: 1px solid #c9d6d3; border-radius: 8px; background: #fff; color: #172321; }
button { padding: 9px 14px; border: 0; border-radius: 8px; background: #17655c; color: #fff; font-weight: 600; cursor: pointer; }
input:focus-visible, button:focus-visible { outline: 2px solid #e8a33d; outline-offset: 1px; }
.link { background: none; color: #17655c; padding: 4px; }
.error { margin: 0; padding: 8px 12px; background: #fdeceb; color: #9b2c22; border-radius: 8px; }
.auth { min-height: 100vh; display: grid; place-items: center; padding: 16px; background: #143330; }
.card { width: 100%; max-width: 340px; display: grid; gap: 10px; padding: 28px; background: #fff; border-radius: 14px; }
.card p { margin: 0; }
.shell { display: grid; grid-template-columns: 270px 1fr; height: 100vh; }
aside { display: flex; flex-direction: column; gap: 4px; padding: 18px 14px; overflow-y: auto; background: #143330; color: #fff; }
aside > * { flex-shrink: 0; }
aside form { display: flex; gap: 6px; margin-top: 4px; }
.item { text-align: left; background: none; color: #d5e5e2; font-weight: 400; padding: 6px 10px; }
.item:hover { background: #1f4642; }
.item.on { background: #e8a33d; color: #1d1405; font-weight: 600; }
.out { margin-top: auto; color: #9dbbb5; }
section { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: #fff; }
header { display: flex; justify-content: space-between; align-items: center; padding: 14px 22px; border-bottom: 1px solid #e1e9e7; font-size: 17px; }
section > .error { margin: 10px 22px 0; }
.feed { flex: 1; overflow-y: auto; padding: 16px 22px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.msg { max-width: 70ch; padding: 8px 12px; background: #eef3f2; border-radius: 4px 12px 12px 12px; overflow-wrap: anywhere; }
.msg time { margin-left: 10px; font-size: 12px; color: #6b807c; }
.empty { color: #6b807c; }
.composer { display: flex; gap: 8px; padding: 14px 22px; border-top: 1px solid #e1e9e7; }
@media (max-width: 640px) {
  .shell { grid-template-columns: 1fr; grid-template-rows: 45vh 1fr; }
}
`;