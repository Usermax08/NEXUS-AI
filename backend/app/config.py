"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed configuration for NEXUS AI backend."""

    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parents[1] / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "NEXUS AI Incident Response API"
    app_env: str = "development"
    log_level: str = "INFO"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    database_path: str = "./data/nexus.db"

    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    groq_timeout_seconds: int = 30

    hindsight_base_url: str = ""
    hindsight_api_key: str = ""
    hindsight_bank_id: str = "nexus-incidents"
    hindsight_timeout_seconds: int = 20

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def resolved_database_path(self) -> Path:
        path = Path(self.database_path)
        if not path.is_absolute():
            return Path(__file__).resolve().parents[1] / path
        return path

    @property
    def is_groq_configured(self) -> bool:
        return bool(self.groq_api_key.strip())

    @property
    def is_hindsight_configured(self) -> bool:
        return bool(self.hindsight_base_url.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
