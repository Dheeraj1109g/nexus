import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.ai import embeddings
from app.modules.ai.models import DocChunk
from app.modules.docs.models import Document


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