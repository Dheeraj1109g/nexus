import httpx

from app.core.config import get_settings
from app.modules.ai.models import EMBEDDING_DIM

BATCH_SIZE = 64


class EmbeddingError(Exception):
    pass


async def embed(texts: list[str], input_type: str) -> list[list[float]]:
    """Turn texts into vectors. input_type is "document" or "query"."""
    if not texts:
        return []
    settings = get_settings()
    key = settings.voyage_api_key.get_secret_value()
    if not key:
        raise EmbeddingError("VOYAGE_API_KEY is not set")

    vectors: list[list[float]] = []
    async with httpx.AsyncClient(timeout=30) as client:
        for start in range(0, len(texts), BATCH_SIZE):
            response = await client.post(
                f"{settings.voyage_base_url}/embeddings",
                headers={"Authorization": f"Bearer {key}"},
                json={
                    "input": texts[start:start + BATCH_SIZE],
                    "model": settings.voyage_model,
                    "input_type": input_type,
                    "output_dimension": EMBEDDING_DIM,
                },
            )
            if response.status_code != 200:
                raise EmbeddingError(
                    f"Embedding API returned {response.status_code}: {response.text[:200]}"
                )
            data = sorted(response.json()["data"], key=lambda d: d["index"])
            vectors.extend(item["embedding"] for item in data)
    return vectors