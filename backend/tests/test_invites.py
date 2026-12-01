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


async def test_invite_and_join():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            guest = await signup(c, emails[1])
            created = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = created.json()["id"]
            url = f"workspaces/{workspace_id}/invites"

            outsider = await c.post(url, headers=guest)
            token = (await c.post(url, headers=owner)).json()["token"]
            body = {"token": token}
            first = await c.post("workspaces/join", json=body, headers=guest)
            again = await c.post("workspaces/join", json=body, headers=guest)
            forbidden = await c.post(url, headers=guest)
            bad = await c.post("workspaces/join", json={"token": "wrong"}, headers=guest)
            listed = await c.get("workspaces", headers=guest)

        assert outsider.status_code == 404
        assert first.json()["role"] == "member"
        assert again.status_code == 200
        assert forbidden.status_code == 403
        assert bad.status_code == 404
        assert len(listed.json()) == 1
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()