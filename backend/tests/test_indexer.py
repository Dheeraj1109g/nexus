import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.ai import embeddings
from app.modules.ai.indexer import index_document
from app.modules.ai.models import DocChunk
from app.modules.auth.models import User
from app.modules.docs.models import Document
from app.modules.workspaces.models import Workspace

WORDS_500 = " ".join(f"w{i}" for i in range(500))  # 3 chunks at 200 words, 40 overlap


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


def open_session():
    return AsyncSession(get_engine(), expire_on_commit=False)


async def count_chunks(session, doc_id):
    return await session.scalar(
        select(func.count()).select_from(DocChunk).where(DocChunk.document_id == doc_id)
    )


async def test_index_once_stores_ordered_chunks(env):
    async with open_session() as session:
        doc = await session.get(Document, env)
        stored = await index_document(session, doc)
        rows = (
            await session.scalars(
                select(DocChunk)
                .where(DocChunk.document_id == env)
                .order_by(DocChunk.chunk_index)
            )
        ).all()

        assert stored == 3
        assert [r.chunk_index for r in rows] == [0, 1, 2]
        assert all(r.workspace_id == doc.workspace_id for r in rows)
        assert all(r.doc_version == doc.version for r in rows)


async def test_index_twice_replaces_chunks(env):
    async with open_session() as session:
        doc = await session.get(Document, env)
        await index_document(session, doc)
        await index_document(session, doc)

        assert await count_chunks(session, env) == 3


async def test_empty_content_removes_chunks(env):
    async with open_session() as session:
        doc = await session.get(Document, env)
        await index_document(session, doc)
        assert await count_chunks(session, env) == 3

        doc.content = ""
        await session.commit()
        stored = await index_document(session, doc)

        assert stored == 0
        assert await count_chunks(session, env) == 0