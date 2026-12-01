import pytest
from httpx import ASGITransport, AsyncClient

from app.core.database import get_engine, get_session
from app.main import create_app


class BrokenSession:
    async def execute(self, *args):
        raise OSError("database down")


@pytest.mark.parametrize("broken, expected", [(False, 200), (True, 503)])
async def test_ready(broken, expected):
    app = create_app()
    if broken:
        app.dependency_overrides[get_session] = lambda: BrokenSession()

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/api/v1/health/ready")

    await get_engine().dispose()  # each test has its own event loop
    assert response.status_code == expected