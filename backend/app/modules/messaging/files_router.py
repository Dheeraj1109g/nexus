import uuid
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.messaging import service
from app.modules.messaging.models import Attachment, Message
from app.modules.messaging.realtime import manager
from app.modules.messaging.schemas import MessageResponse
from app.modules.tasks.router import require_member

MAX_BYTES = 5 * 1024 * 1024  # 5 MB

router = APIRouter(
    prefix="/workspaces/{workspace_id}/channels/{channel_id}/files",
    tags=["files"],
    dependencies=[Depends(require_member)],
)


async def _check_member(session, workspace_id, user_id, channel_id):
    try:
        await service._require_member(session, workspace_id, user_id, channel_id)
    except service.ChannelNotFound:
        raise HTTPException(404, "Not found")
    except service.NotMember:
        raise HTTPException(403, "Join the channel first")


@router.post("", response_model=MessageResponse, status_code=201)
async def upload(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    file: UploadFile,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    await _check_member(session, workspace_id, user.id, channel_id)
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File is too large (limit 5 MB)")
    if not data:
        raise HTTPException(400, "File is empty")
    name = (file.filename or "file")[-255:]
    message = Message(
        channel_id=channel_id,
        user_id=user.id,
        body=name,
        file=Attachment(filename=name, size=len(data), data=data),
    )
    session.add(message)
    await session.commit()
    await session.refresh(message)
    await manager.publish(
        channel_id,
        {
            "event": "message.created",
            "message": MessageResponse.model_validate(message).model_dump(mode="json"),
        },
    )
    return message


@router.get("/{message_id}")
async def download(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    message_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    await _check_member(session, workspace_id, user.id, channel_id)
    row = (
        await session.execute(
            select(Attachment.filename, Attachment.data)
            .join(Message, Message.id == Attachment.message_id)
            .where(
                Message.id == message_id,
                Message.channel_id == channel_id,
                Message.deleted_at.is_(None),
            )
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(404, "Not found")
    # always download, never display: an uploaded HTML file must not run
    return Response(
        row.data,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(row.filename)}",
            "X-Content-Type-Options": "nosniff",
        },
    )
