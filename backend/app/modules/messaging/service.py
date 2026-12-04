import uuid

from sqlalchemy import exists, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.messaging.models import Channel, ChannelMember


class NameTaken(Exception):
    pass


def visible_query(workspace_id: uuid.UUID, user_id: uuid.UUID):
    is_member = exists().where(
        ChannelMember.channel_id == Channel.id, ChannelMember.user_id == user_id
    )
    return select(
        Channel.id, Channel.name, Channel.is_private, is_member.label("is_member")
    ).where(
        Channel.workspace_id == workspace_id,
        or_(Channel.is_private.is_(False), is_member),
    )


async def create_channel(session: AsyncSession, workspace_id, user_id, name: str, is_private: bool):
    channel = Channel(
        workspace_id=workspace_id, created_by=user_id, name=name, is_private=is_private
    )
    session.add(channel)
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        raise NameTaken
    session.add(ChannelMember(channel_id=channel.id, user_id=user_id))
    await session.commit()
    return await get_channel(session, workspace_id, user_id, channel.id)


async def list_channels(session: AsyncSession, workspace_id, user_id):
    query = visible_query(workspace_id, user_id).order_by(Channel.name)
    return (await session.execute(query)).all()


async def get_channel(session: AsyncSession, workspace_id, user_id, channel_id):
    query = visible_query(workspace_id, user_id).where(Channel.id == channel_id)
    return (await session.execute(query)).one_or_none()


async def join_channel(session: AsyncSession, workspace_id, user_id, channel_id):
    channel = await get_channel(session, workspace_id, user_id, channel_id)
    if channel is None:
        return None  # missing, or private and not a member
    await session.execute(
        insert(ChannelMember)
        .values(channel_id=channel_id, user_id=user_id)
        .on_conflict_do_nothing(index_elements=["channel_id", "user_id"])
    )
    await session.commit()
    return await get_channel(session, workspace_id, user_id, channel_id)