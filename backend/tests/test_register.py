import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.auth.models import User


async def test_register_then_duplicate():
    email = f"{uuid.uuid4().hex}@example.com"
    body = {"email": email, "password": "test-pass-123", "display_name": "Test"}
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            first = await client.post("/api/v1/auth/register", json=body)
            second = await client.post("/api/v1/auth/register", json=body)

        assert first.status_code == 201
        assert "password_hash" not in first.json()
        assert second.status_code == 409
    finally:
        async with AsyncSession(get_engine()) as session:
            await session.execute(delete(User).where(User.email == email))
            await session.commit()
        await get_engine().dispose()