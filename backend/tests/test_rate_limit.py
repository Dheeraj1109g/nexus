import uuid

from httpx import ASGITransport, AsyncClient

from app.core.database import get_engine
from app.main import app


async def test_login_rate_limit():
    creds = {"email": f"{uuid.uuid4().hex}@example.com", "password": "wrong-pass"}
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            codes = [
                (await c.post("/api/v1/auth/login", json=creds)).status_code
                for _ in range(6)
            ]
        assert codes == [401] * 5 + [429]
    finally:
        await get_engine().dispose()