import os
import logging
from pathlib import Path
from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    # Core Database & Security
    DATABASE_URL: str = "postgresql+psycopg://postgres:6789@localhost:5432/datavyn_db"
    SECRET_KEY: str = ""
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15  # Short-lived access token; refresh cookie restores sessions
    TRUSTED_PROXY_IPS: List[str] = []

    # Optional SMTP Email Configuration (for password reset & verification emails)
    SMTP_HOST: Optional[str] = None
    SMTP_PORT: int = 587
    SMTP_USER: Optional[str] = None
    SMTP_PASSWORD: Optional[str] = None
    SMTP_FROM_EMAIL: Optional[str] = None
    SMTP_USE_TLS: bool = True

    # Cryptographic Model Artifact Signing & Rotation
    ARTIFACT_SIGNING_KEY: Optional[str] = None
    ARTIFACT_SIGNING_KEY_ID: str = "v1"
    ARTIFACT_SIGNING_KEYS_PREVIOUS: List[str] = []

    # Environment & Diagnostics
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    ENFORCE_PLAN_LIMITS: bool = True
    ALLOW_SIGNUPS: bool = True
    REQUIRE_EMAIL_VERIFICATION: bool = True
    MAX_USER_STORAGE_MB: int = 250
    AI_GLOBAL_DAILY_REQUEST_CAP: int = 1000
    AI_GLOBAL_DAILY_SPEND_CAP_USD: float = 5.0
    SENTRY_DSN: Optional[str] = None
    SUPPORT_EMAIL: str = "support@sightloom.ai"
    FRONTEND_BASE_URL: Optional[str] = None

    # CORS Configuration
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:3000"
    ]

    # OAuth Provider Configuration
    GOOGLE_CLIENT_ID: Optional[str] = None
    GOOGLE_CLIENT_SECRET: Optional[str] = None
    GOOGLE_REDIRECT_URI: Optional[str] = None
    GITHUB_CLIENT_ID: Optional[str] = None
    GITHUB_CLIENT_SECRET: Optional[str] = None
    GITHUB_REDIRECT_URI: Optional[str] = None
    OAUTH_REDIRECT_BASE_URL: str = "http://localhost:5173"

    def get_google_redirect_uri(self) -> str:
        return self.GOOGLE_REDIRECT_URI or f"{self.OAUTH_REDIRECT_BASE_URL.rstrip('/')}/oauth/callback/google"

    def get_github_redirect_uri(self) -> str:
        return self.GITHUB_REDIRECT_URI or f"{self.OAUTH_REDIRECT_BASE_URL.rstrip('/')}/oauth/callback/github"

    # Rate Limiting Constraints
    RATE_LIMIT_LOGIN_MAX: int = 10
    RATE_LIMIT_LOGIN_WINDOW_SEC: int = 60
    RATE_LIMIT_REGISTER_MAX: int = 5
    RATE_LIMIT_REGISTER_WINDOW_SEC: int = 60
    RATE_LIMIT_UPLOAD_MAX: int = 20
    RATE_LIMIT_UPLOAD_WINDOW_SEC: int = 60

    # Storage Backend Configuration
    STORAGE_BACKEND: str = "local"  # "local", "s3"
    STORAGE_DIR: str = str(Path(__file__).resolve().parents[2] / "storage" / "datasets")
    S3_BUCKET_NAME: Optional[str] = None
    S3_ENDPOINT_URL: Optional[str] = None
    S3_REGION_NAME: str = "us-east-1"
    S3_ACCESS_KEY_ID: Optional[str] = None
    S3_SECRET_ACCESS_KEY: Optional[str] = None

    # Processing & Ingestion Bounds
    MAX_UPLOAD_SIZE_BYTES: int = 100 * 1024 * 1024  # 100 MB
    MAX_DATASET_ROWS: int = 1_000_000
    MAX_DATASET_COLUMNS: int = 1_000
    ALLOWED_EXTENSIONS: List[str] = [".csv", ".tsv", ".xlsx", ".xls", ".json", ".parquet"]

    # AI Intelligence Layer Configuration
    AI_GLOBAL_ENABLED: bool = True
    AI_ENABLED: bool = True  # Alias for backward compatibility
    AI_PROVIDER_ORDER: List[str] = ["groq_primary", "groq_fallback", "openrouter", "gemini"]
    AI_DAILY_BUDGET_PER_PROVIDER: int = 200
    AI_REQUESTS_PER_USER_PER_HOUR: int = 30

    # Gemini AI Provider
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_TIMEOUT_SECONDS: int = 30
    GEMINI_MAX_OUTPUT_TOKENS: int = 4096
    GEMINI_MAX_RETRIES: int = 2
    GEMINI_ENABLED: bool = True

    # Groq AI Provider
    GROQ_API_KEY: Optional[str] = None
    GROQ_PRIMARY_MODEL: str = "openai/gpt-oss-120b"
    GROQ_FALLBACK_MODEL: str = "openai/gpt-oss-20b"
    GROQ_TIMEOUT_SECONDS: int = 30
    GROQ_MAX_RETRIES: int = 2
    GROQ_ENABLED: bool = True

    # OpenRouter AI Provider (Strictly Free-Tier)
    OPENROUTER_API_KEY: Optional[str] = None
    OPENROUTER_MODEL: str = "openrouter/free"
    OPENROUTER_TIMEOUT_SECONDS: int = 30
    OPENROUTER_MAX_RETRIES: int = 2
    OPENROUTER_ENABLED: bool = True

    model_config = SettingsConfigDict(
        env_file=(str(Path(__file__).resolve().parents[2] / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )

    def get_artifact_signing_key(self) -> bytes:
        """
        Returns dedicated artifact signing key bytes.
        If ARTIFACT_SIGNING_KEY is not set, derives a dedicated 256-bit
        signing key from SECRET_KEY using HMAC-SHA256, isolated from JWT secrets.
        """
        if self.ARTIFACT_SIGNING_KEY:
            return self.ARTIFACT_SIGNING_KEY.encode("utf-8")
        import hashlib, hmac
        return hmac.new(
            self.SECRET_KEY.encode("utf-8"),
            b"DATAVYN_DEDICATED_ARTIFACT_SIGNING_KEY_DERIVATION_V1",
            hashlib.sha256
        ).digest()

    def get_all_valid_signing_keys(self) -> List[tuple[str, bytes]]:
        """
        Returns active key and any previously rotated keys for seamless key rotation.
        Supports list of strings or comma-separated string, with optional 'key_id:key_secret' format.
        """
        keys = [(self.ARTIFACT_SIGNING_KEY_ID, self.get_artifact_signing_key())]
        raw_prev = self.ARTIFACT_SIGNING_KEYS_PREVIOUS
        if isinstance(raw_prev, str):
            raw_prev = [p.strip() for p in raw_prev.split(",") if p.strip()]
        for idx, prev in enumerate(raw_prev):
            if ":" in prev:
                kid, key_val = prev.split(":", 1)
                keys.append((kid, key_val.encode("utf-8")))
            else:
                keys.append((f"prev_{idx}", prev.encode("utf-8")))
        return keys

    def model_post_init(self, __context) -> None:
        self.validate_security()

    def validate_security(self) -> None:
        """Enforces strong SECRET_KEY in all environments."""
        key = (self.SECRET_KEY or "").strip()
        known_insecure = {
            "",
            "7_gSBPBTO2N36wGTALkIT-Idto2Q6pEhM01pvcEl3PFrBu21G8kw18YDiyvuoQ32",
            "sightloom_super_secret_jwt_key_production_2026",
            "changeme",
            "secret",
        }
        if key in known_insecure or len(key) < 32:
            raise ValueError(
                "CRITICAL SECURITY ERROR: Missing, default, or weak SECRET_KEY. "
                "Set a cryptographically random SECRET_KEY (>= 32 characters) in your environment or backend/.env."
            )
        if self.ENVIRONMENT.lower() == "production" and self.DEBUG:
            logger.warning("Production deployment has DEBUG=True. Disabling debug mode recommended.")


settings = Settings()
settings.validate_security()

# Ensure local storage directory exists
os.makedirs(settings.STORAGE_DIR, exist_ok=True)
os.makedirs(os.path.join(settings.STORAGE_DIR, "temp"), exist_ok=True)
