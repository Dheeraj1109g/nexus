import pytest

from app.core.redis import get_redis


@pytest.fixture(autouse=True)
async def close_redis():  # each test has its own event loop
    yield
    await get_redis().aclose()
    get_redis.cache_clear()