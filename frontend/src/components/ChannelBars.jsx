import { useState } from "react";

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
  s,
  t,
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
    <div style={s.panelBar}>
      <div style={s.panelHead}>
        <strong>Channel members ({members.length})</strong>
        <button type="button" style={{ ...s.link, color: t.error }} onClick={onLeaveChannel}>
          Leave channel
        </button>
      </div>
      <div style={s.membersWrap}>
        {members.map((mb) => (
          <span key={mb.id} style={s.memberChip}>
            <span>
              {mb.display_name}
              {mb.id === myId ? " (you)" : ""}
              {mb.role === "admin" ? " · admin" : ""}
            </span>
            {isChannelAdmin && mb.id !== myId && (
              <span style={s.chipActions}>
                <button
                  type="button"
                  style={s.chipBtn}
                  title={mb.role === "admin" ? "Demote to member" : "Promote to admin"}
                  onClick={() => onChangeRole(mb.id, mb.role === "admin" ? "member" : "admin")}
                >
                  {mb.role === "admin" ? "↓ member" : "↑ admin"}
                </button>
                <button
                  type="button"
                  style={{ ...s.chipBtn, color: t.error }}
                  title="Remove from channel"
                  onClick={() => onRemoveMember(mb.id)}
                >
                  ×
                </button>
              </span>
            )}
          </span>
        ))}
      </div>
      {canAdd && addable.length > 0 && (
        <form onSubmit={handleAdd} style={s.inlineForm}>
          <select
            style={s.smallSelect}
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
          <button style={s.smallBtn}>Add</button>
        </form>
      )}
    </div>
  );
}

export function ChannelSettingsBar({
  channel,
  isChannelAdmin,
  onSave,
  onClose,
  s,
  t,
}) {
  const [name, setName] = useState(channel.name || "");
  const [topic, setTopic] = useState(channel.topic || "");

  function submit(e) {
    e.preventDefault();
    if (!isChannelAdmin) return;
    onSave({ name: name.trim(), topic: topic.trim() });
  }

  return (
    <div style={s.panelBar}>
      <div style={s.panelHead}>
        <strong>
          {channel.is_private ? "🔒 Private channel settings" : "# Channel settings"}
        </strong>
        <button type="button" style={s.link} onClick={onClose}>Close</button>
      </div>
      {isChannelAdmin ? (
        <form onSubmit={submit} style={{ display: "grid", gap: 10 }}>
          <div style={s.inlineForm}>
            <input
              style={s.smallInput}
              value={name}
              placeholder="channel-name"
              onChange={(e) =>
                setName(
                  e.target.value
                    .toLowerCase()
                    .replace(/\s+/g, "-")
                    .replace(/[^a-z0-9-]/g, "")
                    .slice(0, 50)
                )
              }
              required
            />
            <input
              style={{ ...s.smallInput, flex: 2 }}
              value={topic}
              placeholder="Channel topic (optional)"
              maxLength={250}
              onChange={(e) => setTopic(e.target.value)}
            />
            <button style={s.smallBtn}>Save</button>
          </div>
        </form>
      ) : (
        <div style={{ color: t.muted, fontSize: 16 }}>
          {channel.topic ? `Topic: ${channel.topic}` : "No topic set. Only channel admins can edit settings."}
        </div>
      )}
    </div>
  );
}

export function PinnedMessagesBar({
  pins,
  isChannelAdmin,
  nameOf,
  timeOf,
  onUnpin,
  onClose,
  s,
  t,
}) {
  return (
    <div style={s.panelBar}>
      <div style={s.panelHead}>
        <strong>📌 Pinned messages ({pins.length})</strong>
        <button type="button" style={s.link} onClick={onClose}>Close</button>
      </div>
      {pins.length === 0 ? (
        <div style={{ color: t.muted, fontSize: 16 }}>No pinned messages in this channel yet.</div>
      ) : (
        <div style={{ display: "grid", gap: 8, maxHeight: 240, overflowY: "auto" }}>
          {pins.map((m) => (
            <div key={m.id} style={s.pinCard}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <small style={{ color: t.muted, fontWeight: 600 }}>
                  {nameOf(m.user_id) || String(m.user_id || "").slice(0, 6)}
                  {timeOf(m.created_at) && ` · ${timeOf(m.created_at)}`}
                </small>
                {isChannelAdmin && (
                  <button
                    type="button"
                    style={{ ...s.link, fontSize: 15, color: t.error }}
                    onClick={() => onUnpin(m.id)}
                  >
                    Unpin
                  </button>
                )}
              </div>
              <div>{m.file ? `📎 ${m.file.filename}` : m.body}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function WorkspaceSearchBar({
  query,
  results,
  searching,
  channels,
  nameOf,
  timeOf,
  dayOf,
  onQueryChange,
  onSearch,
  onSelectChannel,
  onClose,
  s,
  t,
}) {
  const channelName = (cid) => channels.find((c) => c.id === cid)?.name || "channel";

  return (
    <div style={s.panelBar}>
      <div style={s.panelHead}>
        <strong>🔍 Search workspace messages</strong>
        <button type="button" style={s.link} onClick={onClose}>Close</button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSearch();
        }}
        style={s.inlineForm}
      >
        <input
          style={s.smallInput}
          placeholder="Search across joined channels (min 2 chars)…"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
        />
        <button style={s.smallBtn} disabled={searching}>
          {searching ? "Searching…" : "Search"}
        </button>
      </form>
      {results !== null && (
        results.length === 0 ? (
          <div style={{ color: t.muted, fontSize: 16 }}>No messages matched “{query.trim()}”.</div>
        ) : (
          <div style={{ display: "grid", gap: 8, maxHeight: 280, overflowY: "auto" }}>
            {results.map((m) => (
              <div key={m.id} style={s.pinCard}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <small style={{ color: t.muted, fontWeight: 600 }}>
                    #{channelName(m.channel_id)} · {nameOf(m.user_id) || String(m.user_id || "").slice(0, 6)}
                    {dayOf(m.created_at) && ` · ${dayOf(m.created_at)}`}
                    {timeOf(m.created_at) && ` ${timeOf(m.created_at)}`}
                  </small>
                  <button
                    type="button"
                    style={{ ...s.link, fontSize: 15 }}
                    onClick={() => onSelectChannel(m.channel_id)}
                  >
                    Open # {channelName(m.channel_id)}
                  </button>
                </div>
                <div>{m.file ? `📎 ${m.file.filename}` : m.body}</div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
