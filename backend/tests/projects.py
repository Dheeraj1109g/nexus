import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.auth.models import User
from app.modules.workspaces.models import Workspace


async def signup(c, email):
    creds = {"email": email, "password": "test-pass-123"}
    await c.post("auth/register", json={**creds, "display_name": "T"})
    login = await c.post("auth/login", json=creds)
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


async def test_projects():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            outsider = await signup(c, emails[1])
            created = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = created.json()["id"]
            url = f"workspaces/{workspace_id}/projects"

            for name in ("One", "Two"):
                await c.post(url, json={"name": name}, headers=owner)
            page = await c.get(url, params={"limit": 1, "offset": 1}, headers=owner)
            blocked = await c.get(url, headers=outsider)

        assert [p["name"] for p in page.json()] == ["Two"]
        assert blocked.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()
