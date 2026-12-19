import { useState } from "react";
import { ArrowRightIcon, BoardIcon, PlusIcon } from "./Icons";

const COLUMNS = [
  { key: "todo", label: "To do" },
  { key: "in_progress", label: "In progress" },
  { key: "done", label: "Done" },
];
const PRIORITY_STYLE = {
  low: { bg: "rgba(27, 138, 90, 0.14)", color: "#157a4f" },
  medium: { bg: "rgba(229, 154, 46, 0.18)", color: "#9c630c" },
  high: { bg: "rgba(198, 54, 44, 0.15)", color: "#b42318" },
};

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
    return (
      workspaceMembers.find((m) => m.user_id === uid)?.display_name ||
      nameOf(uid) ||
      String(uid).slice(0, 6)
    );
  };

  return (
    <>
      <header className="nx-header">
        <span className="nx-head-left">
          {hamburger}
          <span className="nx-head-title">
            <BoardIcon size={17} /> {project.name}
          </span>
        </span>
        <span className="nx-head-right">
          <span className="nx-status-pill">{tasks.length} tasks</span>
        </span>
      </header>

      {notice && (
        <div className="nx-notice" onClick={onClearNotice}>
          <span>{notice}</span>
          <small>Dismiss</small>
        </div>
      )}

      <div className="nx-panel-bar" style={{ gap: 10 }}>
        <form
          onSubmit={submitNewTask}
          style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
        >
          <input
            className="nx-input-sm"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="New task title…"
            value={newTask}
            onChange={(e) => setNewTask(e.target.value)}
          />
          <select
            className="nx-select-sm"
            value={newPriority}
            onChange={(e) => setNewPriority(e.target.value)}
          >
            <option value="low">Low priority</option>
            <option value="medium">Medium priority</option>
            <option value="high">High priority</option>
          </select>
          <select
            className="nx-select-sm"
            value={newAssignee}
            onChange={(e) => setNewAssignee(e.target.value)}
          >
            <option value="">Unassigned</option>
            {workspaceMembers.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name}
              </option>
            ))}
          </select>
          <input
            className="nx-input-sm"
            type="date"
            title="Due date"
            value={newDue}
            onChange={(e) => setNewDue(e.target.value)}
          />
          <button className="nx-btn-sm">
            <PlusIcon size={14} /> Add task
          </button>
        </form>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input
            className="nx-input-sm"
            style={{ flex: 1, minWidth: 160 }}
            placeholder="Filter tasks…"
            value={filterQ}
            onChange={(e) => {
              setFilterQ(e.target.value);
              applyFilters(e.target.value, filterPriority, filterAssignee);
            }}
          />
          <select
            className="nx-select-sm"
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
            className="nx-select-sm"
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
              className="nx-link-btn"
              onClick={() => {
                setFilterQ("");
                setFilterPriority("");
                setFilterAssignee("");
                applyFilters("", "", "");
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="nx-board">
        {COLUMNS.map((col) => {
          const colTasks = tasks.filter((x) => x.status === col.key);
          return (
            <div key={col.key} className="nx-column-bezel">
              <div className="nx-column">
                <div className="nx-col-head">
                  <span>{col.label}</span>
                  <span className="nx-chip" style={{ padding: "1px 8px", fontSize: 11 }}>
                    {colTasks.length}
                  </span>
                </div>
                {colTasks.length === 0 && (
                  <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 4px" }}>
                    No tasks here
                  </div>
                )}
                {colTasks.map((task) => {
                  const overdue =
                    task.due_at && task.status !== "done" && new Date(task.due_at) < new Date();
                  const pStyle = PRIORITY_STYLE[task.priority] || PRIORITY_STYLE.medium;
                  return (
                    <div key={task.id} className="nx-task-card">
                      {editingTaskId === task.id ? (
                        <form onSubmit={(e) => saveTaskEdit(e, task)} style={{ display: "grid", gap: 8 }}>
                          <input
                            className="nx-input-sm"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            required
                          />
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <select
                              className="nx-select-sm"
                              style={{ flex: 1 }}
                              value={editPriority}
                              onChange={(e) => setEditPriority(e.target.value)}
                            >
                              <option value="low">Low</option>
                              <option value="medium">Medium</option>
                              <option value="high">High</option>
                            </select>
                            <select
                              className="nx-select-sm"
                              style={{ flex: 1 }}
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
                            className="nx-input-sm"
                            type="date"
                            value={editDue}
                            onChange={(e) => setEditDue(e.target.value)}
                          />
                          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                            <button className="nx-btn-sm">Save</button>
                            <button
                              type="button"
                              className="nx-link-btn"
                              onClick={() => setEditingTaskId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div style={{ fontWeight: 600, fontSize: 14 }}>{task.title}</div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                            <span
                              style={{
                                background: pStyle.bg,
                                color: pStyle.color,
                                padding: "2px 8px",
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 700,
                                textTransform: "capitalize",
                              }}
                            >
                              {task.priority}
                            </span>
                            {task.assignee_id && (
                              <span className="nx-chip" style={{ padding: "2px 8px", fontSize: 11.5 }}>
                                {memberName(task.assignee_id)}
                              </span>
                            )}
                            {task.due_at && (
                              <span
                                style={{
                                  fontSize: 12,
                                  color: overdue ? "var(--danger)" : "var(--muted)",
                                  fontWeight: overdue ? 600 : 500,
                                }}
                              >
                                Due {dayOf(task.due_at)}
                              </span>
                            )}
                          </div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, paddingTop: 2 }}>
                            {COLUMNS.filter((c) => c.key !== task.status).map((c) => (
                              <button
                                key={c.key}
                                type="button"
                                className="nx-link-btn"
                                style={{ fontSize: 12 }}
                                onClick={() => onUpdateTask(task.id, { status: c.key })}
                              >
                                <ArrowRightIcon size={12} /> {c.label}
                              </button>
                            ))}
                            <button
                              type="button"
                              className="nx-link-btn"
                              style={{ fontSize: 12 }}
                              onClick={() => startEdit(task)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="nx-link-btn"
                              style={{ fontSize: 12 }}
                              onClick={() => onToggleComments(task)}
                            >
                              Comments
                            </button>
                          </div>
                        </>
                      )}

                      {openTaskId === task.id && (
                        <div
                          style={{
                            borderTop: "1px solid var(--ring)",
                            paddingTop: 8,
                            display: "grid",
                            gap: 8,
                          }}
                        >
                          {comments.length === 0 && (
                            <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                              No comments yet
                            </div>
                          )}
                          {comments.map((c) => (
                            <div key={c.id} style={{ display: "grid", gap: 2, fontSize: 13 }}>
                              <small style={{ color: "var(--muted)", fontWeight: 600 }}>
                                {c.author_id === myId ? "You" : memberName(c.author_id)}
                                {timeOf(c.created_at) && ` · ${timeOf(c.created_at)}`}
                              </small>
                              <div>{c.body}</div>
                            </div>
                          ))}
                          <form onSubmit={(e) => onAddComment(e, task)} style={{ display: "flex", gap: 6 }}>
                            <input
                              className="nx-input-sm"
                              style={{ flex: 1 }}
                              placeholder="Write a comment…"
                              value={commentDraft}
                              onChange={(e) => onCommentDraftChange(e.target.value)}
                            />
                            <button className="nx-btn-sm">Post</button>
                          </form>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
