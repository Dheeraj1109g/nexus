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
    reg = await c.post("auth/register", json={**creds, "display_name": "T"})
    login = await c.post("auth/login", json=creds)
    return {"Authorization": f"Bearer {login.json()['access_token']}"}, reg.json()["id"]


async def test_channel_members():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(3)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner, _ = await signup(c, emails[0])
            guest, guest_id = await signup(c, emails[1])
            outsider, outsider_id = await signup(c, emails[2])
            ws = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = ws.json()["id"]
            base = f"workspaces/{workspace_id}"
            invite = await c.post(f"{base}/invites", headers=owner)
            await c.post("workspaces/join", json={"token": invite.json()["token"]}, headers=guest)

            secret = (await c.post(f"{base}/channels", json={"name": "secret", "is_private": True}, headers=owner)).json()
            murl = f"{base}/channels/{secret['id']}/members"

            before = await c.get(f"{base}/channels/{secret['id']}", headers=guest)
            guest_adds = await c.post(murl, json={"user_id": guest_id}, headers=guest)
            outsider_add = await c.post(murl, json={"user_id": outsider_id}, headers=owner)
            added = await c.post(murl, json={"user_id": guest_id}, headers=owner)
            again = await c.post(murl, json={"user_id": guest_id}, headers=owner)
            after = await c.get(f"{base}/channels/{secret['id']}", headers=guest)
            left = await c.delete(f"{murl}/me", headers=guest)
            gone = await c.get(f"{base}/channels/{secret['id']}", headers=guest)

        assert before.status_code == 404
        assert guest_adds.status_code == 404
        assert outsider_add.status_code == 400
        assert added.status_code == 201 and len(added.json()) == 2
        assert again.status_code == 201 and len(again.json()) == 2
        assert after.status_code == 200
        assert left.status_code == 204
        assert gone.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()