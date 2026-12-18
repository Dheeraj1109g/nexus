import { useState } from "react";

const COLUMNS = [
  { key: "todo", label: "To do" },
  { key: "in_progress", label: "In progress" },
  { key: "done", label: "Done" },
];
const PRIORITY_COLOR = { low: "#1b8a5a", medium: "#b7791f", high: "#b42318" };

function toDateInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toISOString().slice(0, 10);
}

function toDueIso(dateStr) {
  if (!dateStr) return null;
  return `${dateStr}T23:59:59Z`;
}

export default function ProjectBoard({
  project,
  tasks,
  workspaceMembers,
  myId,
  nameOf,
  dayOf,
  timeOf,
  notice,
  onClearNotice,
  hamburger,
  openTaskId,
  comments,
  commentDraft,
  onCommentDraftChange,
  onCreateTask,
  onUpdateTask,
  onToggleComments,
  onAddComment,
  onFilterTasks,
  s,
  t,
}) {
  const [newTask, setNewTask] = useState("");
  const [newPriority, setNewPriority] = useState("medium");
  const [newAssignee, setNewAssignee] = useState("");
  const [newDue, setNewDue] = useState("");

  const [filterQ, setFilterQ] = useState("");
  const [filterPriority, setFilterPriority] = useState("");
  const [filterAssignee, setFilterAssignee] = useState("");

  const [editingTaskId, setEditingTaskId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPriority, setEditPriority] = useState("medium");
  const [editAssignee, setEditAssignee] = useState("");
  const [editDue, setEditDue] = useState("");

  function submitNewTask(e) {
    e.preventDefault();
    const title = newTask.trim();
    if (!title) return;
    onCreateTask({
      title,
      priority: newPriority,
      assignee_id: newAssignee || null,
      due_at: toDueIso(newDue),
    });
    setNewTask("");
    setNewDue("");
  }

  function startEdit(task) {
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditPriority(task.priority || "medium");
    setEditAssignee(task.assignee_id || "");
    setEditDue(toDateInputValue(task.due_at));
  }

  async function saveTaskEdit(e, task) {
    e.preventDefault();
    const title = editTitle.trim();
    if (!title) return;
    await onUpdateTask(task.id, {
      title,
      priority: editPriority,
      assignee_id: editAssignee || null,
      due_at: toDueIso(editDue),
    });
    setEditingTaskId(null);
  }

  function applyFilters(nextQ = filterQ, nextP = filterPriority, nextA = filterAssignee) {
    onFilterTasks({
      q: nextQ.trim() || undefined,
      priority: nextP || undefined,
      assignee_id: nextA || undefined,
    });
  }

  const memberName = (uid) => {
    if (!uid) return null;
    if (uid === myId) return "You";
    return workspaceMembers.find((m) => m.user_id === uid)?.display_name || nameOf(uid) || String(uid).slice(0, 6);
  };

  return (
    <>
      <header style={s.header}>
        <span style={s.headLeft}>
          {hamburger}
          <strong>▦ {project.name}</strong>
        </span>
        <span style={s.headRight}>
          <span style={{ color: t.muted, fontSize: 16 }}>{tasks.length} tasks</span>
        </span>
      </header>

      {notice && <div style={s.notice} onClick={onClearNotice}>{notice}</div>}

      <form onSubmit={submitNewTask} style={{ ...s.composer, borderTop: 0, borderBottom: `1px solid ${t.border}`, flexWrap: "wrap" }}>
        <input
          style={{ ...s.input, minWidth: 200 }}
          placeholder="New task title"
          value={newTask}
          onChange={(e) => setNewTask(e.target.value)}
        />
        <select style={s.select} value={newPriority} onChange={(e) => setNewPriority(e.target.value)}>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
        <select style={s.select} value={newAssignee} onChange={(e) => setNewAssignee(e.target.value)}>
          <option value="">Unassigned</option>
          {workspaceMembers.map((m) => (
            <option key={m.user_id} value={m.user_id}>
              {m.display_name}
            </option>
          ))}
        </select>
        <input
          style={s.select}
          type="date"
          title="Due date"
          value={newDue}
          onChange={(e) => setNewDue(e.target.value)}
        />
        <button style={s.button}>Add task</button>
      </form>

      <div style={{ ...s.panelBar, padding: "10px 32px" }}>
        <div style={s.inlineForm}>
          <input
            style={s.smallInput}
            placeholder="Filter tasks…"
            value={filterQ}
            onChange={(e) => {
              setFilterQ(e.target.value);
              applyFilters(e.target.value, filterPriority, filterAssignee);
            }}
          />
          <select
            style={s.smallSelect}
            value={filterPriority}
            onChange={(e) => {
              setFilterPriority(e.target.value);
              applyFilters(filterQ, e.target.value, filterAssignee);
            }}
          >
            <option value="">All priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <select
            style={s.smallSelect}
            value={filterAssignee}
            onChange={(e) => {
              setFilterAssignee(e.target.value);
              applyFilters(filterQ, filterPriority, e.target.value);
            }}
          >
            <option value="">All assignees</option>
            {workspaceMembers.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name}
              </option>
            ))}
          </select>
          {(filterQ || filterPriority || filterAssignee) && (
            <button
              type="button"
              style={s.link}
              onClick={() => {
                setFilterQ("");
                setFilterPriority("");
                setFilterAssignee("");
                applyFilters("", "", "");
              }}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div style={s.board}>
        {COLUMNS.map((col) => {
          const colTasks = tasks.filter((x) => x.status === col.key);
          return (
            <div key={col.key} style={s.column}>
              <div style={s.colHead}>{col.label} · {colTasks.length}</div>
              {colTasks.length === 0 && <div style={s.colEmpty}>Nothing here</div>}
              {colTasks.map((task) => {
                const overdue =
                  task.due_at && task.status !== "done" && new Date(task.due_at) < new Date();
                return (
                  <div key={task.id} style={s.card}>
                    {editingTaskId === task.id ? (
                      <form onSubmit={(e) => saveTaskEdit(e, task)} style={{ display: "grid", gap: 8 }}>
                        <input
                          style={s.smallInput}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          required
                        />
                        <div style={s.inlineForm}>
                          <select
                            style={s.smallSelect}
                            value={editPriority}
                            onChange={(e) => setEditPriority(e.target.value)}
                          >
                            <option value="low">Low</option>
                            <option value="medium">Medium</option>
                            <option value="high">High</option>
                          </select>
                          <select
                            style={s.smallSelect}
                            value={editAssignee}
                            onChange={(e) => setEditAssignee(e.target.value)}
                          >
                            <option value="">Unassigned</option>
                            {workspaceMembers.map((m) => (
                              <option key={m.user_id} value={m.user_id}>
                                {m.display_name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <input
                          style={s.smallInput}
                          type="date"
                          value={editDue}
                          onChange={(e) => setEditDue(e.target.value)}
                        />
                        <div style={s.inlineForm}>
                          <button style={s.smallBtn}>Save</button>
                          <button type="button" style={s.link} onClick={() => setEditingTaskId(null)}>
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div style={{ fontWeight: 600 }}>{task.title}</div>
                        <div style={s.cardMeta}>
                          <span style={{ ...s.chip, background: PRIORITY_COLOR[task.priority] || t.muted }}>
                            {task.priority}
                          </span>
                          {task.assignee_id && <span>👤 {memberName(task.assignee_id)}</span>}
                          {task.due_at && (
                            <span style={overdue ? { color: t.error, fontWeight: 600 } : undefined}>
                              Due {dayOf(task.due_at)}
                            </span>
                          )}
                        </div>
                        <div style={s.cardActions}>
                          {COLUMNS.filter((c) => c.key !== task.status).map((c) => (
                            <button
                              key={c.key}
                              style={{ ...s.link, fontSize: 16 }}
                              onClick={() => onUpdateTask(task.id, { status: c.key })}
                            >
                              → {c.label}
                            </button>
                          ))}
                          <button style={{ ...s.link, fontSize: 16 }} onClick={() => startEdit(task)}>
                            ✏️ Edit
                          </button>
                          <button style={{ ...s.link, fontSize: 16 }} onClick={() => onToggleComments(task)}>
                            💬 Comments
                          </button>
                        </div>
                      </>
                    )}

                    {openTaskId === task.id && (
                      <div style={s.commentBox}>
                        {comments.length === 0 && <div style={s.colEmpty}>No comments yet</div>}
                        {comments.map((c) => (
                          <div key={c.id} style={s.comment}>
                            <small style={{ color: t.muted, fontWeight: 600 }}>
                              {c.author_id === myId
                                ? "You"
                                : memberName(c.author_id)}
                              {timeOf(c.created_at) && ` · ${timeOf(c.created_at)}`}
                            </small>
                            <div>{c.body}</div>
                          </div>
                        ))}
                        <form onSubmit={(e) => onAddComment(e, task)} style={s.row}>
                          <input
                            style={s.small}
                            placeholder="Write a comment"
                            value={commentDraft}
                            onChange={(e) => onCommentDraftChange(e.target.value)}
                          />
                          <button style={s.smallBtn}>Post</button>
                        </form>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}
