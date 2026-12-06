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


async def test_search():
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
            secret = (await c.post(f"{base}/channels", json={"name": "secret", "is_private": True}, headers=owner)).json()
            await c.post(f"{base}/channels/{general['id']}/join", headers=guest)
            gurl = f"{base}/channels/{general['id']}/messages"
            surl = f"{base}/channels/{secret['id']}/messages"

            await c.post(gurl, json={"body": "hello world"}, headers=owner)
            again = (await c.post(gurl, json={"body": "Hello again"}, headers=owner)).json()
            await c.post(gurl, json={"body": "100% sure"}, headers=owner)
            await c.post(gurl, json={"body": "unrelated"}, headers=owner)
            await c.post(surl, json={"body": "hello secret"}, headers=owner)

            url = f"{base}/search"
            guest_hits = await c.get(url, params={"q": "hello"}, headers=guest)
            owner_hits = await c.get(url, params={"q": "HELLO"}, headers=owner)
            percent = await c.get(url, params={"q": "0%"}, headers=guest)
            underscore = await c.get(url, params={"q": "h_llo"}, headers=guest)
            short = await c.get(url, params={"q": " a "}, headers=guest)
            outsider_hits = await c.get(url, params={"q": "hello"}, headers=outsider)

            await c.delete(f"{gurl}/{again['id']}", headers=owner)
            after_delete = await c.get(url, params={"q": "hello"}, headers=guest)

        assert [m["body"] for m in guest_hits.json()] == ["Hello again", "hello world"]
        assert len(owner_hits.json()) == 3
        assert [m["body"] for m in percent.json()] == ["100% sure"]
        assert underscore.json() == []
        assert short.status_code == 422
        assert outsider_hits.status_code == 404
        assert [m["body"] for m in after_delete.json()] == ["hello world"]
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()