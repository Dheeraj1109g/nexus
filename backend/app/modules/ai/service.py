import math
import re
import uuid
from dataclasses import dataclass

from sqlalchemy import delete, distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.ai import embeddings, llm
from app.modules.ai.indexer import index_document
from app.modules.ai.models import DocChunk
from app.modules.auth.models import User
from app.modules.docs.models import Document
from app.modules.tasks.models import Project, Task, TaskComment
from app.modules.workspaces.models import Workspace, WorkspaceMember

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "do", "for", "from",
    "has", "have", "how", "in", "is", "it", "me", "my", "of", "on", "or",
    "our", "show", "tell", "that", "the", "their", "them", "there", "these",
    "this", "to", "us", "was", "we", "what", "when", "where", "which", "who",
    "why", "with", "you", "your",
}


@dataclass
class Hit:
    document_id: uuid.UUID
    title: str
    text: str
    distance: float


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _keywords(question: str) -> list[str]:
    tokens = re.findall(r"[a-zA-Z0-9_-]{2,}", question.lower())
    seen: list[str] = []
    for tok in tokens:
        if tok not in STOPWORDS and tok not in seen:
            seen.append(tok)
        if len(seen) >= 6:
            break
    return seen


async def search_chunks(
    session: AsyncSession, workspace_id: uuid.UUID, question: str, limit: int = 5
) -> list[Hit]:
    """Return the chunks closest in meaning to the question, from one workspace only."""
    [vector] = await embeddings.embed([question], "query")
    distance = DocChunk.embedding.cosine_distance(vector)
    rows = await session.execute(
        select(DocChunk.document_id, Document.title, DocChunk.text, distance.label("distance"))
        .join(Document, Document.id == DocChunk.document_id)
        .where(DocChunk.workspace_id == workspace_id)
        .order_by(distance)
        .limit(limit)
    )
    return [Hit(*row) for row in rows]


def similarity_score(distance: float) -> float:
    if not math.isfinite(distance):
        return 0.0
    return round(max(0.0, min(1.0, 1.0 - distance)), 4)


async def semantic_search(
    session: AsyncSession, workspace_id: uuid.UUID, query: str, limit: int = 8
) -> list[dict]:
    hits = await search_chunks(session, workspace_id, query, limit=limit)
    return [
        {
            "document_id": h.document_id,
            "title": h.title,
            "snippet": h.text,
            "score": similarity_score(float(h.distance)),
        }
        for h in hits
    ]


async def index_status(session: AsyncSession, workspace_id: uuid.UUID) -> dict:
    total_documents = await session.scalar(
        select(func.count()).select_from(Document).where(Document.workspace_id == workspace_id)
    ) or 0
    indexed_documents = await session.scalar(
        select(func.count(distinct(DocChunk.document_id))).where(
            DocChunk.workspace_id == workspace_id
        )
    ) or 0
    total_chunks = await session.scalar(
        select(func.count()).select_from(DocChunk).where(DocChunk.workspace_id == workspace_id)
    ) or 0
    return {
        "total_documents": total_documents,
        "indexed_documents": indexed_documents,
        "total_chunks": total_chunks,
    }


async def reindex_workspace(
    session: AsyncSession, workspace_id: uuid.UUID, force: bool = False
) -> dict:
    docs = (
        await session.scalars(
            select(Document).where(Document.workspace_id == workspace_id).order_by(Document.updated_at.desc())
        )
    ).all()
    chunk_versions = dict(
        (
            await session.execute(
                select(DocChunk.document_id, func.max(DocChunk.doc_version))
                .where(DocChunk.workspace_id == workspace_id)
                .group_by(DocChunk.document_id)
            )
        ).all()
    )

    indexed_documents = 0
    skipped_documents = 0
    for doc in docs:
        has_content = bool((doc.content or "").strip())
        if not has_content:
            if doc.id in chunk_versions:
                await session.execute(delete(DocChunk).where(DocChunk.document_id == doc.id))
                await session.commit()
            skipped_documents += 1
            continue
        if not force and chunk_versions.get(doc.id) == doc.version:
            skipped_documents += 1
            continue
        await index_document(session, doc)
        indexed_documents += 1

    total_chunks = await session.scalar(
        select(func.count()).select_from(DocChunk).where(DocChunk.workspace_id == workspace_id)
    ) or 0
    return {
        "indexed_documents": indexed_documents,
        "total_chunks": total_chunks,
        "skipped_documents": skipped_documents,
    }


NO_ANSWER = "I couldn't find anything relevant in this workspace's notes."


async def ask(
    session: AsyncSession,
    workspace_id: uuid.UUID,
    question: str,
    history: list[tuple[str, str]] | None = None,
):
    hits = await search_chunks(session, workspace_id, question)
    if not hits:
        return NO_ANSWER, []
    passages = [(h.title, h.text) for h in hits]
    if history:
        reply = await llm.answer(question, passages, history=history)
    else:
        reply = await llm.answer(question, passages)
    titles = {h.document_id: h.title for h in hits}  # one entry per doc, in rank order
    return reply, [{"document_id": doc_id, "title": title} for doc_id, title in titles.items()]


def _add_source(sources: list[dict], seen: set, kind: str, item_id, workspace_id, title: str, subtitle: str | None = None):
    key = (kind, item_id)
    if key in seen or len(sources) >= 10:
        return
    seen.add(key)
    sources.append(
        {
            "kind": kind,
            "id": item_id,
            "workspace_id": workspace_id,
            "title": title,
            "subtitle": subtitle,
        }
    )


async def ask_all(
    session: AsyncSession,
    user_id: uuid.UUID,
    question: str,
    workspace_id: uuid.UUID | None = None,
    history: list[tuple[str, str]] | None = None,
) -> tuple[str, list[dict]]:
    """Gather context across workspaces, members, projects, tasks, comments, and notes (chats excluded)."""
    if workspace_id is not None:
        workspaces = (
            await session.scalars(
                select(Workspace)
                .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
                .where(Workspace.id == workspace_id, WorkspaceMember.user_id == user_id)
            )
        ).all()
    else:
        workspaces = (
            await session.scalars(
                select(Workspace)
                .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
                .where(WorkspaceMember.user_id == user_id)
                .order_by(Workspace.created_at)
            )
        ).all()

    if not workspaces:
        return "You are not a member of any workspace yet.", []

    ws_ids = [w.id for w in workspaces]
    ws_names = {w.id: w.name for w in workspaces}
    kws = _keywords(question)

    # 1. Members across target workspaces (also used for resolving names)
    member_rows = (
        await session.execute(
            select(WorkspaceMember.workspace_id, User.id, User.display_name, WorkspaceMember.role)
            .join(User, User.id == WorkspaceMember.user_id)
            .where(WorkspaceMember.workspace_id.in_(ws_ids))
            .order_by(User.display_name)
        )
    ).all()
    user_names = {uid: name for _, uid, name, _ in member_rows}

    sections: list[str] = []
    sources: list[dict] = []
    seen_sources: set[tuple[str, uuid.UUID]] = set()

    # Workspaces & members summary
    ws_lines = []
    for w in workspaces:
        members_str = ", ".join(
            f"{name} ({role})" for wid, _, name, role in member_rows if wid == w.id
        )
        ws_lines.append(f"- Workspace '{w.name}' | Members: {members_str or 'none'}")
    sections.append("## Workspaces & Members\n" + "\n".join(ws_lines))

    # 2. Projects, Tasks & Task Comments
    projects = (
        await session.scalars(
            select(Project).where(Project.workspace_id.in_(ws_ids)).order_by(Project.created_at)
        )
    ).all()
    if projects:
        proj_map = {p.id: p for p in projects}
        proj_lines = [f"- [{ws_names[p.workspace_id]}] {p.name}" for p in projects]
        sections.append("## Projects\n" + "\n".join(proj_lines))

        tasks = (
            await session.scalars(
                select(Task)
                .where(Task.project_id.in_(list(proj_map.keys())))
                .order_by(Task.created_at.desc())
                .limit(50)
            )
        ).all()
        if tasks:
            task_map = {t.id: t for t in tasks}
            task_lines = []
            for t in tasks:
                p = proj_map[t.project_id]
                assignee = user_names.get(t.assignee_id, "Unassigned") if t.assignee_id else "Unassigned"
                due = t.due_at.strftime("%Y-%m-%d") if t.due_at else "No due date"
                task_lines.append(
                    f"- [{ws_names[p.workspace_id]} / {p.name}] '{t.title}' | status={t.status} | priority={t.priority} | assignee={assignee} | due={due}"
                )
                if not kws or any(kw in t.title.lower() or kw in t.status or kw in t.priority for kw in kws):
                    _add_source(sources, seen_sources, "project", p.id, p.workspace_id, p.name, ws_names[p.workspace_id])
            sections.append("## Tasks\n" + "\n".join(task_lines))

            comments = (
                await session.scalars(
                    select(TaskComment)
                    .where(TaskComment.task_id.in_(list(task_map.keys())))
                    .order_by(TaskComment.created_at.desc())
                    .limit(25)
                )
            ).all()
            if comments:
                cmt_lines = []
                for c in comments:
                    t = task_map[c.task_id]
                    p = proj_map[t.project_id]
                    author = user_names.get(c.author_id, "Unknown")
                    cmt_lines.append(
                        f"- [{p.name} / {t.title}] {author}: {c.body}"
                    )
                sections.append("## Task Comments\n" + "\n".join(cmt_lines))

    # 3. Notes (Semantic chunks first, plus note titles / fallback content)
    docs = (
        await session.scalars(
            select(Document)
            .where(Document.workspace_id.in_(ws_ids))
            .order_by(Document.updated_at.desc())
            .limit(25)
        )
    ).all()
    if docs:
        doc_map = {d.id: d for d in docs}
        note_list_lines = [
            f"- [{ws_names[d.workspace_id]}] {d.title} (v{d.version})" for d in docs
        ]
        sections.append("## Notes List\n" + "\n".join(note_list_lines))

        semantic_lines: list[str] = []
        for wid in ws_ids:
            try:
                hits = await search_chunks(session, wid, question, limit=5)
                for h in hits:
                    d = doc_map.get(h.document_id)
                    ws_label = ws_names[d.workspace_id] if d else ws_names[wid]
                    semantic_lines.append(f"- [{ws_label} · Note: {h.title}] {h.text}")
                    _add_source(sources, seen_sources, "note", h.document_id, d.workspace_id if d else wid, h.title, ws_label)
            except embeddings.EmbeddingError:
                pass

        if semantic_lines:
            sections.append("## Relevant Note Passages (Vector Search)\n" + "\n".join(semantic_lines))
        else:
            # Fallback to direct note content if chunks/embeddings aren't available
            excerpt_lines = []
            for d in docs[:10]:
                if d.content:
                    excerpt_lines.append(f"- [{ws_names[d.workspace_id]} · Note: {d.title}]\n{d.content[:800]}")
                    _add_source(sources, seen_sources, "note", d.id, d.workspace_id, d.title, ws_names[d.workspace_id])
            if excerpt_lines:
                sections.append("## Note Excerpts\n" + "\n".join(excerpt_lines))

    # Ensure at least one workspace source if nothing specific matched
    if not sources:
        for w in workspaces[:3]:
            _add_source(sources, seen_sources, "workspace", w.id, w.id, w.name, "Workspace")

    context_text = "\n\n".join(sections)
    reply = await llm.answer_workspace(question, context_text, history=history)
    return reply, sources
