import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.ai import embeddings, llm, service
from app.modules.ai.schemas import AskRequest, AskResponse
from app.modules.tasks.router import require_member

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/workspaces/{workspace_id}",
    tags=["ai"],
    dependencies=[Depends(require_member)],
)


@router.post("/ask", response_model=AskResponse)
async def ask(
    workspace_id: uuid.UUID,
    data: AskRequest,
    session: AsyncSession = Depends(get_session),
):
    try:
        answer, sources = await service.ask(session, workspace_id, data.question)
    except (embeddings.EmbeddingError, llm.LLMError):
        logger.exception("AI request failed")
        raise HTTPException(502, "The AI service is unavailable. Try again later.")
    return AskResponse(answer=answer, sources=sources)