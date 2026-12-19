import { MAX_CHANNEL_NAME, initials } from "../utils";
import {
  ArrowRightIcon,
  BoardIcon,
  HashIcon,
  LockIcon,
  NoteIcon,
  PlusIcon,
  SparkleIcon,
  SunMoonIcon,
  UsersIcon,
} from "./Icons";

export default function Sidebar({
  isMobile,
  me,
  askOpen,
  onOpenAsk,
  onLogout,
  workspaces,
  workspace,
  onOpenWorkspace,
  showAddWs,
  onToggleAddWs,
  newWorkspace,
  onNewWorkspaceChange,
  onCreateWorkspace,
  showJoinWs,
  onToggleJoinWs,
  joinToken,
  onJoinTokenChange,
  onJoinWorkspace,
  filter,
  onFilterChange,
  shownChannels,
  channel,
  onOpenChannel,
  unread,
  showAddCh,
  onToggleAddCh,
  newChannel,
  onNewChannelChange,
  newChannelPrivate,
  onNewChannelPrivateChange,
  onCreateChannel,
  shownProjects,
  project,
  onOpenProject,
  showAddProj,
  onToggleAddProj,
  newProject,
  onNewProjectChange,
  onCreateProject,
  shownDocs,
  doc,
  onOpenDoc,
  showAddNote,
  onToggleAddNote,
  newDoc,
  onNewDocChange,
  onCreateDoc,
  showWorkspaceMembers,
  workspaceMembersCount,
  onToggleWorkspaceMembers,
  onCreateInvite,
  inviteToken,
  onCopyInvite,
  theme,
  onToggleTheme,
  notifPerm,
  onEnableNotifications,
}) {
  return (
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
          onClick={onLogout}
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
        onClick={onOpenAsk}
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
            onClick={onToggleJoinWs}
            style={{ fontSize: 11, width: "auto", padding: "0 6px" }}
          >
            Join
          </button>
          <button
            type="button"
            className="nx-icon-btn"
            title="Create workspace"
            onClick={onToggleAddWs}
          >
            <PlusIcon size={14} />
          </button>
        </div>
      </div>

      {showAddWs && (
        <form onSubmit={onCreateWorkspace} className="nx-side-form">
          <div style={{ display: "flex", gap: 6 }}>
            <input
              className="nx-side-input"
              placeholder="Workspace name"
              value={newWorkspace}
              onChange={(e) => onNewWorkspaceChange(e.target.value)}
              autoFocus
            />
            <button className="nx-btn-sm">Add</button>
          </div>
        </form>
      )}
      {showJoinWs && (
        <form onSubmit={onJoinWorkspace} className="nx-side-form">
          <div style={{ display: "flex", gap: 6 }}>
            <input
              className="nx-side-input"
              placeholder="Invite token"
              value={joinToken}
              onChange={(e) => onJoinTokenChange(e.target.value)}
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
          onClick={() => onOpenWorkspace(w)}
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
            onChange={(e) => onFilterChange(e.target.value)}
          />

          <div className="nx-sec-head">
            <span>Channels</span>
            <button
              type="button"
              className="nx-icon-btn"
              title="New channel"
              onClick={onToggleAddCh}
            >
              <PlusIcon size={14} />
            </button>
          </div>
          {showAddCh && (
            <form onSubmit={onCreateChannel} className="nx-side-form">
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="nx-side-input"
                  placeholder="channel-name (max 24)"
                  maxLength={MAX_CHANNEL_NAME}
                  value={newChannel}
                  onChange={(e) =>
                    onNewChannelChange(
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
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 11.5,
                  color: "var(--side-muted)",
                }}
              >
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={newChannelPrivate}
                    onChange={(e) => onNewChannelPrivateChange(e.target.checked)}
                  />
                  Private channel
                </label>
                <span>
                  {newChannel.length}/{MAX_CHANNEL_NAME}
                </span>
              </div>
            </form>
          )}
          {shownChannels.map((c) => (
            <button
              key={c.id}
              className={`nx-nav-item ${channel?.id === c.id ? "is-active" : ""}`}
              onClick={() => onOpenChannel(c)}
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
              onClick={onToggleAddProj}
            >
              <PlusIcon size={14} />
            </button>
          </div>
          {showAddProj && (
            <form onSubmit={onCreateProject} className="nx-side-form">
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="nx-side-input"
                  placeholder="Project name"
                  value={newProject}
                  onChange={(e) => onNewProjectChange(e.target.value)}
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
              onClick={() => onOpenProject(p)}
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
              onClick={onToggleAddNote}
            >
              <PlusIcon size={14} />
            </button>
          </div>
          {showAddNote && (
            <form onSubmit={onCreateDoc} className="nx-side-form">
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="nx-side-input"
                  placeholder="Note title"
                  value={newDoc}
                  onChange={(e) => onNewDocChange(e.target.value)}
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
              onClick={() => onOpenDoc(d)}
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
            onClick={onToggleWorkspaceMembers}
          >
            <span className="nx-nav-label">
              <UsersIcon size={14} /> Members ({workspaceMembersCount})
            </span>
          </button>
          <button className="nx-nav-item" onClick={onCreateInvite}>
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
                <button type="button" className="nx-btn-sm" onClick={onCopyInvite}>
                  Copy
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <div className="nx-side-footer">
        <button className="nx-nav-item" onClick={onToggleTheme}>
          <span className="nx-nav-label">
            <SunMoonIcon dark={theme === "dark"} size={14} />
            {theme === "light" ? "Dark mode" : "Light mode"}
          </span>
        </button>
        {notifPerm === "default" && (
          <button className="nx-nav-item" onClick={onEnableNotifications}>
            <span className="nx-nav-label">Enable notifications</span>
          </button>
        )}
      </div>
    </aside>
  );
}
