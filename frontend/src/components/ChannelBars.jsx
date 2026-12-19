import { useState } from "react";
import { HashIcon, LockIcon, PinIcon } from "./Icons";

export function ChannelMembersBar({
  members,
  workspaceMembers,
  myId,
  isChannelAdmin,
  isPrivate,
  onAddMember,
  onChangeRole,
  onRemoveMember,
  onLeaveChannel,
}) {
  const [selectedUserId, setSelectedUserId] = useState("");
  const memberIds = new Set(members.map((m) => m.id));
  const addable = workspaceMembers.filter((wm) => !memberIds.has(wm.user_id));
  const canAdd = !isPrivate || isChannelAdmin;

  function handleAdd(e) {
    e.preventDefault();
    if (!selectedUserId) return;
    onAddMember(selectedUserId);
    setSelectedUserId("");
  }

  return (
    <div className="nx-panel-bar">
      <div className="nx-panel-head">
        <span>Channel members ({members.length})</span>
        <button
          type="button"
          className="nx-link-btn"
          style={{ color: "var(--danger)" }}
          onClick={onLeaveChannel}
        >
          Leave channel
        </button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {members.map((mb) => (
          <span key={mb.id} className="nx-chip">
            <span>
              {mb.display_name}
              {mb.id === myId ? " (you)" : ""}
              {mb.role === "admin" ? " · admin" : ""}
            </span>
            {isChannelAdmin && mb.id !== myId && (
              <span style={{ display: "inline-flex", gap: 6, marginLeft: 4 }}>
                <button
                  type="button"
                  className="nx-link-btn"
                  style={{ fontSize: 12 }}
                  onClick={() => onChangeRole(mb.id, mb.role === "admin" ? "member" : "admin")}
                >
                  {mb.role === "admin" ? "Demote" : "Make admin"}
                </button>
                <button
                  type="button"
                  className="nx-link-btn"
                  style={{ fontSize: 12, color: "var(--danger)" }}
                  onClick={() => onRemoveMember(mb.id)}
                >
                  Remove
                </button>
              </span>
            )}
          </span>
        ))}
      </div>
      {canAdd && addable.length > 0 && (
        <form onSubmit={handleAdd} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <select
            className="nx-select-sm"
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
          >
            <option value="">Add workspace member…</option>
            {addable.map((wm) => (
              <option key={wm.user_id} value={wm.user_id}>
                {wm.display_name}
              </option>
            ))}
          </select>
          <button className="nx-btn-sm">Add member</button>
        </form>
      )}
    </div>
  );
}

export function ChannelSettingsBar({ channel, isChannelAdmin, onSave, onClose }) {
  const [name, setName] = useState(channel.name || "");
  const [topic, setTopic] = useState(channel.topic || "");

  function submit(e) {
    e.preventDefault();
    if (!isChannelAdmin) return;
    onSave({ name: name.trim(), topic: topic.trim() });
  }

  return (
    <div className="nx-panel-bar">
      <div className="nx-panel-head">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {channel.is_private ? <LockIcon /> : <HashIcon />}
          {channel.is_private ? "Private channel settings" : "Channel settings"}
        </span>
        <button type="button" className="nx-link-btn" onClick={onClose}>Close</button>
      </div>
      {isChannelAdmin ? (
        <form onSubmit={submit} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input
            className="nx-input-sm"
            style={{ width: 180 }}
            value={name}
            maxLength={24}
            placeholder="channel-name (max 24)"
            onChange={(e) =>
              setName(
                e.target.value
                  .toLowerCase()
                  .replace(/\s+/g, "-")
                  .replace(/[^a-z0-9-]/g, "")
                  .slice(0, 24)
              )
            }
            required
          />
          <input
            className="nx-input-sm"
            style={{ flex: 1, minWidth: 220 }}
            value={topic}
            placeholder="Channel topic (optional)"
            maxLength={250}
            onChange={(e) => setTopic(e.target.value)}
          />
          <button className="nx-btn-sm">Save changes</button>
        </form>
      ) : (
        <div style={{ color: "var(--muted)", fontSize: 13 }}>
          {channel.topic
            ? `Topic: ${channel.topic}`
            : "No topic set. Only channel admins can edit settings."}
        </div>
      )}
    </div>
  );
}

export function PinnedMessagesBar({ pins, isChannelAdmin, nameOf, timeOf, onUnpin, onClose }) {
  return (
    <div className="nx-panel-bar">
      <div className="nx-panel-head">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <PinIcon /> Pinned messages ({pins.length})
        </span>
        <button type="button" className="nx-link-btn" onClick={onClose}>Close</button>
      </div>
      {pins.length === 0 ? (
        <div style={{ color: "var(--muted)", fontSize: 13 }}>
          No pinned messages in this channel yet.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8, maxHeight: 220, overflowY: "auto" }}>
          {pins.map((m) => (
            <div key={m.id} className="nx-subcard">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <small style={{ color: "var(--muted)", fontWeight: 600 }}>
                  {nameOf(m.user_id) || String(m.user_id || "").slice(0, 6)}
                  {timeOf(m.created_at) && ` · ${timeOf(m.created_at)}`}
                </small>
                {isChannelAdmin && (
                  <button
                    type="button"
                    className="nx-link-btn"
                    style={{ fontSize: 12, color: "var(--danger)" }}
                    onClick={() => onUnpin(m.id)}
                  >
                    Unpin
                  </button>
                )}
              </div>
              <div>{m.file ? `Attachment: ${m.file.filename}` : m.body}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
