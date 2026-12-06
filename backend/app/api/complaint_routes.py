"""
Complaint Workflow REST Endpoints.
"""
import os
import uuid
import aiofiles
from typing import Optional
from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, Form, Query
from backend.app.models.schemas import (
    ComplaintCreateRequest, ComplaintAssignRequest, ComplaintStatusUpdateRequest,
    FeedbackCreateRequest, WorkerLocationPingRequest
)
from backend.app.auth import get_current_user, require_roles
from backend.app.services.complaint_service import (
    create_complaint, get_complaint_by_id, list_complaints,
    assign_complaint, update_complaint_status, add_community_confirmation,
    add_feedback
)
from backend.app.database import execute_insert, execute_query, fetch_one
from backend.app.config import UPLOAD_DIR

router = APIRouter(prefix="/api/complaints", tags=["Complaints"])

@router.post("")
def submit_complaint(req: ComplaintCreateRequest, current_user: dict = Depends(get_current_user)):
    complaint = create_complaint(req.model_dump(), current_user["id"])
    return complaint

@router.get("")
def get_complaints(
    status: Optional[str] = None,
    category: Optional[str] = None,
    ward_id: Optional[int] = None,
    priority: Optional[str] = None,
    mine_only: Optional[bool] = Query(False),
    current_user: dict = Depends(get_current_user)
):
    filters = {
        "status": status,
        "category": category,
        "ward_id": ward_id,
        "priority": priority,
        "mine_only": mine_only
    }
    return list_complaints(current_user, filters)

@router.get("/{complaint_id}")
def get_complaint(complaint_id: int, current_user: dict = Depends(get_current_user)):
    complaint = get_complaint_by_id(complaint_id, viewer_user=current_user)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found.")
    return complaint

@router.get("/{complaint_id}/report")
def get_grievance_report(complaint_id: int, current_user: dict = Depends(get_current_user)):
    """Generates official structured Grievance Report metadata for PDF export and verification."""
    c = get_complaint_by_id(complaint_id, viewer_user=current_user)
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")

    return {
        "report_id": f"REP-{c['complaint_uid']}",
        "grievance_id": c["complaint_uid"],
        "complaint_uid": c["complaint_uid"],
        "title": c["title"],
        "category": c["category"],
        "description": c["description"],
        "priority": c["priority"],
        "status": c["status"],
        "department_name": c.get("department_name") or "BBMP Central Triage",
        "department": c.get("department_name") or "BBMP Central Triage",
        "assigned_worker": c.get("worker_name") or "In Triage Queue",
        "ward_name": c.get("ward_name") or "Ward 150 (Bellandur)",
        "ward_number": c.get("ward_number") or 150,
        "zone": c.get("zone") or "Mahadevapura",
        "latitude": c.get("latitude"),
        "longitude": c.get("longitude"),
        "address": c.get("address") or "",
        "landmark": c.get("landmark") or "",
        "citizen_name": c.get("citizen_name") or "Registered Resident",
        "location": {
            "address": c.get("address") or "",
            "landmark": c.get("landmark") or "",
            "latitude": c.get("latitude"),
            "longitude": c.get("longitude")
        },
        "submitted_at": c["created_at"],
        "sla_due_at": c.get("sla_due_at"),
        "upvotes": c.get("upvotes", 1),
        "images": c.get("images", []),
        "timeline": c.get("history", []),
        "feedback": c.get("feedback")
    }

@router.post("/{complaint_id}/images")
async def upload_complaint_image(
    complaint_id: int,
    image_type: str = Form("complaint_photo"),
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user)
):
    complaint = get_complaint_by_id(complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found.")

    # Generate unique filename
    ext = os.path.splitext(file.filename)[1] or ".jpg"
    filename = f"{uuid.uuid4().hex}{ext}"
    filepath = os.path.join(UPLOAD_DIR, filename)

    async with aiofiles.open(filepath, "wb") as out_file:
        content = await file.read()
        await out_file.write(content)

    web_path = f"/uploads/{filename}"
    img_id = execute_insert("""
    INSERT INTO complaint_images (complaint_id, image_type, storage_path, uploaded_by)
    VALUES (?, ?, ?, ?);
    """, (complaint_id, image_type, web_path, current_user["id"]))

    return {"image_id": img_id, "storage_path": web_path, "image_type": image_type}

@router.patch("/{complaint_id}/assign")
def assign_handler(
    complaint_id: int,
    req: ComplaintAssignRequest,
    current_user: dict = Depends(require_roles("administrator", "department_officer"))
):
    try:
        updated = assign_complaint(
            complaint_id=complaint_id,
            department_id=req.department_id,
            worker_id=req.worker_id,
            actor_id=current_user["id"],
            remarks=req.remarks or ""
        )
        return updated
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{complaint_id}/arrive")
def field_worker_confirm_arrival(
    complaint_id: int,
    req: WorkerLocationPingRequest,
    current_user: dict = Depends(require_roles("field_worker", "department_officer", "administrator"))
):
    """Records GPS arrival timestamp & coordinates when field worker reaches the complaint site."""
    c = fetch_one("SELECT id, complaint_uid, latitude, longitude FROM complaints WHERE id = ?", (complaint_id,))
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")
    lat = req.latitude if req.latitude is not None else c["latitude"]
    lng = req.longitude if req.longitude is not None else c["longitude"]
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise HTTPException(status_code=400, detail="Invalid GPS coordinates.")

    execute_query("""
        UPDATE complaints
        SET worker_arrived_at = datetime('now'),
            worker_live_lat = ?,
            worker_live_lng = ?,
            worker_live_updated_at = datetime('now'),
            updated_at = datetime('now')
        WHERE id = ?;
    """, (lat, lng, complaint_id))

    execute_insert("""
        INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
        VALUES (?, (SELECT status FROM complaints WHERE id = ?), (SELECT status FROM complaints WHERE id = ?), ?, ?);
    """, (complaint_id, complaint_id, complaint_id, current_user["id"],
          f"Field worker GPS arrival confirmed at {lat:.5f}, {lng:.5f}. Before/after photo proof required for resolution."))

    return {"status": "arrived", "complaint_id": complaint_id, "latitude": lat, "longitude": lng}


@router.post("/{complaint_id}/worker-location")
def update_worker_live_location(
    complaint_id: int,
    req: WorkerLocationPingRequest,
    current_user: dict = Depends(require_roles("field_worker"))
):
    """Consent-based live location update during active work session (or clear when stopped)."""
    if not req.active:
        execute_query("""
            UPDATE complaints SET worker_live_lat = NULL, worker_live_lng = NULL, worker_live_updated_at = NULL
            WHERE id = ? AND assigned_worker_id = ?;
        """, (complaint_id, current_user["id"]))
        return {"tracking": False}

    if req.latitude is None or req.longitude is None or not (-90.0 <= req.latitude <= 90.0 and -180.0 <= req.longitude <= 180.0):
        raise HTTPException(status_code=400, detail="Valid latitude and longitude required.")

    execute_query("""
        UPDATE complaints
        SET worker_live_lat = ?, worker_live_lng = ?, worker_live_updated_at = datetime('now')
        WHERE id = ? AND assigned_worker_id = ?;
    """, (req.latitude, req.longitude, complaint_id, current_user["id"]))
    return {"tracking": True, "latitude": req.latitude, "longitude": req.longitude}

@router.patch("/{complaint_id}/status")
def status_update_handler(
    complaint_id: int,
    req: ComplaintStatusUpdateRequest,
    current_user: dict = Depends(get_current_user)
):
    try:
        updated = update_complaint_status(
            complaint_id=complaint_id,
            new_status=req.status,
            actor_id=current_user["id"],
            remarks=req.remarks or "",
            delay_reason=req.delay_reason,
            resource_request=req.resource_request
        )
        return updated
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{complaint_id}/arrive")
def field_worker_confirm_arrival(
    complaint_id: int,
    req: WorkerLocationPingRequest,
    current_user: dict = Depends(require_roles("field_worker", "department_officer", "administrator"))
):
    """Records GPS arrival timestamp & coordinates when field worker reaches the complaint site."""
    c = fetch_one("SELECT id, complaint_uid, latitude, longitude FROM complaints WHERE id = ?", (complaint_id,))
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")
    lat = req.latitude if req.latitude is not None else c["latitude"]
    lng = req.longitude if req.longitude is not None else c["longitude"]
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise HTTPException(status_code=400, detail="Invalid GPS coordinates.")

    execute_query("""
        UPDATE complaints
        SET worker_arrived_at = datetime('now'),
            worker_live_lat = ?,
            worker_live_lng = ?,
            worker_live_updated_at = datetime('now'),
            updated_at = datetime('now')
        WHERE id = ?;
    """, (lat, lng, complaint_id))

    execute_insert("""
        INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
        VALUES (?, (SELECT status FROM complaints WHERE id = ?), (SELECT status FROM complaints WHERE id = ?), ?, ?);
    """, (complaint_id, complaint_id, complaint_id, current_user["id"],
          f"Field worker GPS arrival confirmed at {lat:.5f}, {lng:.5f}. Before/after photo proof required for resolution."))

    return {"status": "arrived", "complaint_id": complaint_id, "latitude": lat, "longitude": lng}


@router.post("/{complaint_id}/worker-location")
def update_worker_live_location(
    complaint_id: int,
    req: WorkerLocationPingRequest,
    current_user: dict = Depends(require_roles("field_worker"))
):
    """Consent-based live location update during active work session (or clear when stopped)."""
    if not req.active:
        execute_query("""
            UPDATE complaints SET worker_live_lat = NULL, worker_live_lng = NULL, worker_live_updated_at = NULL
            WHERE id = ? AND assigned_worker_id = ?;
        """, (complaint_id, current_user["id"]))
        return {"tracking": False}

    if req.latitude is None or req.longitude is None or not (-90.0 <= req.latitude <= 90.0 and -180.0 <= req.longitude <= 180.0):
        raise HTTPException(status_code=400, detail="Valid latitude and longitude required.")

    execute_query("""
        UPDATE complaints
        SET worker_live_lat = ?, worker_live_lng = ?, worker_live_updated_at = datetime('now')
        WHERE id = ? AND assigned_worker_id = ?;
    """, (req.latitude, req.longitude, complaint_id, current_user["id"]))
    return {"tracking": True, "latitude": req.latitude, "longitude": req.longitude}

@router.post("/{complaint_id}/confirm")
def community_confirm_handler(
    complaint_id: int,
    current_user: dict = Depends(get_current_user)
):
    result = add_community_confirmation(complaint_id, current_user["id"])
    return result

@router.post("/{complaint_id}/feedback")
def feedback_handler(
    complaint_id: int,
    req: FeedbackCreateRequest,
    current_user: dict = Depends(require_roles("citizen", "administrator"))
):
    try:
        updated = add_feedback(
            complaint_id=complaint_id,
            citizen_id=current_user["id"],
            rating=req.rating,
            comments=req.comments or "",
            reopen=bool(req.reopen_requested)
        )
        return updated
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{complaint_id}/arrive")
def field_worker_confirm_arrival(
    complaint_id: int,
    req: WorkerLocationPingRequest,
    current_user: dict = Depends(require_roles("field_worker", "department_officer", "administrator"))
):
    """Records GPS arrival timestamp & coordinates when field worker reaches the complaint site."""
    c = fetch_one("SELECT id, complaint_uid, latitude, longitude FROM complaints WHERE id = ?", (complaint_id,))
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")
    lat = req.latitude if req.latitude is not None else c["latitude"]
    lng = req.longitude if req.longitude is not None else c["longitude"]
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise HTTPException(status_code=400, detail="Invalid GPS coordinates.")

    execute_query("""
        UPDATE complaints
        SET worker_arrived_at = datetime('now'),
            worker_live_lat = ?,
            worker_live_lng = ?,
            worker_live_updated_at = datetime('now'),
            updated_at = datetime('now')
        WHERE id = ?;
    """, (lat, lng, complaint_id))

    execute_insert("""
        INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
        VALUES (?, (SELECT status FROM complaints WHERE id = ?), (SELECT status FROM complaints WHERE id = ?), ?, ?);
    """, (complaint_id, complaint_id, complaint_id, current_user["id"],
          f"Field worker GPS arrival confirmed at {lat:.5f}, {lng:.5f}. Before/after photo proof required for resolution."))

    return {"status": "arrived", "complaint_id": complaint_id, "latitude": lat, "longitude": lng}


@router.post("/{complaint_id}/worker-location")
def update_worker_live_location(
    complaint_id: int,
    req: WorkerLocationPingRequest,
    current_user: dict = Depends(require_roles("field_worker"))
):
    """Consent-based live location update during active work session (or clear when stopped)."""
    if not req.active:
        execute_query("""
            UPDATE complaints SET worker_live_lat = NULL, worker_live_lng = NULL, worker_live_updated_at = NULL
            WHERE id = ? AND assigned_worker_id = ?;
        """, (complaint_id, current_user["id"]))
        return {"tracking": False}

    if req.latitude is None or req.longitude is None or not (-90.0 <= req.latitude <= 90.0 and -180.0 <= req.longitude <= 180.0):
        raise HTTPException(status_code=400, detail="Valid latitude and longitude required.")

    execute_query("""
        UPDATE complaints
        SET worker_live_lat = ?, worker_live_lng = ?, worker_live_updated_at = datetime('now')
        WHERE id = ? AND assigned_worker_id = ?;
    """, (req.latitude, req.longitude, complaint_id, current_user["id"]))
    return {"tracking": True, "latitude": req.latitude, "longitude": req.longitude}
