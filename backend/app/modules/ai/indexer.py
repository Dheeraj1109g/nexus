import logging
import uuid

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session_factory
from app.modules.ai import embeddings
from app.modules.ai.chunker import chunk_text
from app.modules.ai.models import DocChunk
from app.modules.docs.models import Document

logger = logging.getLogger(__name__)


async def index_document(session: AsyncSession, document) -> int:
    """Replace a document's chunks with fresh ones. Returns how many were stored."""
    chunks = chunk_text(document.content)
    vectors = await embeddings.embed(chunks, "document") if chunks else []

    await session.execute(delete(DocChunk).where(DocChunk.document_id == document.id))
    session.add_all(
        DocChunk(
            workspace_id=document.workspace_id,
            document_id=document.id,
            doc_version=document.version,
            chunk_index=index,
            text=text,
            embedding=vector,
        )
        for index, (text, vector) in enumerate(zip(chunks, vectors))
    )
    await session.commit()
    return len(chunks)


async def reindex_in_background(document_id: uuid.UUID) -> None:
    try:
        async with get_session_factory()() as session:
            document = await session.get(Document, document_id)
            if document is None:
                return
            await index_document(session, document)
    except Exception:
        logger.exception("Re-index failed for %s", document_id)