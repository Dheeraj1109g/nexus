import { UsersIcon } from "./Icons";

export default function WorkspaceMembersPanel({
  workspace,
  members,
  myId,
  onChangeRole,
  onRemoveMember,
  onClose,
}) {
  const isWorkspaceAdmin = workspace?.role === "admin" || workspace?.role === "owner";

  return (
    <div className="nx-panel-bar">
      <div className="nx-panel-head">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <UsersIcon /> {workspace?.name} members ({members.length})
        </span>
        <button type="button" className="nx-link-btn" onClick={onClose}>Close</button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {members.map((m) => (
          <span key={m.user_id} className="nx-chip">
            <span>
              {m.display_name}
              {m.user_id === myId ? " (you)" : ""}
              {m.role !== "member" ? ` · ${m.role}` : ""}
            </span>
            {isWorkspaceAdmin && m.user_id !== myId && m.role !== "owner" && (
              <span style={{ display: "inline-flex", gap: 6, marginLeft: 4 }}>
                <button
                  type="button"
                  className="nx-link-btn"
                  style={{ fontSize: 12 }}
                  onClick={() => onChangeRole(m.user_id, m.role === "admin" ? "member" : "admin")}
                >
                  {m.role === "admin" ? "Demote" : "Make admin"}
                </button>
                <button
                  type="button"
                  className="nx-link-btn"
                  style={{ fontSize: 12, color: "var(--danger)" }}
                  onClick={() => onRemoveMember(m.user_id, m.display_name)}
                >
                  Remove
                </button>
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
