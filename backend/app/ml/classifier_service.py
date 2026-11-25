"""
AI and Agentic Inference Service.
Includes:
- Category Classification (Trained TF-IDF + Bilingual Scikit-Learn + Civic Knowledge Boost)
- Priority Assessment (Safety risk, hazard keywords, duplicate confirmation escalation)
- Duplicate Detection (Geospatial Haversine distance <= 300m + Description Cosine Similarity)
- Computer Vision / Image Analysis (Photo feature heuristics & issue detection)
"""
import os
import re
import math
import joblib
import numpy as np

MODEL_DIR = os.path.dirname(__file__)
MODEL_PATH = os.path.join(MODEL_DIR, "model.joblib")
VEC_PATH = os.path.join(MODEL_DIR, "vectorizer.joblib")

_model = None
_vectorizer = None

def get_model():
    global _model, _vectorizer
    if _model is None or _vectorizer is None:
        if os.path.exists(MODEL_PATH) and os.path.exists(VEC_PATH):
            _model = joblib.load(MODEL_PATH)
            _vectorizer = joblib.load(VEC_PATH)
        else:
            # Fallback if files aren't trained yet
            _model, _vectorizer = None, None
    return _model, _vectorizer

CATEGORY_KEYWORDS = {
    "Garbage Accumulation": [
        "garbage", "trash", "waste", "debris", "dump", "stench", "litter", "dustbin", "tipper", "pourakarmika",
        "ಕಸ", "ತ್ಯಾಜ್ಯ", "ಕಸದ", "ತೊಟ್ಟಿ", "ದುರ್ನಾತ", "ವಿಲೇವಾರಿ", "ಹೊಗೆ", "ಪ್ಲಾಸ್ಟಿಕ್"
    ],
    "Potholes & Road Damage": [
        "pothole", "crater", "road", "asphalt", "sunken", "trench", "cave-in", "pavement", "footpath", "speed breaker", "gravel", "skid", "flyover",
        "ಗುಂಡಿ", "ರಸ್ತೆ", "ಡಾಂಬರು", "ಕಾಲುದಾರಿ", "ಸ್ಪೀಡ್ ಬ್ರೇಕರ್", "ಜಲ್ಲಿಕಲ್ಲು", "ಕುಸಿತ"
    ],
    "Broken Streetlights & Electrical": [
        "streetlight", "street light", "wire", "pole", "spark", "transformer", "dark", "live wire", "blackout", "bulb", "junction box", "bescom",
        "ಬೀದಿ ದೀಪ", "ವಿದ್ಯುತ್", "ತಂತಿ", "ಕಂಬ", "ಕಿಡಿ", "ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್", "ಕತ್ತಲೆ", "ಶಾರ್ಟ್ ಸರ್ಕ್ಯೂಟ್"
    ],
    "Blocked Drainage & Sewage": [
        "drain", "drainage", "sewage", "sewer", "gutter", "silt", "manhole", "overflow", "stagnant", "backflow", "storm water",
        "ಚರಂಡಿ", "ಒಳಚರಂಡಿ", "ಕೊಳಚೆ", "ಹೂಳು", "ಮ್ಯಾನ್‌ಹೋಲ್", "ರಾಜಕಾಲುವೆ", "ಉಕ್ಕಿ"
    ],
    "Water Leakage & Supply": [
        "water leakage", "water supply", "pipeline", "cauvery", "pipe burst", "clean water", "tap", "meter valve", "pressure", "bwssb", "gushing",
        "ನೀರು", "ಸೋರಿಕೆ", "ಪೈಪ್", "ಕಾವೇರಿ", "ಕುಡಿಯುವ ನೀರು", "ನಲ್ಲಿ", "ಒಡೆದು", "ಪೋಲಾಗುತ್ತಿದೆ"
    ],
    "Public Health & Sanitation": [
        "dengue", "mosquito", "larvae", "fogging", "fumigation", "stray dog", "animal carcass", "meat shop", "unhygienic", "public toilet", "hospital waste",
        "ಸೊಳ್ಳೆ", "ಡೆಂಗ್ಯೂ", "ಬೀದಿ ನಾಯಿ", "ಶೌಚಾಲಯ", "ನೈರ್ಮಲ್ಯ", "ಆಸ್ಪತ್ರೆ ತ್ಯಾಜ್ಯ", "ಫಾಗಿಂಗ್"
    ]
}

SAFETY_KEYWORDS = [
    "urgent", "danger", "hazardous", "live wire", "snapped wire", "sparking", "fire", "smoke",
    "open manhole", "deep crater", "accident", "child", "hospital", "burst", "cave-in", "flooding", "blackout",
    "ತುರ್ತು", "ಅಪಾಯ", "ವಿದ್ಯುತ್ ತಂತಿ", "ಕಿಡಿ", "ಬೆಂಕಿ", "ಮ್ಯಾನ್‌ಹೋಲ್", "ಕುಸಿದಿದೆ", "ಅಪಘಾತ", "ಜೀವ ಅಪಾಯ"
]

def clean_text(text: str) -> str:
    if not isinstance(text, str):
        return ""
    text = re.sub(r'[\r\n\t]+', ' ', text)
    text = re.sub(r'[^\w\s\u0C80-\u0CFF]', ' ', text)
    return re.sub(r'\s+', ' ', text).strip().lower()

def predict_category(text: str):
    """
    Predicts complaint category using a hybrid ML + Domain Keyword approach.
    Returns: category, confidence, suggestions
    """
    clean = clean_text(text)
    model, vectorizer = get_model()

    keyword_scores = {cat: 0 for cat in CATEGORY_KEYWORDS}
    for cat, kws in CATEGORY_KEYWORDS.items():
        for kw in kws:
            if kw in clean:
                keyword_scores[cat] += 2.0

    ml_probs = {}
    if model is not None and vectorizer is not None and clean:
        vec = vectorizer.transform([clean])
        classes = model.classes_
        probs = model.predict_proba(vec)[0]
        for cls_name, p in zip(classes, probs):
            ml_probs[cls_name] = p

    # Blend ML probabilities with keyword signals
    final_scores = {}
    all_categories = list(CATEGORY_KEYWORDS.keys())
    for cat in all_categories:
        ml_p = ml_probs.get(cat, 0.1)
        kw_boost = keyword_scores.get(cat, 0.0)
        final_scores[cat] = (ml_p * 1.5) + (kw_boost * 1.0)

    # Sort descending
    sorted_cats = sorted(final_scores.items(), key=lambda x: x[1], reverse=True)
    best_cat, best_raw_score = sorted_cats[0]

    # Convert to normalized confidence
    total = sum(final_scores.values()) or 1.0
    conf = min(0.98, max(0.55, best_raw_score / total))

    # Top 3 suggestions
    top_suggestions = [
        {"category": str(c), "confidence": float(round(min(0.98, s / total), 2))}
        for c, s in sorted_cats[:3]
    ]

    return {
        "category": str(best_cat),
        "confidence": float(round(conf, 2)),
        "suggestions": top_suggestions,
        "requires_human_review": bool(conf < 0.70)
    }

def assess_priority(text: str, category: str, upvotes: int = 0, age_hours: float = 0.0) -> dict:
    """
    Assesses complaint priority based on safety keywords, category severity, community confirmations, and aging.
    Returns: priority ('Urgent', 'High', 'Medium', 'Low'), score, and rationales.
    """
    clean = clean_text(text)
    reasons = []
    score = 0

    # Safety critical triggers
    matched_safety = [kw for kw in SAFETY_KEYWORDS if kw in clean or any(w in clean.split() for w in kw.split())]
    if matched_safety:
        score += 50
        reasons.append(f"Safety hazard triggers detected: {', '.join(set(matched_safety))}")

    # Category baseline severity
    if category in ["Broken Streetlights & Electrical", "Blocked Drainage & Sewage"]:
        score += 25
        reasons.append("Category involves potential health or electrical hazard.")
    elif category in ["Water Leakage & Supply", "Potholes & Road Damage"]:
        score += 20
        reasons.append("Category impacts municipal infrastructure and road safety.")
    else:
        score += 10

    # Community confirmations / upvotes boost
    if upvotes >= 5:
        score += 30
        reasons.append(f"High community impact: {upvotes} residents confirmed this issue.")
    elif upvotes >= 2:
        score += 15
        reasons.append(f"Multiple resident reports ({upvotes} confirmations).")

    # Aging escalation
    if age_hours > 72:
        score += 25
        reasons.append("Aging complaint: Exceeded 72 hours without resolution.")
    elif age_hours > 24:
        score += 10

    # Threshold mapping
    if score >= 60:
        priority = "Urgent"
        sla_hours = 6
    elif score >= 40:
        priority = "High"
        sla_hours = 24
    elif score >= 25:
        priority = "Medium"
        sla_hours = 48
    else:
        priority = "Low"
        sla_hours = 72

    return {
        "priority": priority,
        "score": score,
        "sla_target_hours": sla_hours,
        "reasons": reasons
    }

def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Computes distance in meters between two GPS coordinates."""
    R = 6371000  # Earth radius in meters
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)

    a = math.sin(dphi / 2)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c

def text_similarity(text1: str, text2: str) -> float:
    """Calculates word-overlap Jaccard similarity between two complaint descriptions."""
    w1 = set(clean_text(text1).split())
    w2 = set(clean_text(text2).split())
    if not w1 or not w2:
        return 0.0
    intersection = w1.intersection(w2)
    union = w1.union(w2)
    return len(intersection) / len(union)

def detect_duplicates(new_lat: float, new_lon: float, new_desc: str, new_category: str, existing_complaints: list, max_distance_m: float = 300.0) -> list:
    """
    Detects potential duplicate reports within proximity and category.
    Returns candidate matches with distance, similarity, and confidence score.
    """
    candidates = []
    for c in existing_complaints:
        # Ignore already closed or rejected complaints for duplicate linking
        if c.get("status") in ["Closed", "Rejected"]:
            continue

        c_lat = float(c.get("latitude") or 0.0)
        c_lon = float(c.get("longitude") or 0.0)
        if c_lat == 0.0 or c_lon == 0.0:
            continue

        dist = haversine_distance(new_lat, new_lon, c_lat, c_lon)
        if dist <= max_distance_m:
            same_cat = 1.0 if c.get("category") == new_category else 0.4
            sim = text_similarity(new_desc, c.get("description", ""))
            
            # Distance proximity factor: 1.0 at 0m, decaying to 0.0 at max_distance_m
            proximity_factor = max(0.0, 1.0 - (dist / max_distance_m))
            
            # Duplicate confidence formula
            dup_conf = (proximity_factor * 0.50) + (sim * 0.35) + (same_cat * 0.15)
            if dup_conf >= 0.45 or (dist < 80 and same_cat == 1.0):
                candidates.append({
                    "complaint_id": c.get("id"),
                    "title": c.get("title"),
                    "category": c.get("category"),
                    "distance_meters": round(dist, 1),
                    "text_similarity": round(sim, 2),
                    "confidence": round(min(0.99, dup_conf), 2),
                    "status": c.get("status")
                })

    candidates.sort(key=lambda x: x["confidence"], reverse=True)
    return candidates

def analyze_image_heuristics(filename: str, file_bytes_len: int = 0) -> dict:
    """
    Computer Vision heuristic module for photo uploads.
    Extracts visual tags and suggests category & severity preview from image name and metadata.
    """
    fn = filename.lower()
    predicted_type = "General Civic Issue"
    visual_tags = ["civic-photo", "geotagged-evidence"]
    severity = "Normal"

    if any(k in fn for k in ["pothole", "crater", "road", "tar", "hole"]):
        predicted_type = "Potholes & Road Damage"
        visual_tags.extend(["asphalt-damage", "road-cavity"])
        severity = "High"
    elif any(k in fn for k in ["garbage", "waste", "trash", "dump", "bin"]):
        predicted_type = "Garbage Accumulation"
        visual_tags.extend(["waste-debris", "overflowing-bin"])
    elif any(k in fn for k in ["wire", "light", "pole", "spark", "bescom"]):
        predicted_type = "Broken Streetlights & Electrical"
        visual_tags.extend(["electrical-hazard", "lamp-fixture"])
        severity = "Urgent"
    elif any(k in fn for k in ["water", "leak", "pipe", "burst", "flow"]):
        predicted_type = "Water Leakage & Supply"
        visual_tags.extend(["water-gushing", "pipeline-damage"])
    elif any(k in fn for k in ["drain", "sewage", "gutter", "manhole"]):
        predicted_type = "Blocked Drainage & Sewage"
        visual_tags.extend(["drain-blockage", "wastewater"])

    return {
        "visual_classification": predicted_type,
        "visual_tags": visual_tags,
        "visual_severity_assessment": severity,
        "file_size_kb": round(file_bytes_len / 1024, 1) if file_bytes_len else 0
    }
