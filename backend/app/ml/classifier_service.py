"""
AI-Assisted Complaint Analysis Service.
Provides:
- Text-side category classification (trained TF-IDF + LogisticRegression + domain keywords)
- Priority / urgency detection (safety triggers, category severity, emergency flag)
- Image-side complaint evidence analysis (Pillow visual heuristics + EXIF GPS extraction)
"""
import io
import math
import os
import re
from typing import Optional, Tuple, Dict, Any, List
import joblib
from PIL import Image
from PIL.ExifTags import TAGS, GPSTAGS
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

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
            _model, _vectorizer = None, None
    return _model, _vectorizer


CATEGORY_KEYWORDS = {
    "Garbage Accumulation": [
        "garbage", "trash", "waste", "debris", "dump", "stench", "litter", "dustbin", "tipper", "pourakarmika",
        "ಕಸ", "ತ್ಯಾಜ್ಯ", "ಕಸದ", "ತೊಟ್ಟಿ", "ದುರ್ನಾತ", "ವಿಲೇವಾರಿ", "ಹೊಗೆ", "ಪ್ಲಾಸ್ಟಿಕ್",
    ],
    "Potholes & Road Damage": [
        "pothole", "crater", "road", "asphalt", "sunken", "trench", "cave-in", "pavement", "footpath",
        "speed breaker", "gravel", "skid", "flyover",
        "ಗುಂಡಿ", "ರಸ್ತೆ", "ಡಾಂಬರು", "ಕಾಲುದಾರಿ", "ಸ್ಪೀಡ್ ಬ್ರೇಕರ್", "ಜಲ್ಲಿಕಲ್ಲು", "ಕುಸಿತ",
    ],
    "Broken Streetlights & Electrical": [
        "streetlight", "street light", "wire", "pole", "spark", "transformer", "dark", "live wire",
        "blackout", "bulb", "junction box", "bescom", "electrical",
        "ಬೀದಿ ದೀಪ", "ವಿದ್ಯುತ್", "ತಂತಿ", "ಕಂಬ", "ಕಿಡಿ", "ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್", "ಕತ್ತಲೆ", "ಶಾರ್ಟ್ ಸರ್ಕ್ಯೂಟ್",
    ],
    "Blocked Drainage & Sewage": [
        "drain", "drainage", "sewage", "sewer", "gutter", "silt", "manhole", "overflow",
        "stagnant", "backflow", "storm water",
        "ಚರಂಡಿ", "ಒಳಚರಂಡಿ", "ಕೊಳಚೆ", "ಹೂಳು", "ಮ್ಯಾನ್‌ಹೋಲ್", "ರಾಜಕಾಲುವೆ", "ಉಕ್ಕಿ",
    ],
    "Water Leakage & Supply": [
        "water leakage", "water supply", "pipeline", "cauvery", "pipe burst", "clean water",
        "tap", "meter valve", "pressure", "bwssb", "gushing", "water leak", "leakage",
        "ನೀರು", "ಸೋರಿಕೆ", "ಪೈಪ್", "ಕಾವೇರಿ", "ಕುಡಿಯುವ ನೀರು", "ನಲ್ಲಿ", "ಒಡೆದು", "ಪೋಲಾಗುತ್ತಿದೆ",
    ],
    "Public Health & Sanitation": [
        "dengue", "mosquito", "larvae", "fogging", "fumigation", "stray dog", "animal carcass",
        "meat shop", "unhygienic", "public toilet", "hospital waste",
        "ಸೊಳ್ಳೆ", "ಡೆಂಗ್ಯೂ", "ಬೀದಿ ನಾಯಿ", "ಶೌಚಾಲಯ", "ನೈರ್ಮಲ್ಯ", "ಆಸ್ಪತ್ರೆ ತ್ಯಾಜ್ಯ", "ಫಾಗಿಂಗ್",
    ],
}

SAFETY_KEYWORDS = [
    "urgent", "danger", "dangerous", "hazardous", "live wire", "snapped wire", "sparking", "fire", "smoke",
    "open manhole", "deep crater", "accident", "child", "children", "school", "hospital", "burst",
    "cave-in", "flooding", "blackout", "emergency",
    "ತುರ್ತು", "ಅಪಾಯ", "ವಿದ್ಯುತ್ ತಂತಿ", "ಕಿಡಿ", "ಬೆಂಕಿ", "ಮ್ಯಾನ್‌ಹೋಲ್", "ಕುಸಿದಿದೆ", "ಅಪಘಾತ", "ಜೀವ ಅಪಾಯ",
]


def clean_text(text: str) -> str:
    if not isinstance(text, str):
        return ""
    text = re.sub(r"[\r\n\t]+", " ", text)
    text = re.sub(r"[^\w\s\u0C80-\u0CFF]", " ", text)
    return re.sub(r"\s+", " ", text).strip().lower()


def predict_category(text: str) -> Dict[str, Any]:
    """Predicts complaint category using trained TF-IDF + LogisticRegression blended with domain keywords."""
    clean = clean_text(text)
    model, vectorizer = get_model()

    keyword_scores = {cat: 0.0 for cat in CATEGORY_KEYWORDS}
    for cat, kws in CATEGORY_KEYWORDS.items():
        for kw in kws:
            if kw in clean:
                keyword_scores[cat] += 2.0

    ml_probs = {}
    if model is not None and vectorizer is not None and clean:
        vec = vectorizer.transform([clean])
        for cls_name, p in zip(model.classes_, model.predict_proba(vec)[0]):
            ml_probs[cls_name] = float(p)

    final_scores = {
        cat: (ml_probs.get(cat, 0.1) * 1.5) + keyword_scores.get(cat, 0.0)
        for cat in CATEGORY_KEYWORDS
    }

    sorted_cats = sorted(final_scores.items(), key=lambda x: x[1], reverse=True)
    best_cat, best_raw_score = sorted_cats[0]
    total = sum(final_scores.values()) or 1.0
    conf = min(0.98, max(0.55, best_raw_score / total))

    top_suggestions = [
        {"category": str(c), "confidence": float(round(min(0.98, s / total), 2))}
        for c, s in sorted_cats[:3]
    ]

    return {
        "category": str(best_cat),
        "confidence": float(round(conf, 2)),
        "suggestions": top_suggestions,
        "requires_human_review": bool(conf < 0.70),
    }


def assess_priority(text: str, category: str, is_emergency: bool = False) -> Dict[str, Any]:
    """Assesses priority ('Urgent', 'High', 'Medium', 'Low') and target SLA hours."""
    clean = clean_text(text)
    reasons = []
    score = 0

    if is_emergency:
        score += 65
        reasons.append("Flagged as an emergency complaint by citizen.")

    matched_safety = [kw for kw in SAFETY_KEYWORDS if kw in clean]
    if matched_safety:
        score += 45
        reasons.append(f"Safety hazard keywords detected: {', '.join(sorted(set(matched_safety))[:5])}")

    if category in ["Broken Streetlights & Electrical", "Blocked Drainage & Sewage"]:
        score += 25
        reasons.append("Category involves potential electrical or public health hazard.")
    elif category in ["Water Leakage & Supply", "Potholes & Road Damage"]:
        score += 20
        reasons.append("Category impacts municipal infrastructure and road safety.")
    else:
        score += 10
        reasons.append("Standard civic maintenance category.")

    if score >= 60:
        priority, sla_hours = "Urgent", 6
    elif score >= 40:
        priority, sla_hours = "High", 24
    elif score >= 25:
        priority, sla_hours = "Medium", 48
    else:
        priority, sla_hours = "Low", 72

    return {
        "priority": priority,
        "score": score,
        "sla_target_hours": sla_hours,
        "reasons": reasons,
    }


def extract_exif_gps(image_bytes: bytes) -> Tuple[Optional[float], Optional[float]]:
    """Extracts GPS latitude and longitude from image EXIF metadata if present."""
    try:
        img = Image.open(io.BytesIO(image_bytes))
        exif = img._getexif()
        if not exif:
            return None, None
        gps_info = {}
        for key, value in exif.items():
            if TAGS.get(key, key) == "GPSInfo":
                for t in value:
                    gps_info[GPSTAGS.get(t, t)] = value[t]
        if "GPSLatitude" in gps_info and "GPSLongitude" in gps_info:
            def dms_to_deg(dms):
                return float(dms[0]) + float(dms[1]) / 60.0 + float(dms[2]) / 3600.0

            lat = dms_to_deg(gps_info["GPSLatitude"])
            if gps_info.get("GPSLatitudeRef", "N") == "S":
                lat = -lat
            lng = dms_to_deg(gps_info["GPSLongitude"])
            if gps_info.get("GPSLongitudeRef", "E") == "W":
                lng = -lng
            if -90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0:
                return round(lat, 6), round(lng, 6)
    except Exception:
        pass
    return None, None


def analyze_image_evidence(image_bytes: bytes, filename: str = "") -> Dict[str, Any]:
    """
    Lightweight image-side complaint evidence analysis using Pillow visual heuristics
    (color/luminance distribution in lower/center/upper image regions) and filename cues.
    """
    fn = (filename or "").lower()
    visual_tags = ["photo-evidence"]

    # Check filename cues first
    text_category = None
    if any(k in fn for k in ["pothole", "crater", "road", "tar", "asphalt"]):
        text_category = "Potholes & Road Damage"
    elif any(k in fn for k in ["garbage", "waste", "trash", "dump", "bin"]):
        text_category = "Garbage Accumulation"
    elif any(k in fn for k in ["wire", "streetlight", "light", "pole", "spark", "electrical"]):
        text_category = "Broken Streetlights & Electrical"
    elif any(k in fn for k in ["sewage", "drain", "gutter", "manhole"]):
        text_category = "Blocked Drainage & Sewage"
    elif any(k in fn for k in ["water", "leak", "pipe", "burst"]):
        text_category = "Water Leakage & Supply"

    asphalt_score = garbage_score = drainage_score = water_score = electrical_score = 0.0
    width = height = 0

    try:
        img = Image.open(io.BytesIO(image_bytes))
        width, height = img.size
        sample_img = img.convert("RGB").resize((60, 60))
        pixels = list(sample_img.getdata())

        total_br = 0.0
        bright_top = 0
        dark_center_crater = 0
        distinct_hue_bins = set()

        for idx, (r, g, b) in enumerate(pixels):
            y, x = idx // 60, idx % 60
            br = (r + g + b) / 3.0
            total_br += br
            mx, mn = max(r, g, b), min(r, g, b)
            sat = (mx - mn) / (mx + 1e-5)

            is_lower_or_mid = y >= 15
            is_center_box = 15 <= x <= 45 and 18 <= y <= 50
            is_top = y < 22

            if is_lower_or_mid and sat > 0.28 and br > 50:
                distinct_hue_bins.add((r // 48, g // 48, b // 48))

            if is_lower_or_mid and abs(r - g) < 22 and abs(g - b) < 22 and 18 <= br <= 135:
                asphalt_score += 1.0
                if is_center_box and br < 48:
                    dark_center_crater += 1
                    asphalt_score += 1.5

            if is_lower_or_mid and sat > 0.36 and br > 55:
                garbage_score += 1.2
            elif is_lower_or_mid and sat < 0.15 and br > 205:
                garbage_score += 0.45

            if is_lower_or_mid and r >= b and g >= b and 18 < br < 92 and abs(r - g) < 35 and (r - b) >= 8:
                drainage_score += 1.35

            if is_lower_or_mid and b > r + 12 and b >= g - 4 and br > 65:
                water_score += 1.5

            if is_top and br > 210:
                bright_top += 1

        mean_brightness = total_br / max(len(pixels), 1)
        if len(distinct_hue_bins) >= 12:
            garbage_score += len(distinct_hue_bins) * 18.0
        if dark_center_crater >= 60 and asphalt_score >= 400:
            asphalt_score += dark_center_crater * 2.0
        if mean_brightness < 78 and 10 <= bright_top <= 350:
            electrical_score = 900.0 + bright_top * 3.0
        elif mean_brightness < 55:
            electrical_score = 750.0
    except Exception:
        asphalt_score = 300.0

    if text_category:
        category = text_category
    else:
        scores = {
            "Potholes & Road Damage": asphalt_score,
            "Garbage Accumulation": garbage_score,
            "Blocked Drainage & Sewage": drainage_score,
            "Water Leakage & Supply": water_score,
            "Broken Streetlights & Electrical": electrical_score,
        }
        category = max(scores, key=scores.get)

    meta = {
        "Potholes & Road Damage": (["asphalt-damage", "road-defect"], "High" if asphalt_score <= 700 else "Urgent"),
        "Garbage Accumulation": (["solid-waste", "debris"], "High"),
        "Broken Streetlights & Electrical": (["electrical-hazard", "lighting-fixture"], "Urgent"),
        "Blocked Drainage & Sewage": (["drain-blockage", "wastewater"], "Urgent"),
        "Water Leakage & Supply": (["water-leak", "pipeline-damage"], "High"),
    }
    tags, severity = meta.get(category, (["general-civic-issue"], "Medium"))
    visual_tags.extend(tags)

    exif_lat, exif_lng = extract_exif_gps(image_bytes)

    return {
        "visual_classification": category,
        "visual_tags": visual_tags,
        "visual_severity_assessment": severity,
        "image_dimensions": f"{width}x{height}" if width and height else "unknown",
        "file_size_kb": round(len(image_bytes) / 1024, 1),
        "exif_latitude": exif_lat,
        "exif_longitude": exif_lng,
        "ai_provider": "local_pillow_heuristics",
        "gemini_used": False,
    }


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    earth_r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return earth_r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def find_similar_complaints(
    title: str,
    description: str,
    existing_complaints: List[dict],
    category: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    exclude_id: Optional[int] = None,
    min_score: float = 0.32,
    max_results: int = 5,
) -> List[Dict[str, Any]]:
    """
    Identifies potentially similar existing complaints using:
    - TF-IDF cosine similarity across title + description
    - Word-level Jaccard overlap
    - Category agreement bonus
    - Optional GPS Haversine proximity boost (within 500 m)
    Never deletes complaints automatically; returns ranked suggestions for human review.
    """
    query_text = clean_text(f"{title} {description}")
    if len(query_text) < 5 or not existing_complaints:
        return []

    filtered = [
        c for c in existing_complaints
        if c.get("status") != "Rejected" and (exclude_id is None or c.get("id") != exclude_id)
    ]
    if not filtered:
        return []

    corpus = [query_text] + [clean_text(f"{c.get('title', '')} {c.get('description', '')}") for c in filtered]
    try:
        vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
        matrix = vec.fit_transform(corpus)
        cos_scores = cosine_similarity(matrix[0:1], matrix[1:]).flatten()
    except Exception:
        cos_scores = [0.0] * len(filtered)

    q_words = {w for w in query_text.split() if len(w) >= 3}
    matches: List[Dict[str, Any]] = []

    for idx, c in enumerate(filtered):
        doc_words = {w for w in corpus[idx + 1].split() if len(w) >= 3}
        union = q_words | doc_words
        jaccard = (len(q_words & doc_words) / len(union)) if union else 0.0
        cos = float(cos_scores[idx]) if idx < len(cos_scores) else 0.0
        text_sim = max(cos, jaccard)

        same_cat = bool(category and c.get("category") and c.get("category").lower() == category.lower())
        dist_m: Optional[float] = None
        prox_boost = 0.0
        if (
            latitude is not None and longitude is not None
            and c.get("latitude") is not None and c.get("longitude") is not None
        ):
            dist_m = _haversine_meters(float(latitude), float(longitude), float(c["latitude"]), float(c["longitude"]))
            if dist_m <= 500.0:
                prox_boost = max(0.0, 1.0 - (dist_m / 500.0)) * 0.25

        # Composite similarity (require meaningful text overlap or very close GPS + same category)
        score = min(0.99, (text_sim * 0.65) + (jaccard * 0.20) + (0.10 if same_cat else 0.0) + prox_boost)
        if score >= min_score and (text_sim >= 0.18 or (dist_m is not None and dist_m <= 150.0 and same_cat)):
            reasons = []
            if cos >= 0.25:
                reasons.append(f"Text similarity {round(cos * 100)}%")
            if same_cat:
                reasons.append("Same category")
            if dist_m is not None and dist_m <= 500.0:
                reasons.append(f"Nearby ({round(dist_m)} m)")
            matches.append({
                "complaint_id": c.get("id"),
                "complaint_uid": c.get("complaint_uid"),
                "title": c.get("title"),
                "category": c.get("category"),
                "status": c.get("status"),
                "similarity_score": round(score, 2),
                "text_similarity": round(text_sim, 2),
                "distance_meters": round(dist_m, 1) if dist_m is not None else None,
                "reasons": reasons or ["Similar description keywords"],
            })

    matches.sort(key=lambda x: x["similarity_score"], reverse=True)
    return matches[:max_results]
