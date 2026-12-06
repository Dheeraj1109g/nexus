import uuid

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.messaging import reactions, service
from app.modules.messaging.realtime import manager
from app.modules.messaging.schemas import ReactionAdd, ReactionSummary
from app.modules.tasks.router import require_member

router = APIRouter(
    prefix="/workspaces/{workspace_id}/channels/{channel_id}/messages/{message_id}/reactions",
    tags=["reactions"],
    dependencies=[Depends(require_member)],
)

_ERRORS = (service.ChannelNotFound, service.NotMember, service.MessageNotFound)


def _http(exc: Exception) -> HTTPException:
    if isinstance(exc, service.NotMember):
        return HTTPException(403, "Join the channel first")
    return HTTPException(404, "Not found")


@router.post("", response_model=list[ReactionSummary], status_code=201)
async def add(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    message_id: uuid.UUID,
    data: ReactionAdd,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        created = await reactions.add_reaction(
            session, workspace_id, user.id, channel_id, message_id, data.emoji
        )
        summary = await reactions.list_reactions(
            session, workspace_id, user.id, channel_id, message_id
        )
    except _ERRORS as exc:
        raise _http(exc)
    if created:
        await manager.publish(
            channel_id,
            {
                "event": "reaction.added",
                "channel_id": str(channel_id),
                "message_id": str(message_id),
                "user_id": str(user.id),
                "emoji": data.emoji,
            },
        )
    return summary


@router.get("", response_model=list[ReactionSummary])
async def list_all(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    message_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        return await reactions.list_reactions(
            session, workspace_id, user.id, channel_id, message_id
        )
    except _ERRORS as exc:
        raise _http(exc)


@router.delete("/{emoji}", status_code=204)
async def remove(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    message_id: uuid.UUID,
    emoji: str,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        removed = await reactions.remove_reaction(
            session, workspace_id, user.id, channel_id, message_id, emoji
        )
    except _ERRORS as exc:
        raise _http(exc)
    if removed:
        await manager.publish(
            channel_id,
            {
                "event": "reaction.removed",
                "channel_id": str(channel_id),
                "message_id": str(message_id),
                "user_id": str(user.id),
                "emoji": emoji,
            },
        )
    return Response(status_code=204)