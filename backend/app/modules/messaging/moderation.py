from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.messaging import service
from app.modules.messaging.models import Message


async def delete_message(
    session: AsyncSession, workspace_id, user_id, channel_id, message_id
):
    await service._require_member(session, workspace_id, user_id, channel_id)
    message = await session.get(Message, message_id)
    if (
        message is None
        or message.channel_id != channel_id
        or message.deleted_at is not None
    ):
        raise service.MessageNotFound
    is_author = message.user_id == user_id
    if not is_author and await service._role_of(session, channel_id, user_id) != "admin":
        raise service.NotAuthor
    message.deleted_at = func.now()
    await session.commit()