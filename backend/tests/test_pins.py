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


async def test_pins():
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
            purl = f"{base}/channels/{general['id']}/pins"
            a = (await c.post(murl, json={"body": "a"}, headers=owner)).json()
            b = (await c.post(murl, json={"body": "b"}, headers=owner)).json()

            guest_pin = await c.post(f"{purl}/{a['id']}", headers=guest)
            pin_a = await c.post(f"{purl}/{a['id']}", headers=owner)
            pin_a_again = await c.post(f"{purl}/{a['id']}", headers=owner)
            pin_b = await c.post(f"{purl}/{b['id']}", headers=owner)
            missing = await c.post(f"{purl}/{uuid.uuid4()}", headers=owner)
            listed = await c.get(purl, headers=guest)

            guest_unpin = await c.delete(f"{purl}/{a['id']}", headers=guest)
            unpin_a = await c.delete(f"{purl}/{a['id']}", headers=owner)
            after_unpin = await c.get(purl, headers=guest)

            await c.delete(f"{murl}/{b['id']}", headers=owner)
            after_delete = await c.get(purl, headers=guest)
            outsider_list = await c.get(purl, headers=outsider)

        assert guest_pin.status_code == 403
        assert pin_a.status_code == 204 and pin_a_again.status_code == 204
        assert pin_b.status_code == 204
        assert missing.status_code == 404
        assert [m["body"] for m in listed.json()] == ["b", "a"]
        assert guest_unpin.status_code == 403
        assert unpin_a.status_code == 204
        assert [m["body"] for m in after_unpin.json()] == ["b"]
        assert after_delete.json() == []
        assert outsider_list.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()