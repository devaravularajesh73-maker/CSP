"""
Comprehensive Verification Suite for CIVIX.AI Agentic Chatbot:
1. Image Recognition & Computer Vision Agent (portrait & landscape images)
2. Multi-Turn Workflow: Photo upload (missing location) -> Turn 2 GPS/Locality updates draft!
3. GPS Location Sharing & Exact Ward/Zone Extraction
4. Word-Boundary Locality Matching (no false matches like 'horrible' -> 'orr' or 'half' -> 'hal')
5. Helpline, SLA, FAQ & Resolution Guidance (no false draft generation)
6. Kannada Voice Input & Official Ward Resolution (Ward 99 Rajajinagar)
7. Complete 198 BBMP (e-Aasthi) & 369 GBA Wards Directory Lookup
8. Full Multilingual Language Conversion (EN -> KN, HI, TA, TE) & Localized Chatbot
9. Universal Voice Agent STT Endpoint (/api/ai/transcribe)
10. End-to-End Authenticated Citizen Complaint Submission + Image Attachment
"""
import os
import io
import wave
import base64
import httpx
from PIL import Image

BASE_URL = os.getenv("CIVIX_TEST_URL", "http://127.0.0.1:8001")


def create_sample_asphalt_image(portrait: bool = True):
    size = (120, 200) if portrait else (160, 120)
    img = Image.new("RGB", size, color=(65, 65, 68))
    cx, cy = size[0] // 2, int(size[1] * 0.65)
    for x in range(cx - 25, cx + 25):
        for y in range(cy - 25, cy + 25):
            img.putpixel((x, y), (25, 25, 28))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return base64.b64encode(buf.getvalue()).decode("utf-8")


def create_sample_garbage_image():
    img = Image.new("RGB", (120, 200), color=(225, 232, 240))
    palette = [(210, 40, 40), (35, 160, 50), (235, 200, 30), (30, 90, 210), (245, 245, 245), (150, 95, 45)]
    for y in range(70, 200):
        for x in range(120):
            img.putpixel((x, y), palette[(x * 7 + y * 13) % len(palette)])
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return base64.b64encode(buf.getvalue()).decode("utf-8")


def test_portrait_image_and_multiturn_gps():
    print("\n--- TEST 1: Portrait Image Recognition + Multi-Turn GPS Resolution ---")
    img_b64 = create_sample_asphalt_image(portrait=True)
    resp1 = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={
            "message": "Please inspect this civic defect photo (IMG_20261206.jpg) and identify the problem category, severity, and BBMP action.",
            "image_base64": img_b64,
            "language": "en"
        },
        timeout=20.0
    )
    assert resp1.status_code == 200, f"Turn 1 failed: {resp1.text}"
    d1 = resp1.json()
    session_id = d1["session_id"]
    draft1 = d1.get("draft_grievance")
    assert draft1 is not None
    assert draft1["category"] == "Potholes & Road Damage"
    assert draft1["location_pending"] is True
    assert "Step 3" in d1["reply"]

    resp2 = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={
            "session_id": session_id,
            "message": "📍 My Current GPS Location: 12.9116, 77.6389",
            "latitude": 12.9116,
            "longitude": 77.6389,
            "language": "en"
        },
        timeout=20.0
    )
    assert resp2.status_code == 200
    d2 = resp2.json()
    draft2 = d2.get("draft_grievance")
    assert draft2 is not None
    print(f"Turn 2 Ward: {draft2['ward_number']} — {draft2['ward_name']} | GBA Ward: {draft2.get('gba_ward_number')} | Zone: {draft2.get('municipal_zone')} | Corp: {draft2.get('gba_corporation')} | RO: {draft2.get('ro_division')}")
    assert draft2["gba_ward_number"] == 72
    assert draft2["ward_name"] == "HSR Layout"
    assert draft2["municipal_zone"] == "Bommanahalli"
    assert draft2["gba_corporation"] == "Bengaluru South City Corporation"
    assert draft2["ro_division"] == "RO- HSR Layout"
    assert draft2["location_pending"] is False
    assert "Step 5" in d2["reply"]
    print(">>> TEST 1 PASSED!")


def test_portrait_garbage_classification():
    print("\n--- TEST 2: Portrait Garbage Photo ---")
    img_b64 = create_sample_garbage_image()
    resp = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={"message": "Please inspect this civic defect photo (photo.jpg).", "image_base64": img_b64, "language": "en"},
        timeout=20.0
    )
    assert resp.status_code == 200
    assert resp.json()["draft_grievance"]["category"] == "Garbage Accumulation"
    print(">>> TEST 2 PASSED!")


def test_word_boundary_no_false_ward_match():
    print("\n--- TEST 3: Word-Boundary Locality Check ---")
    resp = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={"message": "There is a horrible pothole and half the road is broken", "language": "en"},
        timeout=20.0
    )
    assert resp.status_code == 200
    draft = resp.json()["draft_grievance"]
    assert draft["location_pending"] is True, f"False match: {draft}"
    print(">>> TEST 3 PASSED!")


def test_text_locality_and_kannada_voice():
    print("\n--- TEST 4: Text Locality (Indiranagar) & Kannada Voice (Rajajinagar Ward 99) ---")
    resp_en = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={"message": "Garbage dump and overflowing bins on Indiranagar 100ft Road.", "language": "en"},
        timeout=20.0
    )
    assert resp_en.status_code == 200
    d_en = resp_en.json()["draft_grievance"]
    assert d_en["category"] == "Garbage Accumulation"
    assert d_en["ward_number"] == 113
    assert d_en["municipal_zone"] == "East"

    resp_kn = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={"message": "ರಾಜಾಜಿನಗರ ಮುಖ್ಯ ರಸ್ತೆಯಲ್ಲಿ ಬೀದಿ ದೀಪ ಕೆಟ್ಟುಹೋಗಿದೆ ಕತ್ತಲೆಯಾಗಿದೆ", "language": "kn"},
        timeout=20.0
    )
    assert resp_kn.status_code == 200
    d_kn = resp_kn.json()["draft_grievance"]
    assert d_kn["category"] == "Broken Streetlights & Electrical"
    assert d_kn["ward_number"] == 99, f"Expected Ward 99 (Rajajinagar), got {d_kn['ward_number']}"
    assert d_kn["municipal_zone"] == "West"
    print(">>> TEST 4 PASSED!")


def test_faq_helpline_and_sla():
    print("\n--- TEST 5: Helpline & SLA Quick Chips ---")
    for prompt, expected_substr in [
        ("What is the BBMP Sahaya helpline number?", "1533"),
        ("What is the SLA deadline for this issue?", "6 Hours"),
        ("Who do I contact for uncollected garbage?", "Solid Waste Management"),
    ]:
        r = httpx.post(f"{BASE_URL}/api/ai/chat", json={"message": prompt, "language": "en"}, timeout=20.0)
        assert r.status_code == 200
        body = r.json()
        assert body["draft_grievance"] is None
        assert expected_substr in body["reply"]
    print(">>> TEST 5 PASSED!")


def test_complete_198_and_369_ward_directory():
    print("\n--- TEST 6: Official 198 BBMP (e-Aasthi) & 369 GBA Wards Lookup ---")
    r_dir = httpx.get(f"{BASE_URL}/api/ai/wards-directory?include_gba=true", timeout=15.0)
    assert r_dir.status_code == 200
    data_dir = r_dir.json()
    assert data_dir["total_bbmp_198"] == 198, f"Expected 198 wards, got {data_dir['total_bbmp_198']}"
    assert data_dir["total_gba_369"] == 369, f"Expected 369 GBA wards, got {data_dir['total_gba_369']}"

    # Lookup Thanisandra (Ward 6) via chat
    r_lookup = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={"message": "Which ward and zone is Thanisandra in?", "language": "en"},
        timeout=15.0
    )
    assert r_lookup.status_code == 200
    rep = r_lookup.json()["reply"]
    print("Ward lookup reply preview:\n", rep[:250])
    assert "Ward 6" in rep and "Thanisandra" in rep and "Byatarayanapura" in rep

    # Report issue by explicit Ward Number (Ward 45 = Malleswaram)
    r_w45 = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={"message": "Broken streetlight pole in Ward 45", "language": "en"},
        timeout=15.0
    )
    assert r_w45.status_code == 200
    d45 = r_w45.json()["draft_grievance"]
    assert d45 is not None and d45["ward_number"] == 45
    assert "Malleshwaram" in d45["ward_name"]
    print(f"Ward 45 Resolved: {d45['ward_name']} | e-Aasthi Zone {d45.get('eaasthi_zone_number')} ({d45.get('eaasthi_zone_name')})")
    print(">>> TEST 6 PASSED!")


def test_full_language_conversion():
    print("\n--- TEST 7: Full Multilingual Conversion (Translate API + Tamil Chatbot) ---")
    r_tr = httpx.post(
        f"{BASE_URL}/api/translation/translate",
        json={"text": "Overflowing garbage bin near market junction", "target_language": "kn", "source_language": "en"},
        timeout=15.0
    )
    assert r_tr.status_code == 200
    tr_data = r_tr.json()
    print(f"EN -> KN ({tr_data['provider']}): {tr_data['translated_text']}")
    assert tr_data["translated_text"] != "Overflowing garbage bin near market junction"
    assert any('\u0c80' <= ch <= '\u0cff' for ch in tr_data["translated_text"]), "Expected real Kannada script!"

    # Chat in Tamil (ta)
    r_ta = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={"message": "Deep pothole on Indiranagar road", "language": "ta"},
        timeout=20.0
    )
    assert r_ta.status_code == 200
    ta_body = r_ta.json()
    print("Tamil Chat Reply:", ta_body["reply"][:180])
    assert any('\u0b80' <= ch <= '\u0bff' for ch in ta_body["reply"]), "Expected Tamil reply!"
    assert ta_body["draft_grievance"]["category"] == "Potholes & Road Damage"
    assert any('\u0b80' <= ch <= '\u0bff' for ch in ta_body["draft_grievance"]["display_category"])
    print(">>> TEST 7 PASSED!")


def test_universal_voice_transcribe_endpoint():
    print("\n--- TEST 8: Multilingual Neural TTS (EN, KN, HI, TA) + Voice STT Pipeline ---")
    import subprocess
    import tempfile

    # 1. Verify multilingual neural TTS (edge-tts MP3) across English, Kannada, Hindi, Tamil
    for lang_code, sample_phrase in [
        ("en", "Language set to English. Please describe your civic problem."),
        ("kn", "ನಮಸ್ಕಾರ, ದಯವಿಟ್ಟು ನಿಮ್ಮ ಸಮಸ್ಯೆಯನ್ನು ತಿಳಿಸಿ."),
        ("hi", "नमस्ते, कृपया अपनी नागरिक समस्या बताएं।"),
        ("ta", "வணக்கம், உங்கள் புகாரை தெரிவிக்கவும்.")
    ]:
        r_tts = httpx.post(
            f"{BASE_URL}/api/ai/tts",
            json={"text": sample_phrase, "language": lang_code},
            timeout=20.0
        )
        assert r_tts.status_code == 200, f"TTS ({lang_code}) failed: {r_tts.text}"
        assert len(r_tts.content) > 5000, f"TTS ({lang_code}) returned too few bytes: {len(r_tts.content)}"
        print(f"TTS [{lang_code}] -> {r_tts.headers.get('content-type')} ({len(r_tts.content)} bytes, provider={r_tts.headers.get('X-TTS-Provider')})")

    # 2. Synthesize spoken WAV locally & send into /api/ai/transcribe (checks STT voice recognition!)
    tmp_wav = tempfile.mktemp(suffix=".wav")
    try:
        d = "$"
        ps_cmd = (
            f"Add-Type -AssemblyName System.Speech; "
            f"{d}s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            f"{d}s.SetOutputToWaveFile('{tmp_wav}'); "
            f"{d}s.Speak('Garbage overflow in Koramangala'); "
            f"{d}s.Dispose()"
        )
        subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], check=True, timeout=10)
        with open(tmp_wav, "rb") as f:
            wav_bytes = f.read()
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)

    r_stt = httpx.post(
        f"{BASE_URL}/api/ai/transcribe",
        data={"language": "en"},
        files={"file": ("voice_input.wav", wav_bytes, "audio/wav")},
        timeout=15.0
    )
    assert r_stt.status_code == 200, f"Spoken WAV STT failed: {r_stt.text}"
    transcript = r_stt.json().get("transcript", "")
    print(f"STT transcribed spoken WAV: '{transcript}'")
    assert "garbage" in transcript.lower() or "overflow" in transcript.lower(), f"Unexpected transcript: {transcript}"

    # 3. Verify /api/ai/geolocate endpoint & no-store cache headers
    r_geo = httpx.get(f"{BASE_URL}/api/ai/geolocate", timeout=10.0)
    assert r_geo.status_code == 200
    print("IP Geolocation fallback JSON:", r_geo.json())

    r_js = httpx.get(f"{BASE_URL}/js/api.js", timeout=10.0)
    assert r_js.status_code == 200
    assert "no-store" in r_js.headers.get("cache-control", "")
    assert "transcribeVoice" in r_js.text and "synthesizeTTS" in r_js.text and "reverseWard" in r_js.text
    print(">>> TEST 8 PASSED!")


def test_end_to_end_draft_submission_with_image():
    print("\n--- TEST 9: End-to-End Login -> Chat Draft -> Create Complaint + Upload Image ---")
    login_resp = httpx.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": "citizen@bengaluru.in", "password": "citizen123"},
        timeout=15.0
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    chat_resp = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        headers=headers,
        json={"message": "Broken water pipe flooding MG Road junction", "language": "en"},
        timeout=20.0
    )
    assert chat_resp.status_code == 200
    d = chat_resp.json()["draft_grievance"]
    assert d is not None and d["ward_number"] == 111 and d["location_pending"] is False

    create_resp = httpx.post(
        f"{BASE_URL}/api/complaints",
        headers=headers,
        json={
            "title": d["title"],
            "description": d["description"],
            "category": d["category"],
            "priority": d["priority"],
            "ward_id": d["ward_id"],
            "landmark": d["landmark"],
            "address": d["address"],
            "latitude": d["latitude"],
            "longitude": d["longitude"],
            "safety_hazard_details": d["safety_hazard_details"]
        },
        timeout=15.0
    )
    assert create_resp.status_code == 200
    created = create_resp.json()
    img_bytes = base64.b64decode(create_sample_asphalt_image(portrait=True))
    upload_resp = httpx.post(
        f"{BASE_URL}/api/complaints/{created['id']}/images",
        headers=headers,
        data={"image_type": "complaint_photo"},
        files={"file": ("evidence.jpg", img_bytes, "image/jpeg")},
        timeout=15.0
    )
    assert upload_resp.status_code == 200
    print(f"Created Complaint {created['complaint_uid']} + Photo {upload_resp.json()['storage_path']}")
    print(">>> TEST 9 PASSED!")


def test_spatial_reverse_ward_and_search():
    print("\n--- TEST 10: Bharatlas Polygon Reverse Ward + Chatbot Ward Search Bar ---")
    for label, lat, lng, expected_corp, expected_zone in [
        ("Indiranagar", 12.9784, 77.6408, "Bengaluru Central City Corporation", "C.V. Raman Nagar"),
        ("Whitefield", 12.9698, 77.7500, "Bengaluru East City Corporation", "Mahadevapura"),
        ("Malleshwaram", 13.0031, 77.5643, "Bengaluru West City Corporation", "Malleshwaram"),
        ("Yelahanka", 13.1007, 77.5963, "Bengaluru North City Corporation", "Yelahanka"),
    ]:
        r = httpx.get(f"{BASE_URL}/api/ai/reverse-ward?lat={lat}&lng={lng}", timeout=10.0)
        assert r.status_code == 200
        body = r.json()
        assert body["resolved"] is True
        w = body["ward"]
        assert w["gba_corporation"] == expected_corp, f"{label}: got {w.get('gba_corporation')}"
        assert w["municipal_zone"] == expected_zone, f"{label}: got {w.get('municipal_zone')}"
        print(f"Reverse-Ward [{label}] -> GBA Ward #{w['gba_ward_number']} ({w['ward_name']}) | {w['municipal_zone']} | {w['gba_corporation']}")

    r_search = httpx.get(f"{BASE_URL}/api/ai/wards-directory?q=Whitefield&include_gba=true", timeout=10.0)
    assert r_search.status_code == 200
    s_data = r_search.json()
    assert len(s_data["gba_wards"]) > 0 or len(s_data["wards"]) > 0
    print(f"Search 'Whitefield': {len(s_data['gba_wards'])} GBA matches, {len(s_data['wards'])} BBMP matches")

    # Standalone location share in Kannada returns Zone/Ward/Department + asks for problem/photo
    r_loc_kn = httpx.post(
        f"{BASE_URL}/api/ai/chat",
        json={"message": "📍 My Current GPS Location: 12.9784, 77.6408", "latitude": 12.9784, "longitude": 77.6408, "language": "kn"},
        timeout=15.0
    )
    assert r_loc_kn.status_code == 200
    kn_rep = r_loc_kn.json()["reply"]
    assert any('\u0c80' <= ch <= '\u0cff' for ch in kn_rep)

    # Outside BBMP Polygon check (Electronic City Phase 1: 12.8452, 77.6602) should NOT falsely claim inside BBMP Koramangala
    r_out = httpx.get(f"{BASE_URL}/api/ai/reverse-ward?lat=12.8452&lng=77.6602", timeout=10.0)
    assert r_out.status_code == 200
    out_w = r_out.json()["ward"]
    assert out_w["outside_bbmp"] is True, f"Expected outside_bbmp=True for Electronic City, got {out_w}"
    print(f"Outside-BBMP [Electronic City] -> Municipality: {out_w.get('gba_corporation')} | Ward: {out_w.get('ward_name')} | Street: {out_w.get('street_address')}")
    print(">>> TEST 10 PASSED!")


if __name__ == "__main__":
    test_portrait_image_and_multiturn_gps()
    test_portrait_garbage_classification()
    test_word_boundary_no_false_ward_match()
    test_text_locality_and_kannada_voice()
    test_faq_helpline_and_sla()
    test_complete_198_and_369_ward_directory()
    test_full_language_conversion()
    test_universal_voice_transcribe_endpoint()
    test_end_to_end_draft_submission_with_image()
    test_spatial_reverse_ward_and_search()
    print("\n==========================================")
    print("ALL 10 AGENTIC AI CHATBOT TESTS PASSED 100%!")
    print("==========================================")
