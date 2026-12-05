import uuid

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import User
from app.modules.messaging.models import Channel, ChannelMember
from app.modules.tasks.models import Project, Task
from app.modules.workspaces.models import Invite, Role, WorkspaceMember


class MemberNotFound(Exception):
    pass


class NotAllowed(Exception):
    pass


async def get_member(session: AsyncSession, workspace_id: uuid.UUID, user_id: uuid.UUID, lock=False):
    member = await session.get(
        WorkspaceMember, (workspace_id, user_id), with_for_update=lock
    )
    if member is None:
        raise MemberNotFound
    return member


async def delete_invites(session: AsyncSession, workspace_id: uuid.UUID, user_id: uuid.UUID):
    await session.execute(delete(Invite).where(
        Invite.workspace_id == workspace_id, Invite.created_by == user_id
    ))


async def unassign_tasks(session: AsyncSession, workspace_id: uuid.UUID, user_id: uuid.UUID):
    project_ids = select(Project.id).where(Project.workspace_id == workspace_id)
    await session.execute(
        update(Task)
        .where(Task.assignee_id == user_id, Task.project_id.in_(project_ids))
        .values(assignee_id=None)
    )


async def remove_channel_memberships(
    session: AsyncSession, workspace_id: uuid.UUID, user_id: uuid.UUID
) -> list[uuid.UUID]:
    channel_ids = select(Channel.id).where(Channel.workspace_id == workspace_id)
    result = await session.execute(
        delete(ChannelMember)
        .where(
            ChannelMember.user_id == user_id,
            ChannelMember.channel_id.in_(channel_ids),
        )
        .returning(ChannelMember.channel_id)
    )
    return list(result.scalars().all())


async def list_members(session: AsyncSession, actor_id: uuid.UUID, workspace_id: uuid.UUID):
    await get_member(session, workspace_id, actor_id)
    query = (
        select(User.id.label("user_id"), User.display_name, WorkspaceMember.role)
        .join(WorkspaceMember, WorkspaceMember.user_id == User.id)
        .where(WorkspaceMember.workspace_id == workspace_id)
        .order_by(User.display_name, User.id)
    )
    return (await session.execute(query)).all()


async def change_role(session, actor_id, workspace_id, target_id, role: str):
    actor = await get_member(session, workspace_id, actor_id)
    if actor.role != Role.OWNER:
        raise NotAllowed
    target = await get_member(session, workspace_id, target_id, lock=True)
    if target.role == Role.OWNER:
        raise NotAllowed
    target.role = role
    if role == Role.MEMBER:  # demoted users lose their invite links
        await delete_invites(session, workspace_id, target_id)
    await session.commit()


async def remove_member(session, actor_id, workspace_id, target_id) -> list[uuid.UUID]:
    actor = await get_member(session, workspace_id, actor_id)
    target = await get_member(session, workspace_id, target_id, lock=True)
    allowed = target.role != Role.OWNER and (
        actor_id == target_id  # leaving
        or actor.role == Role.OWNER
        or (actor.role == Role.ADMIN and target.role == Role.MEMBER)
    )
    if not allowed:
        raise NotAllowed
    await unassign_tasks(session, workspace_id, target_id)
    await delete_invites(session, workspace_id, target_id)
    channel_ids = await remove_channel_memberships(session, workspace_id, target_id)
    await session.delete(target)
    await session.commit()
    return channel_ids