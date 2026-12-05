import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.messaging import service
from app.modules.messaging.realtime import manager
from app.modules.messaging.schemas import MessageCreate, MessageResponse
from app.modules.tasks.router import require_member

router = APIRouter(
    prefix="/workspaces/{workspace_id}/channels/{channel_id}/messages",
    tags=["messages"],
    dependencies=[Depends(require_member)],
)


@router.post("", response_model=MessageResponse, status_code=201)
async def send(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    data: MessageCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        message = await service.create_message(
            session, workspace_id, user.id, channel_id, data.body
        )
    except service.ChannelNotFound:
        raise HTTPException(404, "Channel not found")
    except service.NotMember:
        raise HTTPException(403, "Join the channel first")
    await manager.publish(
        channel_id, MessageResponse.model_validate(message).model_dump(mode="json")
        )
    return message


@router.get("", response_model=list[MessageResponse])
async def history(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    limit: int = Query(50, ge=1, le=100),
    before: uuid.UUID | None = None,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        return await service.list_messages(
            session, workspace_id, user.id, channel_id, limit, before
        )
    except service.ChannelNotFound:
        raise HTTPException(404, "Channel not found")
    except service.NotMember:
        raise HTTPException(403, "Join the channel first")
    except service.BadCursor:
        raise HTTPException(400, "Invalid 'before' message id")