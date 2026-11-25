"""
AI & Agentic REST Endpoints.
Classification, Priority Assessment, Duplicate Detection,
and Advanced Agentic Multi-Model Chatbot (Gemini + Ollama + Local).
"""
import os
import shutil
from typing import Optional
from fastapi import APIRouter, UploadFile, File, Form, Depends, Request
from backend.app.models.schemas import (
    AIClassifyRequest, AIClassifyResponse, DuplicateCheckRequest,
    AIChatRequest, AIChatResponse
)
from backend.app.ml.classifier_service import predict_category, assess_priority, detect_duplicates, analyze_image_heuristics
from backend.app.services.routing_service import suggest_routing
from backend.app.services.ai_agent_service import agentic_engine
from backend.app.auth import get_optional_user
from backend.app.database import fetch_all
from backend.app.config import GEMINI_API_KEY, GEMINI_MODEL, OLLAMA_HOST, OLLAMA_MODEL

router = APIRouter(prefix="/api/ai", tags=["Agentic AI"])

@router.post("/classify", response_model=AIClassifyResponse)
def classify_complaint(req: AIClassifyRequest):
    combined_text = f"{req.title} {req.description}".strip()
    
    # 1. Category Classification
    cat_res = predict_category(combined_text)
    category = cat_res["category"]
    confidence = cat_res["confidence"]
    suggestions = cat_res["suggestions"]

    # 2. Priority Assessment
    prio_res = assess_priority(combined_text, category)
    suggested_priority = prio_res["priority"]
    priority_score = prio_res["score"]
    sla_target_hours = prio_res["sla_target_hours"]
    priority_reasons = prio_res["reasons"]

    # 3. Agentic Routing Suggestion
    ward_id = req.ward_id or 1
    routing = suggest_routing(category, ward_id, suggested_priority)

    # 4. Duplicate Check
    potential_duplicates = []
    if req.latitude is not None and req.longitude is not None:
        active_complaints = fetch_all("""
            SELECT id, title, description, category, latitude, longitude, status
            FROM complaints
            WHERE status NOT IN ('Closed', 'Rejected');
        """)
        potential_duplicates = detect_duplicates(
            req.latitude, req.longitude, req.description, category, active_complaints, max_distance_m=350.0
        )

    return {
        "category": category,
        "confidence": confidence,
        "suggestions": suggestions,
        "suggested_priority": suggested_priority,
        "priority_score": priority_score,
        "sla_target_hours": sla_target_hours,
        "priority_reasons": priority_reasons,
        "suggested_department_id": routing["department_id"],
        "suggested_department_name": routing["department_name"],
        "potential_duplicates": potential_duplicates
    }

@router.post("/duplicates")
def check_duplicates(req: DuplicateCheckRequest):
    active_complaints = fetch_all("""
        SELECT id, title, description, category, latitude, longitude, status
        FROM complaints
        WHERE status NOT IN ('Closed', 'Rejected');
    """)
    duplicates = detect_duplicates(
        req.latitude, req.longitude, req.description, req.category, active_complaints, max_distance_m=350.0
    )
    return {"count": len(duplicates), "duplicates": duplicates}

@router.post("/analyze-image")
async def analyze_image(file: UploadFile = File(...)):
    contents = await file.read()
    result = analyze_image_heuristics(file.filename, len(contents))
    return result

@router.post("/chat", response_model=AIChatResponse)
async def ai_chat(req: AIChatRequest, current_user: Optional[dict] = Depends(get_optional_user)):
    user_id = current_user["id"] if current_user else None
    res = await agentic_engine.chat(
        user_message=req.message,
        session_id=req.session_id,
        user_id=user_id,
        language=req.language or "en",
        image_base64=req.image_base64,
        preferred_model=req.preferred_model or "auto"
    )
    return res

@router.get("/models")
def get_ai_models_status():
    """Returns availability status of configured AI models (Gemini, Ollama, Local)."""
    return {
        "gemini_configured": bool(GEMINI_API_KEY),
        "ollama_configured": bool(OLLAMA_HOST),
        "gemini": {
            "configured": bool(GEMINI_API_KEY),
            "model": GEMINI_MODEL,
            "status": "Ready (API key active)" if GEMINI_API_KEY else "Standby (Awaiting GEMINI_API_KEY in .env)"
        },
        "ollama": {
            "configured": bool(OLLAMA_HOST),
            "endpoint": OLLAMA_HOST,
            "model": OLLAMA_MODEL,
            "status": "Ready (Local daemon)"
        },
        "local_agentic": {
            "configured": True,
            "engine": "Scikit-Learn TF-IDF + Hybrid Civic Knowledge Engine",
            "status": "Active (Zero-failure standby fallback)"
        }
    }
