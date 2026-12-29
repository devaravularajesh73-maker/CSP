"""
Complaint Workflow REST Endpoints.
Supports submission, role-scoped listing, detail view, photo evidence upload,
department/staff assignment, status updates, and resolution notes.
"""
import os
import uuid
import aiofiles
from typing import Optional
from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, Form
from backend.app.models.schemas import (
    ComplaintCreateRequest,
    ComplaintAssignRequest,
    ComplaintStatusUpdateRequest,
)
from backend.app.auth import get_current_user, require_roles
from backend.app.services.complaint_service import (
    create_complaint,
    get_complaint_by_id,
    list_complaints,
    get_status_counts,
    assign_complaint,
    update_complaint_status,
)
from backend.app.database import execute_insert, fetch_all
from backend.app.config import UPLOAD_DIR, ALLOWED_IMAGE_EXTENSIONS, MAX_UPLOAD_SIZE_MB
from backend.app.services.gemini_service import is_gemini_configured, analyze_complaint_with_gemini
from backend.app.services.supabase_service import upload_complaint_image as upload_to_supabase_storage

router = APIRouter(prefix="/api/complaints", tags=["Complaints"])


@router.get("/summary")
def complaint_summary(current_user: dict = Depends(get_current_user)):
    """Returns Total, Pending, In Progress, Resolved, and Emergency counts for current user role."""
    return get_status_counts(current_user)


@router.post("")
async def submit_complaint(req: ComplaintCreateRequest, current_user: dict = Depends(get_current_user)):
    data = req.model_dump()
    if is_gemini_configured() and (not data.get("ai_suggested_category") or not data.get("category") or data.get("category") == "Auto-Detect"):
        departments = fetch_all("SELECT id, name, category_name FROM departments ORDER BY id ASC;")
        gem_res, _, _ = await analyze_complaint_with_gemini(
            title=data["title"],
            description=data["description"],
            departments=departments,
            is_emergency=bool(data.get("is_emergency")),
        )
        if gem_res:
            data["ai_suggested_category"] = gem_res["category"]
            data["category_confidence"] = gem_res["confidence"]
            data["ai_suggested_priority"] = gem_res["suggested_priority"]
            data["_ai_department_id"] = gem_res["suggested_department_id"]
    try:
        return create_complaint(data, current_user["id"])
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("")
def get_complaints(
    status: Optional[str] = None,
    category: Optional[str] = None,
    priority: Optional[str] = None,
    department_id: Optional[int] = None,
    is_emergency: Optional[bool] = None,
    current_user: dict = Depends(get_current_user),
):
    filters = {
        "status": status,
        "category": category,
        "priority": priority,
        "department_id": department_id,
        "is_emergency": is_emergency,
    }
    return list_complaints(current_user, filters)


@router.get("/{complaint_id}")
def get_complaint(complaint_id: int, current_user: dict = Depends(get_current_user)):
    complaint = get_complaint_by_id(complaint_id, viewer_user=current_user)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found or access denied.")
    return complaint


@router.get("/{complaint_id}/history")
def get_complaint_history(complaint_id: int, current_user: dict = Depends(get_current_user)):
    complaint = get_complaint_by_id(complaint_id, viewer_user=current_user)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found or access denied.")
    return {"complaint_id": complaint_id, "complaint_uid": complaint["complaint_uid"], "history": complaint["history"]}


@router.post("/{complaint_id}/images")
async def upload_complaint_image(
    complaint_id: int,
    image_type: str = Form("complaint_photo"),
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    complaint = get_complaint_by_id(complaint_id, viewer_user=current_user)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found or access denied.")

    if image_type not in ("complaint_photo", "resolution_proof"):
        raise HTTPException(status_code=400, detail="image_type must be 'complaint_photo' or 'resolution_proof'.")

    if image_type == "resolution_proof" and current_user["role"] == "citizen":
        raise HTTPException(status_code=403, detail="Only staff or administrators can upload resolution proof.")

    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file format. Allowed: {', '.join(sorted(ALLOWED_IMAGE_EXTENSIONS))}")

    content = await file.read()
    if len(content) > MAX_UPLOAD_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail=f"Image exceeds maximum size of {MAX_UPLOAD_SIZE_MB} MB.")

    filename = f"{uuid.uuid4().hex}{ext}"
    mime_map = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
    public_url = upload_to_supabase_storage(filename, content, mime_map.get(ext, "image/jpeg"))

    if public_url:
        web_path = public_url
    else:
        filepath = os.path.join(UPLOAD_DIR, filename)
        async with aiofiles.open(filepath, "wb") as out_file:
            await out_file.write(content)
        web_path = f"/uploads/{filename}"
    img_id = execute_insert(
        """
        INSERT INTO complaint_images (complaint_id, image_type, storage_path, uploaded_by)
        VALUES (?, ?, ?, ?);
        """,
        (complaint_id, image_type, web_path, current_user["id"]),
    )
    return {"image_id": img_id, "storage_path": web_path, "image_type": image_type}


@router.patch("/{complaint_id}/assign")
def assign_handler(
    complaint_id: int,
    req: ComplaintAssignRequest,
    current_user: dict = Depends(require_roles("administrator", "department_officer")),
):
    if current_user["role"] == "department_officer" and current_user.get("department_id") != req.department_id:
        raise HTTPException(status_code=403, detail="Department officers can only assign within their own department.")
    try:
        return assign_complaint(
            complaint_id=complaint_id,
            department_id=req.department_id,
            worker_id=req.worker_id,
            actor_id=current_user["id"],
            remarks=req.remarks or "",
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/{complaint_id}/status")
def status_update_handler(
    complaint_id: int,
    req: ComplaintStatusUpdateRequest,
    current_user: dict = Depends(require_roles("administrator", "department_officer", "field_worker")),
):
    complaint = get_complaint_by_id(complaint_id, viewer_user=current_user)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found or not assigned to your department.")
    try:
        return update_complaint_status(
            complaint_id=complaint_id,
            new_status=req.status,
            actor_id=current_user["id"],
            remarks=req.remarks or "",
            resolution_notes=req.resolution_notes,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
