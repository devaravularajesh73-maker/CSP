"""
Lightweight thread-safe in-memory TTL cache for rarely changing reference data
(wards, departments, staff lookups, short-TTL public summary).
Invalidated automatically on admin writes.
"""
import threading
import time
from typing import Any, Callable, Optional

_lock = threading.Lock()
_store: dict[str, tuple[float, Any]] = {}


def cache_get(key: str) -> Optional[Any]:
    with _lock:
        entry = _store.get(key)
        if not entry:
            return None
        expires_at, value = entry
        if time.monotonic() > expires_at:
            _store.pop(key, None)
            return None
        return value


def cache_set(key: str, value: Any, ttl_seconds: float = 60.0) -> Any:
    with _lock:
        _store[key] = (time.monotonic() + ttl_seconds, value)
    return value


def cache_get_or_load(key: str, loader: Callable[[], Any], ttl_seconds: float = 60.0) -> Any:
    cached = cache_get(key)
    if cached is not None:
        return cached
    value = loader()
    return cache_set(key, value, ttl_seconds)


def cache_invalidate(*keys: str) -> None:
    with _lock:
        for k in keys:
            _store.pop(k, None)


def cache_clear() -> None:
    with _lock:
        _store.clear()
