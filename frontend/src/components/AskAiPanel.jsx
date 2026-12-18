export default function AskAiPanel({
  question,
  loading,
  error,
  answer,
  sources,
  onQuestionChange,
  onAsk,
  onOpenSource,
  onClose,
  s,
  t,
}) {
  function submit(e) {
    e.preventDefault();
    if (!question.trim() || loading) return;
    onAsk();
  }

  return (
    <div style={s.panelBar}>
      <div style={s.panelHead}>
        <strong>✨ Ask AI about workspace notes</strong>
        <button type="button" style={s.link} onClick={onClose}>Close</button>
      </div>
      <form onSubmit={submit} style={s.inlineForm}>
        <input
          style={s.smallInput}
          placeholder="Ask a question about your notes…"
          maxLength={1000}
          value={question}
          disabled={loading}
          onChange={(e) => onQuestionChange(e.target.value)}
        />
        <button
          style={{ ...s.smallBtn, opacity: loading || !question.trim() ? 0.65 : 1 }}
          disabled={loading || !question.trim()}
        >
          {loading ? "Asking…" : "Ask"}
        </button>
      </form>
      {error && <div style={{ color: t.error, fontSize: 16 }}>{error}</div>}
      {answer !== null && (
        <div style={s.pinCard}>
          <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{answer}</div>
          {sources.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 8, paddingTop: 8, borderTop: `1px solid ${t.border}`, alignItems: "center" }}>
              <small style={{ color: t.muted, fontWeight: 600 }}>Sources:</small>
              {sources.map((src) => (
                <button
                  key={src.document_id}
                  type="button"
                  style={{ ...s.link, fontSize: 16 }}
                  onClick={() => onOpenSource(src)}
                >
                  📄 {src.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
