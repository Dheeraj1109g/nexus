import uuid

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.messaging import service
from app.modules.messaging.realtime import manager
from app.modules.messaging.schemas import (
    ChannelCreate,
    ChannelResponse,
    MemberAdd,
    MemberResponse,
)
from app.modules.tasks.router import require_member

router = APIRouter(
    prefix="/workspaces/{workspace_id}/channels",
    tags=["channels"],
    dependencies=[Depends(require_member)],
)


@router.post("", response_model=ChannelResponse, status_code=201)
async def create(
    workspace_id: uuid.UUID,
    data: ChannelCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        return await service.create_channel(
            session, workspace_id, user.id, data.name, data.is_private
        )
    except service.NameTaken:
        raise HTTPException(409, "Channel name already taken")


@router.get("", response_model=list[ChannelResponse])
async def list_all(
    workspace_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await service.list_channels(session, workspace_id, user.id)


@router.get("/{channel_id}", response_model=ChannelResponse)
async def get_one(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    channel = await service.get_channel(session, workspace_id, user.id, channel_id)
    if channel is None:
        raise HTTPException(404, "Channel not found")
    return channel


@router.post("/{channel_id}/join", response_model=ChannelResponse)
async def join(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    channel = await service.join_channel(session, workspace_id, user.id, channel_id)
    if channel is None:
        raise HTTPException(404, "Channel not found")
    return channel


def _member_errors(exc: Exception) -> HTTPException:
    if isinstance(exc, service.ChannelNotFound):
        return HTTPException(404, "Channel not found")
    if isinstance(exc, service.NotMember):
        return HTTPException(403, "Join the channel first")
    return HTTPException(400, "User is not in this workspace")


@router.get("/{channel_id}/members", response_model=list[MemberResponse])
async def members(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        return await service.list_members(session, workspace_id, user.id, channel_id)
    except (service.ChannelNotFound, service.NotMember) as exc:
        raise _member_errors(exc)


@router.post("/{channel_id}/members", response_model=list[MemberResponse], status_code=201)
async def add(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    data: MemberAdd,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        await service.add_member(session, workspace_id, user.id, channel_id, data.user_id)
        return await service.list_members(session, workspace_id, user.id, channel_id)
    except (service.ChannelNotFound, service.NotMember, service.NotWorkspaceMember) as exc:
        raise _member_errors(exc)


@router.delete("/{channel_id}/members/me", status_code=204)
async def leave(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        await service.leave_channel(session, workspace_id, user.id, channel_id)
    except (service.ChannelNotFound, service.NotMember) as exc:
        raise _member_errors(exc)
    await manager.revoke(channel_id, user.id)
    return Response(status_code=204)