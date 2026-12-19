import { useState } from "react";
import { ArrowRightIcon, BoardIcon, NoteIcon, SparkleIcon } from "./Icons";

const QUICK_PROMPTS = [
  "Summarize all my tasks and due dates",
  "List projects, members, and notes",
  "What high-priority tasks are open?",
];

function SourceIcon({ kind }) {
  if (kind === "project") return <BoardIcon size={13} />;
  return <NoteIcon size={13} />;
}

export default function AskAiPanel({
  hamburger,
  workspace,
  scope,
  onScopeChange,
  question,
  turns,
  loading,
  error,
  reindexing,
  semanticQuery,
  semanticResults,
  semanticSearching,
  semanticError,
  notice,
  onClearNotice,
  onQuestionChange,
  onAsk,
  onClearTurns,
  onReindex,
  onSemanticQueryChange,
  onSemanticSearch,
  onOpenSource,
}) {
  const [tab, setTab] = useState("ask");

  function submitAsk(e) {
    e.preventDefault();
    if (!question.trim() || loading) return;
    onAsk();
  }

  function submitSearch(e) {
    e.preventDefault();
    if (!semanticQuery.trim() || semanticSearching) return;
    onSemanticSearch();
  }

  return (
    <>
      <header className="nx-header">
        <span className="nx-head-left">
          {hamburger}
          <span style={{ display: "grid", minWidth: 0 }}>
            <span className="nx-head-title">
              <SparkleIcon size={16} /> Ask AI
            </span>
            <small className="nx-head-sub">
              Answers across tasks, projects, workspaces, members, and notes (chats stay private)
            </small>
          </span>
        </span>
        <span className="nx-head-right">
          <button
            type="button"
            className={`nx-pill-btn ${tab === "ask" ? "is-active" : ""}`}
            onClick={() => setTab("ask")}
          >
            Ask Anything
          </button>
          {workspace && (
            <button
              type="button"
              className={`nx-pill-btn ${tab === "search" ? "is-active" : ""}`}
              onClick={() => setTab("search")}
            >
              Notes Search
            </button>
          )}
          {workspace && (
            <button
              type="button"
              className="nx-pill-btn"
              disabled={reindexing}
              onClick={() => onReindex(false)}
            >
              {reindexing ? "Indexing…" : "Reindex notes"}
            </button>
          )}
          {tab === "ask" && turns.length > 0 && (
            <button type="button" className="nx-pill-btn" onClick={onClearTurns}>
              Clear
            </button>
          )}
        </span>
      </header>

      <div className="nx-panel-bar">
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ color: "var(--muted)", fontSize: 12.5, fontWeight: 600 }}>Scope</span>
          <select
            className="nx-select-sm"
            value={workspace ? scope : "global"}
            onChange={(e) => onScopeChange(e.target.value)}
          >
            {workspace && (
              <option value="workspace">
                {workspace.name} — Tasks, Projects, Notes, Members
              </option>
            )}
            <option value="global">All Workspaces — Tasks, Projects, Notes, Members</option>
          </select>
        </div>
      </div>

      {notice && (
        <div className="nx-notice" onClick={onClearNotice}>
          <span>{notice}</span>
          <small>Dismiss</small>
        </div>
      )}

      {tab === "ask" ? (
        <>
          <div className="nx-feed-wrap">
            <div className="nx-feed">
              {turns.length === 0 && (
                <div className="nx-empty-state nx-animate-in">
                  <div className="nx-brand-mark" style={{ width: 42, height: 42, borderRadius: 13 }}>
                    <SparkleIcon size={20} />
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)" }}>
                    Ask across your entire workspace
                  </div>
                  <div style={{ fontSize: 13.5 }}>
                    Query projects, tasks, due dates, comments, members, and notes. Private chats are never sent to AI.
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 6 }}>
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="nx-pill-btn"
                        disabled={loading}
                        onClick={() => onAsk(prompt)}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`nx-msg-row nx-animate-in ${turn.role === "user" ? "is-own" : ""}`}
                >
                  <div className="nx-msg-meta">
                    <span>{turn.role === "user" ? "You" : "Nexus AI"}</span>
                  </div>
                  <div style={{ whiteSpace: "pre-wrap" }}>{turn.text}</div>
                  {turn.sources?.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 8,
                        marginTop: 6,
                        paddingTop: 8,
                        borderTop: "1px solid var(--ring)",
                        alignItems: "center",
                      }}
                    >
                      <small style={{ color: "var(--muted)", fontWeight: 600 }}>Sources</small>
                      {turn.sources.map((src, idx) => (
                        <button
                          key={`${src.kind || "note"}-${src.id || src.document_id}-${idx}`}
                          type="button"
                          className="nx-pill-btn"
                          style={{ padding: "3px 9px", fontSize: 12 }}
                          onClick={() => onOpenSource(src)}
                        >
                          <SourceIcon kind={src.kind} />
                          {src.title}
                          {src.subtitle ? ` · ${src.subtitle}` : ""}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {error && <div className="nx-notice">{error}</div>}

          <div className="nx-composer-shell">
            <div className="nx-composer-bezel">
              <form onSubmit={submitAsk} className="nx-composer">
                <input
                  className="nx-composer-input"
                  placeholder="Ask anything about tasks, projects, workspaces, or notes…"
                  maxLength={1000}
                  value={question}
                  disabled={loading}
                  onChange={(e) => onQuestionChange(e.target.value)}
                />
                <button className="nx-btn" disabled={loading || !question.trim()}>
                  {loading ? "Thinking…" : "Ask"}
                  {!loading && <ArrowRightIcon size={14} />}
                </button>
              </form>
            </div>
          </div>
        </>
      ) : (
        <div style={{ padding: "20px 24px", display: "grid", gap: 14, alignContent: "start", flex: 1, overflowY: "auto" }}>
          <form onSubmit={submitSearch} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              className="nx-input"
              style={{ flex: 1, minWidth: 220 }}
              placeholder="Search workspace notes by meaning (min 2 chars)…"
              maxLength={500}
              value={semanticQuery}
              disabled={semanticSearching}
              onChange={(e) => onSemanticQueryChange(e.target.value)}
            />
            <button
              className="nx-btn"
              disabled={semanticSearching || semanticQuery.trim().length < 2}
            >
              {semanticSearching ? "Searching…" : "Search"}
            </button>
          </form>
          {semanticError && <div style={{ color: "var(--danger)", fontSize: 13 }}>{semanticError}</div>}
          {semanticResults !== null && (
            semanticResults.length === 0 ? (
              <div style={{ color: "var(--muted)", fontSize: 13.5 }}>
                No indexed notes matched “{semanticQuery.trim()}”. Try clicking Reindex notes if you added notes earlier.
              </div>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {semanticResults.map((hit, idx) => (
                  <div key={`${hit.document_id}-${idx}`} className="nx-task-card">
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
                      <button
                        type="button"
                        className="nx-link-btn"
                        style={{ fontSize: 14.5 }}
                        onClick={() =>
                          onOpenSource({
                            kind: "note",
                            id: hit.document_id,
                            workspace_id: workspace.id,
                            title: hit.title,
                          })
                        }
                      >
                        <NoteIcon size={14} /> {hit.title}
                      </button>
                      <span className="nx-chip" style={{ fontSize: 11.5 }}>
                        {Math.round((hit.score || 0) * 100)}% match
                      </span>
                    </div>
                    <div style={{ whiteSpace: "pre-wrap", color: "var(--muted)", fontSize: 13.5 }}>
                      {hit.snippet}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      )}
    </>
  );
}
