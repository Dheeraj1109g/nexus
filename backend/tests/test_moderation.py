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


async def test_admin_can_delete_others_messages():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(3)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            alice = await signup(c, emails[1])
            bob = await signup(c, emails[2])
            ws = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = ws.json()["id"]
            base = f"workspaces/{workspace_id}"
            token = (await c.post(f"{base}/invites", headers=owner)).json()["token"]
            await c.post("workspaces/join", json={"token": token}, headers=alice)
            await c.post("workspaces/join", json={"token": token}, headers=bob)

            general = (await c.post(f"{base}/channels", json={"name": "general"}, headers=owner)).json()
            await c.post(f"{base}/channels/{general['id']}/join", headers=alice)
            await c.post(f"{base}/channels/{general['id']}/join", headers=bob)
            murl = f"{base}/channels/{general['id']}/messages"

            first = (await c.post(murl, json={"body": "from alice"}, headers=alice)).json()
            second = (await c.post(murl, json={"body": "mine too"}, headers=alice)).json()

            bob_delete = await c.delete(f"{murl}/{first['id']}", headers=bob)
            owner_edit = await c.patch(f"{murl}/{first['id']}", json={"body": "hack"}, headers=owner)
            admin_delete = await c.delete(f"{murl}/{first['id']}", headers=owner)
            again = await c.delete(f"{murl}/{first['id']}", headers=owner)
            own_delete = await c.delete(f"{murl}/{second['id']}", headers=alice)
            history = await c.get(murl, headers=bob)

        assert bob_delete.status_code == 403
        assert owner_edit.status_code == 403
        assert admin_delete.status_code == 204
        assert again.status_code == 404
        assert own_delete.status_code == 204
        assert history.json() == []
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()