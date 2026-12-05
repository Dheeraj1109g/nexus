import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.messaging.realtime import manager
from app.modules.workspaces import members
from app.modules.workspaces.schemas import MemberResponse, RoleUpdate

router = APIRouter(prefix="/workspaces/{workspace_id}/members", tags=["members"])


@router.get("", response_model=list[MemberResponse])
async def list_all(
    workspace_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        return await members.list_members(session, user.id, workspace_id)
    except members.MemberNotFound:
        raise HTTPException(404, "Not found")


@router.patch("/{user_id}", status_code=204)
async def update_role(
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    data: RoleUpdate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        await members.change_role(session, user.id, workspace_id, user_id, data.role)
    except members.MemberNotFound:
        raise HTTPException(404, "Not found")
    except members.NotAllowed:
        raise HTTPException(403, "Not allowed")


@router.delete("/{user_id}", status_code=204)
async def remove(
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        channel_ids = await members.remove_member(session, user.id, workspace_id, user_id)
    except members.MemberNotFound:
        raise HTTPException(404, "Not found")
    except members.NotAllowed:
        raise HTTPException(403, "Not allowed")
    for channel_id in channel_ids:
        await manager.revoke(channel_id, user_id)