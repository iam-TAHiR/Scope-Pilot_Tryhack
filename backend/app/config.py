"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    app_name: str = "ScopePilot API"
    app_env: str = "development"
    secret_key: str = "dev-insecure-change-me-in-production-32chars"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days

    # Database: defaults to local SQLite; override with PostgreSQL (Supabase/Neon) in production
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'scopepilot.db').as_posix()}"

    # Comma-separated CORS origins
    cors_origins: str = (
        "http://localhost:3000,http://localhost:5173,http://localhost:5500,"
        "http://127.0.0.1:5500,http://localhost:8000,http://127.0.0.1:8000"
    )

    # Server-side LLM configuration (never exposed to browser)
    llm_provider: str = "groq"  # groq | openai | custom | disabled
    llm_api_key: str = ""
    llm_model: str = "openai/gpt-oss-120b"
    llm_fallback_models: str = "openai/gpt-oss-20b"
    llm_base_url: str = ""
    llm_timeout_seconds: int = 25

    # Demo account toggle (allows judge sandbox login while keeping user isolation)
    enable_demo_account: bool = True

    # Optional external path override for market-grounded benchmark configuration
    benchmark_config_path: str = ""

    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def normalized_database_url(self) -> str:
        """Normalize postgres:// or postgresql:// URLs to use psycopg3 driver."""
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://"):]
        if url.startswith("postgresql://") and "+psycopg" not in url and "+psycopg2" not in url:
            return "postgresql+psycopg://" + url[len("postgresql://"):]
        return url

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        if self.app_env.lower() == "production":
            prod_origins = [o for o in origins if o != "*"]
            return prod_origins or ["https://scopepilot.netlify.app"]
        return origins or ["http://localhost:8000"]

    @property
    def is_llm_configured(self) -> bool:
        return (
            self.llm_provider.lower() != "disabled"
            and bool(self.llm_api_key.strip())
            and "replace-with" not in self.llm_api_key.lower()
        )

    @property
    def llm_candidate_models(self) -> List[str]:
        """Ordered unique list starting with configured llm_model, followed by provider fallbacks on 404."""
        candidates = [self.llm_model.strip()] if self.llm_model.strip() else []
        if self.llm_provider.lower().strip() == "groq":
            for m in self.llm_fallback_models.split(","):
                m_clean = m.strip()
                if m_clean and m_clean not in candidates:
                    candidates.append(m_clean)
        return candidates or ["openai/gpt-oss-120b"]

    def validate_production_readiness(self) -> None:
        """Fail fast in production if insecure defaults or ephemeral SQLite are configured."""
        if self.app_env.lower() != "production":
            return
        insecure_prefixes = ("dev-insecure", "replace-with", "changeme", "secret")
        key = self.secret_key.strip()
        if len(key) < 32 or any(key.lower().startswith(p) for p in insecure_prefixes):
            raise RuntimeError(
                "Production startup blocked: SECRET_KEY must be a strong random string of at least 32 characters."
            )
        if self.normalized_database_url.startswith("sqlite"):
            raise RuntimeError(
                "Production startup blocked: DATABASE_URL must point to PostgreSQL, not SQLite."
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()
