import uuid
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.auth.models import User
from app.modules.workspaces.models import Workspace
from tests.test_messages import signup

MAX = 5 * 1024 * 1024


@pytest.fixture
async def env():
    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(3)]
    workspace_id = None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1/") as c:
            owner = await signup(c, emails[0])
            guest = await signup(c, emails[1])      # workspace member, not in channel
            outsider = await signup(c, emails[2])   # not in the workspace at all
            workspace_id = (await c.post("workspaces", json={"name": "Team"}, headers=owner)).json()["id"]
            base = f"workspaces/{workspace_id}"
            invite = await c.post(f"{base}/invites", headers=owner)
            await c.post("workspaces/join", json={"token": invite.json()["token"]}, headers=guest)
            channel = (await c.post(f"{base}/channels", json={"name": "general"}, headers=owner)).json()
            yield SimpleNamespace(
                c=c, owner=owner, guest=guest, outsider=outsider,
                base=base, url=f"{base}/channels/{channel['id']}",
            )
    finally:
        async with AsyncSession(get_engine()) as session:
            if workspace_id:
                await session.execute(delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id)))
            await session.execute(delete(User).where(User.email.in_(emails)))
            await session.commit()
        await get_engine().dispose()


async def upload(env, data=b"hello", name="a.txt", who=None, url=None):
    return await env.c.post(
        f"{url or env.url}/files",
        files={"file": (name, data)},
        headers=who or env.owner,
    )


async def test_upload_returns_201_with_metadata(env):
    r = await upload(env, b"<h1>hello</h1>", "my notes.html")
    assert r.status_code == 201, r.text
    assert r.json()["file"] == {"filename": "my notes.html", "size": 14}


async def test_exactly_5mb_is_accepted(env):
    assert (await upload(env, b"x" * MAX)).status_code == 201


async def test_over_5mb_is_rejected(env):
    assert (await upload(env, b"x" * (MAX + 1))).status_code == 413


async def test_empty_file_is_rejected(env):
    assert (await upload(env, b"")).status_code == 400


async def test_upload_by_non_channel_member_is_403(env):
    assert (await upload(env, who=env.guest)).status_code == 403


async def test_download_by_non_channel_member_is_403(env):
    sent = await upload(env)
    r = await env.c.get(f"{env.url}/files/{sent.json()['id']}", headers=env.guest)
    assert r.status_code == 403


async def test_download_by_workspace_outsider_is_blocked(env):
    sent = await upload(env)
    r = await env.c.get(f"{env.url}/files/{sent.json()['id']}", headers=env.outsider)
    assert r.status_code in (403, 404)  # run once and tighten to the real code


async def test_download_bytes_are_identical(env):
    payload = bytes(range(256)) * 100
    sent = await upload(env, payload, "bin.dat")
    await env.c.post(f"{env.url}/join", headers=env.guest)
    r = await env.c.get(f"{env.url}/files/{sent.json()['id']}", headers=env.guest)
    assert r.status_code == 200
    assert r.content == payload
    assert r.headers["content-disposition"].startswith("attachment")


async def test_file_is_not_reachable_through_another_channel(env):
    sent = await upload(env)
    other = (await env.c.post(f"{env.base}/channels", json={"name": "other"}, headers=env.owner)).json()
    r = await env.c.get(f"{env.base}/channels/{other['id']}/files/{sent.json()['id']}", headers=env.owner)
    assert r.status_code == 404


async def test_text_message_id_is_not_downloadable(env):
    text = await env.c.post(f"{env.url}/messages", json={"body": "hi"}, headers=env.owner)
    r = await env.c.get(f"{env.url}/files/{text.json()['id']}", headers=env.owner)
    assert r.status_code == 404


async def test_deleted_message_file_is_404(env):
    sent = await upload(env)
    await env.c.delete(f"{env.url}/messages/{sent.json()['id']}", headers=env.owner)
    r = await env.c.get(f"{env.url}/files/{sent.json()['id']}", headers=env.owner)
    assert r.status_code == 404