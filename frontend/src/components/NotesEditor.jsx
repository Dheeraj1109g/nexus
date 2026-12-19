import { NoteIcon } from "./Icons";

export default function NotesEditor({
  hamburger,
  docTitle,
  docContent,
  docLive,
  words,
  saving,
  dirty,
  autosave,
  conflict,
  notice,
  onTitleChange,
  onContentChange,
  onToggleAutosave,
  onLoadLatest,
  onSave,
  onDelete,
  onClearNotice,
}) {
  return (
    <>
      <header className="nx-header">
        <span className="nx-head-left">
          {hamburger}
          <NoteIcon size={17} />
          <input
            style={{
              flex: 1,
              minWidth: 0,
              border: 0,
              outline: "none",
              background: "transparent",
              color: "var(--text)",
              fontSize: 16,
              fontWeight: 700,
            }}
            value={docTitle}
            onChange={(e) => onTitleChange(e.target.value)}
          />
        </span>
        <span className="nx-head-right">
          <span className="nx-status-pill">
            <span className="nx-dot" style={{ background: docLive ? "#1b8a5a" : "#e59a2e" }} />
            {docLive ? "Live" : "Connecting…"}
          </span>
          <span className="nx-status-pill">{words} words</span>
          <span className="nx-status-pill">{saving ? "Saving…" : dirty ? "Unsaved" : "Saved"}</span>
          <label
            style={{
              display: "inline-flex",
              gap: 6,
              alignItems: "center",
              fontSize: 12.5,
              color: "var(--muted)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={autosave}
              onChange={(e) => onToggleAutosave(e.target.checked)}
            />
            Autosave
          </label>
          {conflict && (
            <button type="button" className="nx-pill-btn" onClick={onLoadLatest}>
              Load latest
            </button>
          )}
          <button type="button" className="nx-btn-sm" onClick={onSave}>
            Save
          </button>
          <button
            type="button"
            className="nx-pill-btn"
            style={{ color: "var(--danger)" }}
            onClick={onDelete}
          >
            Delete
          </button>
        </span>
      </header>
      {notice && (
        <div className="nx-notice" onClick={onClearNotice}>
          <span>{notice}</span>
          <small>Dismiss</small>
        </div>
      )}
      <div className="nx-editor-wrap">
        <div className="nx-editor-page nx-animate-in">
          <textarea
            className="nx-note-textarea"
            value={docContent}
            placeholder="Start writing your note…"
            onChange={(e) => onContentChange(e.target.value)}
          />
        </div>
      </div>
    </>
  );
}
