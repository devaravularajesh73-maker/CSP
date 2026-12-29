"""
Google Gemini API integration service for AI-assisted complaint analysis.
- Uses x-goog-api-key header (never leaks API key into query strings or logs).
- Uses GEMINI_MODEL (default: 'gemini-flash-latest') and automatically discovers
  a supported current generateContent Flash model via /v1beta/models if needed.
- Returns structured JSON results for complaint classification, priority detection,
  department recommendation, and image evidence analysis.
- Fails gracefully so the app falls back to the local ML classifier when unconfigured
  or temporarily unreachable.
"""
import base64
import json
import re
from typing import Any, Dict, List, Optional, Tuple
import httpx
from backend.app.config import GEMINI_API_KEY, GEMINI_MODEL, GEMINI_TIMEOUT_SECONDS

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"

ALLOWED_CATEGORIES = [
    "Garbage Accumulation",
    "Potholes & Road Damage",
    "Broken Streetlights & Electrical",
    "Blocked Drainage & Sewage",
    "Water Leakage & Supply",
    "Public Health & Sanitation",
]

ALLOWED_PRIORITIES = ["Low", "Medium", "High", "Urgent"]

SLA_BY_PRIORITY = {"Urgent": 6, "High": 24, "Medium": 48, "Low": 72}

_resolved_model: Optional[str] = None
_last_error: Optional[str] = None


def is_gemini_configured() -> bool:
    return bool(GEMINI_API_KEY and len(GEMINI_API_KEY) >= 10)


def get_gemini_status() -> Dict[str, Any]:
    return {
        "gemini_configured": is_gemini_configured(),
        "configured_model": GEMINI_MODEL,
        "resolved_model": _resolved_model or (GEMINI_MODEL if is_gemini_configured() else None),
        "provider_mode": "gemini_with_local_fallback" if is_gemini_configured() else "local_ml_only",
        "last_error": _last_error,
    }


def _extract_json_object(text: str) -> Optional[dict]:
    if not text:
        return None
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                return parsed if isinstance(parsed, dict) else None
            except json.JSONDecodeError:
                return None
    return None


def _pick_supported_model(models: List[dict]) -> Optional[str]:
    """Selects the best currently available generateContent model from /v1beta/models."""
    usable = []
    for m in models:
        name = (m.get("name") or "").replace("models/", "").strip()
        methods = m.get("supportedGenerationMethods") or []
        if not name or "generateContent" not in methods:
            continue
        low = name.lower()
        if any(skip in low for skip in ("embedding", "imagen", "veo", "tts", "audio", "live", "thinking-exp")):
            continue
        usable.append(name)

    if not usable:
        return None

    # Prefer configured model if available
    if GEMINI_MODEL in usable:
        return GEMINI_MODEL

    # Prefer rolling alias
    if "gemini-flash-latest" in usable:
        return "gemini-flash-latest"

    # Prefer newest non-lite stable flash model (e.g. gemini-3.x-flash)
    flash_models = sorted(
        [n for n in usable if "flash" in n.lower() and "lite" not in n.lower()],
        reverse=True,
    )
    if flash_models:
        return flash_models[0]

    # Any flash model (including lite)
    any_flash = sorted([n for n in usable if "flash" in n.lower()], reverse=True)
    if any_flash:
        return any_flash[0]

    return usable[0]


async def _discover_current_model(client: httpx.AsyncClient, headers: dict) -> Optional[str]:
    try:
        resp = await client.get(f"{GEMINI_BASE_URL}/models", headers=headers)
        if resp.status_code != 200:
            return None
        data = resp.json()
        return _pick_supported_model(data.get("models") or [])
    except Exception:
        return None


async def _generate_json(parts: List[dict]) -> Tuple[Optional[dict], Optional[str], Optional[str]]:
    """
    Calls Gemini generateContent and returns (parsed_json, model_used, error_message).
    If the configured model returns 404/400 indicating it's retired or unsupported,
    queries /v1beta/models to auto-select a currently supported model supported by this key.
    """
    global _resolved_model, _last_error

    if not is_gemini_configured():
        return None, None, "GEMINI_API_KEY is not configured."

    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY,
    }
    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "responseMimeType": "application/json",
        },
    }

    model_to_try = _resolved_model or GEMINI_MODEL

    try:
        async with httpx.AsyncClient(timeout=GEMINI_TIMEOUT_SECONDS) as client:
            url = f"{GEMINI_BASE_URL}/models/{model_to_try}:generateContent"
            resp = await client.post(url, headers=headers, json=payload)

            # Retry once with a discovered supported model if model alias is retired/unavailable
            if resp.status_code in (400, 404):
                discovered = await _discover_current_model(client, headers)
                if discovered and discovered != model_to_try:
                    model_to_try = discovered
                    url = f"{GEMINI_BASE_URL}/models/{model_to_try}:generateContent"
                    resp = await client.post(url, headers=headers, json=payload)

            if resp.status_code != 200:
                err_msg = f"Gemini HTTP {resp.status_code}"
                try:
                    err_detail = (resp.json().get("error") or {}).get("message") or ""
                    if err_detail:
                        err_msg = f"Gemini HTTP {resp.status_code}: {err_detail[:180]}"
                except Exception:
                    pass
                _last_error = err_msg
                return None, None, err_msg

            data = resp.json()
            candidates = data.get("candidates") or []
            if not candidates:
                _last_error = "Gemini returned no candidates."
                return None, None, _last_error

            text_parts = [
                p.get("text", "")
                for p in (candidates[0].get("content") or {}).get("parts") or []
                if isinstance(p, dict) and p.get("text")
            ]
            parsed = _extract_json_object("\n".join(text_parts))
            if not parsed:
                _last_error = "Gemini returned invalid JSON."
                return None, None, _last_error

            _resolved_model = model_to_try
            _last_error = None
            return parsed, model_to_try, None
    except httpx.TimeoutException:
        _last_error = "Gemini request timed out."
        return None, None, _last_error
    except Exception as exc:
        _last_error = f"Gemini request error: {type(exc).__name__}"
        return None, None, _last_error


async def analyze_complaint_with_gemini(
    title: str,
    description: str,
    departments: List[dict],
    is_emergency: bool = False,
) -> Tuple[Optional[dict], Optional[str], Optional[str]]:
    """
    Uses Gemini API to classify a civic complaint, assess priority/urgency,
    and recommend a matching department from the real database department list.
    """
    dept_lines = [
        f"- id={d['id']}, name=\"{d['name']}\", category=\"{d['category_name']}\""
        for d in departments
    ]
    dept_block = "\n".join(dept_lines) if dept_lines else "- id=1, name=\"General\", category=\"General\""

    prompt = f"""You are a civic complaint triage assistant for a municipal grievance management system.
Analyze the complaint below and return ONLY valid JSON matching this exact schema:
{{
  "category": one of {json.dumps(ALLOWED_CATEGORIES)},
  "confidence": float between 0.0 and 1.0,
  "suggestions": [{{"category": string, "confidence": float}}],
  "suggested_priority": one of {json.dumps(ALLOWED_PRIORITIES)},
  "priority_score": integer between 0 and 100,
  "priority_reasons": [short factual reason strings],
  "suggested_department_id": integer matching one of the department IDs listed below
}}

Rules:
- If citizen_flagged_emergency is true, set suggested_priority to "Urgent" and priority_score >= 80.
- Base your decision strictly on the complaint text; do not invent facts or addresses.
- Include up to 3 category suggestions ordered by confidence.

Available Departments:
{dept_block}

Complaint:
- title: {title}
- description: {description}
- citizen_flagged_emergency: {str(bool(is_emergency)).lower()}
"""
    parsed, model_used, err = await _generate_json([{"text": prompt}])
    if not parsed:
        return None, None, err

    # Normalize & validate output against real categories/priorities/departments
    cat = parsed.get("category")
    if cat not in ALLOWED_CATEGORIES:
        cat = ALLOWED_CATEGORIES[0]

    try:
        conf = float(parsed.get("confidence", 0.8))
    except (TypeError, ValueError):
        conf = 0.8
    conf = round(max(0.0, min(0.99, conf)), 2)

    prio = parsed.get("suggested_priority")
    if prio not in ALLOWED_PRIORITIES:
        prio = "Medium"
    if is_emergency:
        prio = "Urgent"

    try:
        prio_score = int(parsed.get("priority_score", 50))
    except (TypeError, ValueError):
        prio_score = 50
    prio_score = max(0, min(100, prio_score))
    if is_emergency:
        prio_score = max(80, prio_score)

    reasons = parsed.get("priority_reasons") or []
    if not isinstance(reasons, list):
        reasons = [str(reasons)]
    reasons = [str(r)[:160] for r in reasons[:4]]
    if is_emergency and not any("emergency" in r.lower() for r in reasons):
        reasons.insert(0, "Flagged as an emergency complaint by citizen.")

    valid_dept_ids = {int(d["id"]): d["name"] for d in departments}
    dept_id = parsed.get("suggested_department_id")
    try:
        dept_id = int(dept_id) if dept_id is not None else None
    except (TypeError, ValueError):
        dept_id = None
    if dept_id not in valid_dept_ids:
        dept_id = next((int(d["id"]) for d in departments if d["category_name"] == cat), None)
        if dept_id is None and departments:
            dept_id = int(departments[0]["id"])

    raw_sugs = parsed.get("suggestions") or []
    sugs = []
    if isinstance(raw_sugs, list):
        for s in raw_sugs[:3]:
            if isinstance(s, dict) and s.get("category") in ALLOWED_CATEGORIES:
                try:
                    sc = round(max(0.0, min(0.99, float(s.get("confidence", 0.5)))), 2)
                except (TypeError, ValueError):
                    sc = 0.5
                sugs.append({"category": s["category"], "confidence": sc})
    if not sugs:
        sugs = [{"category": cat, "confidence": conf}]

    return {
        "category": cat,
        "confidence": conf,
        "suggestions": sugs,
        "suggested_priority": prio,
        "priority_score": prio_score,
        "sla_target_hours": SLA_BY_PRIORITY.get(prio, 48),
        "priority_reasons": reasons,
        "suggested_department_id": dept_id,
        "suggested_department_name": valid_dept_ids.get(dept_id, "General Civic Department"),
        "requires_human_review": conf < 0.70,
        "ai_provider": f"gemini ({model_used})",
        "gemini_used": True,
    }, model_used, None


async def analyze_image_with_gemini(
    image_bytes: bytes,
    mime_type: str,
    filename: str = "",
) -> Tuple[Optional[dict], Optional[str], Optional[str]]:
    """
    Uses Gemini multimodal vision to inspect uploaded complaint evidence photos.
    """
    b64 = base64.b64encode(image_bytes).decode("utf-8")
    prompt = f"""Inspect this civic complaint evidence photograph (filename hint: {filename}) and return ONLY valid JSON:
{{
  "visual_classification": one of {json.dumps(ALLOWED_CATEGORIES)},
  "visual_severity_assessment": one of {json.dumps(ALLOWED_PRIORITIES)},
  "visual_tags": [3 to 5 short lowercase tags],
  "summary": "1 concise sentence describing what visible civic issue appears in the photo"
}}
Do not invent locations or details not visible in the image."""

    parsed, model_used, err = await _generate_json([
        {"text": prompt},
        {"inline_data": {"mime_type": mime_type or "image/jpeg", "data": b64}},
    ])
    if not parsed:
        return None, None, err

    cat = parsed.get("visual_classification")
    if cat not in ALLOWED_CATEGORIES:
        cat = ALLOWED_CATEGORIES[0]
    sev = parsed.get("visual_severity_assessment")
    if sev not in ALLOWED_PRIORITIES:
        sev = "Medium"
    tags = parsed.get("visual_tags") or []
    if not isinstance(tags, list):
        tags = []
    tags = [str(t)[:40] for t in tags[:6]]

    return {
        "visual_classification": cat,
        "visual_severity_assessment": sev,
        "visual_tags": tags,
        "summary": str(parsed.get("summary") or "")[:240],
        "ai_provider": f"gemini ({model_used})",
        "gemini_used": True,
    }, model_used, None
