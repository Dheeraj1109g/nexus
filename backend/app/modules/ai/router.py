import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.ai import embeddings, llm, service
from app.modules.ai.schemas import (
    AskAllResponse,
    AskRequest,
    AskResponse,
    IndexStatusResponse,
    ReindexResponse,
    SemanticSearchResponse,
)
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.tasks.router import require_member

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/workspaces/{workspace_id}",
    tags=["ai"],
    dependencies=[Depends(require_member)],
)

global_router = APIRouter(
    prefix="/ai",
    tags=["ai"],
)


@router.post("/ask", response_model=AskResponse)
async def ask(
    workspace_id: uuid.UUID,
    data: AskRequest,
    session: AsyncSession = Depends(get_session),
):
    history = [(turn.role, turn.text) for turn in data.history] if data.history else None
    try:
        answer, sources = await service.ask(session, workspace_id, data.question, history=history)
    except (embeddings.EmbeddingError, llm.LLMError):
        logger.exception("AI request failed")
        raise HTTPException(502, "The AI service is unavailable. Try again later.")
    return AskResponse(answer=answer, sources=sources)


@router.post("/ai/ask-all", response_model=AskAllResponse)
async def ask_workspace_all(
    workspace_id: uuid.UUID,
    data: AskRequest,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    history = [(turn.role, turn.text) for turn in data.history] if data.history else None
    try:
        answer, sources = await service.ask_all(
            session, user.id, data.question, workspace_id=workspace_id, history=history
        )
    except llm.LLMError:
        logger.exception("Universal workspace AI request failed")
        raise HTTPException(502, "The AI service is unavailable. Try again later.")
    return AskAllResponse(answer=answer, sources=sources)


@global_router.post("/ask", response_model=AskAllResponse)
async def ask_everywhere(
    data: AskRequest,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    history = [(turn.role, turn.text) for turn in data.history] if data.history else None
    try:
        answer, sources = await service.ask_all(
            session, user.id, data.question, workspace_id=None, history=history
        )
    except llm.LLMError:
        logger.exception("Global AI request failed")
        raise HTTPException(502, "The AI service is unavailable. Try again later.")
    return AskAllResponse(answer=answer, sources=sources)


@router.get("/ai/search", response_model=SemanticSearchResponse)
async def search(
    workspace_id: uuid.UUID,
    q: str = Query(min_length=2, max_length=500),
    limit: int = Query(8, ge=1, le=20),
    session: AsyncSession = Depends(get_session),
):
    query = q.strip()
    if len(query) < 2:
        raise HTTPException(422, "Search query must be at least 2 characters")
    try:
        results = await service.semantic_search(session, workspace_id, query, limit=limit)
    except embeddings.EmbeddingError:
        logger.exception("Semantic search embedding failed")
        raise HTTPException(502, "The AI service is unavailable. Try again later.")
    return SemanticSearchResponse(results=results)


@router.get("/ai/status", response_model=IndexStatusResponse)
async def status(
    workspace_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
):
    return await service.index_status(session, workspace_id)


@router.post("/ai/reindex", response_model=ReindexResponse)
async def reindex(
    workspace_id: uuid.UUID,
    force: bool = False,
    session: AsyncSession = Depends(get_session),
):
    try:
        return await service.reindex_workspace(session, workspace_id, force=force)
    except embeddings.EmbeddingError:
        logger.exception("Workspace reindex failed")
        raise HTTPException(502, "The AI service is unavailable. Try again later.")
