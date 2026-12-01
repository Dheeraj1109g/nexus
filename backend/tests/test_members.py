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
    user = await c.post("auth/register", json={**creds, "display_name": "T"})
    login = await c.post("auth/login", json=creds)
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    return user.json()["id"], headers


async def test_member_permissions():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner_id, owner = await signup(c, emails[0])
            guest_id, guest = await signup(c, emails[1])
            created = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = created.json()["id"]
            base = f"workspaces/{workspace_id}"
            invite = await c.post(f"{base}/invites", headers=owner)
            await c.post("workspaces/join", json={"token": invite.json()["token"]}, headers=guest)

            listed = await c.get(f"{base}/members", headers=guest)
            denied = await c.patch(f"{base}/members/{guest_id}", json={"role": "admin"}, headers=guest)
            promoted = await c.patch(f"{base}/members/{guest_id}", json={"role": "admin"}, headers=owner)
            remove_owner = await c.delete(f"{base}/members/{owner_id}", headers=guest)
            left = await c.delete(f"{base}/members/{guest_id}", headers=guest)
            after = await c.get(f"{base}/members", headers=guest)

        assert len(listed.json()) == 2
        assert denied.status_code == 403
        assert promoted.status_code == 204
        assert remove_owner.status_code == 403
        assert left.status_code == 204
        assert after.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()