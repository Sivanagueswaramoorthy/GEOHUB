import os
import secrets
import certifi


def _resolve_secret_key() -> str:
    env_key = os.getenv("SECRET_KEY", "").strip()
    if env_key:
        return env_key
    if os.getenv("RENDER") or os.getenv("ENV", "").lower() == "production":
        raise RuntimeError("SECRET_KEY environment variable is required in production.")
    # Ephemeral secret for local dev / test runs when SECRET_KEY is unset
    return secrets.token_urlsafe(32)


def _resolve_database_url(host: str, port: int, user: str, password: str, database: str) -> str:
    env_url = os.getenv("DATABASE_URL", "").strip()
    if env_url:
        return env_url
    if host and user and password:
        return f"mysql+pymysql://{user}:{password}@{host}:{port}/{database}"
    sqlite_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "geohub.db")
    return f"sqlite:///{sqlite_path}"


def _resolve_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "").strip()
    if raw:
        return [o.strip() for o in raw.split(",") if o.strip()]
    return [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "https://appassets.androidplatform.net",
    ]


class Settings:
    PROJECT_NAME: str = "GeoHub API"
    VERSION: str = "1.6.85"
    API_V1_STR: str = "/api"

    # Security & JWT (must be supplied via environment in production)
    SECRET_KEY: str = _resolve_secret_key()
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days
    ALLOWED_ORIGINS: list[str] = _resolve_allowed_origins()

    # Allowed College Domain
    ALLOWED_EMAIL_DOMAIN: str = "@college.edu"

    # TiDB Cloud MySQL Configuration (no hardcoded credentials in source control)
    TIDB_HOST: str = os.getenv("TIDB_HOST", "")
    TIDB_PORT: int = int(os.getenv("TIDB_PORT", "3306"))
    TIDB_USER: str = os.getenv("TIDB_USERNAME", os.getenv("TIDB_USER", ""))
    TIDB_PASSWORD: str = os.getenv("TIDB_PASSWORD", "")
    TIDB_DATABASE: str = os.getenv("TIDB_DATABASE", "geohub")

    # SSL CA certificate location (system CA on Render Linux, certifi locally)
    SSL_CA: str = os.getenv(
        "SSL_CA",
        "/etc/ssl/certs/ca-certificates.crt" if os.path.exists("/etc/ssl/certs/ca-certificates.crt") else certifi.where()
    )

    # Database Connection URL (falls back to local SQLite when env vars are unset)
    DATABASE_URL: str = _resolve_database_url(
        TIDB_HOST, TIDB_PORT, TIDB_USER, TIDB_PASSWORD, TIDB_DATABASE
    )

    # Local / Persistent Disk Uploads Directory (override via UPLOAD_DIR env var in production)
    UPLOAD_DIR: str = os.getenv(
        "UPLOAD_DIR",
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads"),
    )


settings = Settings()
