from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.ai import embeddings
from app.modules.ai.chunker import chunk_text
from app.modules.ai.models import DocChunk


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