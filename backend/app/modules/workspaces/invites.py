import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.tokens import hash_token
from app.modules.workspaces.models import Invite, Role, WorkspaceMember


async def create_invite(session: AsyncSession, user_id: uuid.UUID, workspace_id: uuid.UUID):
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(days=7)
    session.add(Invite(
        workspace_id=workspace_id, created_by=user_id,
        token_hash=hash_token(token), expires_at=expires_at,
    ))
    await session.commit()
    return token, expires_at


async def accept_invite(session: AsyncSession, user_id: uuid.UUID, token: str):
    workspace_id = await session.scalar(
        select(Invite.workspace_id).where(
            Invite.token_hash == hash_token(token),
            Invite.expires_at > func.now(),
        )
    )
    if workspace_id is None:
        return None
    await session.execute(
        insert(WorkspaceMember)
        .values(workspace_id=workspace_id, user_id=user_id, role=Role.MEMBER)
        .on_conflict_do_nothing(index_elements=["workspace_id", "user_id"])
    )
    await session.commit()
    return workspace_id