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


async def test_channel_update():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            guest = await signup(c, emails[1])
            ws = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = ws.json()["id"]
            base = f"workspaces/{workspace_id}"
            token = (await c.post(f"{base}/invites", headers=owner)).json()["token"]
            await c.post("workspaces/join", json={"token": token}, headers=guest)

            general = (await c.post(f"{base}/channels", json={"name": "general"}, headers=owner)).json()
            await c.post(f"{base}/channels", json={"name": "random"}, headers=owner)
            secret = (await c.post(f"{base}/channels", json={"name": "secret", "is_private": True}, headers=owner)).json()
            await c.post(f"{base}/channels/{general['id']}/join", headers=guest)
            url = f"{base}/channels/{general['id']}"

            guest_edit = await c.patch(url, json={"topic": "hi"}, headers=guest)
            topic = await c.patch(url, json={"topic": "  Team news  "}, headers=owner)
            renamed = await c.patch(url, json={"name": "lobby"}, headers=owner)
            taken = await c.patch(url, json={"name": "random"}, headers=owner)
            bad_name = await c.patch(url, json={"name": "Bad Name"}, headers=owner)
            too_long = await c.patch(url, json={"topic": "x" * 251}, headers=owner)
            seen = await c.get(url, headers=guest)
            cleared = await c.patch(url, json={"topic": ""}, headers=owner)
            hidden = await c.patch(f"{base}/channels/{secret['id']}", json={"topic": "x"}, headers=guest)

        assert guest_edit.status_code == 403
        assert topic.status_code == 200 and topic.json()["topic"] == "Team news"
        assert renamed.status_code == 200
        assert renamed.json()["name"] == "lobby" and renamed.json()["topic"] == "Team news"
        assert taken.status_code == 409
        assert bad_name.status_code == 422
        assert too_long.status_code == 422
        assert seen.json()["name"] == "lobby" and seen.json()["topic"] == "Team news"
        assert cleared.json()["topic"] is None
        assert hidden.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()