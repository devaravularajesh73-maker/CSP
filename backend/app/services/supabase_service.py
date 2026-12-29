"""
Supabase Client & Storage Service.
Connects only when SUPABASE_URL and a Supabase API key are configured in .env.
Falls back cleanly to local file storage when unconfigured.
"""
from typing import Any, Dict, Optional
from backend.app.config import (
    SUPABASE_ANON_KEY,
    SUPABASE_DB_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_STORAGE_BUCKET,
    SUPABASE_URL,
    USE_SUPABASE_DB,
)

_client = None


def is_supabase_api_configured() -> bool:
    return bool(SUPABASE_URL and (SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY))


def get_supabase_status() -> Dict[str, Any]:
    return {
        "db_backend": "supabase" if USE_SUPABASE_DB else "sqlite",
        "supabase_url_configured": bool(SUPABASE_URL),
        "supabase_api_key_configured": bool(SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY),
        "supabase_db_url_configured": bool(SUPABASE_DB_URL),
        "storage_bucket": SUPABASE_STORAGE_BUCKET,
    }


def get_supabase_client():
    """Lazily initializes and returns the Supabase client, or None if unconfigured."""
    global _client
    if _client is not None:
        return _client
    if not is_supabase_api_configured():
        return None
    try:
        from supabase import create_client
        key = SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY
        _client = create_client(SUPABASE_URL, key)
        return _client
    except Exception as exc:
        print(f"[SUPABASE] Client initialization warning: {type(exc).__name__}")
        return None


def upload_complaint_image(filename: str, content: bytes, content_type: str = "image/jpeg") -> Optional[str]:
    """
    Uploads image bytes to Supabase Storage when configured and returns its public URL.
    Returns None when unconfigured or upload fails so caller can fall back to local disk.
    """
    client = get_supabase_client()
    if client is None:
        return None
    try:
        bucket = client.storage.from_(SUPABASE_STORAGE_BUCKET)
        bucket.upload(
            path=filename,
            file=content,
            file_options={"content-type": content_type, "upsert": "true"},
        )
        return bucket.get_public_url(filename)
    except Exception as exc:
        print(f"[SUPABASE STORAGE] Upload warning: {type(exc).__name__}")
        return None
