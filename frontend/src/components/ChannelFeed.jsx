import { Fragment, useEffect, useState } from "react";
import { API, P } from "../api";
import { QUICK_EMOJIS, dayOf, isImage, timeOf } from "../utils";
import {
  ChannelMembersBar,
  ChannelSettingsBar,
  PinnedMessagesBar,
} from "./ChannelBars";
import WorkspaceMembersPanel from "./WorkspaceMembersPanel";
import {
  ArrowRightIcon,
  HashIcon,
  LockIcon,
  PaperclipIcon,
  PinIcon,
  SettingsIcon,
  UsersIcon,
} from "./Icons";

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

export default function ChannelFeed({
  hamburger,
  token,
  myId,
  workspace,
  channel,
  live,
  members,
  workspaceMembers,
  pins,
  pinnedIds,
  isChannelAdmin,
  nameOf,
  showWorkspaceMembers,
  onCloseWorkspaceMembers,
  onChangeWorkspaceRole,
  onRemoveWorkspaceMember,
  showChannelSettings,
  onToggleChannelSettings,
  onUpdateChannelSettings,
  onCloseChannelSettings,
  showMembers,
  onToggleMembers,
  onAddChannelMember,
  onChangeChannelMemberRole,
  onRemoveChannelMember,
  onLeaveChannel,
  showPins,
  onTogglePins,
  onUnpinById,
  onClosePins,
  msgSearch,
  onMsgSearchChange,
  notice,
  onClearNotice,
  messages,
  shownMessages,
  mq,
  hasMoreMessages,
  loadingOlder,
  onLoadOlder,
  dragging,
  onDragEnter,
  onDragLeave,
  onDrop,
  bottomRef,
  editingId,
  editText,
  onEditTextChange,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onRemoveMessage,
  reactionPickerId,
  onToggleReactionPicker,
  onToggleReaction,
  onTogglePin,
  onDownloadFile,
  typingIds,
  progress,
  draft,
  onDraftChange,
  onPaste,
  onPickFiles,
  onSendMessage,
}) {
  return (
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
                onClick={onTogglePins}
              >
                <PinIcon size={13} /> {pins.length}
              </button>
              <button
                type="button"
                className={`nx-pill-btn ${showMembers ? "is-active" : ""}`}
                onClick={onToggleMembers}
              >
                <UsersIcon size={13} /> {members.length}
              </button>
              <button
                type="button"
                className={`nx-pill-btn ${showChannelSettings ? "is-active" : ""}`}
                onClick={onToggleChannelSettings}
              >
                <SettingsIcon size={13} />
              </button>
              <input
                className="nx-input-sm"
                style={{ width: 170 }}
                placeholder="Filter loaded"
                value={msgSearch}
                onChange={(e) => onMsgSearchChange(e.target.value)}
              />
              <span className="nx-status-pill">
                <span className="nx-dot" style={{ background: live ? "#1b8a5a" : "#e59a2e" }} />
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
          onChangeRole={onChangeWorkspaceRole}
          onRemoveMember={onRemoveWorkspaceMember}
          onClose={onCloseWorkspaceMembers}
        />
      )}

      {channel && showChannelSettings && (
        <ChannelSettingsBar
          key={channel.id}
          channel={channel}
          isChannelAdmin={isChannelAdmin}
          onSave={onUpdateChannelSettings}
          onClose={onCloseChannelSettings}
        />
      )}

      {channel && showMembers && (
        <ChannelMembersBar
          members={members}
          workspaceMembers={workspaceMembers}
          myId={myId}
          isChannelAdmin={isChannelAdmin}
          isPrivate={channel.is_private}
          onAddMember={onAddChannelMember}
          onChangeRole={onChangeChannelMemberRole}
          onRemoveMember={onRemoveChannelMember}
          onLeaveChannel={onLeaveChannel}
        />
      )}

      {channel && showPins && (
        <PinnedMessagesBar
          pins={pins}
          isChannelAdmin={isChannelAdmin}
          nameOf={nameOf}
          timeOf={timeOf}
          onUnpin={onUnpinById}
          onClose={onClosePins}
        />
      )}

      {notice && (
        <div className="nx-notice" onClick={onClearNotice}>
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
              onClick={onLoadOlder}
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
                        onDownload={() => onDownloadFile(m)}
                        muted={own ? "rgba(255,255,255,0.78)" : "var(--muted)"}
                      />
                    ) : (
                      <button
                        type="button"
                        className="nx-link-btn"
                        style={{ color: own ? "#ffffff" : "var(--accent)" }}
                        onClick={() => onDownloadFile(m)}
                      >
                        <PaperclipIcon size={14} /> {m.file.filename} ({Math.ceil(m.file.size / 1024)} KB)
                      </button>
                    )
                  ) : editingId === m.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onSaveEdit(m);
                      }}
                      style={{ display: "flex", gap: 6, alignItems: "center" }}
                    >
                      <input
                        className="nx-input-sm"
                        style={{ flex: 1 }}
                        value={editText}
                        autoFocus
                        onChange={(e) => onEditTextChange(e.target.value)}
                      />
                      <button className="nx-btn-sm">Save</button>
                      <button
                        type="button"
                        className="nx-link-btn"
                        style={{ color: own ? "#ffffff" : "var(--accent)" }}
                        onClick={onCancelEdit}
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
                          onClick={() => onToggleReaction(m, r.emoji)}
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
                          onClick={() => onToggleReaction(m, em)}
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
                        onClick={() => onToggleReactionPicker(m.id)}
                      >
                        React
                      </button>
                      {isChannelAdmin && (
                        <button type="button" className="nx-act-btn" onClick={() => onTogglePin(m)}>
                          {isPinned ? "Unpin" : "Pin"}
                        </button>
                      )}
                      {own && !m.file && (
                        <button type="button" className="nx-act-btn" onClick={() => onStartEdit(m)}>
                          Edit
                        </button>
                      )}
                      {own && (
                        <button type="button" className="nx-act-btn" onClick={() => onRemoveMessage(m)}>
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
          <div>
            Uploading {progress.name} · {progress.pct}%
          </div>
          <div style={{ height: 5, borderRadius: 999, background: "var(--ring)", marginTop: 4, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${progress.pct}%`, background: "var(--accent)", transition: "width 0.15s" }} />
          </div>
        </div>
      )}

      {channel && (
        <div className="nx-composer-shell">
          <div className="nx-composer-bezel">
            <form onSubmit={onSendMessage} className="nx-composer">
              <label
                className="nx-icon-btn"
                title="Attach file"
                style={{ color: "var(--muted)", cursor: "pointer" }}
              >
                <PaperclipIcon size={16} />
                <input type="file" multiple hidden onChange={onPickFiles} />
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
  );
}
