"""
AI & Agentic REST Endpoints.
Classification, Priority Assessment, Duplicate Detection,
and Advanced Agentic Multi-Model Chatbot (Gemini + Ollama + Local).
"""
import os
import io
import base64
import asyncio
import shutil
from typing import Optional
from fastapi import APIRouter, UploadFile, File, Form, Depends, Request, HTTPException, Query
from backend.app.models.schemas import (
    AIClassifyRequest, AIClassifyResponse, DuplicateCheckRequest,
    AIChatRequest, AIChatResponse
)
from backend.app.ml.classifier_service import predict_category, assess_priority, detect_duplicates, analyze_image_heuristics
from backend.app.services.routing_service import suggest_routing
from backend.app.services.ai_agent_service import agentic_engine, BBMP_198_WARDS, GBA_369_WARDS, resolve_location_and_ward
from backend.app.services.spatial_locator import spatial_locator
from backend.app.services.translation_service import detect_language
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
    import base64
    b64_str = base64.b64encode(contents).decode("utf-8")
    result = await agentic_engine._analyze_image_with_vision_agent(b64_str, f"Uploaded photo: {file.filename}")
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
        preferred_model=req.preferred_model or "auto",
        latitude=req.latitude,
        longitude=req.longitude
    )
    return res

@router.get("/models")
async def get_ai_models_status():
    """Returns availability status of configured AI models (Gemini, Ollama, Local)."""
    import httpx
    ollama_online = False
    if OLLAMA_HOST:
        try:
            async with httpx.AsyncClient(timeout=0.5) as client:
                r = await client.get(f"{OLLAMA_HOST}/api/tags")
                ollama_online = (r.status_code == 200)
        except Exception:
            ollama_online = False

    return {
        "gemini_configured": bool(GEMINI_API_KEY),
        "ollama_configured": ollama_online,
        "gemini": {
            "configured": bool(GEMINI_API_KEY),
            "model": GEMINI_MODEL,
            "status": "Ready (API key active)" if GEMINI_API_KEY else "Standby (Awaiting GEMINI_API_KEY in .env)"
        },
        "ollama": {
            "configured": ollama_online,
            "endpoint": OLLAMA_HOST,
            "model": OLLAMA_MODEL,
            "status": "Ready (Local daemon)" if ollama_online else "Standby (Ollama daemon offline)"
        },
        "local_agentic": {
            "configured": True,
            "engine": "Scikit-Learn TF-IDF + Hybrid Civic Knowledge Engine",
            "status": "Active (Zero-failure standby fallback)"
        }
    }


@router.post("/transcribe")
async def transcribe_voice_audio(
    file: UploadFile = File(...),
    language: str = Form("en")
):
    """
    Universal Voice Agent Speech-to-Text endpoint.
    Accepts 16kHz PCM WAV recorded from ANY browser (Chrome, Edge, Firefox, Brave, WebViews)
    and transcribes in English or Indian languages (Kannada, Hindi, Tamil, Telugu, etc.).
    """
    audio_bytes = await file.read()
    if not audio_bytes or len(audio_bytes) < 200:
        raise HTTPException(status_code=400, detail="Audio recording was empty. Please speak clearly into the microphone.")

    bcp_map = {
        "en": "en-IN", "kn": "kn-IN", "hi": "hi-IN", "ta": "ta-IN", "te": "te-IN",
        "ml": "ml-IN", "mr": "mr-IN", "bn": "bn-IN", "gu": "gu-IN", "pa": "pa-IN",
        "ur": "ur-IN", "or": "or-IN", "as": "as-IN", "ne": "ne-IN"
    }
    bcp_lang = bcp_map.get(language or "en", "en-IN")

    # Tier 1: Gemini Audio Multimodal (if configured)
    if GEMINI_API_KEY and len(GEMINI_API_KEY.strip()) > 10 and not GEMINI_API_KEY.startswith("your_"):
        try:
            import httpx
            b64_audio = base64.b64encode(audio_bytes).decode("utf-8")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}"
            payload = {
                "contents": [{
                    "role": "user",
                    "parts": [
                        {"text": f"Transcribe this spoken civic grievance accurately in its spoken language (preferred hint: {bcp_lang}). Output ONLY the transcribed text."},
                        {"inline_data": {"mime_type": "audio/wav", "data": b64_audio}}
                    ]
                }],
                "generationConfig": {"temperature": 0.1, "maxOutputTokens": 300}
            }
            async with httpx.AsyncClient(timeout=15.0) as client:
                r = await client.post(url, json=payload)
                if r.status_code == 200:
                    cands = r.json().get("candidates", [])
                    if cands:
                        txt = cands[0]["content"]["parts"][0]["text"].strip()
                        if txt:
                            det = detect_language(txt)
                            return {"transcript": txt, "language": det["language"], "provider": f"Gemini Audio ({GEMINI_MODEL})"}
        except Exception as e:
            print(f"[VOICE STT] Gemini audio error: {e}")

    # Tier 2: Python SpeechRecognition on WAV PCM (with automatic en-IN fallback if regional speech isn't matched)
    def _run_sr(lang_tag: str):
        import speech_recognition as sr
        recognizer = sr.Recognizer()
        recognizer.energy_threshold = 150
        recognizer.dynamic_energy_threshold = True
        with sr.AudioFile(io.BytesIO(audio_bytes)) as source:
            audio_data = recognizer.record(source)
        return recognizer.recognize_google(audio_data, language=lang_tag)

    for try_lang in ([bcp_lang] if bcp_lang == "en-IN" else [bcp_lang, "en-IN"]):
        try:
            transcript = await asyncio.to_thread(_run_sr, try_lang)
            if transcript and transcript.strip():
                det = detect_language(transcript.strip())
                return {
                    "transcript": transcript.strip(),
                    "language": det["language"],
                    "provider": f"CIVIX Voice Agent ({try_lang})"
                }
        except Exception as sr_err:
            err_name = type(sr_err).__name__
            if "UnknownValueError" in err_name:
                if try_lang == "en-IN" or bcp_lang == "en-IN":
                    raise HTTPException(status_code=422, detail="Could not understand speech clearly. Please speak closer to the microphone.")
                continue
            print(f"[VOICE STT] SpeechRecognition error ({err_name}): {sr_err}")
            break

    raise HTTPException(
        status_code=503,
        detail="Voice transcription service could not process the audio right now. Please type your message or check internet/microphone."
    )


EDGE_TTS_VOICE_MAP = {
    "en": "en-IN-NeerjaNeural",
    "kn": "kn-IN-SapnaNeural",
    "hi": "hi-IN-SwaraNeural",
    "ta": "ta-IN-PallaviNeural",
    "te": "te-IN-ShrutiNeural",
    "mr": "mr-IN-AarohiNeural",
    "ml": "ml-IN-SobhanaNeural",
    "bn": "bn-IN-TanishaaNeural",
    "gu": "gu-IN-DhwaniNeural",
    "pa": "pa-IN-OjasNeural",
    "ur": "ur-IN-GulNeural",
}

GTTS_LANG_MAP = {
    "en": "en", "kn": "kn", "hi": "hi", "ta": "ta", "te": "te",
    "mr": "mr", "ml": "ml", "bn": "bn", "gu": "gu", "pa": "pa",
    "ur": "ur", "ne": "ne", "or": "or", "sa": "sa", "as": "as",
    "sd": "sd",
}


@router.post("/tts")
async def synthesize_voice_tts(payload: dict):
    """
    Multilingual Neural Text-to-Speech endpoint:
      Tier 1: edge-tts Microsoft Neural Indian voices (kn-IN-SapnaNeural, hi-IN-SwaraNeural, etc.)
      Tier 2: gTTS multilingual speech synthesis (audio/mpeg)
      Tier 3: Windows System.Speech offline WAV fallback
    """
    import re
    import subprocess
    import tempfile
    from fastapi.responses import Response

    raw_text = str((payload or {}).get("text") or "").strip()
    if not raw_text:
        raise HTTPException(status_code=400, detail="Text is required for speech synthesis.")

    req_lang = str((payload or {}).get("language") or "").strip().lower().split("-")[0]
    if not req_lang:
        req_lang = detect_language(raw_text).get("language", "en")

    # Clean markdown / emojis so speech reads naturally
    clean_speech = re.sub(r"[*_#`•🏛️🗺️📋🗳️📍⚠️✅🎉🔍🗑️📞💡🎙️🔊🔇⏹️📷🌐🤖]", " ", raw_text)
    clean_speech = re.sub(r"\s+", " ", clean_speech).strip()[:750]
    if not clean_speech:
        clean_speech = "Hello from CIVIX AI Assistant."

    # Tier 1: edge-tts Neural Voice in the selected Indian language
    edge_voice = EDGE_TTS_VOICE_MAP.get(req_lang)
    if edge_voice:
        try:
            import edge_tts
            comm = edge_tts.Communicate(clean_speech, edge_voice)
            buf = io.BytesIO()
            async for chunk in comm.stream():
                if chunk.get("type") == "audio" and chunk.get("data"):
                    buf.write(chunk["data"])
            mp3_bytes = buf.getvalue()
            if mp3_bytes:
                return Response(
                    content=mp3_bytes,
                    media_type="audio/mpeg",
                    headers={"X-TTS-Provider": f"edge-tts:{edge_voice}", "X-TTS-Lang": req_lang}
                )
        except Exception as e:
            print(f"[TTS] edge-tts ({edge_voice}) failed: {e}")

    # Tier 2: gTTS multilingual fallback (audio/mpeg)
    gtts_code = GTTS_LANG_MAP.get(req_lang, "en")
    try:
        from gtts import gTTS

        def _synth_gtts():
            tts = gTTS(text=clean_speech, lang=gtts_code, slow=False)
            out = io.BytesIO()
            tts.write_to_fp(out)
            return out.getvalue()

        gtts_bytes = await asyncio.to_thread(_synth_gtts)
        if gtts_bytes:
            return Response(
                content=gtts_bytes,
                media_type="audio/mpeg",
                headers={"X-TTS-Provider": f"gTTS:{gtts_code}", "X-TTS-Lang": req_lang}
            )
    except Exception as e:
        print(f"[TTS] gTTS ({gtts_code}) failed: {e}")

    # Tier 3: Windows System.Speech offline fallback (WAV)
    def _synth_wav():
        tmp_path = tempfile.mktemp(suffix=".wav")
        try:
            safe_txt = clean_speech.replace("'", " ").replace('"', " ")
            d = "$"
            ps_script = (
                f"Add-Type -AssemblyName System.Speech; "
                f"{d}s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
                f"{d}s.Rate = 0; "
                f"{d}s.SetOutputToWaveFile('{tmp_path}'); "
                f"{d}s.Speak('{safe_txt}'); "
                f"{d}s.Dispose()"
            )
            subprocess.run(["powershell", "-NoProfile", "-Command", ps_script], check=True, timeout=10)
            with open(tmp_path, "rb") as f:
                return f.read()
        finally:
            if os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except Exception:
                    pass

    try:
        wav_bytes = await asyncio.to_thread(_synth_wav)
        return Response(content=wav_bytes, media_type="audio/wav", headers={"X-TTS-Provider": "System.Speech"})
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Backend TTS unavailable: {e}")


@router.get("/geolocate")
async def server_geolocate_fallback():
    """
    IP-based Geolocation fallback when browser navigator.geolocation is blocked or timed out.
    Maps coordinates within Bengaluru to the exact BBMP Ward & Municipal Zone.
    """
    import httpx
    from backend.app.services.ai_agent_service import resolve_location_and_ward

    lat = None
    lng = None
    city = ""
    region = ""
    source = "ip_lookup"

    for url in ["https://ipwho.is/", "http://ip-api.com/json/"]:
        try:
            async with httpx.AsyncClient(timeout=3.5) as client:
                r = await client.get(url)
                if r.status_code == 200:
                    data = r.json()
                    cand_lat = data.get("latitude") or data.get("lat")
                    cand_lng = data.get("longitude") or data.get("lon")
                    if cand_lat and cand_lng:
                        lat = float(cand_lat)
                        lng = float(cand_lng)
                        city = data.get("city", "")
                        region = data.get("region") or data.get("regionName") or ""
                        break
        except Exception:
            continue

    in_bengaluru = bool(lat and lng and (12.70 <= lat <= 13.25) and (77.35 <= lng <= 77.88))
    if lat and lng and in_bengaluru:
        loc_info, _ = resolve_location_and_ward("", lat, lng)
        return {
            "resolved": True,
            "in_bengaluru": True,
            "latitude": lat,
            "longitude": lng,
            "city": city or "Bengaluru",
            "region": region,
            "source": source,
            "ward": loc_info
        }

    return {
        "resolved": False,
        "in_bengaluru": False,
        "latitude": lat,
        "longitude": lng,
        "city": city,
        "region": region,
        "source": source,
        "message": "Precise browser GPS unavailable or outside Bengaluru bounds; please pick your Bengaluru Ward or click the map."
    }


@router.get("/reverse-ward")
async def reverse_lookup_ward(lat: float = Query(...), lng: float = Query(...)):
    """
    Point-in-Polygon reverse ward lookup using Bharatlas 369 GBA Wards, 10 Zones,
    5 City Corporations, and Legacy BBMP Wards + OpenStreetMap Nominatim street address.
    """
    from backend.app.services.ai_agent_service import reverse_geocode_osm
    loc_info, matched = resolve_location_and_ward("", lat, lng)
    poly_hit = spatial_locator.locate_point(lat, lng)
    osm = await reverse_geocode_osm(lat, lng)
    if osm:
        if osm.get("street_address"):
            loc_info["street_address"] = osm["street_address"]
            if loc_info.get("outside_bbmp"):
                loc_info["address"] = osm["street_address"]
        if osm.get("municipality_name"):
            loc_info["municipality_name"] = osm["municipality_name"]
            if loc_info.get("outside_bbmp"):
                loc_info["municipal_zone"] = osm["municipality_name"]
                loc_info["gba_corporation"] = osm.get("municipality_name")
        if osm.get("suburb") and loc_info.get("outside_bbmp"):
            loc_info["ward_name"] = osm["suburb"]
    return {
        "resolved": bool(matched or poly_hit or osm),
        "latitude": lat,
        "longitude": lng,
        "ward": loc_info,
        "polygon": poly_hit,
        "osm": osm
    }


@router.get("/wards-directory")
def get_wards_directory(
    q: Optional[str] = Query(None, description="Search by ward number, ward name, zone, corporation, or assembly constituency"),
    zone: Optional[str] = Query(None),
    include_gba: bool = Query(True),
    limit: int = Query(50, ge=1, le=400)
):
    """Returns official Bharatlas GBA 369 Wards + 10 Zones + 5 Corporations + BBMP 198 Wards directory."""
    wards = BBMP_198_WARDS
    if zone:
        z_low = zone.strip().lower()
        wards = [
            w for w in wards
            if z_low in (w.get("municipal_zone") or "").lower() or z_low in (w.get("eaasthi_zone_name") or "").lower()
        ]
    if q:
        ql = q.strip().lower()
        wards = [
            w for w in wards
            if ql in str(w.get("ward_number"))
            or ql in (w.get("ward_name") or "").lower()
            or ql in (w.get("municipal_zone") or "").lower()
            or ql in (w.get("eaasthi_zone_name") or "").lower()
            or ql in (w.get("assembly_constituency") or "").lower()
        ]

    res = {
        "total_bbmp_198": len(wards),
        "wards": wards[:limit] if q else wards
    }
    if include_gba:
        query_term = q or zone or ""
        gba_results = spatial_locator.search(query_term, limit=limit)
        res["total_gba_369"] = len(spatial_locator.gba_wards) if not query_term else len(gba_results)
        res["gba_wards"] = gba_results
    return res


@router.get("/geojson/{layer}")
def get_boundary_geojson(layer: str, corporation: Optional[str] = Query(None)):
    """Serves official Bharatlas GeoJSON boundaries for Corporations, Zones, or Wards."""
    import json
    from pathlib import Path
    from fastapi.responses import JSONResponse

    geojson_dir = Path(__file__).resolve().parent.parent / "data" / "geojson"
    layer_map = {
        "corporations": geojson_dir / "corporations_gba_5.geojson",
        "zones": geojson_dir / "zones_gba_10.geojson",
        "wards": geojson_dir / "wards_gba_369.geojson",
        "bbmp": geojson_dir / "bbmp_198_wards.geojson",
    }
    target_path = layer_map.get(layer.lower())
    if not target_path or not target_path.exists():
        raise HTTPException(status_code=404, detail="GeoJSON boundary layer not found.")

    with open(target_path, "r", encoding="utf-8") as f:
        gj = json.load(f)

    if corporation and layer.lower() in ["wards", "zones"]:
        corp_low = corporation.strip().lower()
        feats = [
            feat for feat in gj.get("features", [])
            if corp_low in str((feat.get("properties") or {}).get("Corporation") or (feat.get("properties") or {}).get("Corporatio") or "").lower()
        ]
        gj = {"type": "FeatureCollection", "features": feats}

    return JSONResponse(content=gj)


@router.get("/geocode-search")
async def geocode_address_search(q: str = Query(..., min_length=2)):
    """Searches official GBA/BBMP wards AND OpenStreetMap Nominatim streets/addresses."""
    import httpx
    results = []
    # 1. Official ward/zone matches
    for w in spatial_locator.search(q, limit=6):
        results.append({
            "label": f"GBA Ward #{w['ward_number']}: {w['ward_name']} ({w['zone_name']}, {w['corporation']})",
            "latitude": w["latitude"],
            "longitude": w["longitude"],
            "source": "gba_ward",
            "ward": w
        })

    # 2. OpenStreetMap Nominatim address/road/landmark search
    try:
        url = "https://nominatim.openstreetmap.org/search"
        params = {"q": f"{q}, Bengaluru, Karnataka, India", "format": "jsonv2", "limit": 5, "addressdetails": 1}
        async with httpx.AsyncClient(timeout=2.8) as client:
            r = await client.get(url, params=params, headers={"User-Agent": "CIVIX-AI-CivicPortal/1.0"})
            if r.status_code == 200:
                for item in r.json():
                    results.append({
                        "label": item.get("display_name", q),
                        "latitude": float(item["lat"]),
                        "longitude": float(item["lon"]),
                        "source": "osm_nominatim"
                    })
    except Exception:
        pass

    return {"query": q, "results": results}


@router.get("/route")
async def calculate_gps_route(
    start_lat: float = Query(...),
    start_lng: float = Query(...),
    end_lat: float = Query(...),
    end_lng: float = Query(...)
):
    """Calculates driving route geometry, distance (km), and ETA (minutes) via OSRM with Haversine fallback."""
    import httpx
    from backend.app.services.ai_agent_service import haversine_distance_m

    try:
        osrm_url = f"https://router.project-osrm.org/route/v1/driving/{start_lng},{start_lat};{end_lng},{end_lat}?overview=full&geometries=geojson"
        async with httpx.AsyncClient(timeout=4.0) as client:
            r = await client.get(osrm_url)
            if r.status_code == 200:
                data = r.json()
                routes = data.get("routes") or []
                if routes:
                    rt = routes[0]
                    coords = [[pt[1], pt[0]] for pt in rt["geometry"]["coordinates"]]
                    return {
                        "provider": "OSRM Road Routing",
                        "distance_km": round(rt["distance"] / 1000.0, 2),
                        "duration_min": max(1, round(rt["duration"] / 60.0)),
                        "path": coords
                    }
    except Exception:
        pass

    # Fallback straight-line calculation
    dist_m = haversine_distance_m(start_lat, start_lng, end_lat, end_lng)
    dist_km = round(dist_m / 1000.0, 2)
    return {
        "provider": "Direct Haversine Estimate",
        "distance_km": dist_km,
        "duration_min": max(2, round(dist_km * 3.2)),
        "path": [[start_lat, start_lng], [end_lat, end_lng]]
    }
