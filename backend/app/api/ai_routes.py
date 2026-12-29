"""
AI-Powered Complaint Analysis REST Endpoints.
Uses Google Gemini API (with dynamic supported-model discovery) when GEMINI_API_KEY
is configured, and falls back gracefully to the trained local scikit-learn classifier
and Pillow image analyzer if Gemini is unconfigured or temporarily unavailable.
Also provides similarity-based duplicate complaint detection.
"""
import os
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from backend.app.auth import get_current_user, get_optional_user
from backend.app.cache import cache_get_or_load
from backend.app.config import ALLOWED_IMAGE_EXTENSIONS, MAX_UPLOAD_SIZE_MB
from backend.app.database import fetch_all
from backend.app.ml.classifier_service import (
    analyze_image_evidence,
    assess_priority,
    extract_exif_gps,
    find_similar_complaints,
    predict_category,
)
from backend.app.models.schemas import (
    AIClassifyRequest,
    AIClassifyResponse,
    DuplicateCheckRequest,
)
from backend.app.services.gemini_service import (
    analyze_complaint_with_gemini,
    analyze_image_with_gemini,
    get_gemini_status,
    is_gemini_configured,
)
from backend.app.services.routing_service import suggest_routing

router = APIRouter(prefix="/api/ai", tags=["AI Complaint Analysis"])

MIME_BY_EXT = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


@router.get("/status")
def ai_status():
    """Returns AI engine status without exposing any secret key value."""
    return get_gemini_status()


@router.post("/classify", response_model=AIClassifyResponse)
async def classify_complaint(
    req: AIClassifyRequest,
    current_user: Optional[dict] = Depends(get_optional_user),
):
    combined_text = f"{req.title} {req.description}".strip()
    departments = cache_get_or_load(
        "departments_raw",
        lambda: fetch_all("SELECT id, name, category_name FROM departments ORDER BY id ASC;"),
        ttl_seconds=120.0,
    )

    result = None
    ai_warning = None

    # Primary: Google Gemini API (when key is configured)
    if is_gemini_configured():
        gemini_res, _, err = await analyze_complaint_with_gemini(
            title=req.title,
            description=req.description,
            departments=departments,
            is_emergency=req.is_emergency,
        )
        if gemini_res:
            result = gemini_res
        else:
            ai_warning = f"Gemini unavailable ({err}); used local ML classifier."

    # Fallback: Trained local TF-IDF + LogisticRegression classifier & keyword priority scorer
    if not result:
        cat_res = predict_category(combined_text)
        prio_res = assess_priority(combined_text, cat_res["category"], is_emergency=req.is_emergency)
        routing = suggest_routing(cat_res["category"], req.ward_id or 1, prio_res["priority"])
        result = {
            "category": cat_res["category"],
            "confidence": cat_res["confidence"],
            "suggestions": cat_res["suggestions"],
            "suggested_priority": prio_res["priority"],
            "priority_score": prio_res["score"],
            "sla_target_hours": prio_res["sla_target_hours"],
            "priority_reasons": prio_res["reasons"],
            "suggested_department_id": routing["department_id"],
            "suggested_department_name": routing["department_name"],
            "requires_human_review": cat_res["requires_human_review"],
            "ai_provider": "local_ml_fallback" if is_gemini_configured() else "local_ml",
            "gemini_used": False,
        }

    # Only return duplicate complaint metadata to authenticated callers to protect privacy
    duplicates = []
    if current_user is not None:
        active_complaints = fetch_all(
            """
            SELECT id, complaint_uid, title, description, category, status, latitude, longitude
            FROM complaints
            WHERE status != 'Rejected';
            """
        )
        duplicates = find_similar_complaints(
            title=req.title,
            description=req.description,
            existing_complaints=active_complaints,
            category=result["category"],
            latitude=req.latitude,
            longitude=req.longitude,
        )

    result["ai_warning"] = ai_warning
    result["potential_duplicates"] = duplicates
    return result


@router.post("/duplicates")
def detect_duplicate_complaints(req: DuplicateCheckRequest, current_user: dict = Depends(get_current_user)):
    """Returns potentially similar existing complaints for review (never deletes automatically)."""
    active_complaints = fetch_all(
        """
        SELECT id, complaint_uid, title, description, category, status, latitude, longitude
        FROM complaints
        WHERE status != 'Rejected';
        """
    )
    matches = find_similar_complaints(
        title=req.title,
        description=req.description,
        existing_complaints=active_complaints,
        category=req.category,
        latitude=req.latitude,
        longitude=req.longitude,
        exclude_id=req.exclude_complaint_id,
    )
    return {"count": len(matches), "duplicates": matches}


@router.post("/analyze-image")
async def analyze_image(file: UploadFile = File(...)):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format. Allowed: {', '.join(sorted(ALLOWED_IMAGE_EXTENSIONS))}",
        )

    contents = await file.read()
    if len(contents) > MAX_UPLOAD_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail=f"Image exceeds maximum size of {MAX_UPLOAD_SIZE_MB} MB.")

    exif_lat, exif_lng = extract_exif_gps(contents)
    ai_warning = None

    if is_gemini_configured():
        gemini_img, _, err = await analyze_image_with_gemini(
            image_bytes=contents,
            mime_type=MIME_BY_EXT.get(ext, "image/jpeg"),
            filename=file.filename or "",
        )
        if gemini_img:
            gemini_img["file_size_kb"] = round(len(contents) / 1024, 1)
            gemini_img["exif_latitude"] = exif_lat
            gemini_img["exif_longitude"] = exif_lng
            gemini_img["ai_warning"] = None
            return gemini_img
        ai_warning = f"Gemini vision unavailable ({err}); used local image analyzer."

    fallback = analyze_image_evidence(contents, filename=file.filename or "")
    fallback["ai_warning"] = ai_warning
    return fallback
