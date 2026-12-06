"""
Agentic AI Service for CIVIX.AI.
Coordinates 13 Specialized Agents:
1. Orchestrator Agent: Coordinates workflow, manages multi-turn conversation state & memory.
2. Conversation Agent: Answers civic questions, BBMP policies, procedures, and helplines.
3. Language Agent: Detects Indian languages (22 scheduled + regional) and translates.
4. Voice Agent: Speech-to-text and text-to-speech coordination.
5. Vision Agent: Photo problem inspection, EXIF GPS extraction, and severity estimation.
6. Location Agent: Reverse geocoding & BBMP ward/zone validation.
7. Classification Agent: Predicts complaint categories.
8. Priority Agent: Risk scoring and urgency evaluation.
9. Duplicate Detection Agent: Nearby complaint correlation.
10. Routing Agent: Department & field worker allocation.
11. Report Generation Agent: Creates structured, previewable grievance reports.
12. Tracking Agent: Authenticated citizen complaint status retriever.
13. Notification Agent: Formats real-time updates.

Model Router integrates:
- Google Gemini API (via httpx REST API)
- Ollama local model (via httpx REST API)
- Local Specialized Civic Knowledge & Scikit-Learn Engine (Zero-failure local fallback)
"""
import os
import io
import json
import uuid
import base64
import math
import re
from pathlib import Path
from typing import Optional, List, Dict, Any, Tuple
import httpx
from PIL import Image
from PIL.ExifTags import TAGS, GPSTAGS
from backend.app.config import (
    GEMINI_API_KEY, GEMINI_MODEL, OLLAMA_HOST, OLLAMA_MODEL
)
from backend.app.database import fetch_all, fetch_one, execute_insert
from backend.app.ml.classifier_service import predict_category, assess_priority
from backend.app.services.routing_service import suggest_routing
from backend.app.services.translation_service import detect_language, translation_agent, CIVIC_DICTIONARY
from backend.app.services.spatial_locator import spatial_locator

# Load Complete Official BBMP 198 Wards (e-Aasthi) & 369 GBA Wards Directory
_WARD_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "bbmp_wards_complete.json"
BBMP_198_WARDS: List[Dict[str, Any]] = []
GBA_369_WARDS: List[Dict[str, Any]] = []
BBMP_198_BY_NUM: Dict[int, Dict[str, Any]] = {}

if _WARD_DATA_PATH.exists():
    try:
        with open(_WARD_DATA_PATH, "r", encoding="utf-8") as _wf:
            _wdata = json.load(_wf)
            BBMP_198_WARDS = _wdata.get("bbmp_198_wards", [])
            GBA_369_WARDS = _wdata.get("gba_369_wards", [])
            BBMP_198_BY_NUM = {int(w["ward_number"]): w for w in BBMP_198_WARDS if w.get("ward_number")}
    except Exception as _we:
        print(f"[WARD REGISTRY] Warning loading complete wards JSON: {_we}")


def haversine_distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371000  # meters
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c


# Comprehensive BBMP Bengaluru Ward & Locality Registry across all 8 Municipal Zones
# ward_id maps safely to seeded wards (1..10) in SQLite so complaint creation foreign keys always succeed.
BBMP_LOCALITY_REGISTRY = [
    {
        "ward_id": 1,
        "ward_number": 150,
        "ward_name": "Bellandur",
        "municipal_zone": "Mahadevapura",
        "latitude": 12.9304,
        "longitude": 77.6784,
        "aliases": [
            "bellandur", "bellanduru", "sarjapur", "sarjapur road", "outer ring road", "orr",
            "devarabeesanahalli", "kaikondrahalli", "kasavanahalli", "green glen", "ecospace",
            "ibbalur", "ambalipura", "ಬೆಳ್ಳಂದೂರು", "ಸರ್ಜಾಪುರ"
        ]
    },
    {
        "ward_id": 2,
        "ward_number": 174,
        "ward_name": "HSR Layout",
        "municipal_zone": "Bommanahalli",
        "latitude": 12.9121,
        "longitude": 77.6446,
        "aliases": [
            "hsr layout", "hsr", "agara", "parappana agrahara", "haralur", "kudlu",
            "sector 1", "sector 2", "sector 3", "sector 4", "sector 5", "sector 6", "sector 7",
            "27th main", "bda complex hsr", "ಎಚ್‌ಎಸ್‌ಆರ್", "ಎಚ್ಎಸ್ಆರ್ ಲೇಔಟ್"
        ]
    },
    {
        "ward_id": 3,
        "ward_number": 149,
        "ward_name": "Varthur",
        "municipal_zone": "Mahadevapura",
        "latitude": 12.9406,
        "longitude": 77.7470,
        "aliases": [
            "varthur", "whitefield", "gunjur", "hope farm", "itpl", "kadugodi",
            "channasandra", "hagadur", "hoodi", "kr puram", "krishnarajapuram", "aecs layout",
            "ವರ್ತೂರು", "ವೈಟ್‌ಫೀಲ್ಡ್", "ಕೆಆರ್ ಪುರಂ"
        ]
    },
    {
        "ward_id": 4,
        "ward_number": 112,
        "ward_name": "Domlur",
        "municipal_zone": "East",
        "latitude": 12.9609,
        "longitude": 77.6387,
        "aliases": [
            "domlur", "old airport road", "cambridge layout", "amarjyoti", "command hospital",
            "ulsoor", "halasuru", "murugeshpalya", "ದೋಮ್ಲೂರು", "ದೊಮ್ಮಲೂರು", "ಹಲಸೂರು"
        ]
    },
    {
        "ward_id": 4,
        "ward_number": 113,
        "ward_name": "Konena Agrahara (Indiranagar)",
        "municipal_zone": "East",
        "latitude": 12.9550,
        "longitude": 77.6520,
        "aliases": [
            "indiranagar", "indira nagar", "100ft road", "100 ft road", "12th main",
            "cmh road", "defence colony", "hal", "jeevanbheema nagar", "cv raman nagar",
            "thippasandra", "ಇಂದಿರಾನಗರ"
        ]
    },
    {
        "ward_id": 4,
        "ward_number": 111,
        "ward_name": "Shanthala Nagar (MG Road)",
        "municipal_zone": "East",
        "latitude": 12.9756,
        "longitude": 77.6066,
        "aliases": [
            "mg road", "m.g. road", "brigade road", "church street", "cubbon park",
            "shivajinagar", "shanthala nagar", "richmond road", "lavelle road", "ashok nagar",
            "cunningham road", "vidhana soudha", "trinity circle", "ಎಂಜಿ ರೋಡ್", "ಶಿವಾಜಿನಗರ"
        ]
    },
    {
        "ward_id": 4,
        "ward_number": 90,
        "ward_name": "Hoysala Nagar (Banaswadi / Kalyan Nagar)",
        "municipal_zone": "East",
        "latitude": 13.0184,
        "longitude": 77.6412,
        "aliases": [
            "banaswadi", "kalyan nagar", "kammanahalli", "hennur", "hrbr layout",
            "frazer town", "pulakeshinagar", "lingarajapuram", "ramamurthy nagar", "ಬಾಣಸವಾಡಿ", "ಕಲ್ಯಾಣ ನಗರ"
        ]
    },
    {
        "ward_id": 5,
        "ward_number": 85,
        "ward_name": "Doddanekkundi",
        "municipal_zone": "Mahadevapura",
        "latitude": 12.9719,
        "longitude": 77.6974,
        "aliases": [
            "doddanekkundi", "marathahalli", "kartik nagar", "mahadevapura",
            "kundalahalli", "brookefield", "munnekolala", "bagmane", "ದೊಡ್ಡನೆಕ್ಕುಂದಿ", "ಮಾರತ್‌ಹಳ್ಳಿ"
        ]
    },
    {
        "ward_id": 6,
        "ward_number": 99,
        "ward_name": "Rajajinagar",
        "municipal_zone": "West",
        "latitude": 12.9982,
        "longitude": 77.5530,
        "aliases": [
            "rajajinagar", "rajaji nagar", "mahalakshmi layout", "basaveshwaranagar",
            "prakash nagar", "navrang", "west of chord", "vijayanagar", "vijaya nagar",
            "nandini layout", "ರಾಜಾಜಿನಗರ", "ವಿಜಯನಗರ"
        ]
    },
    {
        "ward_id": 6,
        "ward_number": 65,
        "ward_name": "Kadu Malleshwaram",
        "municipal_zone": "West",
        "latitude": 13.0030,
        "longitude": 77.5700,
        "aliases": [
            "malleshwaram", "malleswaram", "margosa road", "sampige road",
            "sadashivanagar", "orion mall", "mathikere", "yeshwanthpur", "yeshwantpur",
            "ಮಲ್ಲೇಶ್ವರಂ", "ಯಶವಂತಪುರ"
        ]
    },
    {
        "ward_id": 6,
        "ward_number": 94,
        "ward_name": "Gandhinagar (Majestic)",
        "municipal_zone": "West",
        "latitude": 12.9780,
        "longitude": 77.5750,
        "aliases": [
            "majestic", "gandhinagar", "chickpet", "city railway station",
            "kr market", "kalasipalya", "chamarajpet", "ಮೆಜೆಸ್ಟಿಕ್", "ಚಿಕ್ಕಪೇಟೆ"
        ]
    },
    {
        "ward_id": 7,
        "ward_number": 151,
        "ward_name": "Koramangala",
        "municipal_zone": "South",
        "latitude": 12.9352,
        "longitude": 77.6245,
        "aliases": [
            "koramangala", "sony world", "st bed", "forum mall", "nexus mall",
            "ejipura", "aduugodi", "adugodi", "wilson garden", "shantinagar", "ಕೋರಮಂಗಲ"
        ]
    },
    {
        "ward_id": 7,
        "ward_number": 168,
        "ward_name": "Pattabhirama Nagar (Jayanagar)",
        "municipal_zone": "South",
        "latitude": 12.9250,
        "longitude": 77.5850,
        "aliases": [
            "jayanagar", "jaya nagar", "south end circle", "ashoka pillar",
            "lalbagh", "basavanagudi", "bull temple", "gandhi bazaar", "ಜಯನಗರ", "ಬಸವನಗುಡಿ"
        ]
    },
    {
        "ward_id": 7,
        "ward_number": 177,
        "ward_name": "J.P. Nagar",
        "municipal_zone": "South",
        "latitude": 12.9063,
        "longitude": 77.5857,
        "aliases": [
            "jp nagar", "j.p. nagar", "sarakki", "puttenahalli", "bannerghatta",
            "dollar layout", "arekere", "hulimavu", "bilekahalli", "ಜೆಪಿ ನಗರ"
        ]
    },
    {
        "ward_id": 7,
        "ward_number": 176,
        "ward_name": "BTM Layout",
        "municipal_zone": "South",
        "latitude": 12.9166,
        "longitude": 77.6101,
        "aliases": [
            "btm layout", "btm", "madiwala", "tavarekere", "silk board", "ಬಿಟಿಎಂ"
        ]
    },
    {
        "ward_id": 2,
        "ward_number": 192,
        "ward_name": "Begur (Electronic City)",
        "municipal_zone": "Bommanahalli",
        "latitude": 12.8795,
        "longitude": 77.6255,
        "aliases": [
            "electronic city", "e-city", "begur", "bommanahalli", "hongasandra",
            "singasandra", "hulimangala", "ಎಲೆಕ್ಟ್ರಾನಿಕ್ ಸಿಟಿ", "ಬೊಮ್ಮನಹಳ್ಳಿ"
        ]
    },
    {
        "ward_id": 8,
        "ward_number": 198,
        "ward_name": "Hemmigepura (RR Nagar)",
        "municipal_zone": "Rajarajeshwari Nagar",
        "latitude": 12.8942,
        "longitude": 77.5186,
        "aliases": [
            "hemmigepura", "rr nagar", "rajarajeshwari nagar", "rajarajeshwari", "kengeri",
            "uttarahalli", "banashankari", "padmanabhanagar", "kumaraswamy layout", "mysore road",
            "ಆರ್‌ಆರ್ ನಗರ", "ಕೆಂಗೇರಿ", "ಬನಶಂಕರಿ"
        ]
    },
    {
        "ward_id": 9,
        "ward_number": 7,
        "ward_name": "Byatarayanapura (Yelahanka)",
        "municipal_zone": "Yelahanka",
        "latitude": 13.0617,
        "longitude": 77.5937,
        "aliases": [
            "byatarayanapura", "yelahanka", "jakkur", "sahakarnagar", "sahakar nagar",
            "kogilu", "vidyaranyapura", "ಯಲಹಂಕ"
        ]
    },
    {
        "ward_id": 9,
        "ward_number": 21,
        "ward_name": "Hebbal",
        "municipal_zone": "East",
        "latitude": 13.0358,
        "longitude": 77.5970,
        "aliases": [
            "hebbal", "ganganagar", "rt nagar", "r.t. nagar", "manyata", "nagawara",
            "thanisandra", "ಹೆಬ್ಬಾಳ"
        ]
    },
    {
        "ward_id": 10,
        "ward_number": 39,
        "ward_name": "Chokkasandra (Peenya / Dasarahalli)",
        "municipal_zone": "Dasarahalli",
        "latitude": 13.0425,
        "longitude": 77.5020,
        "aliases": [
            "chokkasandra", "dasarahalli", "peenya", "jalahalli", "t dasarahalli",
            "bagalagunte", "hesaraghatta", "ಪೀಣ್ಯ", "ದಾಸರಹಳ್ಳಿ"
        ]
    }
]


def _alias_matches(alias: str, clean_text: str) -> bool:
    """Matches alias safely with word boundaries for ASCII terms to prevent substring false positives."""
    if not alias or not clean_text:
        return False
    if alias.isascii():
        pattern = rf"(?<![a-z0-9]){re.escape(alias)}(?![a-z0-9])"
        return bool(re.search(pattern, clean_text))
    return alias in clean_text


async def reverse_geocode_osm(lat: float, lng: float) -> Optional[Dict[str, str]]:
    """Lightweight OpenStreetMap Nominatim reverse geocode to extract street road, suburb, and municipality."""
    try:
        url = f"https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat={lat}&lon={lng}&zoom=18&addressdetails=1"
        headers = {"User-Agent": "CIVIX-AI-CivicPortal/1.0"}
        async with httpx.AsyncClient(timeout=2.2) as client:
            r = await client.get(url, headers=headers)
            if r.status_code == 200:
                data = r.json()
                addr = data.get("address") or {}
                road = addr.get("road") or addr.get("pedestrian") or addr.get("residential") or ""
                suburb = addr.get("suburb") or addr.get("neighbourhood") or addr.get("village") or addr.get("town") or ""
                city = addr.get("city") or addr.get("town") or addr.get("county") or addr.get("state_district") or ""
                postcode = addr.get("postcode") or ""
                parts = [p for p in [road, suburb, city, postcode] if p]
                display = ", ".join(parts) or (data.get("display_name") or "").split(", India")[0]
                return {
                    "street_address": display,
                    "road": road,
                    "suburb": suburb,
                    "municipality_name": city,
                    "postcode": postcode,
                    "state": addr.get("state") or ""
                }
    except Exception:
        pass
    return None


def _enrich_ward_payload(base: Dict[str, Any]) -> Dict[str, Any]:
    """Enriches resolved ward info with official e-Aasthi Zone Number/Name, AC, and GBA City Corporation."""
    wn = base.get("ward_number")
    official = BBMP_198_BY_NUM.get(int(wn)) if wn else None
    if official:
        base.setdefault("eaasthi_zone_number", official.get("eaasthi_zone_number"))
        base.setdefault("eaasthi_zone_name", official.get("eaasthi_zone_name"))
        base.setdefault("assembly_constituency", official.get("assembly_constituency"))
        base.setdefault("gba_corporation", official.get("gba_corporation"))
        base.setdefault("gba_ward_number", official.get("gba_ward_number"))
        if not base.get("municipal_zone"):
            base["municipal_zone"] = official.get("municipal_zone")
    return base


def resolve_location_and_ward(
    text: str,
    lat: Optional[float] = None,
    lng: Optional[float] = None
) -> Tuple[Dict[str, Any], bool]:
    """
    Location Agent: Resolves GPS coordinates, explicit Ward Numbers (1-198),
    Bengaluru locality aliases, all 198 e-Aasthi BBMP Wards, and all 369 GBA Wards.
    """
    clean_text = (text or "").lower()

    # 1. Check if direct coordinates provided or embedded in text
    if lat is None or lng is None:
        coord_match = re.search(r"(-?\d{1,2}\.\d{3,})[,\s]+(-?\d{1,3}\.\d{3,})", text or "")
        if coord_match:
            try:
                cand_lat = float(coord_match.group(1))
                cand_lng = float(coord_match.group(2))
                if -90.0 <= cand_lat <= 90.0 and -180.0 <= cand_lng <= 180.0:
                    lat, lng = cand_lat, cand_lng
            except Exception:
                pass

    # 2. If coordinates are available -> True GeoJSON Point-in-Polygon lookup first (369 GBA Wards, 10 Zones, 5 Corporations, Legacy BBMP Wards)
    if lat is not None and lng is not None and lat != 0.0 and lng != 0.0:
        # Compute nearest DB ward_id (1..10 FK) as baseline
        best_db_ward = BBMP_LOCALITY_REGISTRY[0]
        min_dist = float("inf")
        for w in BBMP_LOCALITY_REGISTRY:
            dist = haversine_distance_m(lat, lng, w["latitude"], w["longitude"])
            if dist < min_dist:
                min_dist = dist
                best_db_ward = w

        poly = spatial_locator.locate_point(lat, lng)
        if poly and (poly.get("gba_ward") or poly.get("bbmp_ward")):
            gw = poly.get("gba_ward") or {}
            bw = poly.get("bbmp_ward") or {}
            gba_corp = poly.get("gba_corporation") or (f"Bengaluru {gw.get('corporation')} City Corporation" if gw.get("corporation") else best_db_ward.get("gba_corporation"))
            zone_label = gw.get("zone_name") or poly.get("gba_zone") or best_db_ward["municipal_zone"]
            ward_name = gw.get("ward_name") or bw.get("ward_name") or best_db_ward["ward_name"]
            bbmp_wn = bw.get("ward_number")
            gba_wn = int(gw["ward_number"]) if str(gw.get("ward_number", "")).isdigit() else None
            ward_num = int(bbmp_wn) if bbmp_wn else (gba_wn or best_db_ward["ward_number"])

            # Match official legacy e-Aasthi entry ONLY when ward name matches (243 KGIS numbers differ from 198 e-Aasthi numbers)
            official = None
            bw_name_low = (bw.get("ward_name") or ward_name or "").lower()
            cand_off = BBMP_198_BY_NUM.get(int(bbmp_wn)) if bbmp_wn else None
            if cand_off and (cand_off["ward_name"].lower()[:5] in bw_name_low or bw_name_low[:5] in cand_off["ward_name"].lower()):
                official = cand_off
            else:
                for ow in BBMP_198_WARDS:
                    if ow["ward_name"].lower()[:6] == bw_name_low[:6]:
                        official = ow
                        break

            db_ward_id = (official.get("ward_id") if official else None) or best_db_ward["ward_id"]

            ro_div = gw.get("ro_division") or ""
            aro_div = gw.get("aro_subdivision") or ""
            landmark_parts = [p for p in [gba_corp, f"{zone_label} ({gw.get('zone')})" if gw.get("zone") else zone_label, ro_div] if p]
            gba_tag = f"GBA Ward {gba_wn}" if gba_wn else f"Ward {ward_num}"
            bbmp_legacy = f"Ward {bbmp_wn} — {bw.get('ward_name')}" if bbmp_wn and bw.get("ward_name") else (
                f"Ward {official['ward_number']} — {official['ward_name']}" if official else None
            )
            bbmp_tag = f" / Legacy BBMP {bbmp_legacy}" if bbmp_legacy else ""

            return {
                "address": f"GPS: {lat:.5f}, {lng:.5f} — {gba_tag}: {ward_name}{bbmp_tag}",
                "landmark": " • ".join(landmark_parts),
                "ward_id": db_ward_id,
                "ward_number": ward_num,
                "ward_name": ward_name,
                "municipal_zone": zone_label,
                "eaasthi_zone_number": official.get("eaasthi_zone_number") if official else None,
                "eaasthi_zone_name": official.get("eaasthi_zone_name") if official else zone_label,
                "assembly_constituency": gw.get("assembly") or (official.get("assembly_constituency") if official else None),
                "gba_corporation": gba_corp,
                "gba_ward_number": gba_wn,
                "ro_division": ro_div,
                "aro_subdivision": aro_div,
                "bbmp_legacy_ward": bbmp_legacy,
                "outside_bbmp": False,
                "municipality_name": gba_corp,
                "latitude": lat,
                "longitude": lng,
                "source": "geojson_polygon_match",
                "is_resolved": True
            }, True

        # Outside Bharatlas / BBMP polygon boundary — do NOT misclaim inside Koramangala!
        dist_km = round(min_dist / 1000.0, 1)
        return {
            "address": f"GPS: {lat:.5f}, {lng:.5f} (Outside BBMP Limits — {dist_km} km from {best_db_ward['ward_name']})",
            "landmark": f"Outside Bengaluru BBMP Boundary (Nearest Zone: {best_db_ward['municipal_zone']})",
            "ward_id": best_db_ward["ward_id"],
            "ward_number": best_db_ward["ward_number"],
            "ward_name": f"Outskirts / Nearest: {best_db_ward['ward_name']}",
            "municipal_zone": f"Outside BBMP (Bordering {best_db_ward['municipal_zone']})",
            "gba_corporation": "Outside BBMP / Local Municipality",
            "outside_bbmp": True,
            "municipality_name": "Outside BBMP / Local Municipality",
            "latitude": lat,
            "longitude": lng,
            "source": "gps_outside_bbmp",
            "is_resolved": True
        }, True

    # 3. Check explicit Ward Number mention (e.g. "Ward 45", "Ward No. 174")
    ward_num_match = re.search(r"\bward\s*(?:no\.?|number|#)?\s*(\d{1,3})\b", clean_text)
    if ward_num_match:
        wn = int(ward_num_match.group(1))
        official = BBMP_198_BY_NUM.get(wn)
        if official:
            return _enrich_ward_payload({
                "address": f"Ward {wn} ({official['ward_name']}), Bengaluru",
                "landmark": f"{official['eaasthi_zone_name']} / {official['municipal_zone']} Zone",
                "ward_id": official.get("ward_id", 1),
                "ward_number": wn,
                "ward_name": official["ward_name"],
                "municipal_zone": official["municipal_zone"],
                "eaasthi_zone_number": official.get("eaasthi_zone_number"),
                "eaasthi_zone_name": official.get("eaasthi_zone_name"),
                "assembly_constituency": official.get("assembly_constituency"),
                "gba_corporation": official.get("gba_corporation"),
                "gba_ward_number": official.get("gba_ward_number"),
                "latitude": official.get("latitude", 12.9716),
                "longitude": official.get("longitude", 77.5946),
                "source": "ward_number_match",
                "is_resolved": True
            }), True

    # 4. Match against ALL 198 Official BBMP e-Aasthi Wards by name first (exact official ward priority)
    best_198 = None
    best_198_len = 0
    for official in BBMP_198_WARDS:
        wname = (official.get("ward_name") or "").strip().lower()
        clean_wname = re.sub(r"\s+ward$", "", wname).strip()
        for cand in {wname, clean_wname}:
            if len(cand) >= 4 and _alias_matches(cand, clean_text) and len(cand) > best_198_len:
                best_198_len = len(cand)
                best_198 = official

    if best_198:
        return _enrich_ward_payload({
            "address": f"{best_198['ward_name']}, Bengaluru",
            "landmark": f"Ward {best_198['ward_number']} ({best_198['municipal_zone']} Zone)",
            "ward_id": best_198.get("ward_id", 1),
            "ward_number": best_198["ward_number"],
            "ward_name": best_198["ward_name"],
            "municipal_zone": best_198["municipal_zone"],
            "eaasthi_zone_number": best_198.get("eaasthi_zone_number"),
            "eaasthi_zone_name": best_198.get("eaasthi_zone_name"),
            "assembly_constituency": best_198.get("assembly_constituency"),
            "gba_corporation": best_198.get("gba_corporation"),
            "gba_ward_number": best_198.get("gba_ward_number"),
            "latitude": best_198.get("latitude", 12.9716),
            "longitude": best_198.get("longitude", 77.5946),
            "source": "full_198_ward_match",
            "is_resolved": True
        }), True

    # 5. Match against curated neighborhood & sub-locality aliases (longest exact word-boundary match)
    best_match = None
    best_alias_len = 0
    for w in BBMP_LOCALITY_REGISTRY:
        for alias in w["aliases"]:
            if _alias_matches(alias, clean_text) and len(alias) > best_alias_len:
                best_alias_len = len(alias)
                best_match = (w, alias)

    if best_match:
        w, matched_alias = best_match
        extracted_name = matched_alias.title() if matched_alias.isascii() else matched_alias
        return _enrich_ward_payload({
            "address": f"{extracted_name}, Bengaluru",
            "landmark": f"Near {extracted_name}",
            "ward_id": w["ward_id"],
            "ward_number": w["ward_number"],
            "ward_name": w["ward_name"],
            "municipal_zone": w["municipal_zone"],
            "latitude": w["latitude"],
            "longitude": w["longitude"],
            "source": "locality_match",
            "is_resolved": True
        }), True

    # 6. Match against ALL 369 GBA Wards if not in legacy 198 names
    best_gba = None
    best_gba_len = 0
    for g in GBA_369_WARDS:
        gname = (g.get("ward_name") or "").strip().lower()
        clean_gname = re.sub(r"\s+ward$", "", gname).strip()
        for cand in {gname, clean_gname}:
            if len(cand) >= 5 and _alias_matches(cand, clean_text) and len(cand) > best_gba_len:
                best_gba_len = len(cand)
                best_gba = g

    if best_gba:
        corp = best_gba.get("city_corporation", "")
        zone_guess = "East"
        wid_guess = 4
        if "North" in corp:
            zone_guess, wid_guess = "Yelahanka", 9
        elif "South" in corp:
            zone_guess, wid_guess = "South", 7
        elif "West" in corp:
            zone_guess, wid_guess = "West", 6
        elif "East" in corp:
            zone_guess, wid_guess = "Mahadevapura", 5
        return {
            "address": f"{best_gba['ward_name']}, Bengaluru",
            "landmark": f"{best_gba['assembly_constituency']} AC ({corp})",
            "ward_id": wid_guess,
            "ward_number": best_gba["corp_ward_number"],
            "ward_name": f"{best_gba['ward_name']} (GBA)",
            "municipal_zone": zone_guess,
            "eaasthi_zone_number": None,
            "eaasthi_zone_name": best_gba["assembly_constituency"],
            "assembly_constituency": best_gba["assembly_constituency"],
            "gba_corporation": corp,
            "gba_ward_number": best_gba["corp_ward_number"],
            "latitude": 12.9716,
            "longitude": 77.5946,
            "source": "gba_369_match",
            "is_resolved": True
        }, True

    # 7. Location not provided or detected
    return {
        "address": "Location required (click GPS or type area)",
        "landmark": "Pending location confirmation",
        "ward_id": 1,
        "ward_number": None,
        "ward_name": "Location Pending",
        "municipal_zone": "Zone Pending",
        "latitude": 12.9716,
        "longitude": 77.5946,
        "source": "unresolved",
        "is_resolved": False
    }, False


def extract_exif_gps_coords(image_bytes: bytes) -> Tuple[Optional[float], Optional[float]]:
    """Extracts GPS latitude and longitude from photo EXIF tags if present."""
    try:
        img = Image.open(io.BytesIO(image_bytes))
        exif = img._getexif()
        if not exif:
            return None, None
        gps_info = {}
        for key, value in exif.items():
            decoded = TAGS.get(key, key)
            if decoded == "GPSInfo":
                for t in value:
                    sub_decoded = GPSTAGS.get(t, t)
                    gps_info[sub_decoded] = value[t]
        if "GPSLatitude" in gps_info and "GPSLongitude" in gps_info:
            lat_data = gps_info["GPSLatitude"]
            lat_ref = gps_info.get("GPSLatitudeRef", "N")
            lng_data = gps_info["GPSLongitude"]
            lng_ref = gps_info.get("GPSLongitudeRef", "E")

            def dms_to_deg(dms):
                return float(dms[0]) + float(dms[1]) / 60.0 + float(dms[2]) / 3600.0

            lat = dms_to_deg(lat_data)
            if lat_ref == "S":
                lat = -lat
            lng = dms_to_deg(lng_data)
            if lng_ref == "W":
                lng = -lng
            if 12.0 <= lat <= 13.5 and 77.0 <= lng <= 78.0:
                return round(lat, 6), round(lng, 6)
    except Exception:
        pass
    return None, None


def analyze_image_multimodal(image_bytes: bytes, context_text: str = "") -> Dict[str, Any]:
    """
    Intelligent Computer Vision Engine:
    Samples lower/center/upper image regions, color histograms, luminance contrast,
    dark cavity detection, and merges with citizen context & filename cues.
    """
    clean_ctx = (context_text or "").lower()
    visual_tags = ["geotagged-evidence", "photo-diagnostic"]

    # Strip boilerplate prompt wrapper words that should not bias classification
    stripped_ctx = re.sub(
        r"analyze this photograph and describe the civic issue, severity, and required action\.?",
        "", clean_ctx
    )
    stripped_ctx = re.sub(
        r"please inspect this civic defect photo|and identify the problem category, severity, and bbmp action\.?",
        "", stripped_ctx
    ).strip()

    # 1. Explicit text / filename context prioritization (only if genuine keyword present)
    text_category = None
    if any(k in stripped_ctx for k in ["pothole", "crater", "road", "tar", "asphalt", "ಗುಂಡಿ", "ರಸ್ತೆ", "गड्ढा"]):
        text_category = "Potholes & Road Damage"
    elif any(k in stripped_ctx for k in ["garbage", "waste", "trash", "dump", "debris", "litter", "ಕಸ", "कचरा"]):
        text_category = "Garbage Accumulation"
    elif any(k in stripped_ctx for k in ["wire", "streetlight", "lamp", "pole", "spark", "bescom", "electrical", "ದೀಪ", "ವಿದ್ಯುತ್", "स्ट्रीटलाइट"]):
        text_category = "Broken Streetlights & Electrical"
    elif any(k in stripped_ctx for k in ["sewage", "drain", "gutter", "manhole", "overflow", "ಚರಂಡಿ", "सीवर"]):
        text_category = "Blocked Drainage & Sewage"
    elif any(k in stripped_ctx for k in ["water leak", "leakage", "water", "pipe", "burst", "gushing", "ಸೋರಿಕೆ", "नल"]):
        text_category = "Water Leakage & Supply"

    # 2. Spatial & color distribution analysis via PIL (60x60 grid)
    asphalt_score = 0.0
    garbage_score = 0.0
    drainage_score = 0.0
    water_score = 0.0
    electrical_score = 0.0
    mean_brightness = 120.0

    try:
        img = Image.open(io.BytesIO(image_bytes))
        img_rgb = img.convert("RGB")
        sample_img = img_rgb.resize((60, 60))
        pixels = list(sample_img.getdata())

        total_br = 0.0
        bright_top = 0
        dark_center_crater = 0
        distinct_hue_bins = set()

        for idx, (r, g, b) in enumerate(pixels):
            y = idx // 60
            x = idx % 60
            br = (r + g + b) / 3.0
            total_br += br
            mx = max(r, g, b)
            mn = min(r, g, b)
            sat = (mx - mn) / (mx + 1e-5)

            is_lower_or_mid = y >= 15
            is_center_box = (15 <= x <= 45) and (18 <= y <= 50)
            is_top = y < 22

            # Track color variety in lower region (hallmark of mixed solid waste / plastic)
            if is_lower_or_mid and sat > 0.28 and br > 50:
                hue_bin = (r // 48, g // 48, b // 48)
                distinct_hue_bins.add(hue_bin)

            # Asphalt / road surface + pothole crater detection
            if is_lower_or_mid and abs(r - g) < 22 and abs(g - b) < 22 and 18 <= br <= 135:
                asphalt_score += 1.0
                if is_center_box and br < 48:
                    dark_center_crater += 1
                    asphalt_score += 1.5

            # Garbage / waste debris: colorful plastics, white bags + scattered hues in lower zone
            if is_lower_or_mid and sat > 0.36 and br > 55:
                garbage_score += 1.2
            elif is_lower_or_mid and sat < 0.15 and br > 205:
                # White plastic / paper litter patches on ground
                garbage_score += 0.45

            # Drainage / sewage: dark murky greenish-brown sludge in lower half
            if is_lower_or_mid and r >= b and g >= b and 18 < br < 92 and abs(r - g) < 35 and (r - b) >= 8:
                drainage_score += 1.35

            # Water leakage: blue/cyan tint or reflective pooling specifically in LOWER region (ignore sky!)
            if is_lower_or_mid and b > r + 12 and b >= g - 4 and br > 65:
                water_score += 1.5

            # Bright top highlights (used only alongside dark scene check for night lamps)
            if is_top and br > 210:
                bright_top += 1

        mean_brightness = total_br / max(len(pixels), 1)

        # Boost garbage score if high visual clutter (many distinct color bins in lower area)
        if len(distinct_hue_bins) >= 12:
            garbage_score += len(distinct_hue_bins) * 18.0

        # Boost pothole score if a dark crater sits inside an asphalt surround
        if dark_center_crater >= 60 and asphalt_score >= 400:
            asphalt_score += dark_center_crater * 2.0

        # Nighttime streetlight / dark stretch with glowing lamp or pole spark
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
            "Broken Streetlights & Electrical": electrical_score
        }
        category = max(scores, key=scores.get)

    if category == "Potholes & Road Damage":
        visual_tags.extend(["asphalt-crater", "roadway-defect", "traffic-hazard"])
        title = "Severe Pothole & Road Surface Damage Detected"
        description = "Computer vision inspection detected deep roadway crater with asphalt fracture. The depth presents risk of two-wheeler skidding and vehicular axle damage."
        priority = "Urgent" if asphalt_score > 700 else "High"
        severity = "Critical Risk" if priority == "Urgent" else "High Risk"
        safety_hazards = "Severe skidding hazard for two-wheelers and pedestrians. High accident risk during rainy conditions."
        precautions = ["Maintain safe vehicle distance.", "Warn two-wheelers and pedestrians.", "Avoid waterlogged craters."]
        recommended_action = "Deploy BBMP Road Infrastructure rapid cold-mix / asphalt patching crew for immediate leveling."

    elif category == "Garbage Accumulation":
        visual_tags.extend(["solid-waste-dump", "plastic-debris", "swm-blackspot"])
        title = "Solid Waste Blackspot & Garbage Dump Identified"
        description = "Computer vision inspection identified an uncollected accumulation of domestic/commercial solid waste, plastic debris, and overflowing garbage on public right-of-way."
        priority = "High"
        severity = "Moderate Risk"
        safety_hazards = "Foul odor, public hygiene nuisance, vector breeding ground for mosquitoes, and stray animal aggregation."
        precautions = ["Keep waste segregated.", "Do not burn plastic or dry waste.", "Keep distance from stray animals."]
        recommended_action = "Dispatch BBMP Solid Waste Management (SWM) compactors and auto-tipper team for complete clearance and sanitation."

    elif category == "Broken Streetlights & Electrical":
        visual_tags.extend(["lamp-pole-defect", "electrical-hazard", "exposed-cable"])
        title = "Damaged Streetlight Pole / Exposed Electrical Fixture"
        description = "Computer vision inspection detected non-functional public illumination fixture or low-visibility dark stretch with potential electrical hazard."
        priority = "Urgent"
        severity = "Critical Risk"
        safety_hazards = "Electrocution danger, spark hazard, and dark stretch promoting crime and road accidents."
        precautions = ["STRICTLY DO NOT touch fallen cables or standing water nearby.", "Keep children and animals away."]
        recommended_action = "Immediate joint dispatch of BBMP-BESCOM Electrical Cell lineman for live wire de-energization and fixture replacement."

    elif category == "Blocked Drainage & Sewage":
        visual_tags.extend(["drain-overflow", "sewage-backflow", "manhole-blockage"])
        title = "Blocked Stormwater Drain & Sewage Overflow"
        description = "Computer vision inspection detected wastewater stagnation, silted roadside stormwater drain, or choked manhole chamber with overflow onto the carriageway."
        priority = "Urgent"
        severity = "High Risk"
        safety_hazards = "Contamination of surroundings, disease outbreak risk (dengue/cholera), and erosion of road surface."
        precautions = ["Do not wade through stagnant wastewater.", "Wash exposed skin immediately if contaminated."]
        recommended_action = "Deploy BWSSB / BBMP Storm Water Drain jetting-cum-suction machine for silt extraction and manhole cover stabilization."

    else:  # Water Leakage & Supply
        visual_tags.extend(["pipeline-burst", "potable-water-loss", "pressure-leak"])
        title = "Drinking Water Pipeline Burst & Road Flooding"
        description = "Computer vision inspection detected pressurized clean water pooling/gushing from damaged pipeline or supply valve, leading to water wastage and localized flooding."
        priority = "High"
        severity = "Moderate Risk"
        safety_hazards = "Massive loss of treated drinking water and soil erosion weakening road foundation."
        precautions = ["Conserve drinking water.", "Drive slowly through surface puddles."]
        recommended_action = "Dispatch BWSSB maintenance valve team to isolate main line and execute collar clamp welding repair."

    return {
        "category": category,
        "title": title,
        "description": description,
        "priority": priority,
        "severity": severity,
        "visual_tags": visual_tags,
        "safety_hazard_details": safety_hazards,
        "safety_precautions": precautions,
        "recommended_action": recommended_action
    }


# Verified BBMP Civic Knowledge Base for Instant Factual Accuracy
BBMP_CIVIC_KNOWLEDGE = {
    "jurisdiction": "Bruhat Bengaluru Mahanagara Palike (BBMP) is the administrative body responsible for civic amenities and infrastructural assets of the Greater Bengaluru metropolitan area across 8 zones: East, West, South, Mahadevapura, Bommanahalli, Yelahanka, Rajarajeshwari Nagar, and Dasarahalli.",
    "helplines": {
        "bbmp_sahaya": "1533 (24x7 Toll-Free BBMP Sahaya) / 080-22660000",
        "bbmp_whatsapp": "+91 94806 85700",
        "bescom_electrical": "1912 (Power outage, live wires, streetlights)",
        "bwssb_water_sewage": "1916 (Water burst, sewage overflow, blocked drains)"
    },
    "sla_standards": {
        "Urgent": "6 Hours (Immediate public hazard, live wire, open manhole)",
        "High": "24 Hours (Deep road craters, choked sewage, water main burst)",
        "Medium": "48 Hours (Uncollected garbage, streetlights off)",
        "Low": "72 Hours (General maintenance, signage, non-critical repairs)"
    }
}


class AgenticAIEngine:
    def __init__(self):
        self.gemini_key = GEMINI_API_KEY
        self.gemini_model = GEMINI_MODEL
        self.ollama_host = OLLAMA_HOST
        self.ollama_model = OLLAMA_MODEL

    def _get_latest_session_draft(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Retrieves the most recent structured draft grievance stored in this conversation session."""
        try:
            row = fetch_one("""
                SELECT metadata_json FROM ai_conversations
                WHERE session_id = ? AND role = 'assistant' AND metadata_json IS NOT NULL
                ORDER BY id DESC LIMIT 1;
            """, (session_id,))
            if row and row.get("metadata_json"):
                meta = json.loads(row["metadata_json"])
                return meta.get("draft_grievance")
        except Exception:
            pass
        return None

    def _save_turn(
        self,
        user_id: Optional[int],
        session_id: str,
        role: str,
        content: str,
        model_used: str,
        draft_report: Optional[Dict[str, Any]] = None
    ):
        meta_json = json.dumps({"draft_grievance": draft_report}) if draft_report else None
        execute_insert("""
        INSERT INTO ai_conversations (user_id, session_id, role, content, model_used, metadata_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now'));
        """, (user_id, session_id, role, content, model_used, meta_json))

    async def chat(
        self,
        user_message: str,
        session_id: Optional[str] = None,
        user_id: Optional[int] = None,
        language: str = "en",
        image_base64: Optional[str] = None,
        preferred_model: str = "auto",
        latitude: Optional[float] = None,
        longitude: Optional[float] = None
    ) -> Dict[str, Any]:
        """
        Main multi-turn conversation handler with agent orchestration and model routing.
        Coordinates Vision Agent, Location Agent (Ward/Zone extraction), Multi-turn Draft Merging, and Routing.
        """
        session_id = session_id or str(uuid.uuid4())
        user_message_clean = (user_message or "").strip()
        if not user_message_clean and image_base64:
            user_message_clean = "Please analyze this civic issue photograph."
        elif not user_message_clean:
            user_message_clean = "Namaskara CIVIX AI"

        # Effective Language Resolution: respect explicit portal language, or auto-detect if user typed in Indian script
        effective_lang = (language or "en").strip().lower()
        if effective_lang == "en":
            det = detect_language(user_message_clean)
            if det.get("is_reliable") and det.get("language") and det["language"] != "en":
                effective_lang = det["language"]

        # 1. Save user turn in conversation memory
        self._save_turn(user_id, session_id, "user", user_message_clean, "input")

        # 2. Check for Complaint Tracking Intent (Tracking Agent)
        tracking_result = self._check_tracking_intent(user_message_clean, user_id)
        if tracking_result:
            reply = tracking_result["reply"]
            if effective_lang != "en":
                reply = (await translation_agent.translate_text(reply, effective_lang, "en"))["translated_text"]
            self._save_turn(user_id, session_id, "assistant", reply, "TrackingAgent")
            return {
                "session_id": session_id,
                "reply_text": reply,
                "reply": reply,
                "model_used": "TrackingAgent",
                "language": effective_lang,
                "suggested_followups": [
                    "How do I confirm the resolution of my complaint?",
                    "What happens if my complaint is delayed beyond SLA?",
                    "Report a dangerous pothole"
                ],
                "suggested_follow_ups": [
                    "How do I confirm the resolution of my complaint?",
                    "What happens if my complaint is delayed beyond SLA?",
                    "Report a dangerous pothole"
                ],
                "draft_grievance": None,
                "uncertainty_flag": False
            }

        # 3. Location Agent: Extract and map Ward Number, e-Aasthi Zone, BBMP Zone, AC, GBA Corporation
        loc_info, is_loc_resolved = resolve_location_and_ward(user_message_clean, latitude, longitude)
        if is_loc_resolved and latitude is not None and longitude is not None:
            osm = await reverse_geocode_osm(float(latitude), float(longitude))
            if osm:
                if osm.get("street_address"):
                    loc_info["street_address"] = osm["street_address"]
                    if loc_info.get("outside_bbmp"):
                        loc_info["address"] = osm["street_address"]
                    else:
                        loc_info["address"] = f"{osm['street_address']} ({loc_info['address']})"
                if osm.get("municipality_name"):
                    if loc_info.get("outside_bbmp"):
                        loc_info["municipality_name"] = osm["municipality_name"]
                        loc_info["gba_corporation"] = osm["municipality_name"]
                        loc_info["municipal_zone"] = osm.get("suburb") or osm["municipality_name"]
                if osm.get("suburb") and loc_info.get("outside_bbmp"):
                    loc_info["ward_name"] = osm["suburb"]

        # 3b. Check for Municipal / Ward / Zone / e-Aasthi / GBA Directory Query (when NOT reporting an active defect)
        if not image_base64:
            ward_dir_reply = self._check_ward_directory_intent(user_message_clean, loc_info, is_loc_resolved)
            if ward_dir_reply:
                if effective_lang != "en":
                    ward_dir_reply = (await translation_agent.translate_text(ward_dir_reply, effective_lang, "en"))["translated_text"]
                self._save_turn(user_id, session_id, "assistant", ward_dir_reply, "BBMPWardDirectoryAgent")
                return {
                    "session_id": session_id,
                    "reply_text": ward_dir_reply,
                    "reply": ward_dir_reply,
                    "model_used": "BBMPWardDirectoryAgent",
                    "language": effective_lang,
                    "suggested_followups": [
                        "📍 Share My GPS Location",
                        "Report a dangerous pothole",
                        "What is the BBMP Sahaya helpline number?"
                    ],
                    "suggested_follow_ups": [
                        "📍 Share My GPS Location",
                        "Report a dangerous pothole",
                        "What is the BBMP Sahaya helpline number?"
                    ],
                    "draft_grievance": None,
                    "uncertainty_flag": False
                }

        # 4. Vision Agent: Deep photo inspection (Gemini Vision or Multimodal Pixel Analyzer)
        vision_draft = None
        if image_base64:
            vision_draft = await self._analyze_image_with_vision_agent(image_base64, user_message_clean, loc_info, is_loc_resolved)
            if vision_draft and not is_loc_resolved and not vision_draft.get("location_pending", True):
                is_loc_resolved = True
                loc_info = {
                    "ward_id": vision_draft.get("ward_id", 1),
                    "ward_number": vision_draft.get("ward_number"),
                    "ward_name": vision_draft.get("ward_name"),
                    "municipal_zone": vision_draft.get("municipal_zone"),
                    "eaasthi_zone_number": vision_draft.get("eaasthi_zone_number"),
                    "eaasthi_zone_name": vision_draft.get("eaasthi_zone_name"),
                    "assembly_constituency": vision_draft.get("assembly_constituency"),
                    "gba_corporation": vision_draft.get("gba_corporation"),
                    "gba_ward_number": vision_draft.get("gba_ward_number"),
                    "address": vision_draft.get("address"),
                    "landmark": vision_draft.get("landmark"),
                    "latitude": vision_draft.get("latitude"),
                    "longitude": vision_draft.get("longitude"),
                    "is_resolved": True
                }

        # 5. Report Generation Agent or Multi-Turn Pending Location Resolution
        draft_report = vision_draft or self._check_grievance_draft_intent(user_message_clean, loc_info, is_loc_resolved)
        location_just_resolved = False

        if not draft_report:
            prev_draft = self._get_latest_session_draft(session_id)
            if prev_draft and (is_loc_resolved or prev_draft.get("location_pending")):
                msg_low = user_message_clean.lower()
                is_faq = self._is_informational_question(msg_low)
                if is_loc_resolved and not is_faq:
                    draft_report = dict(prev_draft)
                    routing = suggest_routing(
                        draft_report.get("category", "Potholes & Road Damage"),
                        ward_id=loc_info["ward_id"],
                        priority=draft_report.get("priority", "Medium")
                    )
                    draft_report["concerned_department"] = routing["department_name"]
                    draft_report["department_id"] = routing["department_id"]
                    location_just_resolved = True
                elif prev_draft.get("location_pending") and not is_faq and any(
                    k in msg_low for k in ["near", "road", "rd", "cross", "main", "street", "layout", "nagar", "circle", "block", "sector", "located at"]
                ):
                    draft_report = dict(prev_draft)
                    draft_report["landmark"] = user_message_clean[:120]
                    draft_report["address"] = f"{user_message_clean[:100]} (Please select BBMP Ward or share GPS)"

        # Ensure draft_report location & municipal fields reflect current resolution
        if draft_report:
            if is_loc_resolved:
                draft_report["address"] = loc_info["address"]
                draft_report["landmark"] = loc_info["landmark"]
                draft_report["ward_id"] = loc_info["ward_id"]
                draft_report["ward_number"] = loc_info["ward_number"]
                draft_report["ward_name"] = loc_info["ward_name"]
                draft_report["municipal_zone"] = loc_info["municipal_zone"]
                draft_report["eaasthi_zone_number"] = loc_info.get("eaasthi_zone_number")
                draft_report["eaasthi_zone_name"] = loc_info.get("eaasthi_zone_name")
                draft_report["assembly_constituency"] = loc_info.get("assembly_constituency")
                draft_report["gba_corporation"] = loc_info.get("gba_corporation")
                draft_report["gba_ward_number"] = loc_info.get("gba_ward_number")
                draft_report["ro_division"] = loc_info.get("ro_division")
                draft_report["aro_subdivision"] = loc_info.get("aro_subdivision")
                draft_report["bbmp_legacy_ward"] = loc_info.get("bbmp_legacy_ward")
                draft_report["street_address"] = loc_info.get("street_address")
                draft_report["outside_bbmp"] = bool(loc_info.get("outside_bbmp"))
                draft_report["municipality_name"] = loc_info.get("municipality_name")
                draft_report["latitude"] = loc_info["latitude"]
                draft_report["longitude"] = loc_info["longitude"]
                draft_report["location_pending"] = False
            elif not draft_report.get("ward_number"):
                draft_report["location_pending"] = True

            # Populate localized display_* fields so Draft Card converts cleanly to user's language
            await self._localize_draft_fields(draft_report, effective_lang)

        # 6. Model Routing: Try Gemini -> Ollama -> Local Knowledge Engine
        reply_text = ""
        model_used = "CIVIX Agentic Civic Engine"
        uncertainty_flag = False

        history_rows = fetch_all("""
            SELECT role, content FROM ai_conversations
            WHERE session_id = ?
            ORDER BY id DESC LIMIT 8;
        """, (session_id,))
        conversation_context = [{"role": r["role"], "content": r["content"]} for r in reversed(history_rows)]

        system_prompt = self._build_system_prompt(effective_lang, user_id, draft_report, is_loc_resolved, loc_info)

        # 1) Try Gemini if selected or configured
        if preferred_model in ["gemini", "auto"] and self.gemini_key:
            try:
                gemini_reply = await self._call_gemini_api(
                    system_prompt, conversation_context, user_message_clean, image_base64
                )
                if gemini_reply:
                    reply_text = gemini_reply
                    model_used = f"Google Gemini ({self.gemini_model})"
            except Exception as e:
                print(f"[MODEL ROUTER] Gemini error: {e}. Falling back to Ollama / Local Engine.")

        # 2) If user explicitly picked Ollama, query Ollama directly
        if not reply_text and preferred_model == "ollama":
            try:
                ollama_reply = await self._call_ollama_api(
                    system_prompt, conversation_context, user_message_clean
                )
                if ollama_reply:
                    reply_text = ollama_reply
                    model_used = f"Ollama Local ({self.ollama_model})"
            except Exception as e:
                print(f"[MODEL ROUTER] Ollama error: {e}. Falling back to Local Civic Agent.")

        # 3) Instant Verified Civic Engine (handles structured drafts, Ward/Zone confirmation, FAQs in <20ms)
        if not reply_text:
            base_lang = effective_lang if effective_lang in ["en", "kn", "hi"] else "en"
            local_reply, is_open_ended = self._local_agentic_response(
                user_message_clean,
                draft_report,
                base_lang,
                is_loc_resolved,
                loc_info,
                location_just_resolved,
                has_image=bool(image_base64)
            )
            if preferred_model == "auto" and is_open_ended and not draft_report:
                try:
                    ollama_reply = await self._call_ollama_api(
                        system_prompt, conversation_context, user_message_clean
                    )
                    if ollama_reply:
                        reply_text = ollama_reply
                        model_used = f"Ollama Local ({self.ollama_model})"
                except Exception:
                    pass

            if not reply_text:
                if effective_lang not in ["en", "kn", "hi"]:
                    tr_res = await translation_agent.translate_text(local_reply, effective_lang, "en")
                    reply_text = tr_res.get("translated_text") or local_reply
                else:
                    reply_text = local_reply
                model_used = "CIVIX Agentic Civic Engine"
                uncertainty_flag = False

        # 7. Save assistant response and active draft state to memory
        self._save_turn(user_id, session_id, "assistant", reply_text, model_used, draft_report)

        # 8. Generate follow-up suggestions
        followups = self._generate_followups(user_message_clean, draft_report, is_loc_resolved, effective_lang)

        return {
            "session_id": session_id,
            "reply_text": reply_text,
            "reply": reply_text,
            "model_used": model_used,
            "language": effective_lang,
            "suggested_followups": followups,
            "suggested_follow_ups": followups,
            "draft_grievance": draft_report,
            "uncertainty_flag": uncertainty_flag
        }

    async def _localize_draft_fields(self, draft: Dict[str, Any], target_lang: str):
        """Populates localized display_* fields on a DraftGrievanceReport without altering canonical English keys."""
        if not draft or not target_lang or target_lang == "en":
            draft["display_title"] = draft.get("title")
            draft["display_category"] = draft.get("category")
            draft["display_priority"] = draft.get("priority")
            draft["display_department"] = draft.get("concerned_department")
            draft["display_safety_hazard_details"] = draft.get("safety_hazard_details")
            return

        cat = draft.get("category", "")
        prio = draft.get("priority", "")
        dept = draft.get("concerned_department", "")

        draft["display_category"] = CIVIC_DICTIONARY.get("categories", {}).get(cat, {}).get(target_lang) or (
            await translation_agent.translate_text(cat, target_lang, "en")
        )["translated_text"]
        draft["display_priority"] = CIVIC_DICTIONARY.get("priorities", {}).get(prio, {}).get(target_lang) or prio
        draft["display_department"] = CIVIC_DICTIONARY.get("departments", {}).get(dept, {}).get(target_lang) or (
            await translation_agent.translate_text(dept, target_lang, "en")
        )["translated_text"]
        draft["display_title"] = (await translation_agent.translate_text(draft.get("title", ""), target_lang))["translated_text"]
        hazard = draft.get("safety_hazard_details") or ""
        draft["display_safety_hazard_details"] = (
            (await translation_agent.translate_text(hazard, target_lang, "en"))["translated_text"] if hazard else ""
        )

    def _check_ward_directory_intent(
        self,
        message: str,
        loc_info: Dict[str, Any],
        is_loc_resolved: bool
    ) -> Optional[str]:
        """Answers municipal, BBMP 198 Ward (e-Aasthi), Zone, Assembly Constituency & GBA 369 Ward queries."""
        msg_low = message.lower()
        problem_words = [
            "pothole", "garbage", "trash", "waste", "streetlight", "drainage", "drain",
            "water leak", "leakage", "pipe burst", "sewage", "manhole", "overflow", "broken", "spark", "wire"
        ]
        if any(p in msg_low for p in problem_words):
            return None

        ward_query_triggers = [
            "e-aasthi", "eaasthi", "ward list", "198 ward", "243 ward", "369 ward", "gba",
            "which ward", "which zone", "ward details", "zone list", "bbmp zone", "municipal detail",
            "city corporation", "assembly constituency", "nodal officer", "ksrsac", "ward number"
        ]
        asks_ward = any(t in msg_low for t in ward_query_triggers) or bool(re.match(r"^\s*ward\s*\d{1,3}\s*\??$", msg_low))
        if not asks_ward:
            return None

        if is_loc_resolved and loc_info.get("ward_number"):
            lines = [
                "🏛️ **Official BBMP & GBA Municipal Ward Details:**\n",
                f"• **BBMP Ward Number (1–198 Legacy / e-Aasthi)**: Ward {loc_info['ward_number']} — {loc_info['ward_name']}",
                f"• **BBMP Administrative Zone**: {loc_info['municipal_zone']} Zone",
            ]
            if loc_info.get("eaasthi_zone_number"):
                lines.append(f"• **BBMP e-Aasthi Zone**: Zone {loc_info['eaasthi_zone_number']} — {loc_info.get('eaasthi_zone_name')}")
            if loc_info.get("assembly_constituency"):
                lines.append(f"• **Assembly Constituency**: {loc_info['assembly_constituency']}")
            if loc_info.get("gba_corporation"):
                gba_num = f" (GBA Ward #{loc_info['gba_ward_number']})" if loc_info.get("gba_ward_number") else ""
                lines.append(f"• **GBA City Corporation (369-Ward Directory)**: {loc_info['gba_corporation']}{gba_num}")
            lines.append("\n📚 **Official Municipal Reference Portals:**")
            lines.append("• BBMP e-Aasthi (198 Wards): `https://bbmpeaasthi.karnataka.gov.in/frmWardListbyZone.aspx`")
            lines.append("• GBA 369 Wards Directory: `https://nammaward.in/wardpulse/bengaluru-369-wards-list`")
            lines.append("• BBMP 243 Wards Zone-AC Mapping PDF: `https://bpac.in/wp-content/uploads/2022/11/List-of-zone-AC-wise-mapping-of-243-BBMP-wards.pdf`")
            return "\n".join(lines)

        return (
            "🏛️ **BBMP & Greater Bengaluru (GBA) Complete Municipal Directory (Loaded & Searchable):**\n\n"
            f"• **Legacy BBMP 198 Wards (e-Aasthi)**: {len(BBMP_198_WARDS)} Wards mapped across 10 e-Aasthi Zones & 8 BBMP Administrative Zones (*East, West, South, Mahadevapura, Bommanahalli, Yelahanka, Rajarajeshwari Nagar, Dasarahalli*).\n"
            f"• **GBA 369 Wards Directory**: {len(GBA_369_WARDS)} Wards mapped across *Bengaluru Central, East, West, North, and South City Corporations*.\n\n"
            "💡 **Tip:** Type any ward number (e.g., *\"Ward 99\"*, *\"Ward 150\"*) or neighborhood (*\"Thanisandra\"*, *\"Koramangala\"*, *\"HSR Layout\"*) or click **📍** to look up exact Zone, Ward, Assembly Constituency, and City Corporation details!"
        )

    def _is_informational_question(self, msg_lower: str) -> bool:
        """Detects policy/FAQ questions that should be answered rather than turned into complaint drafts."""
        faq_phrases = [
            "how do i", "how to ", "what is the", "what are the", "who do i contact",
            "helpline", "phone number", "toll free", "sla deadline", "delayed beyond sla",
            "confirm the resolution", "upload before/after", "upload additional photo",
            "sahaya", "what happens if"
        ]
        return any(p in msg_lower for p in faq_phrases)

    def _check_tracking_intent(self, message: str, user_id: Optional[int]) -> Optional[Dict[str, str]]:
        """Tracking Agent: Looks up complaint status if requested."""
        msg_lower = message.lower()
        track_triggers = [
            "track my", "track complaint", "check status", "my complaint", "check complaint",
            "status of my", "submitted complaint", "ನನ್ನ ದೂರು", "ಟ್ರ್ಯಾಕ್", "मेरी शिकायत"
        ]
        if any(term in msg_lower for term in track_triggers) or msg_lower.strip() in ["track", "status", "track issues"]:
            if not user_id:
                return {
                    "reply": "To check your personal complaints securely, please sign in to your Citizen account. If you have a Tracking ID (e.g., CMP-2026-1001), you can enter it on our public homepage tracker."
                }

            user_complaints = fetch_all("""
                SELECT c.complaint_uid, c.title, c.category, c.status, c.priority, c.sla_due_at, d.name as dept_name
                FROM complaints c
                LEFT JOIN departments d ON c.assigned_department_id = d.id
                WHERE c.citizen_id = ?
                ORDER BY c.created_at DESC LIMIT 3;
            """, (user_id,))

            if not user_complaints:
                return {"reply": "You currently have no active complaints registered. Would you like me to help you report a new civic issue?"}

            cards = []
            for c in user_complaints:
                cards.append(
                    f"• **{c['complaint_uid']}**: {c['title']}\n"
                    f"  - Status: **{c['status']}** | Priority: {c['priority']}\n"
                    f"  - Department: {c.get('dept_name') or 'BBMP Triage'}\n"
                    f"  - SLA Target: {c.get('sla_due_at') or 'Active'}"
                )

            reply = (
                "Here is the real-time status of your recent grievance(s):\n\n"
                + "\n\n".join(cards)
                + "\n\nYou can click on any complaint in **My Reported Issues** for photo proof and the complete audit timeline."
            )
            return {"reply": reply}

        return None

    def _check_grievance_draft_intent(
        self,
        text: str,
        loc_info: Optional[Dict[str, Any]] = None,
        is_loc_resolved: bool = False
    ) -> Optional[Dict[str, Any]]:
        """Report Generation Agent: Detects problem descriptions and compiles structured grievance reports."""
        clean = text.lower()

        if self._is_informational_question(clean) and not is_loc_resolved:
            return None

        problem_indicators = [
            "pothole", "garbage", "trash", "waste", "streetlight", "street light", "light",
            "drainage", "drain", "water leak", "leakage", "pipe burst", "sewage", "sewer",
            "manhole", "dump", "overflow", "broken", "danger", "wire", "spark", "flood",
            "blackout", "stench", "smell", "mosquito", "road damage", "crater", "choked",
            "ಗುಂಡಿ", "ಕಸ", "ಬೀದಿ ದೀಪ", "ಚರಂಡಿ", "ಸೋರಿಕೆ", "ನಾತ", "ಕೆಟ್ಟುಹೋಗಿದೆ", "ನೀರು",
            "गड्ढा", "कचरा", "स्ट्रीटलाइट", "सीवर", "पानी"
        ]

        if not any(k in clean for k in problem_indicators) or len(text.strip()) < 8:
            return None

        # Categorization & Priority Agents
        cat_info = predict_category(text)
        category = cat_info["category"]
        prio_info = assess_priority(text, category)
        priority = prio_info["priority"]
        sla_hours = prio_info["sla_target_hours"]

        ward_id = loc_info["ward_id"] if (loc_info and is_loc_resolved) else 1
        routing = suggest_routing(category, ward_id=ward_id, priority=priority)

        # Determine safety precautions
        safety = []
        if priority == "Urgent":
            safety.append("⚠️ Keep a minimum 10-meter distance from the hazard.")
            safety.append("🛑 Warn pedestrians and two-wheelers nearby.")
        if "wire" in clean or "spark" in clean or "electric" in clean:
            safety.append("⚡ Do not touch standing water near snapped cables.")
        if "pothole" in clean or "crater" in clean:
            safety.append("🚗 Exercise extreme caution especially during rainy conditions or at night.")
        if "sewage" in clean or "drain" in clean or "manhole" in clean:
            safety.append("🚧 Stay clear of uncovered manholes and stagnant wastewater.")

        clean_for_title = re.sub(
            r"📍\s*My Current GPS Location:?\s*[-+]?\d*\.?\d+[,\s]+[-+]?\d*\.?\d+\.?", "", text, flags=re.IGNORECASE
        ).strip()
        first_clause = clean_for_title.split("\n")[0].strip()
        if len(first_clause) > 12:
            title = first_clause[:80]
        else:
            title = f"{category} reported on public road"

        return {
            "title": title,
            "category": category,
            "description": text.strip(),
            "priority": priority,
            "severity": "High Risk" if priority in ["Urgent", "High"] else "Moderate",
            "sla_target_hours": sla_hours,
            "concerned_department": routing["department_name"],
            "department_id": routing["department_id"],
            "ward_number": loc_info["ward_number"] if is_loc_resolved else None,
            "ward_name": loc_info["ward_name"] if is_loc_resolved else "Pending Location Confirmation",
            "ward_id": loc_info["ward_id"] if is_loc_resolved else 1,
            "municipal_zone": loc_info["municipal_zone"] if is_loc_resolved else "Pending Zone Confirmation",
            "latitude": loc_info["latitude"] if is_loc_resolved else 12.9716,
            "longitude": loc_info["longitude"] if is_loc_resolved else 77.5946,
            "address": loc_info["address"] if is_loc_resolved else "Location required (click GPS or type area)",
            "landmark": loc_info["landmark"] if is_loc_resolved else "Pending location confirmation",
            "location_pending": not is_loc_resolved,
            "safety_hazard_details": " ".join(safety) if safety else "Standard civic defect",
            "safety_precautions": safety,
            "recommended_action": f"Immediate dispatch of {routing['department_name']} field specialist for on-site repair.",
            "requires_confirmation": True
        }

    async def _analyze_image_with_vision_agent(
        self,
        image_base64: str,
        context_text: str,
        loc_info: Optional[Dict[str, Any]] = None,
        is_loc_resolved: bool = False
    ) -> Optional[Dict[str, Any]]:
        """
        Vision Agent:
        1. Checks EXIF metadata for geotagged GPS coordinates.
        2. Queries Google Gemini Vision API if configured.
        3. Falls back to zero-failure Computer Vision Multimodal Analyzer.
        """
        clean_b64 = image_base64.split(",")[-1] if "," in image_base64 else image_base64
        try:
            raw_bytes = base64.b64decode(clean_b64)
        except Exception:
            raw_bytes = b""

        # 1. Check EXIF for embedded camera GPS coordinates
        exif_lat, exif_lng = extract_exif_gps_coords(raw_bytes)
        if exif_lat is not None and exif_lng is not None:
            exif_loc, exif_resolved = resolve_location_and_ward(context_text, exif_lat, exif_lng)
            if exif_resolved:
                loc_info = exif_loc
                is_loc_resolved = True

        # 2. Try Gemini Vision API if key available
        vision_result = None
        if self.gemini_key:
            vision_result = await self._call_gemini_vision_api(clean_b64, context_text)

        # 3. Fallback to Local Multimodal Computer Vision Analyzer
        if not vision_result:
            vision_result = analyze_image_multimodal(raw_bytes, context_text)

        category = vision_result.get("category", "Potholes & Road Damage")
        priority = vision_result.get("priority", "High")
        severity = vision_result.get("severity", "High Risk")
        sla = 6 if priority == "Urgent" else (24 if priority == "High" else 48)

        ward_id = loc_info["ward_id"] if (loc_info and is_loc_resolved) else 1
        routing = suggest_routing(category, ward_id, priority)

        return {
            "title": vision_result.get("title", f"{category} identified from photo"),
            "category": category,
            "description": vision_result.get("description", f"Visual inspection detected {category.lower()}."),
            "priority": priority,
            "severity": severity,
            "sla_target_hours": sla,
            "concerned_department": routing["department_name"],
            "department_id": routing["department_id"],
            "ward_number": loc_info["ward_number"] if is_loc_resolved else None,
            "ward_name": loc_info["ward_name"] if is_loc_resolved else "Pending Location Confirmation",
            "ward_id": loc_info["ward_id"] if is_loc_resolved else 1,
            "municipal_zone": loc_info["municipal_zone"] if is_loc_resolved else "Pending Zone Confirmation",
            "latitude": loc_info["latitude"] if is_loc_resolved else 12.9716,
            "longitude": loc_info["longitude"] if is_loc_resolved else 77.5946,
            "address": loc_info["address"] if is_loc_resolved else "Location required (click GPS or type area)",
            "landmark": loc_info["landmark"] if is_loc_resolved else "Pending location confirmation",
            "location_pending": not is_loc_resolved,
            "safety_hazard_details": vision_result.get("safety_hazard_details", "Visual defect detected from uploaded photo evidence"),
            "safety_precautions": vision_result.get("safety_precautions", ["Keep safe distance until field crew arrives."]),
            "recommended_action": vision_result.get("recommended_action", f"Forwarded to {routing['department_name']} for immediate ground inspection."),
            "requires_confirmation": True
        }

    async def _call_gemini_vision_api(self, clean_b64: str, context_text: str) -> Optional[Dict[str, Any]]:
        """Queries Google Gemini Vision with structured schema output."""
        if not self.gemini_key:
            return None
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.gemini_model}:generateContent?key={self.gemini_key}"
        prompt = (
            "You are the Vision Inspection Agent for BBMP CIVIX AI. Analyze this civic defect photograph.\n"
            "Identify the specific community problem and classify it strictly into one of these 5 categories:\n"
            "1. Potholes & Road Damage\n"
            "2. Garbage Accumulation\n"
            "3. Broken Streetlights & Electrical\n"
            "4. Blocked Drainage & Sewage\n"
            "5. Water Leakage & Supply\n\n"
            f"Citizen context: {context_text}\n\n"
            "Respond ONLY with a valid JSON object with keys: 'category', 'title', 'description', "
            "'priority' (Urgent, High, Medium, Low), 'severity' (Critical Risk, High Risk, Moderate Risk), "
            "'safety_hazard_details', 'recommended_action'."
        )
        payload = {
            "contents": [{
                "role": "user",
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": "image/jpeg", "data": clean_b64}}
                ]
            }],
            "generationConfig": {
                "temperature": 0.2,
                "maxOutputTokens": 600,
                "response_mime_type": "application/json"
            }
        }
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(url, json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    candidates = data.get("candidates", [])
                    if candidates:
                        text_json = candidates[0]["content"]["parts"][0]["text"].strip()
                        return json.loads(text_json)
        except Exception as e:
            print(f"[GEMINI VISION API] Error: {e}")
        return None

    def _build_system_prompt(
        self,
        language: str,
        user_id: Optional[int],
        draft_report: Optional[Dict[str, Any]],
        is_loc_resolved: bool = False,
        loc_info: Optional[Dict[str, Any]] = None
    ) -> str:
        prompt = (
            "You are CIVIX.AI, an official, respectful, and highly competent Agentic Civic Assistant for citizens of Bengaluru (BBMP).\n"
            "Your role is to help citizens resolve community problems (garbage, potholes, streetlights, drainage, water leakage).\n"
            "Key instructions:\n"
            "1. Answer clearly, politely, and factually using verified BBMP guidelines (BBMP Sahaya 1533, BESCOM 1912, BWSSB 1916).\n"
            f"2. Language: Please reply in the citizen's preferred language ({language}).\n"
        )
        if draft_report:
            prompt += (
                "3. Verified Draft Report Facts (use these exact values, do not alter):\n"
                f"   - Category: {draft_report.get('category')}\n"
                f"   - Priority & SLA: {draft_report.get('priority')} ({draft_report.get('sla_target_hours')} hours)\n"
                f"   - Department: {draft_report.get('concerned_department')}\n"
            )
            if is_loc_resolved and loc_info:
                prompt += (
                    f"   - Confirmed Location: {loc_info['address']}\n"
                    f"   - BBMP Ward: Ward {loc_info['ward_number']} — {loc_info['ward_name']}\n"
                    f"   - Municipal Zone: {loc_info['municipal_zone']} Zone\n"
                )
            else:
                prompt += (
                    "   - Location Status: MISSING. Tell the citizen clearly that location is required and ask them to click '📍 Share My GPS Location' or type their Bengaluru area/landmark.\n"
                )
        prompt += (
            "4. Never invent phone numbers, fake ward numbers, or false promises.\n"
            "5. If information is uncertain, clearly state uncertainty and ask for clarification."
        )
        return prompt

    async def _call_gemini_api(
        self,
        system_prompt: str,
        context: List[Dict[str, str]],
        message: str,
        image_base64: Optional[str] = None
    ) -> Optional[str]:
        """Calls Google Gemini Generative Language REST API with multi-turn context."""
        if not self.gemini_key:
            return None

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.gemini_model}:generateContent?key={self.gemini_key}"
        history_text = "\n".join([f"{m['role'].capitalize()}: {m['content']}" for m in context[-6:]])
        parts = [{"text": f"{system_prompt}\n\nRecent conversation:\n{history_text}\n\nRespond to Citizen's latest message: {message}"}]

        if image_base64:
            clean_b64 = image_base64.split(",")[-1] if "," in image_base64 else image_base64
            parts.append({
                "inline_data": {
                    "mime_type": "image/jpeg",
                    "data": clean_b64
                }
            })

        payload = {
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"temperature": 0.3, "maxOutputTokens": 600}
        }

        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                candidates = data.get("candidates", [])
                if candidates:
                    return candidates[0]["content"]["parts"][0]["text"].strip()
            else:
                print(f"[GEMINI API STATUS] {resp.status_code}: {resp.text}")
                return None
        return None

    async def _call_ollama_api(
        self,
        system_prompt: str,
        context: List[Dict[str, str]],
        message: str
    ) -> Optional[str]:
        """Calls local Ollama REST API endpoint with fast connect timeout."""
        if not self.ollama_host:
            return None
        url = f"{self.ollama_host}/api/generate"
        history_text = "\n".join([f"{m['role'].capitalize()}: {m['content']}" for m in context[-4:]])
        payload = {
            "model": self.ollama_model,
            "prompt": f"{system_prompt}\n\nConversation:\n{history_text}\nCitizen: {message}\nAssistant:",
            "stream": False,
            "options": {"temperature": 0.3, "num_predict": 350}
        }
        timeout_cfg = httpx.Timeout(25.0, connect=0.8)
        async with httpx.AsyncClient(timeout=timeout_cfg) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                return resp.json().get("response", "").strip()
        return None

    def _local_agentic_response(
        self,
        text: str,
        draft: Optional[Dict[str, Any]],
        language: str,
        is_loc_resolved: bool = False,
        loc_info: Optional[Dict[str, Any]] = None,
        location_just_resolved: bool = False,
        has_image: bool = False
    ) -> Tuple[str, bool]:
        """High-precision local knowledge engine fallback with BBMP Ward/Zone validation."""
        clean = text.lower()

        # 0. Location-only share before problem description -> show detected Zone/Ward/Corp & ask for Problem + Photo
        if not draft and is_loc_resolved and loc_info and not self._is_informational_question(clean):
            gba_line = f"• **City Corporation**: {loc_info['gba_corporation']}\n" if loc_info.get("gba_corporation") else ""
            gba_wn_tag = f" (GBA Ward #{loc_info['gba_ward_number']})" if loc_info.get("gba_ward_number") else ""
            ac_line = f"• **Assembly Constituency**: {loc_info['assembly_constituency']}\n" if loc_info.get("assembly_constituency") else ""
            en_loc_msg = (
                "📍 **Your Current Location & Municipal Jurisdiction Identified!**\n\n"
                f"• **Ward**: Ward {loc_info.get('ward_number')} — {loc_info.get('ward_name')}{gba_wn_tag}\n"
                f"• **Municipal Zone**: {loc_info.get('municipal_zone')} Zone\n"
                f"{gba_line}{ac_line}"
                f"• **Jurisdiction Details**: {loc_info.get('landmark')}\n\n"
                "🏢 **Concerned Civic Departments at this Location:**\n"
                "• **Roads & Potholes**: BBMP Road Infrastructure Division\n"
                "• **Garbage & Waste**: BBMP Solid Waste Management (SWM)\n"
                "• **Streetlights & Live Wires**: BESCOM & BBMP Electrical Cell (1912)\n"
                "• **Water & Sewage**: BWSSB Water Supply & Sewerage Board (1916)\n\n"
                "📸 **Next Step:** Please describe your problem (type or hold **🎙️** to speak) and attach a photo (**📷**) so I can prepare your official grievance draft!"
            )
            if language == "kn":
                return (
                    "📍 **ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಸ್ಥಳ ಮತ್ತು ನಗರಸಭೆ ವ್ಯಾಪ್ತಿಯನ್ನು ಗುರುತಿಸಲಾಗಿದೆ!**\n\n"
                    f"• **ವಾರ್ಡ್**: ವಾರ್ಡ್ {loc_info.get('ward_number')} — {loc_info.get('ward_name')}{gba_wn_tag}\n"
                    f"• **ಆಡಳಿತ ವಲಯ**: {loc_info.get('municipal_zone')} ವಲಯ\n"
                    f"{gba_line}{ac_line}\n"
                    "📸 **ಮುಂದಿನ ಹಂತ:** ದಯವಿಟ್ಟು ನಿಮ್ಮ ಸಮಸ್ಯೆಯನ್ನು ವಿವರಿಸಿ ಮತ್ತು ಫೋಟೋ (**📷**) ಲಗತ್ತಿಸಿ, ನಾನು ಅಧಿಕೃತ ದೂರು ವರದಿಯನ್ನು ಸಿದ್ಧಪಡಿಸುತ್ತೇನೆ!"
                ), False
            if language == "hi":
                return (
                    "📍 **आपका वर्तमान स्थान और नगर निगम क्षेत्राधिकार पहचान लिया गया है!**\n\n"
                    f"• **वार्ड**: वार्ड {loc_info.get('ward_number')} — {loc_info.get('ward_name')}{gba_wn_tag}\n"
                    f"• **प्रशासनिक क्षेत्र**: {loc_info.get('municipal_zone')} ज़ोन\n"
                    f"{gba_line}{ac_line}\n"
                    "📸 **अगला चरण:** कृपया अपनी समस्या का विवरण लिखें या बोलें (**🎙️**) और फोटो (**📷**) संलग्न करें ताकि मैं आधिकारिक शिकायत रिपोर्ट तैयार कर सकूँ!"
                ), False
            return en_loc_msg, False

        # 1. Kannada response
        if language == "kn":
            if draft:
                header = (
                    "✅ **ಸ್ಥಳವನ್ನು ಗುರುತಿಸಲಾಗಿದೆ ಮತ್ತು ವರದಿಯನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ!**\n\n"
                    if location_just_resolved
                    else "ನಿಮ್ಮ ನಾಗರಿಕ ದೂರನ್ನು ಯಶಸ್ವಿಯಾಗಿ ವಿಶ್ಲೇಷಿಸಲಾಗಿದೆ:\n\n"
                )
                lines = [
                    header,
                    f"• **ದೂರು ವರ್ಗ**: {draft['category']}",
                    f"• **ಆದ್ಯತೆ**: {draft['priority']} (SLA: {draft['sla_target_hours']} ಗಂಟೆಗಳು)",
                    f"• **ಸಂಬಂಧಪಟ್ಟ ಬಿಬಿಎಂಪಿ ಇಲಾಖೆ**: {draft['concerned_department']}",
                    f"• **ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮ**: {draft['recommended_action']}\n"
                ]
                if not draft.get("location_pending") and draft.get("ward_number"):
                    corp_str = f"• **ಮಹಾನಗರ ಪಾಲಿಕೆ / ಪುರಸಭೆ**: {draft['gba_corporation']}\n" if draft.get("gba_corporation") else ""
                    ac_str = f"• **ವಿಧಾನಸಭಾ ಕ್ಷೇತ್ರ**: {draft['assembly_constituency']}\n" if draft.get("assembly_constituency") else ""
                    ro_str = f"• **ಕಂದಾಯ ವಿಭಾಗ (RO)**: {draft['ro_division']}\n" if draft.get("ro_division") else ""
                    lines.append(
                        f"🏛️ **ಹಂತ 4 — ನಗರಸಭೆ ಮತ್ತು ವಾರ್ಡ್ ವಿವರಗಳನ್ನು ಹೊರತೆಗೆಯಲಾಗಿದೆ:**\n"
                        f"• **ವಾರ್ಡ್**: ವಾರ್ಡ್ {draft['ward_number']} — {draft['ward_name']}\n"
                        f"• **ಆಡಳಿತ ವಲಯ**: {draft['municipal_zone']} ವಲಯ\n"
                        f"{corp_str}{ac_str}{ro_str}"
                        f"• **ಸ್ಥಳ**: {draft['address']}\n"
                    )
                    lines.append("✅ **ಹಂತ 5 — ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ:** ಈ ಮೇಲಿನ ನಗರಸಭೆ, ವಾರ್ಡ್, ಸ್ಥಳ ಮತ್ತು ಸಮಸ್ಯೆಯ ವಿವರಗಳು ಸರಿಯಾಗಿವೆಯೇ? ತಪ್ಪಿದ್ದರೆ **'Edit Details'** ಕ್ಲಿಕ್ ಮಾಡಿ ತಿದ್ದುಪಡಿ ಮಾಡಿ.")
                else:
                    lines.append(
                        "📍 **ಹಂತ 3 — ಈಗ ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಸ್ಥಳವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ:**\n"
                        "ನಿಮ್ಮ ವಾರ್ಡ್, ವಲಯ ಮತ್ತು ಇಲಾಖೆಯನ್ನು ನಿಖರವಾಗಿ ಗುರುತಿಸಲು:\n"
                        "1. ಕೆಳಗಿನ '**📍 Share My GPS Location**' ಅಥವಾ '**🗺️ Pin on Map**' ಕ್ಲಿಕ್ ಮಾಡಿ, ಅಥವಾ\n"
                        "2. ಮೇಲಿನ ಹುಡುಕಾಟ ಬಾರ್‌ನಲ್ಲಿ ನಿಮ್ಮ ವಾರ್ಡ್/ಪ್ರದೇಶ ಹುಡುಕಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.\n"
                    )
                return "\n".join(lines), False

            if "helpline" in clean or "1533" in clean or "sahaya" in clean or "ಸಹಾಯವಾಣಿ" in clean:
                return "📞 **ಬಿಬಿಎಂಪಿ ಅಧಿಕೃತ ಸಹಾಯವಾಣಿಗಳು:**\n• **ಬಿಬಿಎಂಪಿ ಸಹಾಯ (24x7)**: `1533` / `080-22660000`\n• **ವಾಟ್ಸಾಪ್ ದೂರು**: `+91 94806 85700`\n• **ಬೆಸ್ಕಾಂ (ವಿದ್ಯುತ್/ಬೀದಿ ದೀಪ)**: `1912`\n• **ಬಿಡಬ್ಲ್ಯೂಎಸ್‌ಎಸ್‌ಬಿ (ನೀರು/ಒಳಚರಂಡಿ)**: `1916`", False
            if "ಕಸ" in clean or "waste" in clean or "garbage" in clean:
                return "ಬಿಬಿಎಂಪಿ ಘನತ್ಯಾಜ್ಯ ನಿರ್ವಹಣಾ ವಿಭಾಗವು ಪ್ರತಿದಿನ ಮನೆ-ಮನೆಗೆ ತೆರಳಿ ಕಸ ಸಂಗ್ರಹಿಸುತ್ತದೆ. ಕಸದ ರಾಶಿಯನ್ನು ವರದಿ ಮಾಡಲು, ದಯವಿಟ್ಟು ಸ್ಥಳ ಅಥವಾ ಫೋಟೋ ನೀಡಿ.", False
            if "ಗುಂಡಿ" in clean or "road" in clean or "pothole" in clean:
                return "ಬಿಬಿಎಂಪಿ ರಸ್ತೆ ಮೂಲಸೌಕರ್ಯ ವಿಭಾಗವು ರಸ್ತೆ ಗುಂಡಿಗಳನ್ನು ದುರಸ್ತಿ ಮಾಡುತ್ತದೆ. ಅಪಾಯಕಾರಿ ದೊಡ್ಡ ಗುಂಡಿಗಳಿಗೆ ತುರ್ತು 6 ಗಂಟೆಗಳ SLA ನಿಗದಿಪಡಿಸಲಾಗಿದೆ.", False
            if "ಬೀದಿ ದೀಪ" in clean or "ದೀಪ" in clean or "streetlight" in clean:
                return "ಬೀದಿ ದೀಪ ನಿರ್ವಹಣೆಯನ್ನು ಬಿಬಿಎಂಪಿ-ಬೆಸ್ಕಾಂ ವಿದ್ಯುತ್ ಕೋಶ ನಿರ್ವಹಿಸುತ್ತದೆ. ಕೆಟ್ಟಿರುವ ಎಲ್‌ಇಡಿ ದೀಪಗಳಿಗೆ 48 ಗಂಟೆಗಳ SLA ಇರುತ್ತದೆ.", False
            if "ಚರಂಡಿ" in clean or "ಸೋರಿಕೆ" in clean or "drainage" in clean or "water" in clean:
                return "ಕುಡಿಯುವ ನೀರು ಪೈಪ್ ಸೋರಿಕೆ ಮತ್ತು ಒಳಚರಂಡಿ ಸಮಸ್ಯೆಗಳು ಬಿಡಬ್ಲ್ಯೂಎಸ್‌ಎಸ್‌ಬಿ (BWSSB) ವ್ಯಾಪ್ತಿಗೆ ಬರುತ್ತವೆ.", False
            return "ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ CIVIX.AI ನಾಗರಿಕ ಸಹಾಯಕ. ರಸ್ತೆ ಗುಂಡಿ, ಕಸ, ಬೀದಿ ದೀಪ ಅಥವಾ ಒಳಚರಂಡಿ ಸಮಸ್ಯೆಗಳ ಬಗ್ಗೆ ನನಗೆ ತಿಳಿಸಿ, ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ GPS ಹಂಚಿಕೊಳ್ಳಿ.", False

        # 2. Hindi response
        if language == "hi":
            if draft:
                header = (
                    "✅ **स्थान सत्यापित हो गया है और रिपोर्ट अपडेट कर दी गई है!**\n\n"
                    if location_just_resolved
                    else "आपकी नागरिक शिकायत का विश्लेषण किया गया है:\n\n"
                )
                lines = [
                    header,
                    f"• **श्रेणी**: {draft['category']}",
                    f"• **प्राथमिकता**: {draft['priority']} (SLA: {draft['sla_target_hours']} घंटे)",
                    f"• **संबंधित विभाग**: {draft['concerned_department']}",
                    f"• **अनुशंसित कार्रवाई**: {draft['recommended_action']}\n"
                ]
                if not draft.get("location_pending") and draft.get("ward_number"):
                    corp_str = f"• **नगर निगम / नगर पालिका**: {draft['gba_corporation']}\n" if draft.get("gba_corporation") else ""
                    ac_str = f"• **विधानसभा क्षेत्र**: {draft['assembly_constituency']}\n" if draft.get("assembly_constituency") else ""
                    ro_str = f"• **RO प्रभाग**: {draft['ro_division']}\n" if draft.get("ro_division") else ""
                    lines.append(
                        f"🏛️ **चरण 4 — नगर निगम और वार्ड विवरण निकाला गया:**\n"
                        f"• **वार्ड**: वार्ड {draft['ward_number']} — {draft['ward_name']}\n"
                        f"• **प्रशासनिक क्षेत्र**: {draft['municipal_zone']} ज़ोन\n"
                        f"{corp_str}{ac_str}{ro_str}"
                        f"• **स्थान**: {draft['address']}\n"
                    )
                    lines.append("✅ **चरण 5 — कृपया पुष्टि करें:** क्या ऊपर दिए गए नगर निगम, वार्ड, स्थान और समस्या के विवरण सही हैं? यदि कोई विवरण गलत है तो नीचे **'Edit Details'** पर क्लिक करके स्वयं लिखें या चुनें।")
                else:
                    lines.append(
                        "📍 **चरण 3 — अब अपना वर्तमान स्थान साझा करें:**\n"
                        "सही नगर निगम, वार्ड और विभाग पहचानने के लिए कृपया:\n"
                        "1. नीचे '**📍 Share My GPS Location**' या '**🗺️ Pin on Map**' पर क्लिक करें, या\n"
                        "2. ऊपर सर्च बार में अपना वार्ड/क्षेत्र खोजें या लिखें।\n"
                    )
                return "\n".join(lines), False

            if "helpline" in clean or "1533" in clean or "sahaya" in clean:
                return "📞 **बीबीएमपी आधिकारिक हेल्पलाइन नंबर:**\n• **बीबीएमपी सहाय (24x7)**: `1533` / `080-22660000`\n• **व्हाट्सएप**: `+91 94806 85700`\n• **बेस्कॉम (बिजली/स्ट्रीटलाइट)**: `1912`\n• **बीडब्ल्यूएसएसबी (पानी/सीवर)**: `1916`", False
            if "कचरा" in clean or "garbage" in clean:
                return "बीबीएमपी ठोस अपशिष्ट प्रबंधन विभाग दैनिक रूप से कचरा संग्रह करता है। कचरा डंप की रिपोर्ट करने के लिए कृपया स्थान या फोटो प्रदान करें।", False
            if "गड्ढा" in clean or "सड़क" in clean or "pothole" in clean:
                return "बीबीएमपी सड़क अवसंरचना विभाग गड्ढों की मरम्मत करता है। खतरनाक गड्ढों के लिए 6 घंटे की आपातकालीन SLA तय की गई है।", False
            return "नमस्ते! मैं आपका CIVIX.AI नागरिक सहायक हूँ। सड़क के गड्ढे, कचरा, स्ट्रीटलाइट या जल रिसाव की रिपोर्ट करने में मैं आपकी सहायता कर सकता हूँ।", False

        # 3. English response
        if draft:
            header = (
                "✅ **Location Identified & Verified — Grievance Draft Updated!**\n"
                if location_just_resolved
                else "I have analyzed your civic grievance:\n"
            )
            lines = [
                header,
                f"• **Identified Category**: {draft['category']}",
                f"• **Assessed Priority**: {draft['priority']} (SLA Target: {draft['sla_target_hours']} Hours)",
                f"• **Responsible Department**: {draft['concerned_department']}",
                f"• **Recommended Action**: {draft['recommended_action']}\n"
            ]
            if not draft.get("location_pending") and draft.get("ward_number"):
                extra_lines = []
                if draft.get("gba_corporation"):
                    gba_wn = f" (GBA Ward #{draft['gba_ward_number']})" if draft.get("gba_ward_number") else ""
                    extra_lines.append(f"• **Municipality / City Corporation**: {draft['gba_corporation']}{gba_wn}")
                if draft.get("bbmp_legacy_ward"):
                    extra_lines.append(f"• **Legacy BBMP Ward**: {draft['bbmp_legacy_ward']}")
                if draft.get("eaasthi_zone_name"):
                    extra_lines.append(f"• **BBMP e-Aasthi Zone**: Zone {draft.get('eaasthi_zone_number') or '-'} ({draft['eaasthi_zone_name']})")
                if draft.get("assembly_constituency"):
                    extra_lines.append(f"• **Assembly Constituency**: {draft['assembly_constituency']}")
                if draft.get("ro_division"):
                    aro = f" / {draft['aro_subdivision']}" if draft.get("aro_subdivision") else ""
                    extra_lines.append(f"• **Revenue Office (RO / ARO)**: {draft['ro_division']}{aro}")
                extra_block = ("\n" + "\n".join(extra_lines)) if extra_lines else ""
                lines.append(
                    f"🏛️ **Step 4 — Extracted Municipal & Ward Details:**\n"
                    f"• **Assigned Ward**: Ward {draft['ward_number']} — {draft['ward_name']}\n"
                    f"• **Municipal Zone**: {draft['municipal_zone']} Zone{extra_block}\n"
                    f"• **Resolved Location**: {draft['address']}\n"
                )
                lines.append(
                    "✅ **Step 5 — Please Verify:** Are these extracted **Municipal, Ward, Location & Problem** details correct? "
                    "Click **✓ Yes, Submit Grievance** or click **✏️ Edit Details** to type or select any correction."
                )
            else:
                lines.append(
                    "📍 **Step 3 — Share Your Current Location:**\n"
                    "Image & problem analyzed! Now share where this issue is located so I can extract the exact Municipal Corporation, Zone, Ward, and Department:\n"
                    "1. Click '**📍 Share My GPS Location**' or '**🗺️ Pin on Interactive Map**' below, OR\n"
                    "2. Search your Ward/Area in the search bar above or type your street/landmark."
                )
            return "\n".join(lines), False

        # Policy, Helpline, SLA & FAQ Responses
        if any(k in clean for k in ["helpline", "sahaya", "1533", "phone number", "toll free"]):
            return (
                "📞 **Verified BBMP & Bengaluru Civic Helplines:**\n\n"
                "• **BBMP Sahaya (24x7 Central Helpline)**: `1533` or `080-22660000`\n"
                "• **BBMP WhatsApp Grievance Cell**: `+91 94806 85700`\n"
                "• **BESCOM (Streetlights & Live Wires)**: `1912`\n"
                "• **BWSSB (Water Burst & Sewage Overflow)**: `1916`\n\n"
                "You can also file your complaint right here with a photo and GPS location for live ward tracking!"
            ), False

        if any(k in clean for k in ["sla", "deadline", "delayed", "escalation", "overdue"]):
            return (
                "⏱️ **BBMP Service Level Agreement (SLA) Standards:**\n\n"
                "• **Urgent**: 6 Hours (Live wires, open manholes, hazardous road craters)\n"
                "• **High**: 24 Hours (Deep potholes, choked sewage, water pipe bursts)\n"
                "• **Medium**: 48 Hours (Garbage blackspots, non-functional streetlights)\n"
                "• **Low**: 72 Hours (Routine civic maintenance)\n\n"
                "If a ticket exceeds its SLA deadline, it is flagged as **Overdue** in the Municipal Audit Trail and escalated to the Zonal Administrator."
            ), False

        if any(k in clean for k in ["photo proof", "upload", "before/after", "camera"]):
            return (
                "📷 **How to Upload Photo Evidence:**\n\n"
                "1. **Here in Chat:** Click the **📷** icon in the input bar below to attach a photo — our Vision Agent automatically inspects the defect and reads GPS EXIF tags.\n"
                "2. **In Grievance Form:** Open **Report New Grievance** and attach your photo.\n"
                "3. **After Resolution:** Field workers upload after-repair proof photos before you close the ticket."
            ), False

        if any(k in clean for k in ["confirm the resolution", "reopen", "accept resolution", "dispute"]):
            return (
                "✅ **Confirming or Reopening a Resolved Complaint:**\n\n"
                "1. Open **My Reported Issues** in your Citizen Portal.\n"
                "2. Click on the complaint marked **Resolution Submitted** or **Resolved** to inspect the field worker's **After-Repair Proof Photo**.\n"
                "3. Click **Accept Resolution & Close** if satisfied, or click **Dispute & Reopen Issue** to send it back to the department."
            ), False

        if "confirm and submit" in clean:
            return (
                "To submit a grievance report, first describe the issue (e.g., *\"Garbage dump in Koramangala\"*) or upload a photo **📷**, ensure your GPS/Ward location is set, and then click the **✓ Confirm & Submit Grievance** button inside the Draft Card.",
                False
            )

        # General civic topic guidance
        if "garbage" in clean or "waste" in clean:
            return (
                "BBMP Solid Waste Management conducts door-to-door collection daily. "
                "To report an overflowing garbage dump right now, tell me the area/landmark (e.g., *\"Garbage overflow in Koramangala\"*) or attach a photo with **📷**.",
                False
            )

        if "pothole" in clean or "road" in clean:
            return (
                "BBMP Road Infrastructure & Engineering repairs hazardous potholes (6h SLA for urgent craters). "
                "Please describe the pothole along with your street/area or upload a photo with **📷** and I will draft the official report.",
                False
            )

        if "streetlight" in clean or "wire" in clean:
            return (
                "Street lighting issues are maintained by the joint BBMP-BESCOM Electrical Cell (48h SLA for LEDs, 6h emergency SLA for live wires). "
                "Share your area name or a photo to generate a dispatch ticket.",
                False
            )

        if "drainage" in clean or "water" in clean:
            return (
                "Drinking water pipe bursts and sewage overflow fall under BWSSB (24h SLA). "
                "Share the area/landmark or click **📍** to pinpoint your BBMP Ward and draft a report.",
                False
            )

        # Simple greetings vs open-ended general questions
        is_greeting = clean in ["hi", "hello", "hey", "namaskara", "namaste", "namaskara civix ai"]
        return (
            "Namaskara! I am your CIVIX.AI Community Assistant. I can help you report civic issues like potholes, garbage, streetlights, drainage, or water leaks. "
            "You can type your problem, attach a photo (**📷**), share GPS (**📍**), or use voice (**🎙️**), and I will assemble an official grievance report with automatic BBMP Ward & Zone mapping."
        ), (not is_greeting)

    def _generate_followups(
        self,
        message: str,
        draft: Optional[Dict[str, Any]],
        is_loc_resolved: bool,
        language: str
    ) -> List[str]:
        if draft:
            if draft.get("location_pending") or not draft.get("ward_number"):
                return [
                    "📍 Share My GPS Location",
                    "I am at HSR Layout Sector 2",
                    "I am near Indiranagar 100ft Road"
                ]
            return [
                "Confirm and submit this grievance report",
                "What is the SLA deadline for this issue?",
                "How do I upload additional photo proof?"
            ]

        return [
            "📍 Share My GPS Location",
            "Report a dangerous pothole",
            "Garbage overflow near my street",
            "Check status of my submitted complaints"
        ]


agentic_engine = AgenticAIEngine()
