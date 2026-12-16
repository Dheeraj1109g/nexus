import json
from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

from app.modules.ai import embeddings


def _settings(key="test-key"):
    return SimpleNamespace(
        voyage_api_key=SecretStr(key), voyage_base_url="http://fake/v1", voyage_model="m"
    )


async def test_embed_batches_and_keeps_order(monkeypatch):
    calls = []

    def handler(request):
        body = json.loads(request.content)
        calls.append(body)
        data = [
            {"index": i, "embedding": [float(len(t))] * 1024}
            for i, t in enumerate(body["input"])
        ]
        return httpx.Response(200, json={"data": list(reversed(data))})

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        embeddings.httpx,
        "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw),
    )
    monkeypatch.setattr(embeddings, "get_settings", _settings)

    texts = ["a" * (i + 1) for i in range(70)]
    vectors = await embeddings.embed(texts, "document")

    assert len(calls) == 2
    assert calls[0]["input_type"] == "document"
    assert calls[0]["output_dimension"] == 1024
    assert [v[0] for v in vectors] == [float(len(t)) for t in texts]


async def test_missing_key_raises(monkeypatch):
    monkeypatch.setattr(embeddings, "get_settings", lambda: _settings(key=""))
    with pytest.raises(embeddings.EmbeddingError):
        await embeddings.embed(["hello"], "query")