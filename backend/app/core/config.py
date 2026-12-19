from functools import lru_cache
from pathlib import Path
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    jwt_secret: SecretStr = Field(min_length=32)
    access_token_minutes: int = 15
    refresh_token_days: int = 7
    cookie_secure: bool = True
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")
    google_client_id: str = ""

    database_url: str  # required: fails if missing
    redis_url: str = "redis://127.0.0.1:16379/0"
    login_limit: int = 5
    login_window_seconds: int = 60
    voyage_api_key: SecretStr = SecretStr("")
    voyage_model: str = "voyage-4-lite"
    voyage_base_url: str = "https://api.voyageai.com/v1"
    gemini_api_key: SecretStr = SecretStr("")
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    cors_origins: str = "http://localhost:5173,https://nexus-1-i4ab.onrender.com"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

@lru_cache  # build once, then reuse
def get_settings() -> Settings:
    return Settings()