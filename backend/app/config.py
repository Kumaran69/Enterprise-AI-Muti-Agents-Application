from pathlib import Path
from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(ROOT / ".env", ".env"), extra="ignore")

    database_url: str = f"sqlite:///{ROOT / 'data' / 'app.db'}"
    qdrant_url: str = ""                      # empty = embedded Qdrant on disk
    qdrant_api_key: str = ""
    qdrant_path: str = str(ROOT / "data" / "qdrant")
    upload_dir: str = str(ROOT / "data" / "uploads")

    embedding_backend: str = "fastembed"      # fastembed (BGE) | hash (offline tests)
    embedding_model: str = "BAAI/bge-small-en-v1.5"

    # Comma-separated provider:model chains, tried left to right.
    # Providers: gemini, openai, ollama, demo
    fast_models: str = "demo:rules"
    strong_models: str = "demo:rules"
    google_api_key: str = ""
    openai_api_key: str = ""
    ollama_base_url: str = "http://localhost:11434"
    llm_timeout: int = 60
    llm_retries: int = 2
    price_in_per_1m: float = 0.30             # USD, set to your provider's price
    price_out_per_1m: float = 2.50

    redis_url: str = ""                       # empty = single process; set it to use Celery workers
    heartbeat_ttl: int = 20                   # seconds without a heartbeat before a worker is presumed dead
    requeue_after: int = 25                   # seconds an unclaimed task may wait before its message is sent again
    app_env: str = "development"              # development | production
    admin_username: str = "admin"             # production: first admin, created on first start
    admin_password: str = ""
    max_concurrent_tasks: int = 8
    max_active_tasks_per_user: int = 3
    jwt_secret: str = "change-me-to-a-long-random-string-please"
    seed_demo: bool = True
    max_upload_mb: int = 20

    smtp_host: str = ""                       # empty = emails go to a simulated outbox
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""


settings = Settings()
