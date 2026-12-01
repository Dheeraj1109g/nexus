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


async def test_tasks():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            _, owner = await signup(c, emails[0])
            guest_id, guest = await signup(c, emails[1])
            ws = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = ws.json()["id"]
            base = f"workspaces/{workspace_id}"
            project = await c.post(f"{base}/projects", json={"name": "P"}, headers=owner)
            url = f"{base}/projects/{project.json()['id']}/tasks"
            body = {"title": "Write docs", "assignee_id": guest_id}

            too_early = await c.post(url, json=body, headers=owner)
            invite = await c.post(f"{base}/invites", headers=owner)
            await c.post("workspaces/join", json={"token": invite.json()["token"]}, headers=guest)
            created = await c.post(url, json=body, headers=owner)
            task_url = f"{url}/{created.json()['id']}"
            done = await c.patch(task_url, json={"status": "done"}, headers=guest)
            null_title = await c.patch(task_url, json={"title": None}, headers=owner)
            found = await c.get(url, params={"status": "done", "q": "docs"}, headers=owner)
            await c.delete(f"{base}/members/{guest_id}", headers=owner)
            after = await c.get(url, headers=owner)

        assert too_early.status_code == 422
        assert created.status_code == 201
        assert done.json()["assignee_id"] == guest_id  # unchanged by PATCH
        assert null_title.status_code == 422
        assert len(found.json()) == 1
        assert after.json()[0]["assignee_id"] is None
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()