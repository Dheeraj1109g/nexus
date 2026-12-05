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


async def test_unread_counts_and_read_marker():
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

            general = (await c.post(f"{base}/channels", json={"name": "general"}, headers=owner)).json()
            await c.post(f"{base}/channels/{general['id']}/join", headers=guest)
            murl = f"{base}/channels/{general['id']}/messages"

            start = await c.get(f"{base}/channels/unread", headers=guest)
            await c.post(murl, json={"body": "one"}, headers=owner)
            await c.post(murl, json={"body": "two"}, headers=owner)
            unread = await c.get(f"{base}/channels/unread", headers=guest)
            own = await c.get(f"{base}/channels/unread", headers=owner)

            marked = await c.post(f"{base}/channels/{general['id']}/read", headers=guest)
            cleared = await c.get(f"{base}/channels/unread", headers=guest)

            await c.post(murl, json={"body": "three"}, headers=owner)
            again = await c.get(f"{base}/channels/unread", headers=guest)

            outsider_read = await c.post(f"{base}/channels/{general['id']}/read", headers=outsider)

        assert start.json() == []
        assert unread.json() == [{"channel_id": general["id"], "unread": 2}]
        assert own.json() == []
        assert marked.status_code == 200 and "last_read_at" in marked.json()
        assert cleared.json() == []
        assert again.json() == [{"channel_id": general["id"], "unread": 1}]
        assert outsider_read.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()