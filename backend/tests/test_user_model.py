import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.modules.auth.models import User


async def test_email_must_be_unique():
    data = {"email": "dup@example.com", "password_hash": "x", "display_name": "A"}
    try:
        async with AsyncSession(get_engine()) as session:
            session.add_all([User(**data), User(**data)])
            with pytest.raises(IntegrityError):
                await session.flush()  # sends SQL without committing
    finally:
        await get_engine().dispose()