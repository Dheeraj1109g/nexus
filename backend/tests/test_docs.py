import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.auth.models import User
from app.modules.workspaces.models import Workspace


async def signup(client, email):
    creds = {"email": email, "password": "test-pass-123"}
    await client.post("auth/register", json={**creds, "display_name": "T"})
    response = await client.post("auth/login", json=creds)
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def join(client, owner, guest, workspace_id):
    token = (
        await client.post(f"workspaces/{workspace_id}/invites", headers=owner)
    ).json()["token"]
    await client.post("workspaces/join", json={"token": token}, headers=guest)


async def cleanup(emails, workspace_ids):
    async with AsyncSession(get_engine()) as session:
        for workspace_id in workspace_ids:
            await session.execute(
                delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id))
            )
        await session.execute(delete(User).where(User.email.in_(emails)))
        await session.commit()
    await get_engine().dispose()


async def test_create_list_open_edit():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(1)]
    workspace_ids = []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            workspace_id = (
                await c.post("workspaces", json={"name": "Team"}, headers=owner)
            ).json()["id"]
            workspace_ids.append(workspace_id)
            base = f"workspaces/{workspace_id}/docs"

            created = await c.post(base, json={"title": "Plan", "content": "hello"}, headers=owner)
            doc_id = created.json()["id"]
            listed = await c.get(base, headers=owner)
            opened = await c.get(f"{base}/{doc_id}", headers=owner)
            edited = await c.patch(f"{base}/{doc_id}", json={"content": "changed"}, headers=owner)
            empty_title = await c.post(base, json={"title": ""}, headers=owner)
            anonymous = await c.get(base)

        assert created.status_code == 201
        assert [d["title"] for d in listed.json()] == ["Plan"]
        assert "content" not in listed.json()[0]
        assert opened.json()["content"] == "hello"
        assert edited.json()["content"] == "changed"
        assert edited.json()["title"] == "Plan"
        assert empty_title.status_code == 422
        assert anonymous.status_code == 401
    finally:
        await cleanup(emails, workspace_ids)


async def test_outsider_blocked():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_ids = []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            outsider = await signup(c, emails[1])
            workspace_id = (
                await c.post("workspaces", json={"name": "Team"}, headers=owner)
            ).json()["id"]
            workspace_ids.append(workspace_id)
            base = f"workspaces/{workspace_id}/docs"
            doc_id = (
                await c.post(base, json={"title": "Secret"}, headers=owner)
            ).json()["id"]

            listed = await c.get(base, headers=outsider)
            opened = await c.get(f"{base}/{doc_id}", headers=outsider)
            created = await c.post(base, json={"title": "Nope"}, headers=outsider)
            edited = await c.patch(f"{base}/{doc_id}", json={"title": "x"}, headers=outsider)
            deleted = await c.delete(f"{base}/{doc_id}", headers=outsider)

        for response in (listed, opened, created, edited, deleted):
            assert response.status_code == 404
    finally:
        await cleanup(emails, workspace_ids)


async def test_delete_rules():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_ids = []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            guest = await signup(c, emails[1])
            workspace_id = (
                await c.post("workspaces", json={"name": "Team"}, headers=owner)
            ).json()["id"]
            workspace_ids.append(workspace_id)
            await join(c, owner, guest, workspace_id)
            base = f"workspaces/{workspace_id}/docs"

            owner_doc = (await c.post(base, json={"title": "Owner's"}, headers=owner)).json()["id"]
            guest_doc = (await c.post(base, json={"title": "Guest's"}, headers=guest)).json()["id"]

            guest_edits_owner_doc = await c.patch(
                f"{base}/{owner_doc}", json={"content": "shared"}, headers=guest
            )
            guest_deletes_owner_doc = await c.delete(f"{base}/{owner_doc}", headers=guest)
            guest_deletes_own = await c.delete(f"{base}/{guest_doc}", headers=guest)
            owner_deletes_own = await c.delete(f"{base}/{owner_doc}", headers=owner)
            gone = await c.get(f"{base}/{owner_doc}", headers=owner)

        assert guest_edits_owner_doc.status_code == 200
        assert guest_deletes_owner_doc.status_code == 403
        assert guest_deletes_own.status_code == 204
        assert owner_deletes_own.status_code == 204
        assert gone.status_code == 404
    finally:
        await cleanup(emails, workspace_ids)


async def test_owner_can_delete_members_doc():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_ids = []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            guest = await signup(c, emails[1])
            workspace_id = (
                await c.post("workspaces", json={"name": "Team"}, headers=owner)
            ).json()["id"]
            workspace_ids.append(workspace_id)
            await join(c, owner, guest, workspace_id)
            base = f"workspaces/{workspace_id}/docs"

            guest_doc = (await c.post(base, json={"title": "Guest's"}, headers=guest)).json()["id"]
            deleted = await c.delete(f"{base}/{guest_doc}", headers=owner)

        assert deleted.status_code == 204
    finally:
        await cleanup(emails, workspace_ids)


async def test_document_stays_in_its_workspace():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(1)]
    workspace_ids = []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            first_ws = await c.post("workspaces", json={"name": "A"}, headers=owner)
            second_ws = await c.post("workspaces", json={"name": "B"}, headers=owner)
            first = first_ws.json()["id"]
            second = second_ws.json()["id"]
            workspace_ids.extend([first, second])

            created = await c.post(
                f"workspaces/{first}/docs", json={"title": "In A"}, headers=owner
            )
            doc_id = created.json()["id"]
            wrong_open = await c.get(f"workspaces/{second}/docs/{doc_id}", headers=owner)
            wrong_edit = await c.patch(
                f"workspaces/{second}/docs/{doc_id}", json={"title": "x"}, headers=owner
            )
            list_b = await c.get(f"workspaces/{second}/docs", headers=owner)

        assert wrong_open.status_code == 404
        assert wrong_edit.status_code == 404
        assert list_b.json() == []
    finally:
        await cleanup(emails, workspace_ids)
        
async def test_version_conflict():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(1)]
    workspace_ids = []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            ws = await c.post("workspaces", json={"name": "Team"}, headers=owner)
            workspace_id = ws.json()["id"]
            workspace_ids.append(workspace_id)
            base = f"workspaces/{workspace_id}/docs"

            created = await c.post(base, json={"title": "Plan", "content": "a"}, headers=owner)
            doc_id = created.json()["id"]
            first = await c.patch(
                f"{base}/{doc_id}", json={"content": "b", "base_version": 1}, headers=owner
            )
            stale = await c.patch(
                f"{base}/{doc_id}", json={"content": "c", "base_version": 1}, headers=owner
            )
            fresh = await c.patch(
                f"{base}/{doc_id}", json={"content": "d", "base_version": 2}, headers=owner
            )
            unchecked = await c.patch(
                f"{base}/{doc_id}", json={"content": "e"}, headers=owner
            )
            final = await c.get(f"{base}/{doc_id}", headers=owner)

        assert created.json()["version"] == 1
        assert first.status_code == 200
        assert first.json()["version"] == 2
        assert stale.status_code == 409
        assert fresh.json()["version"] == 3
        assert unchecked.json()["version"] == 4
        assert final.json()["content"] == "e"
    finally:
        await cleanup(emails, workspace_ids)