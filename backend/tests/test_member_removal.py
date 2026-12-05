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


async def test_removed_member_loses_channel_access():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner, _ = await signup(c, emails[0])
            guest, guest_id = await signup(c, emails[1])
            ws = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = ws.json()["id"]
            base = f"workspaces/{workspace_id}"
            invite = await c.post(f"{base}/invites", headers=owner)
            token = invite.json()["token"]
            await c.post("workspaces/join", json={"token": token}, headers=guest)

            secret = (await c.post(f"{base}/channels", json={"name": "secret", "is_private": True}, headers=owner)).json()
            await c.post(f"{base}/channels/{secret['id']}/members", json={"user_id": guest_id}, headers=owner)
            before = await c.get(f"{base}/channels/{secret['id']}", headers=guest)

            removed = await c.delete(f"{base}/members/{guest_id}", headers=owner)
            await c.post("workspaces/join", json={"token": token}, headers=guest)
            after = await c.get(f"{base}/channels/{secret['id']}", headers=guest)

        assert before.status_code == 200
        assert removed.status_code == 204
        assert after.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()