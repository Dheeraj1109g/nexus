import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.ai import embeddings
from app.modules.ai.indexer import reindex_in_background
from app.modules.ai.models import DocChunk
from app.modules.auth.models import User
from app.modules.workspaces.models import Workspace

WORDS_500 = " ".join(f"w{i}" for i in range(500))  # 3 chunks


@pytest.fixture
async def env(monkeypatch):
    async def fake_embed(texts, input_type):
        return [[0.0] * 1024 for _ in texts]

    monkeypatch.setattr(embeddings, "embed", fake_embed)

    email = f"{uuid.uuid4().hex}@example.com"
    creds = {"email": email, "password": "test-pass-123"}
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test/api/v1/"
    ) as c:
        await c.post("auth/register", json={**creds, "display_name": "T"})
        login = await c.post("auth/login", json=creds)
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
        workspace_id = (
            await c.post("workspaces", json={"name": "Team"}, headers=headers)
        ).json()["id"]
        doc_id = (
            await c.post(
                f"workspaces/{workspace_id}/docs",
                json={"title": "Plan", "content": WORDS_500},
                headers=headers,
            )
        ).json()["id"]

    yield uuid.UUID(doc_id)

    async with AsyncSession(get_engine()) as session:
        await session.execute(
            delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id))
        )
        await session.execute(delete(User).where(User.email == email))
        await session.commit()
    await get_engine().dispose()


async def count_chunks(doc_id):
    async with AsyncSession(get_engine()) as session:
        return await session.scalar(
            select(func.count())
            .select_from(DocChunk)
            .where(DocChunk.document_id == doc_id)
        )


async def test_reindex_builds_chunks(env):
    await reindex_in_background(env)

    assert await count_chunks(env) == 3


async def test_missing_document_is_quiet(env):
    before = await count_chunks(env)
    missing_id = uuid.uuid4()
    await reindex_in_background(missing_id)  # must not raise

    assert await count_chunks(missing_id) == 0
    assert await count_chunks(env) == before


async def test_embedding_failure_is_swallowed_and_keeps_old_chunks(env, monkeypatch):
    await reindex_in_background(env)
    assert await count_chunks(env) == 3

    async def boom(texts, input_type):
        raise embeddings.EmbeddingError("down")

    monkeypatch.setattr(embeddings, "embed", boom)
    await reindex_in_background(env)  # must not raise

    assert await count_chunks(env) == 3