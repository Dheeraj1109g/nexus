import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.auth.models import User


async def test_login_and_me():
    email = f"{uuid.uuid4().hex}@example.com"
    creds = {"email": email, "password": "test-pass-123"}
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/auth/") as c:
            await c.post("register", json={**creds, "display_name": "T"})
            bad = await c.post("login", json={**creds, "password": "wrong-pass"})
            good = await c.post("login", json=creds)
            anonymous = await c.get("me")
            token = good.json()["access_token"]
            me = await c.get("me", headers={"Authorization": f"Bearer {token}"})

        assert bad.status_code == 401
        assert anonymous.status_code == 401
        assert me.json()["email"] == email
    finally:
        async with AsyncSession(get_engine()) as session:
            await session.execute(delete(User).where(User.email == email))
            await session.commit()
        await get_engine().dispose()