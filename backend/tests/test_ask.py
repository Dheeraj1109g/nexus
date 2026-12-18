import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.ai import embeddings, llm
from app.modules.ai.indexer import index_document
from app.modules.auth.models import User
from app.modules.docs.models import Document
from app.modules.workspaces.models import Workspace


async def fake_embed(texts, input_type):
    return [[1.0] + [0.0] * 1023 for _ in texts]


async def signup(client, email):
    creds = {"email": email, "password": "test-pass-123"}
    await client.post("auth/register", json={**creds, "display_name": "T"})
    login = await client.post("auth/login", json=creds)
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


async def cleanup(emails, workspace_ids):
    async with AsyncSession(get_engine()) as session:
        for workspace_id in workspace_ids:
            await session.execute(
                delete(Workspace).where(Workspace.id == uuid.UUID(workspace_id))
            )
        await session.execute(delete(User).where(User.email.in_(emails)))
        await session.commit()
    await get_engine().dispose()


async def test_ask_answers_with_sources_and_blocks_outsiders(monkeypatch):
    monkeypatch.setattr(embeddings, "embed", fake_embed)
    llm_calls = []

    async def fake_answer(question, passages):
        llm_calls.append((question, passages))
        return "Fake answer"

    monkeypatch.setattr(llm, "answer", fake_answer)

    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_ids = []
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test/api/v1/"
        ) as c:
            owner = await signup(c, emails[0])
            outsider = await signup(c, emails[1])
            workspace_id = (
                await c.post("workspaces", json={"name": "Team"}, headers=owner)
            ).json()["id"]
            workspace_ids.append(workspace_id)
            base = f"workspaces/{workspace_id}"

            empty = await c.post(f"{base}/ask", json={"question": "anything?"}, headers=owner)
            calls_after_empty = len(llm_calls)

            doc_id = (
                await c.post(
                    f"{base}/docs",
                    json={"title": "Plan", "content": "launch is in March"},
                    headers=owner,
                )
            ).json()["id"]
            async with AsyncSession(get_engine(), expire_on_commit=False) as session:
                await index_document(session, await session.get(Document, uuid.UUID(doc_id)))

            ok = await c.post(f"{base}/ask", json={"question": "When is launch?"}, headers=owner)
            blocked = await c.post(
                f"{base}/ask", json={"question": "When is launch?"}, headers=outsider
            )
            blank = await c.post(f"{base}/ask", json={"question": ""}, headers=owner)

        assert empty.status_code == 200
        assert calls_after_empty == 0  # nothing indexed, so the model was never called
        assert ok.status_code == 200
        assert ok.json()["answer"] == "Fake answer"
        assert ok.json()["sources"] == [{"document_id": doc_id, "title": "Plan"}]
        assert blocked.status_code in (403, 404)
        assert len(llm_calls) == 1  # the outsider's request never reached the model
        assert blank.status_code == 422
    finally:
        await cleanup(emails, workspace_ids)