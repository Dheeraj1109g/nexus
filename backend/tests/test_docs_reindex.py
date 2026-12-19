import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.auth.models import User
from app.modules.workspaces.models import Workspace


async def test_only_content_edits_trigger_reindex(monkeypatch):
    calls = []

    async def spy(document_id):
        calls.append(document_id)

    monkeypatch.setattr("app.modules.docs.router.reindex_in_background", spy)

    email = f"{uuid.uuid4().hex}@example.com"
    creds = {"email": email, "password": "test-pass-123"}
    workspace_id = None
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test/api/v1/"
        ) as c:
            await c.post("auth/register", json={**creds, "display_name": "T"})
            login = await c.post("auth/login", json=creds)
            headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
            workspace_id = (
                await c.post("workspaces", json={"name": "Team"}, headers=headers)
            ).json()["id"]
            base = f"workspaces/{workspace_id}/docs"
            doc_id = (
                await c.post(base, json={"title": "Plan", "content": "a"}, headers=headers)
            ).json()["id"]
            calls.clear()  # ignore initial create-time index call

            content_edit = await c.patch(
                f"{base}/{doc_id}", json={"content": "new text"}, headers=headers
            )
            after_content = list(calls)
            title_edit = await c.patch(
                f"{base}/{doc_id}", json={"title": "New title"}, headers=headers
            )

        assert content_edit.status_code == 200
        assert title_edit.status_code == 200
        assert after_content == [uuid.UUID(doc_id)]
        assert calls == [uuid.UUID(doc_id)]  # the title edit added nothing
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(
                    delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id))
                )
            await session.execute(delete(User).where(User.email == email))
            await session.commit()
        await get_engine().dispose()