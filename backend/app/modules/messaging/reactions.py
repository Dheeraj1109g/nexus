from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.messaging import service
from app.modules.messaging.models import Message, Reaction


async def _check_message(session: AsyncSession, workspace_id, user_id, channel_id, message_id):
    await service._require_member(session, workspace_id, user_id, channel_id)
    message = await session.get(Message, message_id)
    if (
        message is None
        or message.channel_id != channel_id
        or message.deleted_at is not None
    ):
        raise service.MessageNotFound


async def add_reaction(
    session: AsyncSession, workspace_id, user_id, channel_id, message_id, emoji: str
) -> bool:
    await _check_message(session, workspace_id, user_id, channel_id, message_id)
    result = await session.execute(
        insert(Reaction)
        .values(message_id=message_id, user_id=user_id, emoji=emoji)
        .on_conflict_do_nothing(index_elements=["message_id", "user_id", "emoji"])
        .returning(Reaction.user_id)
    )
    created = result.first() is not None
    await session.commit()
    return created


async def remove_reaction(
    session: AsyncSession, workspace_id, user_id, channel_id, message_id, emoji: str
) -> bool:
    await _check_message(session, workspace_id, user_id, channel_id, message_id)
    result = await session.execute(
        delete(Reaction)
        .where(
            Reaction.message_id == message_id,
            Reaction.user_id == user_id,
            Reaction.emoji == emoji,
        )
        .returning(Reaction.user_id)
    )
    removed = result.first() is not None
    await session.commit()
    return removed


async def list_reactions(
    session: AsyncSession, workspace_id, user_id, channel_id, message_id
):
    await _check_message(session, workspace_id, user_id, channel_id, message_id)
    query = (
        select(
            Reaction.emoji,
            func.count().label("count"),
            func.bool_or(Reaction.user_id == user_id).label("mine"),
        )
        .where(Reaction.message_id == message_id)
        .group_by(Reaction.emoji)
        .order_by(Reaction.emoji)
    )
    return (await session.execute(query)).all()