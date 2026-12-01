import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.workspaces import invites, service
from app.modules.workspaces.models import Role
from app.modules.workspaces.schemas import (
    InviteResponse,
    JoinRequest,
    WorkspaceCreate,
    WorkspaceResponse,
)

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


@router.post("", response_model=WorkspaceResponse, status_code=201)
async def create(
    data: WorkspaceCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    workspace = await service.create_workspace(session, user.id, data.name)
    return WorkspaceResponse(id=workspace.id, name=workspace.name, role=Role.OWNER)


@router.get("", response_model=list[WorkspaceResponse])
async def list_mine(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await service.list_workspaces(session, user.id)


@router.get("/{workspace_id}", response_model=WorkspaceResponse)
async def get_one(
    workspace_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    workspace = await service.get_workspace(session, user.id, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    return workspace


@router.post("/join", response_model=WorkspaceResponse)
async def join(
    data: JoinRequest,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    workspace_id = await invites.accept_invite(session, user.id, data.token)
    if workspace_id is None:
        raise HTTPException(404, "Invalid or expired invite")
    return await service.get_workspace(session, user.id, workspace_id)


@router.post("/{workspace_id}/invites", response_model=InviteResponse, status_code=201)
async def invite(
    workspace_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    workspace = await service.get_workspace(session, user.id, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    if workspace.role not in (Role.OWNER, Role.ADMIN):
        raise HTTPException(403, "Not allowed to invite")
    token, expires_at = await invites.create_invite(session, user.id, workspace_id)
    return InviteResponse(token=token, expires_at=expires_at)