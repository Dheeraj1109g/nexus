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


async def test_comments():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            outsider = await signup(c, emails[1])
            ws = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = ws.json()["id"]
            projects = f"workspaces/{workspace_id}/projects"
            project = await c.post(projects, json={"name": "P"}, headers=owner)
            tasks = f"{projects}/{project.json()['id']}/tasks"
            task = await c.post(tasks, json={"title": "T"}, headers=owner)
            url = f"{tasks}/{task.json()['id']}/comments"

            created = await c.post(url, json={"body": "Hello"}, headers=owner)
            blank = await c.post(url, json={"body": "   "}, headers=owner)
            listed = await c.get(url, headers=owner)
            blocked = await c.get(url, headers=outsider)
            missing = await c.get(f"{tasks}/{uuid.uuid4()}/comments", headers=owner)

        assert created.status_code == 201
        assert blank.status_code == 422
        assert [x["body"] for x in listed.json()] == ["Hello"]
        assert blocked.status_code == 404
        assert missing.status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()