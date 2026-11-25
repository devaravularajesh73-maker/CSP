"""
Comprehensive Verification Suite for CIVIX Agentic AI Chatbot
Tests:
1. Multi-turn conversation & memory persistence
2. Model routing (Auto, Local, Gemini fallback, Ollama fallback)
3. Unauthenticated guest usage (zero-crash tolerance)
4. Authenticated citizen complaint tracking agent
5. Problem description to structured grievance draft generation
6. Image vision analysis & hazard assessment
7. Multilingual conversations (English, Kannada, Hindi)
"""

import sys
import json
import base64
import requests

BASE_URL = "http://127.0.0.1:8000"

def log_test(name, passed, detail=""):
    status = "✅ PASS" if passed else "❌ FAIL"
    print(f"[{status}] {name}")
    if detail:
        print(f"       -> {detail}")

def run_tests():
    print("=" * 70)
    print("  AGENTIC AI CHATBOT COMPREHENSIVE TEST SUITE")
    print("=" * 70)

    # 1. Models Status Endpoint
    try:
        r = requests.get(f"{BASE_URL}/api/ai/models", timeout=5)
        passed = r.status_code == 200 and "local_agentic" in r.json() and "gemini_configured" in r.json()
        log_test("AI Models Status API (/api/ai/models)", passed, f"Engines: {list(r.json().keys())}")
    except Exception as e:
        log_test("AI Models Status API", False, str(e))

    # 2. Unauthenticated Guest Chat (Zero-Crash & Memory)
    session_id = None
    try:
        r = requests.post(f"{BASE_URL}/api/ai/chat", json={
            "message": "Namaskara! What is the BBMP Sahaya helpline number?",
            "preferred_model": "auto",
            "language": "en"
        }, timeout=15)
        data = r.json()
        passed = r.status_code == 200 and "reply" in data and len(data.get("reply", "")) > 10
        session_id = data.get("session_id")
        log_test("Unauthenticated Guest Chat Inquiry", passed, f"Reply: {data.get('reply')[:60]}... (Model: {data.get('model_used')})")
    except Exception as e:
        log_test("Unauthenticated Guest Chat Inquiry", False, str(e))

    # 3. Multi-turn Memory (Second turn using same session_id)
    try:
        r = requests.post(f"{BASE_URL}/api/ai/chat", json={
            "message": "Who is responsible for streetlights in Bengaluru?",
            "session_id": session_id,
            "preferred_model": "local",
            "language": "en"
        }, timeout=15)
        data = r.json()
        passed = r.status_code == 200 and data.get("session_id") == session_id and "street" in data.get("reply", "").lower()
        log_test("Multi-turn Session Memory Persistence", passed, f"Session: {session_id[:8]}... | Response: {data.get('reply')[:60]}...")
    except Exception as e:
        log_test("Multi-turn Session Memory Persistence", False, str(e))

    # 4. Multilingual: Kannada Civic Inquiry
    try:
        r = requests.post(f"{BASE_URL}/api/ai/chat", json={
            "message": "ರಸ್ತೆ ಗುಂಡಿ ಬಿದ್ದಿದೆ, ಬಿಬಿಎಂಪಿ ಹೇಗೆ ದುರಸ್ತಿ ಮಾಡುತ್ತದೆ?",
            "preferred_model": "local",
            "language": "kn"
        }, timeout=15)
        data = r.json()
        passed = r.status_code == 200 and ("ಬಿಬಿಎಂಪಿ" in data.get("reply", "") or "ಗುಂಡಿ" in data.get("reply", ""))
        log_test("Multilingual Inquiry (Kannada / ಕನ್ನಡ)", passed, f"Reply: {data.get('reply')[:65]}...")
    except Exception as e:
        log_test("Multilingual Inquiry (Kannada)", False, str(e))

    # 5. Multilingual: Hindi Civic Inquiry
    try:
        r = requests.post(f"{BASE_URL}/api/ai/chat", json={
            "message": "गली में कचरा जमा हो गया है, इसे कैसे साफ कराएं?",
            "preferred_model": "local",
            "language": "hi"
        }, timeout=15)
        data = r.json()
        passed = r.status_code == 200 and ("बीबीएमपी" in data.get("reply", "") or "कचरा" in data.get("reply", ""))
        log_test("Multilingual Inquiry (Hindi / हिन्दी)", passed, f"Reply: {data.get('reply')[:65]}...")
    except Exception as e:
        log_test("Multilingual Inquiry (Hindi)", False, str(e))

    # 6. Authenticated Tracking Agent
    try:
        # Sign in as citizen Priya Sharma
        auth_r = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": "citizen@bengaluru.in",
            "password": "citizen123"
        })
        token = auth_r.json().get("access_token")

        track_r = requests.post(f"{BASE_URL}/api/ai/chat", headers={"Authorization": f"Bearer {token}"}, json={
            "message": "Please track the status of my recent complaints",
            "preferred_model": "auto"
        }, timeout=8)
        data = track_r.json()
        passed = track_r.status_code == 200 and data.get("model_used") == "TrackingAgent" and "CMP-" in data.get("reply", "")
        log_test("Authenticated Complaint Tracking Agent", passed, f"Tracking data returned for citizen complaints")
    except Exception as e:
        log_test("Authenticated Complaint Tracking Agent", False, str(e))

    # 7. Problem Description -> Structured Grievance Draft Report
    try:
        problem_text = "There is a massive, deep and dangerous pothole on 80ft road near Koramangala Sony World signal causing severe two-wheeler accidents."
        r = requests.post(f"{BASE_URL}/api/ai/chat", json={
            "message": problem_text,
            "preferred_model": "local",
            "language": "en"
        }, timeout=8)
        data = r.json()
        draft = data.get("draft_grievance")
        passed = (
            r.status_code == 200 and 
            draft is not None and 
            draft.get("category") == "Potholes & Road Damage" and
            draft.get("priority") == "Urgent" and
            draft.get("sla_target_hours") == 6 and
            draft.get("ward_id") is not None
        )
        log_test(
            "Structured Grievance Draft Generation", 
            passed, 
            f"Draft: '{draft.get('title')}' | Dept: {draft.get('concerned_department')} | SLA: {draft.get('sla_target_hours')}h | Priority: {draft.get('priority')}"
        )
    except Exception as e:
        log_test("Structured Grievance Draft Generation", False, str(e))

    # 8. Vision Agent (Image Analysis with simulated photo)
    try:
        # 1x1 black JPEG pixel
        dummy_jpg = base64.b64decode("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=")
        b64_str = base64.b64encode(dummy_jpg).decode("utf-8")

        r = requests.post(f"{BASE_URL}/api/ai/chat", json={
            "message": "Inspect this photo of broken street lighting with exposed wires.",
            "image_base64": b64_str,
            "preferred_model": "auto"
        }, timeout=15)
        data = r.json()
        draft = data.get("draft_grievance")
        passed = r.status_code == 200 and draft is not None and "photo" in draft.get("description", "").lower()
        log_test("AI Vision Agent Photo Inspection", passed, f"Vision Category: {draft.get('category')} | Severity: {draft.get('severity')}")
    except Exception as e:
        log_test("AI Vision Agent Photo Inspection", False, str(e))

    # 9. Model Fallback Graceful Routing (Gemini requested when key not set)
    try:
        r = requests.post(f"{BASE_URL}/api/ai/chat", json={
            "message": "How does BBMP handle water supply leakages?",
            "preferred_model": "gemini",
            "language": "en"
        }, timeout=15)
        data = r.json()
        passed = r.status_code == 200 and len(data.get("reply", "")) > 10 and data.get("model_used") != ""
        log_test("Model Fallback Graceful Degradation (Gemini -> Local)", passed, f"Resolved via: {data.get('model_used')}")
    except Exception as e:
        log_test("Model Fallback Graceful Degradation", False, str(e))

    print("=" * 70)
    print("  ALL AGENTIC AI CHATBOT TESTS COMPLETED")
    print("=" * 70)

if __name__ == "__main__":
    run_tests()
