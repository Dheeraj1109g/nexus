import uuid

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.messaging import pins, service
from app.modules.messaging.realtime import manager
from app.modules.messaging.schemas import MessageResponse
from app.modules.tasks.router import require_member

router = APIRouter(
    prefix="/workspaces/{workspace_id}/channels/{channel_id}/pins",
    tags=["pins"],
    dependencies=[Depends(require_member)],
)

_ERRORS = (
    service.ChannelNotFound,
    service.NotMember,
    service.NotChannelAdmin,
    service.MessageNotFound,
)


def _http(exc: Exception) -> HTTPException:
    if isinstance(exc, (service.ChannelNotFound, service.MessageNotFound)):
        return HTTPException(404, "Not found")
    if isinstance(exc, service.NotChannelAdmin):
        return HTTPException(403, "Channel admins only")
    return HTTPException(403, "Join the channel first")


@router.get("", response_model=list[MessageResponse])
async def list_all(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        return await pins.list_pins(session, workspace_id, user.id, channel_id)
    except _ERRORS as exc:
        raise _http(exc)


@router.post("/{message_id}", status_code=204)
async def pin(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    message_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        created = await pins.pin_message(
            session, workspace_id, user.id, channel_id, message_id
        )
    except _ERRORS as exc:
        raise _http(exc)
    if created:
        await manager.publish(
            channel_id,
            {
                "event": "message.pinned",
                "channel_id": str(channel_id),
                "message_id": str(message_id),
                "pinned_by": str(user.id),
            },
        )
    return Response(status_code=204)


@router.delete("/{message_id}", status_code=204)
async def unpin(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    message_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        removed = await pins.unpin_message(
            session, workspace_id, user.id, channel_id, message_id
        )
    except _ERRORS as exc:
        raise _http(exc)
    if removed:
        await manager.publish(
            channel_id,
            {
                "event": "message.unpinned",
                "channel_id": str(channel_id),
                "message_id": str(message_id),
            },
        )
    return Response(status_code=204)