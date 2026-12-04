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


async def test_channels():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(3)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            guest = await signup(c, emails[1])
            outsider = await signup(c, emails[2])
            ws = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = ws.json()["id"]
            base = f"workspaces/{workspace_id}"
            invite = await c.post(f"{base}/invites", headers=owner)
            await c.post("workspaces/join", json={"token": invite.json()["token"]}, headers=guest)

            url = f"{base}/channels"
            general = await c.post(url, json={"name": "general"}, headers=owner)
            secret = await c.post(url, json={"name": "secret", "is_private": True}, headers=owner)
            print("SECRET:", secret.status_code, secret.json())
            duplicate = await c.post(url, json={"name": "general"}, headers=owner)
            bad_name = await c.post(url, json={"name": "Bad Name"}, headers=owner)

            listed = await c.get(url, headers=guest)
            hidden = await c.get(f"{url}/{secret.json()['id']}", headers=guest)
            join_private = await c.post(f"{url}/{secret.json()['id']}/join", headers=guest)
            joined = await c.post(f"{url}/{general.json()['id']}/join", headers=guest)
            blocked = await c.get(url, headers=outsider)

        assert general.status_code == 201 and general.json()["is_member"] is True
        assert duplicate.status_code == 409
        assert bad_name.status_code == 422
        assert [x["name"] for x in listed.json()] == ["general"]
        assert listed.json()[0]["is_member"] is False
        assert hidden.status_code == 404
        assert join_private.status_code == 404
        assert joined.json()["is_member"] is True
        assert blocked.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()