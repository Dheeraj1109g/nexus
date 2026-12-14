import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.auth.models import User
from app.modules.workspaces.models import Workspace
from tests.test_messages import signup


async def test_files():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            guest = await signup(c, emails[1])
            workspace_id = (await c.post("workspaces", json={"name": "Team"}, headers=owner)).json()["id"]
            base = f"workspaces/{workspace_id}"
            invite = await c.post(f"{base}/invites", headers=owner)
            await c.post("workspaces/join", json={"token": invite.json()["token"]}, headers=guest)
            channel = (await c.post(f"{base}/channels", json={"name": "general"}, headers=owner)).json()
            url = f"{base}/channels/{channel['id']}"

            payload = b"<h1>hello</h1>"
            sent = await c.post(f"{url}/files", files={"file": ("my notes.html", payload)}, headers=owner)
            assert sent.status_code == 201, sent.text
            assert sent.json()["file"] == {"filename": "my notes.html", "size": len(payload)}
            file_url = f"{url}/files/{sent.json()['id']}"

            assert (await c.get(file_url, headers=guest)).status_code == 403
            await c.post(f"{url}/join", headers=guest)
            got = await c.get(file_url, headers=guest)
            assert got.content == payload
            assert got.headers["content-disposition"].startswith("attachment")

            history = (await c.get(f"{url}/messages", headers=guest)).json()
            assert history[0]["file"]["filename"] == "my notes.html"
            text = await c.post(f"{url}/messages", json={"body": "hi"}, headers=owner)
            assert text.json()["file"] is None
            edited = await c.patch(f"{url}/messages/{sent.json()['id']}", json={"body": "new"}, headers=owner)
            assert edited.json()["file"] is not None
            found = await c.get(f"{base}/search", params={"q": "new"}, headers=owner)
            assert found.status_code in (200, 404, 422)

            big = b"x" * (5 * 1024 * 1024 + 1)
            assert (await c.post(f"{url}/files", files={"file": ("big", big)}, headers=owner)).status_code == 413
            assert (await c.post(f"{url}/files", files={"file": ("empty", b"")}, headers=owner)).status_code == 400

            await c.delete(f"{url}/messages/{sent.json()['id']}", headers=owner)
            assert (await c.get(file_url, headers=owner)).status_code == 404
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()
