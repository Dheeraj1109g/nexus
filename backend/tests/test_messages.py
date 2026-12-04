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


async def test_messages():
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
            secret = (await c.post(f"{base}/channels", json={"name": "secret", "is_private": True}, headers=owner)).json()
            murl = f"{base}/channels/{general['id']}/messages"

            # Guest has not joined the channel yet
            early_read = await c.get(murl, headers=guest)
            early_post = await c.post(murl, json={"body": "hi"}, headers=guest)

            await c.post(f"{base}/channels/{general['id']}/join", headers=guest)

            for text in ("one", "two", "three"):
                sent = await c.post(murl, json={"body": f"  {text}  "}, headers=owner)
                assert sent.status_code == 201
            empty = await c.post(murl, json={"body": "   "}, headers=owner)

            page1 = await c.get(murl, params={"limit": 2}, headers=guest)
            last_id = page1.json()[-1]["id"]
            page2 = await c.get(murl, params={"limit": 2, "before": last_id}, headers=guest)
            bad_cursor = await c.get(murl, params={"before": str(uuid.uuid4())}, headers=guest)

            private_read = await c.get(f"{base}/channels/{secret['id']}/messages", headers=guest)
            outsider_read = await c.get(murl, headers=outsider)

        assert early_read.status_code == 403
        assert early_post.status_code == 403
        assert empty.status_code == 422
        assert [m["body"] for m in page1.json()] == ["three", "two"]
        assert [m["body"] for m in page2.json()] == ["one"]
        assert bad_cursor.status_code == 400
        assert private_read.status_code == 404
        assert outsider_read.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()