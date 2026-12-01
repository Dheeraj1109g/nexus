import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.tasks.models import Project
from app.modules.tasks.schemas import ProjectCreate, ProjectResponse
from app.modules.workspaces.service import get_workspace


async def require_member(
    workspace_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> None:
    if await get_workspace(session, user.id, workspace_id) is None:
        raise HTTPException(404, "Workspace not found")


router = APIRouter(
    prefix="/workspaces/{workspace_id}/projects",
    tags=["projects"],
    dependencies=[Depends(require_member)],
)


@router.post("", response_model=ProjectResponse, status_code=201)
async def create(
    workspace_id: uuid.UUID,
    data: ProjectCreate,
    session: AsyncSession = Depends(get_session),
):
    project = Project(workspace_id=workspace_id, name=data.name)
    session.add(project)
    await session.commit()
    return project


@router.get("", response_model=list[ProjectResponse])
async def list_all(
    workspace_id: uuid.UUID,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
):
    query = (
        select(Project)
        .where(Project.workspace_id == workspace_id)
        .order_by(Project.created_at, Project.id)
        .limit(limit)
        .offset(offset)
    )
    return (await session.scalars(query)).all()