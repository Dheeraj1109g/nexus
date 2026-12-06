import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.messaging import service, moderation, reactions
from app.modules.messaging.realtime import manager
from app.modules.messaging.schemas import MessageCreate, MessageResponse, MessageWithReactions
from app.modules.tasks.router import require_member


router = APIRouter(
    prefix="/workspaces/{workspace_id}/channels/{channel_id}/messages",
    tags=["messages"],
    dependencies=[Depends(require_member)],
)


def _errors(exc: Exception) -> HTTPException:
    if isinstance(exc, (service.ChannelNotFound, service.MessageNotFound)):
        return HTTPException(404, "Not found")
    if isinstance(exc, service.NotMember):
        return HTTPException(403, "Join the channel first")
    if isinstance(exc, service.NotAuthor):
        return HTTPException(403, "Only the author can do that")
    return HTTPException(400, "Invalid 'before' message id")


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
    except (service.ChannelNotFound, service.NotMember) as exc:
        raise _errors(exc)
    await manager.publish(
        channel_id,
        {
            "event": "message.created",
            "message": MessageResponse.model_validate(message).model_dump(mode="json"),
        },
    )
    return message


@router.get("", response_model=list[MessageWithReactions])
async def history(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    limit: int = Query(50, ge=1, le=100),
    before: uuid.UUID | None = None,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        messages = await service.list_messages(
            session, workspace_id, user.id, channel_id, limit, before
        )
    except (service.ChannelNotFound, service.NotMember, service.BadCursor) as exc:
        raise _errors(exc)
    summaries = await reactions.summaries_for(
        session, user.id, [m.id for m in messages]
    )
    return [
        MessageWithReactions.model_validate(m).model_copy(
            update={"reactions": summaries.get(m.id, [])}
        )
        for m in messages
    ]


@router.patch("/{message_id}", response_model=MessageResponse)
async def edit(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    message_id: uuid.UUID,
    data: MessageCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        message = await service.edit_message(
            session, workspace_id, user.id, channel_id, message_id, data.body
        )
    except (
        service.ChannelNotFound,
        service.NotMember,
        service.MessageNotFound,
        service.NotAuthor,
    ) as exc:
        raise _errors(exc)
    await manager.publish(
        channel_id,
        {
            "event": "message.edited",
            "message": MessageResponse.model_validate(message).model_dump(mode="json"),
        },
    )
    return message


@router.delete("/{message_id}", status_code=204)
async def remove(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    message_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        await moderation.delete_message(
            session, workspace_id, user.id, channel_id, message_id
        )
    except (
        service.ChannelNotFound,
        service.NotMember,
        service.MessageNotFound,
        service.NotAuthor,
    ) as exc:
        raise _errors(exc)
    await manager.publish(
        channel_id,
        {
            "event": "message.deleted",
            "id": str(message_id),
            "channel_id": str(channel_id),
            "deleted_by": str(user.id),
        },
    )
    return Response(status_code=204)