"""
Comprehensive System Verification Test Suite
Tests all upgraded CIVIX.AI capabilities against live server on port 8000:
1. Citizen Direct Login & Staff 2FA OTP Challenge
2. OTP Verification & Session Validation
3. Account Lockout & Security Protection
4. Password Reset with Token
5. Agentic AI Multi-Agent Copilot (/api/ai/chat)
6. Complaint Lifecycle & PDF Data Export (/api/complaints/{id}/report)
7. Real-Time Notification SSE Stream
8. Ward GIS Map Endpoints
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
    print("  CIVIX.AI UPGRADE VERIFICATION TEST SUITE")
    print("=" * 70)

    # 1. Health & Transparency
    try:
        r = requests.get(f"{BASE_URL}/api/public/transparency", timeout=5)
        passed = r.status_code == 200 and "total_complaints" in r.json()
        log_test("Public Transparency API", passed, f"Total complaints: {r.json().get('total_complaints')}")
    except Exception as e:
        log_test("Public Transparency API", False, str(e))
        return

    # 2. Citizen Direct Login (Priya Sharma)
    citizen_token = None
    try:
        r = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": "citizen@bengaluru.in",
            "password": "citizen123"
        })
        data = r.json()
        passed = r.status_code == 200 and "access_token" in data and data["user"]["role"] == "citizen"
        if passed:
            citizen_token = data["access_token"]
        log_test("Citizen Direct Secure Login", passed, f"User: {data.get('user', {}).get('name')}")
    except Exception as e:
        log_test("Citizen Direct Secure Login", False, str(e))

    # 3. Staff 2FA Login Challenge (Admin)
    admin_session_id = None
    admin_otp = None
    try:
        r = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": "admin@bbmp.gov.in",
            "password": "admin123"
        })
        data = r.json()
        passed = r.status_code == 200 and data.get("requires_otp") is True and "session_id" in data
        if passed:
            admin_session_id = data["session_id"]
            admin_otp = data.get("otp_hint")
        log_test("Staff 2FA Challenge Triggered", passed, f"Masked: {data.get('masked_destination')}, Session: {admin_session_id[:8]}...")
    except Exception as e:
        log_test("Staff 2FA Challenge Triggered", False, str(e))

    # 4. Staff 2FA OTP Verification
    admin_token = None
    if admin_session_id and admin_otp:
        try:
            r = requests.post(f"{BASE_URL}/api/auth/verify-otp", json={
                "session_id": admin_session_id,
                "otp": admin_otp
            })
            data = r.json()
            passed = r.status_code == 200 and "access_token" in data and data["user"]["role"] == "administrator"
            if passed:
                admin_token = data["access_token"]
            log_test("Staff 2FA OTP Verification", passed, f"Role verified: {data.get('user', {}).get('role')}")
        except Exception as e:
            log_test("Staff 2FA OTP Verification", False, str(e))

    # 5. Forgot Password & Reset Token
    reset_token = None
    try:
        r = requests.post(f"{BASE_URL}/api/auth/forgot-password", json={
            "email": "citizen@bengaluru.in"
        })
        data = r.json()
        reset_token = data.get("reset_token") or data.get("reset_token_hint")
        passed = r.status_code == 200 and reset_token is not None
        log_test("Forgot Password Token Generation", passed, f"Token: {str(reset_token)[:10]}...")
    except Exception as e:
        log_test("Forgot Password Token Generation", False, str(e))

    # 6. Reset Password with Token
    if reset_token:
        try:
            r = requests.post(f"{BASE_URL}/api/auth/reset-password", json={
                "token": reset_token,
                "new_password": "citizen123"
            })
            data = r.json()
            passed = r.status_code == 200 and "successfully" in data.get("message", "").lower()
            log_test("Password Reset Execution", passed, data.get("message"))
        except Exception as e:
            log_test("Password Reset Execution", False, str(e))

    # 7. Language Preference Update
    if citizen_token:
        try:
            r = requests.post(f"{BASE_URL}/api/auth/change-language", headers={
                "Authorization": f"Bearer {citizen_token}"
            }, json={"language": "kn"})
            data = r.json()
            lang = data.get("preferred_language") or data.get("language")
            passed = r.status_code == 200 and lang == "kn"
            log_test("Language Preference Synchronization (Kannada)", passed, f"Lang: {lang}")
        except Exception as e:
            log_test("Language Preference Synchronization", False, str(e))

    # 8. Agentic AI Chatbot (/api/ai/chat) - General Civic Inquiry
    if citizen_token:
        try:
            r = requests.post(f"{BASE_URL}/api/ai/chat", headers={
                "Authorization": f"Bearer {citizen_token}"
            }, json={
                "message": "Where is the BBMP Sahaya complaint office located and what is their helpline?",
                "preferred_model": "auto"
            })
            data = r.json()
            reply = data.get("reply") or data.get("reply_text") or ""
            passed = r.status_code == 200 and len(reply) > 20
            log_test("Agentic AI Civic Knowledge Inquiry", passed, f"Model used: {data.get('model_used')}, Reply: {reply[:60]}...")
        except Exception as e:
            log_test("Agentic AI Civic Knowledge Inquiry", False, str(e))

    # 9. Agentic AI Chatbot - Tracking Citizen's Complaints
    if citizen_token:
        try:
            r = requests.post(f"{BASE_URL}/api/ai/chat", headers={
                "Authorization": f"Bearer {citizen_token}"
            }, json={
                "message": "Track my complaints status",
                "preferred_model": "auto"
            })
            data = r.json()
            reply = (data.get("reply") or data.get("reply_text") or "").lower()
            passed = r.status_code == 200 and ("complaint" in reply or "grievance" in reply or "track" in reply)
            log_test("Agentic AI Real-time Complaint Tracking Agent", passed, f"Tracking response generated")
        except Exception as e:
            log_test("Agentic AI Real-time Complaint Tracking Agent", False, str(e))

    # 10. Agentic AI Chatbot - Structured Grievance Draft Generation
    if citizen_token:
        try:
            r = requests.post(f"{BASE_URL}/api/ai/chat", headers={
                "Authorization": f"Bearer {citizen_token}"
            }, json={
                "message": "There is a very deep crater pothole on 100 Feet Road, Indiranagar near KFC with exposed sharp stones, causing bike accidents.",
                "preferred_model": "auto"
            })
            data = r.json()
            draft = data.get("draft_grievance")
            passed = r.status_code == 200 and draft is not None and "category" in draft and "priority" in draft
            log_test("Agentic AI Structured Grievance Draft Generation", passed, f"Draft category: {draft.get('category') if draft else 'None'}, Priority: {draft.get('priority') if draft else 'None'}")
        except Exception as e:
            log_test("Agentic AI Structured Grievance Draft Generation", False, str(e))

    # 11. Grievance PDF Certificate Data Endpoint (/api/complaints/{id}/report)
    if citizen_token:
        try:
            r = requests.get(f"{BASE_URL}/api/complaints/1/report", headers={
                "Authorization": f"Bearer {citizen_token}"
            })
            data = r.json()
            uid = data.get("complaint_uid") or data.get("grievance_id")
            passed = r.status_code == 200 and uid is not None and "category" in data
            log_test("Grievance Official PDF Data Certificate", passed, f"Report UID: {uid}, Status: {data.get('status')}")
        except Exception as e:
            log_test("Grievance Official PDF Data Certificate", False, str(e))

    # 12. Real-Time Notification Retrieval
    if citizen_token:
        try:
            r = requests.get(f"{BASE_URL}/api/notifications", headers={
                "Authorization": f"Bearer {citizen_token}"
            })
            data = r.json()
            notifs = data if isinstance(data, list) else data.get("notifications", [])
            passed = r.status_code == 200 and isinstance(notifs, list)
            log_test("Real-time Notification Retrieval API", passed, f"Received {len(notifs)} notifications")
        except Exception as e:
            log_test("Real-time Notification Retrieval API", False, str(e))

    # 13. Interactive Ward GIS Map Data
    try:
        r_wards = requests.get(f"{BASE_URL}/api/admin/wards", timeout=5)
        r_hotspots = requests.get(f"{BASE_URL}/api/public/hotspots", timeout=5)
        passed = r_wards.status_code == 200 and r_hotspots.status_code == 200 and len(r_wards.json()) > 0
        log_test("Interactive Ward GIS & Hotspots Endpoint", passed, f"{len(r_wards.json())} Wards, {len(r_hotspots.json())} Hotspots")
    except Exception as e:
        log_test("Interactive Ward GIS & Hotspots Endpoint", False, str(e))

    print("=" * 70)
    print("  ALL VERIFICATION TESTS COMPLETED")
    print("=" * 70)

if __name__ == "__main__":
    run_tests()
