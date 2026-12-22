import os
import shutil
from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]
IS_VERCEL = bool(os.environ.get("VERCEL"))


def _prepare_vercel_runtime() -> tuple[str, str, str]:
    runtime_root = Path("/tmp/forgeai_runtime")
    runtime_root.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("HF_HOME", "/tmp/hf_cache")
    os.environ.setdefault("SENTENCE_TRANSFORMERS_HOME", "/tmp/hf_cache")

    dst_db = runtime_root / "forgeai.db"
    if not dst_db.exists():
        for cand in (BACKEND_DIR / "forgeai.db", ROOT_DIR / "backend" / "forgeai.db", Path("forgeai.db")):
            if cand.exists():
                shutil.copy2(cand, dst_db)
                break

    dst_runs = runtime_root / "runs"
    if not dst_runs.exists():
        src_runs = ROOT_DIR / "runs"
        if src_runs.exists():
            shutil.copytree(src_runs, dst_runs, dirs_exist_ok=True)
        else:
            dst_runs.mkdir(parents=True, exist_ok=True)

    dst_storage = runtime_root / "storage"
    if not (dst_storage / "indexes").exists():
        copied = False
        for src_storage in (BACKEND_DIR / "seed_storage", ROOT_DIR / "storage", Path("seed_storage")):
            if src_storage.exists() and (src_storage / "indexes").exists():
                shutil.copytree(src_storage, dst_storage, dirs_exist_ok=True)
                copied = True
                break
        if not copied:
            dst_storage.mkdir(parents=True, exist_ok=True)

    return f"sqlite:///{dst_db}", str(dst_runs), str(dst_storage)


class Settings(BaseSettings):
    """Centralized configuration loaded from environment variables."""

    app_name: str = "ForgeAI"
    app_env: str = "development"
    log_level: str = "INFO"

    database_url: str = "sqlite:///./forgeai.db"
    runs_dir: str = str(ROOT_DIR / "runs")
    storage_dir: str = str(ROOT_DIR / "storage")

    # Knowledge / RAG Engine (Local)
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    embedding_batch_size: int = 32
    max_upload_size_mb: int = 20
    default_chunk_size: int = 512
    default_chunk_overlap: int = 64
    allowed_extensions: list[str] = [".pdf", ".txt", ".md", ".csv"]

    # LLM routing
    primary_llm_provider: str = "groq"
    fallback_llm_provider: str = "gemini"

    # Groq
    groq_api_key: str = ""
    groq_model: str = "qwen/qwen3.8-27b"
    groq_base_url: str = "https://api.groq.com/openai/v1"

    # Gemini
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"

    # Reliability
    llm_timeout_seconds: float = 45.0
    llm_max_retries: int = 2
    llm_retry_base_delay: float = 1.0

    # Phase 5 — Evaluation
    eval_max_concurrency: int = 3           # env: EVAL_MAX_CONCURRENCY
    eval_target_score: float = 0.85         # env: EVAL_TARGET_SCORE
    eval_min_improvement: float = 0.02      # env: EVAL_MIN_IMPROVEMENT
    eval_min_cases: int = 20                # minimum grounded eval cases required

    # CORS
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if IS_VERCEL:
        db_url, runs_dir, storage_dir = _prepare_vercel_runtime()
        s.database_url = db_url
        s.runs_dir = runs_dir
        s.storage_dir = storage_dir
        s.cors_origins = ["*"]
    return s
