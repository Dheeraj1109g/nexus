export const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
export const WS_API = API.replace(/^http/, "ws");
export const SESSION_EXPIRED = "Session expired. Log in again.";

export const P = {
  login: "/api/v1/auth/login",
  register: "/api/v1/auth/register",
  refresh: "/api/v1/auth/refresh",
  logout: "/api/v1/auth/logout",
  me: "/api/v1/auth/me",
  workspaces: "/api/v1/workspaces",
  join: "/api/v1/workspaces/join",
  workspaceMembers: (w) => `/api/v1/workspaces/${w}/members`,
  workspaceMember: (w, u) => `/api/v1/workspaces/${w}/members/${u}`,
  docs: (w) => `/api/v1/workspaces/${w}/docs`,
  doc: (w, d) => `/api/v1/workspaces/${w}/docs/${d}`,
  ask: (w) => `/api/v1/workspaces/${w}/ask`,
  askAll: (w) => `/api/v1/workspaces/${w}/ai/ask-all`,
  askGlobal: "/api/v1/ai/ask",
  aiSearch: (w) => `/api/v1/workspaces/${w}/ai/search`,
  aiStatus: (w) => `/api/v1/workspaces/${w}/ai/status`,
  aiReindex: (w) => `/api/v1/workspaces/${w}/ai/reindex`,
  docSocket: (w, d) => `/api/v1/workspaces/${w}/docs/${d}/ws`,
  channels: (w) => `/api/v1/workspaces/${w}/channels`,
  channel: (w, c) => `/api/v1/workspaces/${w}/channels/${c}`,
  messages: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/messages`,
  reactions: (w, c, m) => `/api/v1/workspaces/${w}/channels/${c}/messages/${m}/reactions`,
  pins: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/pins`,
  search: (w) => `/api/v1/workspaces/${w}/search`,
  files: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/files`,
  invites: (w) => `/api/v1/workspaces/${w}/invites`,
  socket: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/ws`,
  unread: (w) => `/api/v1/workspaces/${w}/channels/unread`,
  read: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/read`,
  members: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/members`,
  leaveChannel: (w, c) => `/api/v1/workspaces/${w}/channels/${c}/members/me`,
  channelMember: (w, c, u) => `/api/v1/workspaces/${w}/channels/${c}/members/${u}`,
  message: (w, c, m) => `/api/v1/workspaces/${w}/channels/${c}/messages/${m}`,
  projects: (w) => `/api/v1/workspaces/${w}/projects`,
  tasks: (w, p) => `/api/v1/workspaces/${w}/projects/${p}/tasks`,
  task: (w, p, t) => `/api/v1/workspaces/${w}/projects/${p}/tasks/${t}`,
  comments: (w, p, t) => `/api/v1/workspaces/${w}/projects/${p}/tasks/${t}/comments`,
};

export function errorText(data, fallback) {
  const d = data?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((e) => e.msg).join(", ");
  return fallback;
}

let refreshPromise = null;

/**
 * Exchanges the HttpOnly refresh cookie for a fresh access token.
 * Concurrent callers share one in-flight request so rotated tokens don't collide.
 */
export async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = fetch(API + P.refresh, {
      method: "POST",
      credentials: "include",
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        return data?.access_token || null;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}
