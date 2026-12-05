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


async def test_channel_admins():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(3)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner, owner_id = await signup(c, emails[0])
            guest, guest_id = await signup(c, emails[1])
            third, third_id = await signup(c, emails[2])
            ws = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = ws.json()["id"]
            base = f"workspaces/{workspace_id}"
            token = (await c.post(f"{base}/invites", headers=owner)).json()["token"]
            await c.post("workspaces/join", json={"token": token}, headers=guest)
            await c.post("workspaces/join", json={"token": token}, headers=third)

            secret = (await c.post(f"{base}/channels", json={"name": "secret", "is_private": True}, headers=owner)).json()
            curl = f"{base}/channels/{secret['id']}"
            murl = f"{curl}/members"

            added = await c.post(murl, json={"user_id": guest_id}, headers=owner)
            owner_leave_blocked = await c.delete(f"{murl}/me", headers=owner)
            member_adds = await c.post(murl, json={"user_id": third_id}, headers=guest)
            member_removes = await c.delete(f"{murl}/{owner_id}", headers=guest)

            promoted = await c.patch(f"{murl}/{guest_id}", json={"role": "admin"}, headers=owner)
            admin_adds = await c.post(murl, json={"user_id": third_id}, headers=guest)
            removed = await c.delete(f"{murl}/{third_id}", headers=owner)
            third_view = await c.get(curl, headers=third)
            remove_self = await c.delete(f"{murl}/{owner_id}", headers=owner)

            owner_demotes = await c.patch(f"{murl}/{owner_id}", json={"role": "member"}, headers=owner)
            owner_removes = await c.delete(f"{murl}/{guest_id}", headers=owner)
            guest_demote_blocked = await c.patch(f"{murl}/{guest_id}", json={"role": "member"}, headers=guest)

        roles = {m["id"]: m["role"] for m in added.json()}
        assert roles == {owner_id: "admin", guest_id: "member"}
        assert owner_leave_blocked.status_code == 409
        assert member_adds.status_code == 403
        assert member_removes.status_code == 403
        assert promoted.status_code == 200
        assert {m["id"]: m["role"] for m in promoted.json()}[guest_id] == "admin"
        assert admin_adds.status_code == 201
        assert removed.status_code == 204
        assert third_view.status_code == 404
        assert remove_self.status_code == 400
        assert owner_demotes.status_code == 200
        assert owner_removes.status_code == 403
        assert guest_demote_blocked.status_code == 409
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()