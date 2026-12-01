import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.auth.models import User


def cookie(token):
    return {"Cookie": f"refresh_token={token}"}


async def test_rotation_and_logout():
    email = f"{uuid.uuid4().hex}@example.com"
    creds = {"email": email, "password": "test-pass-123"}
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test/api/v1/auth/") as c:
            await c.post("register", json={**creds, "display_name": "T"})
            await c.post("login", json=creds)
            old = c.cookies["refresh_token"]
            rotated = await c.post("refresh")
            new = c.cookies["refresh_token"]
            c.cookies.clear()
            reused = await c.post("refresh", headers=cookie(old))
            logout = await c.post("logout", headers=cookie(new))
            after = await c.post("refresh", headers=cookie(new))

        assert rotated.status_code == 200
        assert old != new
        assert reused.status_code == 401
        assert logout.status_code == 204
        assert after.status_code == 401
    finally:
        async with AsyncSession(get_engine()) as session:
            await session.execute(delete(User).where(User.email == email))
            await session.commit()
        await get_engine().dispose()