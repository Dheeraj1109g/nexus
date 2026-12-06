from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.messaging import service
from app.modules.messaging.models import Message, Pin
from app.modules.messaging.reactions import _check_message


async def pin_message(
    session: AsyncSession, workspace_id, user_id, channel_id, message_id
) -> bool:
    await service._require_admin(session, workspace_id, user_id, channel_id)
    await _check_message(session, workspace_id, user_id, channel_id, message_id)
    result = await session.execute(
        insert(Pin)
        .values(message_id=message_id, channel_id=channel_id, pinned_by=user_id)
        .on_conflict_do_nothing(index_elements=["message_id"])
        .returning(Pin.message_id)
    )
    created = result.first() is not None
    await session.commit()
    return created


async def unpin_message(
    session: AsyncSession, workspace_id, user_id, channel_id, message_id
) -> bool:
    await service._require_admin(session, workspace_id, user_id, channel_id)
    result = await session.execute(
        delete(Pin)
        .where(Pin.message_id == message_id, Pin.channel_id == channel_id)
        .returning(Pin.message_id)
    )
    removed = result.first() is not None
    await session.commit()
    return removed


async def list_pins(session: AsyncSession, workspace_id, user_id, channel_id):
    await service._require_member(session, workspace_id, user_id, channel_id)
    query = (
        select(Message)
        .join(Pin, Pin.message_id == Message.id)
        .where(Pin.channel_id == channel_id, Message.deleted_at.is_(None))
        .order_by(Pin.pinned_at.desc(), Message.id.desc())
    )
    return (await session.scalars(query)).all()