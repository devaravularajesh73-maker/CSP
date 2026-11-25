"""
Real-time Notification REST & Server-Sent Events (SSE) Endpoints.
"""
import asyncio
import json
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from backend.app.auth import get_current_user
from backend.app.services.notification_service import (
    register_sse_listener, unregister_sse_listener,
    mark_notification_read, mark_all_notifications_read
)
from backend.app.services.complaint_service import get_user_notifications

router = APIRouter(prefix="/api/notifications", tags=["Real-time Notifications"])

@router.get("")
def list_notifications(current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]
    notifications = get_user_notifications(user_id)
    unread_count = sum(1 for n in notifications if not n.get("is_read"))
    return {
        "unread_count": unread_count,
        "notifications": notifications
    }

@router.patch("/{notification_id}/read")
def read_notification(notification_id: int, current_user: dict = Depends(get_current_user)):
    success = mark_notification_read(notification_id, current_user["id"])
    if not success:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return {"message": "Notification marked as read."}

@router.post("/mark-all-read")
def read_all(current_user: dict = Depends(get_current_user)):
    count = mark_all_notifications_read(current_user["id"])
    return {"message": f"{count} notification(s) marked as read."}

@router.get("/stream")
async def notification_stream(request: Request, current_user: dict = Depends(get_current_user)):
    """
    Server-Sent Events (SSE) stream delivering real-time notification pushes.
    """
    user_id = current_user["id"]
    queue = register_sse_listener(user_id)

    async def event_generator():
        try:
            # Send initial connection confirmation
            yield f"data: {json.dumps({'type': 'connected', 'user_id': user_id})}\n\n"
            while True:
                # Check for client disconnect
                if await request.is_disconnected():
                    break
                try:
                    # Wait for next notification with timeout for keep-alive ping
                    notification = await asyncio.wait_for(queue.get(), timeout=25.0)
                    yield f"data: {json.dumps({'type': 'notification', 'data': notification})}\n\n"
                except asyncio.TimeoutError:
                    # Keep-alive heartbeat comment
                    yield f": keep-alive ping\n\n"
        finally:
            unregister_sse_listener(user_id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )
