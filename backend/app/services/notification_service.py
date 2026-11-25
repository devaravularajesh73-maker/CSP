"""
Real-time Notification and Broadcast Service.
Supports in-app persistent notifications and Server-Sent Events (SSE) streaming.
"""
import asyncio
import json
from datetime import datetime
from typing import Dict, List, Optional, Set
from backend.app.database import execute_insert, fetch_all, fetch_one, execute_query

# Connected SSE client queues: user_id -> Set[asyncio.Queue]
_active_subscribers: Dict[int, Set[asyncio.Queue]] = {}

def register_sse_listener(user_id: int) -> asyncio.Queue:
    """Registers an SSE client queue for real-time push events."""
    queue = asyncio.Queue()
    if user_id not in _active_subscribers:
        _active_subscribers[user_id] = set()
    _active_subscribers[user_id].add(queue)
    return queue

def unregister_sse_listener(user_id: int, queue: asyncio.Queue):
    """Removes an SSE client queue upon disconnect."""
    if user_id in _active_subscribers:
        _active_subscribers[user_id].discard(queue)
        if not _active_subscribers[user_id]:
            del _active_subscribers[user_id]

async def broadcast_user_notification(user_id: int, notification: dict):
    """Pushes a live notification to all connected SSE clients of a given user."""
    if user_id in _active_subscribers:
        for queue in list(_active_subscribers[user_id]):
            try:
                await queue.put(notification)
            except Exception:
                pass

def send_notification(
    user_id: int,
    complaint_id: Optional[int],
    message: str,
    notification_type: str = "general",
    priority_alert: bool = False
) -> dict:
    """
    Persists a notification to the database and broadcasts to active SSE streams.
    """
    notif_id = execute_insert("""
    INSERT INTO notifications (user_id, complaint_id, message, notification_type, priority_alert, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, 0, datetime('now'));
    """, (user_id, complaint_id, message, notification_type, 1 if priority_alert else 0))

    notif = {
        "id": notif_id,
        "user_id": user_id,
        "complaint_id": complaint_id,
        "message": message,
        "notification_type": notification_type,
        "priority_alert": priority_alert,
        "is_read": 0,
        "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    }

    # Asynchronously dispatch to active streaming queues if loop is running
    try:
        loop = asyncio.get_running_loop()
        if loop.is_running():
            asyncio.create_task(broadcast_user_notification(user_id, notif))
    except RuntimeError:
        pass

    return notif

def mark_notification_read(notif_id: int, user_id: int) -> bool:
    count = execute_query(
        "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?;",
        (notif_id, user_id)
    )
    return count > 0

def mark_all_notifications_read(user_id: int) -> int:
    return execute_query(
        "UPDATE notifications SET is_read = 1 WHERE user_id = ?;",
        (user_id,)
    )
