import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_engine
from app.main import app
from app.modules.ai import embeddings, llm
from app.modules.auth.models import User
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


async def test_reindex_status_semantic_search_and_multiturn_ask(monkeypatch):
    monkeypatch.setattr(embeddings, "embed", fake_embed)
    captured = []

    async def fake_answer(question, passages, history=None):
        captured.append((question, passages, history))
        return "Follow-up answer"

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

            # Suppress background indexing during creation so we can test /ai/reindex explicitly
            async def noop_bg(doc_id):
                return None

            monkeypatch.setattr("app.modules.docs.router.reindex_in_background", noop_bg)

            doc = (
                await c.post(
                    f"{base}/docs",
                    json={"title": "Roadmap", "content": "Q1 launch target is March"},
                    headers=owner,
                )
            ).json()
            await c.post(f"{base}/docs", json={"title": "Empty", "content": ""}, headers=owner)

            before_status = (await c.get(f"{base}/ai/status", headers=owner)).json()
            assert before_status == {
                "total_documents": 2,
                "indexed_documents": 0,
                "total_chunks": 0,
            }

            reindexed = (await c.post(f"{base}/ai/reindex", headers=owner)).json()
            assert reindexed == {
                "indexed_documents": 1,
                "total_chunks": 1,
                "skipped_documents": 1,
            }

            # Second reindex without force skips up-to-date doc
            reindexed_again = (await c.post(f"{base}/ai/reindex", headers=owner)).json()
            assert reindexed_again == {
                "indexed_documents": 0,
                "total_chunks": 1,
                "skipped_documents": 2,
            }

            # Force reindex re-processes the non-empty doc
            reindexed_force = (
                await c.post(f"{base}/ai/reindex?force=true", headers=owner)
            ).json()
            assert reindexed_force == {
                "indexed_documents": 1,
                "total_chunks": 1,
                "skipped_documents": 1,
            }

            after_status = (await c.get(f"{base}/ai/status", headers=owner)).json()
            assert after_status == {
                "total_documents": 2,
                "indexed_documents": 1,
                "total_chunks": 1,
            }

            search_res = await c.get(f"{base}/ai/search?q=launch", headers=owner)
            assert search_res.status_code == 200
            hits = search_res.json()["results"]
            assert len(hits) == 1
            assert hits[0]["document_id"] == doc["id"]
            assert hits[0]["title"] == "Roadmap"
            assert "March" in hits[0]["snippet"]
            assert hits[0]["score"] == 1.0

            short_q = await c.get(f"{base}/ai/search?q=a", headers=owner)
            assert short_q.status_code == 422

            outsider_search = await c.get(f"{base}/ai/search?q=launch", headers=outsider)
            outsider_status = await c.get(f"{base}/ai/status", headers=outsider)
            outsider_reindex = await c.post(f"{base}/ai/reindex", headers=outsider)
            assert outsider_search.status_code in (403, 404)
            assert outsider_status.status_code in (403, 404)
            assert outsider_reindex.status_code in (403, 404)

            ask_res = await c.post(
                f"{base}/ask",
                json={
                    "question": "Which month again?",
                    "history": [
                        {"role": "user", "text": "When is Q1 launch?"},
                        {"role": "assistant", "text": "March."},
                    ],
                },
                headers=owner,
            )
            assert ask_res.status_code == 200
            assert ask_res.json()["answer"] == "Follow-up answer"
            assert ask_res.json()["sources"] == [{"document_id": doc["id"], "title": "Roadmap"}]
            assert captured[0][2] == [
                ("user", "When is Q1 launch?"),
                ("assistant", "March."),
            ]
    finally:
        await cleanup(emails, workspace_ids)


async def test_reindex_returns_502_on_embedding_error(monkeypatch):
    async def boom(texts, input_type):
        raise embeddings.EmbeddingError("down")

    monkeypatch.setattr(embeddings, "embed", boom)

    emails = [f"{uuid.uuid4().hex}@example.com"]
    workspace_ids = []
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test/api/v1/"
        ) as c:
            owner = await signup(c, emails[0])
            workspace_id = (
                await c.post("workspaces", json={"name": "Team"}, headers=owner)
            ).json()["id"]
            workspace_ids.append(workspace_id)
            base = f"workspaces/{workspace_id}"

            await c.post(
                f"{base}/docs",
                json={"title": "Note", "content": "some text"},
                headers=owner,
            )
            res = await c.post(f"{base}/ai/reindex", headers=owner)
            assert res.status_code == 502
    finally:
        await cleanup(emails, workspace_ids)


async def test_universal_ask_all_covers_tasks_projects_notes_and_excludes_chats(monkeypatch):
    monkeypatch.setattr(embeddings, "embed", fake_embed)
    contexts = []

    async def fake_answer_workspace(question, context_text, history=None):
        contexts.append((question, context_text, history))
        return "All-features answer"

    monkeypatch.setattr(llm, "answer_workspace", fake_answer_workspace)

    emails = [f"{uuid.uuid4().hex}@example.com" for _ in range(2)]
    workspace_ids = []
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test/api/v1/"
        ) as c:
            owner = await signup(c, emails[0])
            guest = await signup(c, emails[1])

            ws = (await c.post("workspaces", json={"name": "Alpha"}, headers=owner)).json()
            workspace_id = ws["id"]
            workspace_ids.append(workspace_id)
            base = f"workspaces/{workspace_id}"

            inv = (await c.post(f"{base}/invites", headers=owner)).json()["token"]
            await c.post("workspaces/join", json={"token": inv}, headers=guest)

            # Public & private channel messages (must NEVER be sent to AI)
            pub = (await c.post(f"{base}/channels", json={"name": "general"}, headers=owner)).json()
            await c.post(
                f"{base}/channels/{pub['id']}/messages",
                json={"body": "PUBLIC_CHAT_MESSAGE_XYZ"},
                headers=owner,
            )

            priv = (
                await c.post(
                    f"{base}/channels",
                    json={"name": "secret-ops", "is_private": True},
                    headers=owner,
                )
            ).json()
            await c.post(
                f"{base}/channels/{priv['id']}/messages",
                json={"body": "TOP_SECRET_CODENAME_42"},
                headers=owner,
            )

            # Project + task + comment
            proj = (await c.post(f"{base}/projects", json={"name": "Release"}, headers=owner)).json()
            task = (
                await c.post(
                    f"{base}/projects/{proj['id']}/tasks",
                    json={"title": "Verify SSL cert", "priority": "high"},
                    headers=owner,
                )
            ).json()
            await c.post(
                f"{base}/projects/{proj['id']}/tasks/{task['id']}/comments",
                json={"body": "Renewing via certbot"},
                headers=owner,
            )

            # Note
            await c.post(
                f"{base}/docs",
                json={"title": "Runbook", "content": "Restart uvicorn after config change"},
                headers=owner,
            )

            # Owner workspace-wide ask-all sees tasks, comments, notes — NEVER chats
            res_owner = await c.post(
                f"{base}/ai/ask-all",
                json={"question": "What tasks and notes exist?"},
                headers=owner,
            )
            assert res_owner.status_code == 200
            assert res_owner.json()["answer"] == "All-features answer"
            owner_ctx = contexts[0][1]
            assert "Verify SSL cert" in owner_ctx
            assert "Renewing via certbot" in owner_ctx
            assert "Runbook" in owner_ctx
            assert "PUBLIC_CHAT_MESSAGE_XYZ" not in owner_ctx
            assert "TOP_SECRET_CODENAME_42" not in owner_ctx

            # Guest global /ai/ask also excludes all chats
            res_guest = await c.post(
                "ai/ask",
                json={"question": "What is happening across everything?"},
                headers=guest,
            )
            assert res_guest.status_code == 200
            guest_ctx = contexts[1][1]
            assert "Verify SSL cert" in guest_ctx
            assert "Runbook" in guest_ctx
            assert "PUBLIC_CHAT_MESSAGE_XYZ" not in guest_ctx
            assert "TOP_SECRET_CODENAME_42" not in guest_ctx
    finally:
        await cleanup(emails, workspace_ids)
