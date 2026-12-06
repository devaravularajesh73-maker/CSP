"""
CIVIX.AI — Translation & Multilingual Grievance REST Endpoints
Provides:
1. POST /api/translation/detect (Script & language identification)
2. POST /api/translation/translate (Arbitrary text translation with caching)
3. GET  /api/complaints/{id}/translate (Full dual-language grievance report translation)
4. POST /api/complaints/{id}/instructions (Department officer instructions in native language)
5. POST /api/complaints/{id}/worker-remarks (Field worker resolution remarks in native language)
6. POST /api/complaints/{id}/citizen-feedback (Citizen resolution feedback in native language)
7. PUT  /api/auth/preferences (User multilingual & voice preferences persistence)
"""

from typing import Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from backend.app.models.schemas import (
    DetectLanguageRequest, DetectLanguageResponse,
    TranslateTextRequest, TranslateTextResponse,
    UserPreferencesUpdateRequest,
    GrievanceInstructionsRequest,
    WorkerRemarksRequest,
    CitizenFeedbackRequest
)
from backend.app.services.translation_service import translation_agent, detect_language, LANGUAGE_NAMES
from backend.app.auth import get_current_user, get_optional_user
from backend.app.database import fetch_one, execute_query, execute_insert

router = APIRouter(prefix="/api/translation", tags=["Multilingual Translation"])

@router.post("/detect", response_model=DetectLanguageResponse)
def detect_text_language(req: DetectLanguageRequest):
    """Detects Indian script / language of supplied text."""
    res = detect_language(req.text)
    return res

@router.post("/translate", response_model=TranslateTextResponse)
async def translate_text_endpoint(req: TranslateTextRequest):
    """Translates text between English and Indian languages with caching."""
    res = await translation_agent.translate_text(
        text=req.text,
        target_lang=req.target_language,
        source_lang=req.source_language,
        complaint_id=req.complaint_id,
        entity_type=req.entity_type
    )
    return res

@router.get("/languages")
def get_supported_languages():
    """Returns list of supported Indian languages with native scripts."""
    return [
        {"code": code, "name": name.split(" (")[0], "native_name": name, "dir": "rtl" if code in ["ur", "ks", "sd"] else "ltr"}
        for code, name in LANGUAGE_NAMES.items()
    ]

# ====================================================================
# Grievance Communication Translation Endpoints (Officer, Worker, Citizen)
# ====================================================================
complaint_trans_router = APIRouter(prefix="/api/complaints", tags=["Grievance Translation"])

@complaint_trans_router.get("/{id}/translate")
async def get_translated_complaint(
    id: int,
    target_language: str = Query("en", description="Target ISO language code (e.g. kn, hi, ta, te, en)"),
    current_user: Optional[dict] = Depends(get_optional_user)
):
    """
    Retrieves full dual-language grievance report (original + translated).
    Translates title, description, category, status, department, instructions, remarks, and feedback.
    """
    try:
        user_id = current_user["id"] if current_user else None
        res = await translation_agent.translate_complaint_full(id, target_language, user_id)
        return res
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Translation failed: {str(e)}")

@complaint_trans_router.post("/{id}/instructions")
async def post_officer_instructions(
    id: int,
    req: GrievanceInstructionsRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Department officer writes instructions in their native language (e.g. Hindi/Kannada).
    Instructions are stored with detected language and translated on-the-fly for field workers.
    """
    if current_user["role"] not in ["administrator", "department_officer"]:
        raise HTTPException(status_code=403, detail="Only officers or administrators can post work instructions.")

    c = fetch_one("SELECT id FROM complaints WHERE id = ?;", (id,))
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")

    det_lang = req.language or detect_language(req.instructions)["language"]

    execute_query("""
        UPDATE complaints 
        SET officer_instructions = ?, officer_instructions_language = ?, updated_at = datetime('now')
        WHERE id = ?;
    """, (req.instructions.strip(), det_lang, id))

    # Invalidate cached translations for this complaint
    execute_query("DELETE FROM grievance_translations WHERE complaint_id = ?;", (id,))
    execute_query("DELETE FROM communication_translations WHERE complaint_id = ? AND entity_type = 'officer_instructions';", (id,))

    return {
        "status": "success",
        "complaint_id": id,
        "instructions": req.instructions.strip(),
        "language": det_lang,
        "language_name": LANGUAGE_NAMES.get(det_lang, det_lang),
        "message": "Officer instructions recorded with language attribution."
    }

@complaint_trans_router.post("/{id}/worker-remarks")
async def post_worker_remarks(
    id: int,
    req: WorkerRemarksRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Field worker submits work completion remarks in their native language (e.g. Tamil/Kannada).
    Remarks are stored with language attribution and can be read by officers/citizens in their preferred languages.
    """
    if current_user["role"] not in ["administrator", "field_worker", "department_officer"]:
        raise HTTPException(status_code=403, detail="Unauthorized.")

    c = fetch_one("SELECT id FROM complaints WHERE id = ?;", (id,))
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")

    det_lang = req.language or detect_language(req.remarks)["language"]

    execute_query("""
        UPDATE complaints 
        SET worker_remarks = ?, worker_remarks_language = ?, status = 'Resolution Submitted', updated_at = datetime('now')
        WHERE id = ?;
    """, (req.remarks.strip(), det_lang, id))

    # Invalidate cached translations
    execute_query("DELETE FROM grievance_translations WHERE complaint_id = ?;", (id,))
    execute_query("DELETE FROM communication_translations WHERE complaint_id = ? AND entity_type = 'worker_remarks';", (id,))

    return {
        "status": "success",
        "complaint_id": id,
        "worker_remarks": req.remarks.strip(),
        "language": det_lang,
        "language_name": LANGUAGE_NAMES.get(det_lang, det_lang),
        "message": "Field worker remarks recorded in native language."
    }

@complaint_trans_router.post("/{id}/citizen-feedback")
async def post_citizen_feedback(
    id: int,
    req: CitizenFeedbackRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Citizen submits feedback and rating in their native language (e.g. Kannada).
    """
    c = fetch_one("SELECT id, citizen_id FROM complaints WHERE id = ?;", (id,))
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")

    det_lang = req.language or detect_language(req.feedback)["language"]

    execute_query("""
        UPDATE complaints 
        SET citizen_feedback = ?, citizen_feedback_language = ?, status = 'Resolved', updated_at = datetime('now')
        WHERE id = ?;
    """, (req.feedback.strip(), det_lang, id))

    # Also record in feedback table if exists
    try:
        execute_insert("""
            INSERT INTO feedback (complaint_id, citizen_id, rating, comments, created_at)
            VALUES (?, ?, ?, ?, datetime('now'));
        """, (id, current_user["id"], req.rating or 5, req.feedback.strip()))
    except Exception:
        pass

    # Invalidate cache
    execute_query("DELETE FROM grievance_translations WHERE complaint_id = ?;", (id,))
    execute_query("DELETE FROM communication_translations WHERE complaint_id = ? AND entity_type = 'citizen_feedback';", (id,))

    return {
        "status": "success",
        "complaint_id": id,
        "citizen_feedback": req.feedback.strip(),
        "language": det_lang,
        "language_name": LANGUAGE_NAMES.get(det_lang, det_lang),
        "message": "Citizen resolution feedback recorded."
    }

# ====================================================================
# User Preferences Persistence Route
# ====================================================================
pref_router = APIRouter(prefix="/api/auth", tags=["Authentication & User Preferences"])

@pref_router.put("/preferences")
def update_user_preferences(
    req: UserPreferencesUpdateRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Updates the authenticated user's multilingual and voice preferences.
    """
    user_id = current_user["id"]
    updates = []
    params = []

    if req.preferred_language is not None:
        updates.append("preferred_language = ?")
        params.append(req.preferred_language)

    if req.preferred_grievance_language is not None:
        updates.append("preferred_grievance_language = ?")
        params.append(req.preferred_grievance_language)

    if req.auto_translate is not None:
        updates.append("auto_translate = ?")
        params.append(1 if req.auto_translate else 0)

    if req.preferred_voice_language is not None:
        updates.append("preferred_voice_language = ?")
        params.append(req.preferred_voice_language)

    if not updates:
        return {"status": "noop", "message": "No preferences updated"}

    params.append(user_id)
    execute_query(f"UPDATE users SET {', '.join(updates)} WHERE id = ?;", tuple(params))

    updated_user = fetch_one("SELECT id, name, email, role, preferred_language, preferred_grievance_language, auto_translate, preferred_voice_language FROM users WHERE id = ?;", (user_id,))

    return {
        "status": "success",
        "message": "User multilingual preferences successfully updated.",
        "user": updated_user
    }
