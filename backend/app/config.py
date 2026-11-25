"""
Application Configuration Settings.
Supports environment variables with sensible development defaults.
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads"))
DATABASE_PATH = os.getenv("DATABASE_PATH", str(BASE_DIR.parent / "database" / "community_complaints.db"))

SECRET_KEY = os.getenv("SECRET_KEY", "bengaluru-civic-agentic-secret-key-2026-safe-token")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 days

# Ensure upload directory exists
os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(os.path.dirname(DATABASE_PATH), exist_ok=True)

