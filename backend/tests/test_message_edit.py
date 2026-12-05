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


async def test_edit_and_delete():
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

            sent = (await c.post(murl, json={"body": "first"}, headers=owner)).json()
            keep = (await c.post(murl, json={"body": "keep"}, headers=owner)).json()
            item = f"{murl}/{sent['id']}"

            edited = await c.patch(item, json={"body": "  fixed  "}, headers=owner)
            other_edit = await c.patch(item, json={"body": "hack"}, headers=guest)
            other_delete = await c.delete(item, headers=guest)
            empty = await c.patch(item, json={"body": "   "}, headers=owner)
            outsider_edit = await c.patch(item, json={"body": "x"}, headers=outsider)

            deleted = await c.delete(item, headers=owner)
            history = await c.get(murl, headers=guest)
            edit_deleted = await c.patch(item, json={"body": "again"}, headers=owner)
            delete_again = await c.delete(item, headers=owner)
            cursor_ok = await c.get(murl, params={"before": keep["id"]}, headers=guest)

        assert edited.status_code == 200
        assert edited.json()["body"] == "fixed" and edited.json()["edited_at"] is not None
        assert other_edit.status_code == 403
        assert other_delete.status_code == 403
        assert empty.status_code == 422
        assert outsider_edit.status_code == 404
        assert deleted.status_code == 204
        assert [m["body"] for m in history.json()] == ["keep"]
        assert edit_deleted.status_code == 404
        assert delete_again.status_code == 404
        assert cursor_ok.status_code == 200 and cursor_ok.json() == []
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()