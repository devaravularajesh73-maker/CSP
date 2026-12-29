"""
Application configuration settings.
Loads .env from project root using Python stdlib while giving already-set
OS environment variables higher priority.
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent


def _load_env_file(env_path: Path) -> None:
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except Exception as e:
        print(f"[CONFIG] Warning reading .env file: {e}")


def _clean_secret(val: str) -> str:
    cleaned = (val or "").strip()
    if cleaned.lower().startswith("your_") or "your_project_ref" in cleaned.lower():
        return ""
    return cleaned


_load_env_file(PROJECT_ROOT / ".env")

_IS_SERVERLESS = bool(os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"))
_DEFAULT_UPLOAD_DIR = "/tmp/uploads" if _IS_SERVERLESS else str(BASE_DIR / "uploads")
_DEFAULT_DB_PATH = "/tmp/community_complaints.db" if _IS_SERVERLESS else str(PROJECT_ROOT / "database" / "community_complaints.db")

UPLOAD_DIR = os.getenv("UPLOAD_DIR", _DEFAULT_UPLOAD_DIR)
DATABASE_PATH = os.getenv("DATABASE_PATH", _DEFAULT_DB_PATH)

# Database backend: "sqlite" (default) or "supabase" (PostgreSQL via SUPABASE_DB_URL)
DB_BACKEND = os.getenv("DB_BACKEND", "sqlite").strip().lower()

# Supabase configuration
SUPABASE_URL = _clean_secret(os.getenv("SUPABASE_URL", ""))
SUPABASE_ANON_KEY = _clean_secret(os.getenv("SUPABASE_ANON_KEY", ""))
SUPABASE_SERVICE_ROLE_KEY = _clean_secret(os.getenv("SUPABASE_SERVICE_ROLE_KEY", ""))
SUPABASE_DB_URL = _clean_secret(os.getenv("SUPABASE_DB_URL", ""))
SUPABASE_STORAGE_BUCKET = os.getenv("SUPABASE_STORAGE_BUCKET", "complaint-images").strip() or "complaint-images"

USE_SUPABASE_DB = (DB_BACKEND == "supabase" and bool(SUPABASE_DB_URL))

SECRET_KEY = os.getenv("SECRET_KEY", "civix-ai-community-complaint-mgmt-jwt-secret-2026")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", str(60 * 24)))

MAX_UPLOAD_SIZE_MB = 10
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}

# Google Gemini AI configuration
GEMINI_API_KEY = _clean_secret(os.getenv("GEMINI_API_KEY", ""))
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-latest").strip() or "gemini-flash-latest"
GEMINI_TIMEOUT_SECONDS = float(os.getenv("GEMINI_TIMEOUT_SECONDS", "12"))

try:
    os.makedirs(UPLOAD_DIR, exist_ok=True)
except OSError:
    UPLOAD_DIR = "/tmp/uploads"
    os.makedirs(UPLOAD_DIR, exist_ok=True)

try:
    os.makedirs(os.path.dirname(os.path.abspath(DATABASE_PATH)), exist_ok=True)
except OSError:
    DATABASE_PATH = "/tmp/community_complaints.db"
    os.makedirs("/tmp", exist_ok=True)
