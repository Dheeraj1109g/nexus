export const MAX_UPLOAD = 5 * 1024 * 1024;
export const MAX_CHANNEL_NAME = 24;
export const QUICK_EMOJIS = ["👍", "❤️", "😂", "🎉", "👀", "🚀"];

export const list = (d) => (Array.isArray(d) ? d : d?.items || []);
export const isImage = (name = "") => /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);

export const initials = (name = "") =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "?";

export function userIdFromToken(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part)).sub;
  } catch {
    return null;
  }
}

export function timeOf(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function dayOf(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}

export function resolveDisplayName(uid, members, workspaceMembers) {
  return (
    members.find((x) => x.id === uid)?.display_name ||
    workspaceMembers.find((x) => x.user_id === uid)?.display_name
  );
}
