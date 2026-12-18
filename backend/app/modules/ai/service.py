import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.ai import embeddings
from app.modules.ai.models import DocChunk
from app.modules.docs.models import Document
from app.modules.ai import embeddings, llm

@dataclass
class Hit:
    document_id: uuid.UUID
    title: str
    text: str
    distance: float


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

NO_ANSWER = "I couldn't find anything relevant in this workspace's documents."


async def ask(session: AsyncSession, workspace_id: uuid.UUID, question: str):
    hits = await search_chunks(session, workspace_id, question)
    if not hits:
        return NO_ANSWER, []
    reply = await llm.answer(question, [(h.title, h.text) for h in hits])
    titles = {h.document_id: h.title for h in hits}  # one entry per doc, in rank order
    return reply, [{"document_id": doc_id, "title": title} for doc_id, title in titles.items()]