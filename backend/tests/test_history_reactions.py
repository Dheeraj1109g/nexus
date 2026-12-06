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


async def test_history_includes_reactions():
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
            await c.post(f"{base}/channels/{general['id']}/join", headers=guest)
            murl = f"{base}/channels/{general['id']}/messages"
            first = (await c.post(murl, json={"body": "first"}, headers=owner)).json()
            await c.post(murl, json={"body": "second"}, headers=owner)

            await c.post(f"{murl}/{first['id']}/reactions", json={"emoji": "ok"}, headers=owner)
            await c.post(f"{murl}/{first['id']}/reactions", json={"emoji": "ok"}, headers=guest)

            as_guest = await c.get(murl, headers=guest)
            as_owner = await c.get(murl, headers=owner)

        by_body = {m["body"]: m["reactions"] for m in as_guest.json()}
        assert by_body["first"] == [{"emoji": "ok", "count": 2, "mine": True}]
        assert by_body["second"] == []
        owner_first = {m["body"]: m["reactions"] for m in as_owner.json()}["first"]
        assert owner_first == [{"emoji": "ok", "count": 2, "mine": True}]
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()