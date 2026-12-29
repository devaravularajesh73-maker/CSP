"""
End-to-End System Verification Test Suite.
Tests:
1. Citizen registration and login
2. Public summary and tracking
3. AI text classification, emergency priority detection, and image evidence analysis
4. Complaint submission with image evidence and GPS location
5. RBAC enforcement (citizens cannot update status or access admin user mgmt)
6. Staff assignment, status updates, resolution notes, and resolution proof upload
7. Admin dashboard, user management CRUD, and department management CRUD
8. Cleanup of test records after verification
"""
import io
import os
import sys
import uuid
from PIL import Image

root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if root_dir not in sys.path:
    sys.path.insert(0, root_dir)

from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.database import init_db, execute_query

client = TestClient(app)


def make_test_png(color=(80, 80, 80)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (120, 120), color=color)
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_full_system():
    init_db()
    tag = uuid.uuid4().hex[:6]
    cit_email = f"test_cit_{tag}@example.com"
    staff_email = f"test_staff_{tag}@example.com"
    dept_name = f"Test Dept {tag}"

    created_complaint_id = None
    created_image_paths = []
    created_cit_id = None
    created_staff_id = None
    created_dept_id = None

    try:
        # 1. Citizen Registration & Login
        r = client.post("/api/auth/register", json={
            "name": "Test Citizen",
            "email": cit_email,
            "phone": "9876500001",
            "password": "password123",
            "ward_id": 1,
        })
        assert r.status_code == 200, r.text
        created_cit_id = r.json()["user"]["id"]

        r = client.post("/api/auth/login", json={"email": cit_email, "password": "password123"})
        assert r.status_code == 200, r.text
        cit_token = r.json()["access_token"]
        h_cit = {"Authorization": f"Bearer {cit_token}"}
        print("[PASS] Citizen registration & JWT login")

        # Verify static pages load
        for page in ["/", "/login.html", "/portal.html", "/css/design-system.css", "/js/ui.js", "/js/portal.js", "/js/api.js", "/js/map.js", "/js/landing.js", "/js/config.js"]:
            pr = client.get(page)
            assert pr.status_code == 200, f"Failed to load {page}: {pr.status_code}"
        print("[PASS] All frontend pages and static assets return 200")

        # Verify removed out-of-scope routes remain gone (404)
        for dead in ["/api/ai/chat", "/api/notifications", "/api/translation/languages", "/api/public/hotspots", "/api/admin/audit-logs"]:
            dr = client.get(dead)
            assert dr.status_code in (404, 405), f"Removed route still active: {dead} ({dr.status_code})"
        print("[PASS] Out-of-scope API routes confirmed removed")

        # 2. AI Status, Text Classification, Image Analysis & Graceful Fallback
        st = client.get("/api/ai/status")
        assert st.status_code == 200 and "gemini_configured" in st.json()
        assert "GEMINI_API_KEY" not in st.text
        print(f"[PASS] AI status endpoint (mode={st.json()['provider_mode']}, model={st.json()['configured_model']})")

        r = client.post("/api/ai/classify", json={
            "title": "Deep pothole causing bike accidents",
            "description": "Large crater in the main road near school gate",
            "ward_id": 2,
            "is_emergency": True,
            "latitude": 12.9125,
            "longitude": 77.6442,
        })
        assert r.status_code == 200, r.text
        ai_res = r.json()
        assert ai_res["category"] == "Potholes & Road Damage"
        assert ai_res["suggested_priority"] == "Urgent"
        assert ai_res["suggested_department_id"] is not None
        # Verify anonymous /api/ai/classify does not leak duplicate complaint details
        assert ai_res["potential_duplicates"] == [], f"Expected empty duplicates for anon caller: {ai_res['potential_duplicates']}"
        print("[PASS] Anonymous /api/ai/classify hides duplicate complaint records")

        png_bytes = make_test_png()
        r = client.post("/api/ai/analyze-image", files={"file": ("pothole_road.png", png_bytes, "image/png")})
        assert r.status_code == 200, r.text
        assert r.json()["visual_classification"] == "Potholes & Road Damage"
        print("[PASS] AI text classification & image evidence analysis")

        # Verify Gemini client integration & model auto-discovery logic (mocked transport, no real key needed)
        import asyncio
        from unittest.mock import patch, AsyncMock
        from backend.app.services import gemini_service
        mock_response_404 = type("Resp", (), {"status_code": 404, "json": lambda self: {"error": {"message": "retired"}}})()
        mock_response_models = type("Resp", (), {"status_code": 200, "json": lambda self: {"models": [
            {"name": "models/gemini-3.5-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/text-embedding-004", "supportedGenerationMethods": ["embedContent"]},
        ]}})()
        mock_response_ok = type("Resp", (), {"status_code": 200, "json": lambda self: {"candidates": [
            {"content": {"parts": [{"text": '{"category":"Potholes & Road Damage","confidence":0.93,"suggestions":[{"category":"Potholes & Road Damage","confidence":0.93}],"suggested_priority":"High","priority_score":72,"priority_reasons":["Accident risk"],"suggested_department_id":2}'}]}}
        ]}})()

        class FakeAsyncClient:
            def __init__(self, *a, **kw): pass
            async def __aenter__(self): return self
            async def __aexit__(self, *a): return False
            async def post(self, url, **kw):
                if "gemini-3.5-flash" in url:
                    return mock_response_ok
                return mock_response_404
            async def get(self, url, **kw):
                return mock_response_models

        old_key = gemini_service.GEMINI_API_KEY
        old_res = gemini_service._resolved_model
        try:
            gemini_service.GEMINI_API_KEY = "fake-test-key-for-unit-test"
            gemini_service._resolved_model = None
            with patch("backend.app.services.gemini_service.httpx.AsyncClient", FakeAsyncClient):
                g_res, g_model, g_err = asyncio.run(gemini_service.analyze_complaint_with_gemini(
                    "Deep pothole", "Large crater on main road", [{"id": 2, "name": "Roads", "category_name": "Potholes & Road Damage"}], False
                ))
            assert g_res is not None and g_model == "gemini-3.5-flash" and g_res["gemini_used"] is True
        finally:
            gemini_service.GEMINI_API_KEY = old_key
            gemini_service._resolved_model = old_res
        print("[PASS] Gemini integration + dynamic /v1beta/models auto-discovery verified (mocked)")

        # 3. Citizen Complaint Submission with GPS, Emergency Flag & Photo
        r = client.post("/api/complaints", json={
            "title": "Emergency road cave-in near junction",
            "description": "Deep crater posing accident risk for vehicles and pedestrians.",
            "category": "Auto-Detect",
            "is_emergency": True,
            "ward_id": 2,
            "address": "80ft Road, Sector 1",
            "landmark": "Near Junction",
            "latitude": 12.9125,
            "longitude": 77.6442,
        }, headers=h_cit)
        assert r.status_code == 200, r.text
        cmp = r.json()
        created_complaint_id = cmp["id"]
        cmp_uid = cmp["complaint_uid"]
        assert cmp["is_emergency"] == 1
        assert cmp["priority"] == "Urgent"

        r = client.post(
            f"/api/complaints/{created_complaint_id}/images",
            data={"image_type": "complaint_photo"},
            files={"file": ("pothole.png", png_bytes, "image/png")},
            headers=h_cit,
        )
        assert r.status_code == 200, r.text
        created_image_paths.append(r.json()["storage_path"])
        print(f"[PASS] Complaint submitted ({cmp_uid}) with GPS, emergency flag & photo")

        # Duplicate complaint detection check (should detect the newly created complaint)
        r = client.post("/api/ai/duplicates", json={
            "title": "Emergency road cave-in near junction",
            "description": "Deep crater posing accident risk for vehicles and pedestrians on 80ft road.",
            "category": "Potholes & Road Damage",
            "latitude": 12.9126,
            "longitude": 77.6443,
        }, headers=h_cit)
        assert r.status_code == 200, r.text
        dup_data = r.json()
        assert dup_data["count"] >= 1
        assert any(d["complaint_uid"] == cmp_uid for d in dup_data["duplicates"])
        print(f"[PASS] Duplicate complaint detection found {dup_data['count']} similar complaint(s)")

        # Dedicated history endpoint check
        r = client.get(f"/api/complaints/{created_complaint_id}/history", headers=h_cit)
        assert r.status_code == 200 and len(r.json()["history"]) >= 1
        print("[PASS] Dedicated /history endpoint verified")

        # 4. RBAC Enforcement: Citizen cannot change status or access admin users
        r = client.patch(f"/api/complaints/{created_complaint_id}/status", json={"status": "Resolved"}, headers=h_cit)
        assert r.status_code == 403, f"Expected 403, got {r.status_code}"
        r = client.get("/api/admin/users", headers=h_cit)
        assert r.status_code == 403, f"Expected 403, got {r.status_code}"
        r = client.get("/api/admin/workers")
        assert r.status_code == 401, f"Expected 401, got {r.status_code}"
        print("[PASS] RBAC access restrictions verified")

        # 5. Admin Login (direct JWT, no 2FA OTP challenge)
        r = client.post("/api/auth/login", json={"email": "admin@bbmp.gov.in", "password": "admin123"})
        assert r.status_code == 200, r.text
        h_adm = {"Authorization": f"Bearer {r.json()['access_token']}"}
        dash = client.get("/api/admin/dashboard", headers=h_adm)
        assert dash.status_code == 200
        assert dash.json()["total_complaints"] >= 1
        assert "department_breakdown" in dash.json() and len(dash.json()["department_breakdown"]) >= 1
        print("[PASS] Admin login, dashboard & department breakdown")

        # 6. Admin Department & User Management CRUD
        r = client.post("/api/admin/departments", json={
            "name": dept_name,
            "category_name": "Testing",
            "contact_email": "test@civic.gov.in",
            "contact_phone": "080-111111",
        }, headers=h_adm)
        assert r.status_code == 200, r.text
        created_dept_id = r.json()["id"]

        r = client.patch(f"/api/admin/departments/{created_dept_id}", json={"contact_phone": "080-222222"}, headers=h_adm)
        assert r.status_code == 200 and r.json()["contact_phone"] == "080-222222"

        r = client.post("/api/admin/users", json={
            "name": "Test Staff",
            "email": staff_email,
            "phone": "9876500002",
            "password": "password123",
            "role": "field_worker",
            "department_id": created_dept_id,
        }, headers=h_adm)
        assert r.status_code == 200, r.text
        created_staff_id = r.json()["id"]
        print("[PASS] Admin department & user management CRUD")

        # 7. Staff Officer Login, Assign, Status Update, Resolution Notes & Proof Photo
        r = client.post("/api/auth/login", json={"email": "officer.roads@bbmp.gov.in", "password": "officer123"})
        assert r.status_code == 200, r.text
        h_off = {"Authorization": f"Bearer {r.json()['access_token']}"}

        r = client.patch(f"/api/complaints/{created_complaint_id}/assign", json={
            "department_id": 2,
            "worker_id": 4,
            "remarks": "Assigned to roads repair crew.",
        }, headers=h_off)
        assert r.status_code == 200 and r.json()["status"] == "Assigned"

        r = client.patch(f"/api/complaints/{created_complaint_id}/status", json={
            "status": "Pending",
            "remarks": "Queued for repair crew.",
        }, headers=h_off)
        assert r.status_code == 200 and r.json()["status"] == "Pending"

        r = client.patch(f"/api/complaints/{created_complaint_id}/status", json={
            "status": "In Progress",
            "remarks": "Repair crew arrived at site.",
        }, headers=h_off)
        assert r.status_code == 200 and r.json()["status"] == "In Progress"

        r = client.post(
            f"/api/complaints/{created_complaint_id}/images",
            data={"image_type": "resolution_proof"},
            files={"file": ("proof.png", make_test_png((40, 140, 60)), "image/png")},
            headers=h_off,
        )
        assert r.status_code == 200, r.text
        created_image_paths.append(r.json()["storage_path"])

        r = client.patch(f"/api/complaints/{created_complaint_id}/status", json={
            "status": "Resolved",
            "resolution_notes": "Road patched and leveled completely.",
            "remarks": "Work completed and verified.",
        }, headers=h_off)
        assert r.status_code == 200
        assert r.json()["status"] == "Resolved"
        assert "patched and leveled" in r.json()["resolution_notes"]
        print("[PASS] Staff workflow (assign, in progress, resolution proof & notes)")

        # 8. Complaint Tracking (Public & Citizen)
        r = client.get(f"/api/public/track/{cmp_uid}")
        assert r.status_code == 200, r.text
        tracked = r.json()
        assert tracked["status"] == "Resolved"
        assert len(tracked["timeline"]) >= 4
        assert "patched and leveled" in tracked["resolution_notes"]

        r = client.get("/api/public/summary")
        assert r.status_code == 200 and r.json()["resolved_complaints"] >= 1

        # Public community complaints endpoint must return sanitized records (no PII)
        r = client.get("/api/public/complaints")
        assert r.status_code == 200, r.text
        pub_rows = r.json()
        assert isinstance(pub_rows, list) and len(pub_rows) >= 1
        assert any(row["complaint_uid"] == cmp_uid for row in pub_rows)
        for forbidden_key in ("citizen_id", "citizen_name", "citizen_email", "citizen_phone", "password_hash"):
            assert all(forbidden_key not in row for row in pub_rows), f"PII leaked in /api/public/complaints: {forbidden_key}"
        print("[PASS] Public tracking, summary & sanitized community complaints verified")

        print("\n=== ALL SYSTEM VERIFICATION CHECKS PASSED ===")
    finally:
        # Clean up test records & uploaded temp images so database stays clean
        for web_path in created_image_paths:
            fname = os.path.basename(web_path)
            fpath = os.path.join(root_dir, "backend", "uploads", fname)
            if os.path.exists(fpath):
                os.remove(fpath)
        if created_complaint_id:
            execute_query("DELETE FROM status_history WHERE complaint_id = ?;", (created_complaint_id,))
            execute_query("DELETE FROM complaint_images WHERE complaint_id = ?;", (created_complaint_id,))
            execute_query("DELETE FROM complaints WHERE id = ?;", (created_complaint_id,))
        if created_staff_id:
            execute_query("DELETE FROM users WHERE id = ?;", (created_staff_id,))
        if created_dept_id:
            execute_query("DELETE FROM departments WHERE id = ?;", (created_dept_id,))
        if created_cit_id:
            execute_query("DELETE FROM users WHERE id = ?;", (created_cit_id,))


if __name__ == "__main__":
    test_full_system()
