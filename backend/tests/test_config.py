from app.core.config import Settings


def test_database_url_from_env(monkeypatch):
    url = "postgresql+asyncpg://u:p@localhost:5432/test"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("JWT_SECRET", "x" * 32)
    assert Settings(_env_file=None).database_url == url


def test_cors_origins_parsing(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://u:p@localhost:5432/test")
    monkeypatch.setenv("JWT_SECRET", "x" * 32)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173, https://app.example.com ")
    assert Settings(_env_file=None).cors_origin_list == [
        "http://localhost:5173",
        "https://app.example.com",
    ]
