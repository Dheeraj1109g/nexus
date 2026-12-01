import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.workspaces.models import Role, Workspace, WorkspaceMember


async def create_workspace(session: AsyncSession, user_id: uuid.UUID, name: str) -> Workspace:
    workspace = Workspace(name=name)
    session.add(workspace)
    await session.flush()  # inserts and assigns the id, without committing
    session.add(WorkspaceMember(
        workspace_id=workspace.id, user_id=user_id, role=Role.OWNER
    ))
    await session.commit()
    return workspace


def member_query(user_id: uuid.UUID):
    return (
        select(Workspace.id, Workspace.name, WorkspaceMember.role)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(WorkspaceMember.user_id == user_id)
    )


async def list_workspaces(session: AsyncSession, user_id: uuid.UUID):
    query = member_query(user_id).order_by(Workspace.created_at, Workspace.id)
    return (await session.execute(query)).all()


async def get_workspace(session: AsyncSession, user_id: uuid.UUID, workspace_id: uuid.UUID):
    query = member_query(user_id).where(Workspace.id == workspace_id)
    return (await session.execute(query)).one_or_none()