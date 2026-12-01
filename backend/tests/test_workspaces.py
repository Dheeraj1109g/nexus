import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.auth.models import User
from app.modules.workspaces.models import Workspace


async def signup(client, email):
    creds = {"email": email, "password": "test-pass-123"}
    await client.post("auth/register", json={**creds, "display_name": "T"})
    response = await client.post("auth/login", json=creds)
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def test_workspace_isolation():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            outsider = await signup(c, emails[1])
            created = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            assert created.status_code == 201
            workspace_id = created.json()["id"]

            mine = await c.get("workspaces", headers=owner)
            theirs = await c.get("workspaces", headers=outsider)
            blocked = await c.get(f"workspaces/{workspace_id}", headers=outsider)
            anonymous = await c.get("workspaces")

        assert mine.json() == [{"id": workspace_id, "name": "Team", "role": "owner"}]
        assert theirs.json() == []
        assert blocked.status_code == 404
        assert anonymous.status_code == 401
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()