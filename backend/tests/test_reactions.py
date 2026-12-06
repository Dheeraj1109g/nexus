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


async def test_reactions():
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
            token = (await c.post(f"{base}/invites", headers=owner)).json()["token"]
            await c.post("workspaces/join", json={"token": token}, headers=guest)

            general = (await c.post(f"{base}/channels", json={"name": "general"}, headers=owner)).json()
            await c.post(f"{base}/channels/{general['id']}/join", headers=guest)
            murl = f"{base}/channels/{general['id']}/messages"
            msg = (await c.post(murl, json={"body": "hello"}, headers=owner)).json()
            rurl = f"{murl}/{msg['id']}/reactions"

            first = await c.post(rurl, json={"emoji": "thumbsup"}, headers=guest)
            repeat = await c.post(rurl, json={"emoji": "thumbsup"}, headers=guest)
            second = await c.post(rurl, json={"emoji": "thumbsup"}, headers=owner)
            empty = await c.post(rurl, json={"emoji": "  "}, headers=owner)
            outsider_add = await c.post(rurl, json={"emoji": "x"}, headers=outsider)

            removed = await c.delete(f"{rurl}/thumbsup", headers=guest)
            after = await c.get(rurl, headers=owner)
            missing = await c.post(f"{murl}/{uuid.uuid4()}/reactions", json={"emoji": "x"}, headers=owner)

        assert first.status_code == 201
        assert first.json() == [{"emoji": "thumbsup", "count": 1, "mine": True}]
        assert repeat.json() == [{"emoji": "thumbsup", "count": 1, "mine": True}]
        assert second.json() == [{"emoji": "thumbsup", "count": 2, "mine": True}]
        assert empty.status_code == 422
        assert outsider_add.status_code == 404
        assert removed.status_code == 204
        assert after.json() == [{"emoji": "thumbsup", "count": 1, "mine": True}]
        assert missing.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()