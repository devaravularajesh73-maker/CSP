"""
AI & Agentic REST Endpoints.
Classification, Priority Assessment, Duplicate Detection, and Routing.
"""
from fastapi import APIRouter, UploadFile, File
from backend.app.models.schemas import AIClassifyRequest, AIClassifyResponse, DuplicateCheckRequest
from backend.app.ml.classifier_service import predict_category, assess_priority, detect_duplicates, analyze_image_heuristics
from backend.app.services.routing_service import suggest_routing
from backend.app.database import fetch_all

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

    # 4. Duplicate Check (if coordinates provided)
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

