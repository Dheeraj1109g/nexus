import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.messaging import search
from app.modules.messaging.schemas import MessageResponse
from app.modules.tasks.router import require_member

router = APIRouter(
    prefix="/workspaces/{workspace_id}/search",
    tags=["search"],
    dependencies=[Depends(require_member)],
)


@router.get("", response_model=list[MessageResponse])
async def search_all(
    workspace_id: uuid.UUID,
    q: str = Query(max_length=100),
    limit: int = Query(50, ge=1, le=100),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    q = q.strip()
    if len(q) < 2:
        raise HTTPException(422, "Search text must be at least 2 characters")
    return await search.search_messages(session, workspace_id, user.id, q, limit)