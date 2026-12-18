export default function WorkspaceMembersPanel({
  workspace,
  members,
  myId,
  onChangeRole,
  onRemoveMember,
  onClose,
  s,
  t,
}) {
  const isWorkspaceAdmin = workspace?.role === "admin";

  return (
    <div style={s.panelBar}>
      <div style={s.panelHead}>
        <strong>👥 {workspace?.name} members ({members.length})</strong>
        <button type="button" style={s.link} onClick={onClose}>Close</button>
      </div>
      <div style={s.membersWrap}>
        {members.map((m) => (
          <span key={m.user_id} style={s.memberChip}>
            <span>
              {m.display_name}
              {m.user_id === myId ? " (you)" : ""}
              {m.role === "admin" ? " · admin" : ""}
            </span>
            {isWorkspaceAdmin && m.user_id !== myId && (
              <span style={s.chipActions}>
                <button
                  type="button"
                  style={s.chipBtn}
                  onClick={() => onChangeRole(m.user_id, m.role === "admin" ? "member" : "admin")}
                >
                  {m.role === "admin" ? "↓ member" : "↑ admin"}
                </button>
                <button
                  type="button"
                  style={{ ...s.chipBtn, color: t.error }}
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
