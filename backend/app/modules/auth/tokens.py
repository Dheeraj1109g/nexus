import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.modules.auth.models import RefreshToken


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def add_refresh_token(session: AsyncSession, user_id: uuid.UUID) -> str:
    token = secrets.token_urlsafe(32)
    lifetime = timedelta(days=get_settings().refresh_token_days)
    session.add(RefreshToken(
        user_id=user_id,
        token_hash=hash_token(token),
        expires_at=datetime.now(UTC) + lifetime,
    ))
    return token  # the caller commits


async def revoke_token(session: AsyncSession, token: str) -> uuid.UUID | None:
    # one atomic UPDATE: two requests can't both use the same token
    return await session.scalar(
        update(RefreshToken)
        .where(
            RefreshToken.token_hash == hash_token(token),
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > func.now(),
        )
        .values(revoked_at=func.now())
        .returning(RefreshToken.user_id)
    )