import uuid

from sqlalchemy import and_, delete, exists, func, or_, select, tuple_, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import User
from app.modules.messaging.models import Channel, ChannelMember, Message
from app.modules.workspaces.models import WorkspaceMember


class NameTaken(Exception):
    pass


class ChannelNotFound(Exception):
    pass


class NotMember(Exception):
    pass


class BadCursor(Exception):
    pass


class NotWorkspaceMember(Exception):
    pass


class MessageNotFound(Exception):
    pass


class NotAuthor(Exception):
    pass


class NotChannelAdmin(Exception):
    pass


class MemberNotInChannel(Exception):
    pass


class LastAdmin(Exception):
    pass


class SelfTarget(Exception):
    pass


def visible_query(workspace_id: uuid.UUID, user_id: uuid.UUID):
    is_member = exists().where(
        ChannelMember.channel_id == Channel.id, ChannelMember.user_id == user_id
    )
    return select(
    Channel.id,
    Channel.name,
    Channel.is_private,
    Channel.topic,
    is_member.label("is_member"),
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
    session.add(ChannelMember(channel_id=channel.id, user_id=user_id, role="admin"))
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


async def _require_member(session: AsyncSession, workspace_id, user_id, channel_id):
    channel = await get_channel(session, workspace_id, user_id, channel_id)
    if channel is None:
        raise ChannelNotFound
    if not channel.is_member:
        raise NotMember
    return channel


async def _role_of(session: AsyncSession, channel_id, user_id):
    return await session.scalar(
        select(ChannelMember.role).where(
            ChannelMember.channel_id == channel_id,
            ChannelMember.user_id == user_id,
        )
    )


async def _admin_count(session: AsyncSession, channel_id) -> int:
    return await session.scalar(
        select(func.count())
        .select_from(ChannelMember)
        .where(ChannelMember.channel_id == channel_id, ChannelMember.role == "admin")
    )


async def _member_count(session: AsyncSession, channel_id) -> int:
    return await session.scalar(
        select(func.count())
        .select_from(ChannelMember)
        .where(ChannelMember.channel_id == channel_id)
    )


async def _require_admin(session: AsyncSession, workspace_id, user_id, channel_id):
    await _require_member(session, workspace_id, user_id, channel_id)
    if await _role_of(session, channel_id, user_id) != "admin":
        raise NotChannelAdmin


async def create_message(session: AsyncSession, workspace_id, user_id, channel_id, body: str):
    await _require_member(session, workspace_id, user_id, channel_id)
    message = Message(channel_id=channel_id, user_id=user_id, body=body)
    session.add(message)
    await session.commit()
    await session.refresh(message)
    return message


async def list_messages(
    session: AsyncSession, workspace_id, user_id, channel_id, limit: int, before
):
    await _require_member(session, workspace_id, user_id, channel_id)
    query = select(Message).where(
        Message.channel_id == channel_id, Message.deleted_at.is_(None)
    )
    if before is not None:
        cursor = await session.get(Message, before)
        if cursor is None or cursor.channel_id != channel_id:
            raise BadCursor
        query = query.where(
            tuple_(Message.created_at, Message.id)
            < tuple_(cursor.created_at, cursor.id)
        )
    query = query.order_by(Message.created_at.desc(), Message.id.desc()).limit(limit)
    return (await session.scalars(query)).all()


async def _get_own_message(session: AsyncSession, workspace_id, user_id, channel_id, message_id):
    await _require_member(session, workspace_id, user_id, channel_id)
    message = await session.get(Message, message_id)
    if (
        message is None
        or message.channel_id != channel_id
        or message.deleted_at is not None
    ):
        raise MessageNotFound
    if message.user_id != user_id:
        raise NotAuthor
    return message


async def edit_message(
    session: AsyncSession, workspace_id, user_id, channel_id, message_id, body: str
):
    message = await _get_own_message(session, workspace_id, user_id, channel_id, message_id)
    message.body = body
    message.edited_at = func.now()
    await session.commit()
    await session.refresh(message)
    return message


async def delete_message(
    session: AsyncSession, workspace_id, user_id, channel_id, message_id
):
    message = await _get_own_message(session, workspace_id, user_id, channel_id, message_id)
    message.deleted_at = func.now()
    await session.commit()


async def mark_read(session: AsyncSession, workspace_id, user_id, channel_id):
    await _require_member(session, workspace_id, user_id, channel_id)
    last_read_at = await session.scalar(
        update(ChannelMember)
        .where(
            ChannelMember.channel_id == channel_id,
            ChannelMember.user_id == user_id,
        )
        .values(last_read_at=func.now())
        .returning(ChannelMember.last_read_at)
    )
    await session.commit()
    return last_read_at


async def unread_counts(session: AsyncSession, workspace_id, user_id):
    query = (
        select(Message.channel_id, func.count(Message.id).label("unread"))
        .join(
            ChannelMember,
            and_(
                ChannelMember.channel_id == Message.channel_id,
                ChannelMember.user_id == user_id,
            ),
        )
        .join(Channel, Channel.id == Message.channel_id)
        .where(
            Channel.workspace_id == workspace_id,
            Message.deleted_at.is_(None),
            Message.user_id != user_id,
            Message.created_at > ChannelMember.last_read_at,
        )
        .group_by(Message.channel_id)
    )
    return (await session.execute(query)).all()


async def add_member(session: AsyncSession, workspace_id, actor_id, channel_id, user_id):
    channel = await _require_member(session, workspace_id, actor_id, channel_id)
    if channel.is_private and await _role_of(session, channel_id, actor_id) != "admin":
        raise NotChannelAdmin
    in_workspace = await session.scalar(
        select(
            exists().where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.user_id == user_id,
            )
        )
    )
    if not in_workspace:
        raise NotWorkspaceMember
    await session.execute(
        insert(ChannelMember)
        .values(channel_id=channel_id, user_id=user_id)
        .on_conflict_do_nothing(index_elements=["channel_id", "user_id"])
    )
    await session.commit()


async def list_members(session: AsyncSession, workspace_id, user_id, channel_id):
    await _require_member(session, workspace_id, user_id, channel_id)
    query = (
        select(User.id, User.display_name, ChannelMember.role)
        .join(ChannelMember, ChannelMember.user_id == User.id)
        .where(ChannelMember.channel_id == channel_id)
        .order_by(User.display_name, User.id)
    )
    return (await session.execute(query)).all()


async def leave_channel(session: AsyncSession, workspace_id, user_id, channel_id):
    await _require_member(session, workspace_id, user_id, channel_id)
    if (
        await _role_of(session, channel_id, user_id) == "admin"
        and await _admin_count(session, channel_id) == 1
        and await _member_count(session, channel_id) > 1
    ):
        raise LastAdmin
    await session.execute(
        delete(ChannelMember).where(
            ChannelMember.channel_id == channel_id,
            ChannelMember.user_id == user_id,
        )
    )
    await session.commit()


async def remove_member(session: AsyncSession, workspace_id, actor_id, channel_id, target_id):
    await _require_admin(session, workspace_id, actor_id, channel_id)
    if target_id == actor_id:
        raise SelfTarget
    result = await session.execute(
        delete(ChannelMember)
        .where(
            ChannelMember.channel_id == channel_id,
            ChannelMember.user_id == target_id,
        )
        .returning(ChannelMember.user_id)
    )
    if result.first() is None:
        raise MemberNotInChannel
    await session.commit()


async def set_role(
    session: AsyncSession, workspace_id, actor_id, channel_id, target_id, role: str
):
    await _require_admin(session, workspace_id, actor_id, channel_id)
    if await _role_of(session, channel_id, target_id) is None:
        raise MemberNotInChannel
    if (
        target_id == actor_id
        and role == "member"
        and await _admin_count(session, channel_id) == 1
    ):
        raise LastAdmin
    await session.execute(
        update(ChannelMember)
        .where(
            ChannelMember.channel_id == channel_id,
            ChannelMember.user_id == target_id,
        )
        .values(role=role)
    )
    await session.commit()
    
    
async def update_channel(
    session: AsyncSession, workspace_id, user_id, channel_id, name, topic, topic_given: bool
):
    await _require_admin(session, workspace_id, user_id, channel_id)
    channel = await session.get(Channel, channel_id)
    if name is not None:
        channel.name = name
    if topic_given:
        channel.topic = topic or None
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise NameTaken
    return await get_channel(session, workspace_id, user_id, channel_id)    